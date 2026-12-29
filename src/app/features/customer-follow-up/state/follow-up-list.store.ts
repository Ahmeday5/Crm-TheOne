import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, catchError, expand, map, of, reduce, switchMap, tap } from 'rxjs';
import { ApiError } from '../../../core/models/api-response.model';
import { PagedResult } from '../../../shared/models';
import { CUSTOMER_FOLLOW_UP_GATEWAY } from '../data/customer-follow-up.gateway';
import {
  FOLLOW_UP_MAX_PAGE_SIZE,
  FollowUpCustomer,
  FollowUpFilterParams,
  FollowUpListQuery,
  FollowUpQueue,
  FollowUpSort,
  FollowUpSummary,
} from '../models/customer-follow-up.models';
import { cleanFilters } from '../utils/follow-up-filters.util';
import { ListMemoryService } from './list-memory.service';

const DEFAULT_PAGE_SIZE = 20;

/**
 * State of the follow-up list: query, current page, counters and selection.
 * Provided by the page. Requests go through `switchMap`, so a slow answer to
 * an older query never overwrites a newer one.
 */
@Injectable()
export class FollowUpListStore {
  private readonly gateway = inject(CUSTOMER_FOLLOW_UP_GATEWAY);
  private readonly memory = inject(ListMemoryService);
  private readonly resumed = this.memory.read();

  readonly queue = signal<FollowUpQueue>(this.resumed?.queue ?? 'All');
  readonly sort = signal<FollowUpSort>(this.resumed?.sort ?? 'Priority');
  readonly filters = signal<FollowUpFilterParams>(this.resumed?.filters ?? {});
  readonly pageIndex = signal(this.resumed?.pageIndex ?? 1);
  readonly pageSize = signal(this.resumed?.pageSize ?? DEFAULT_PAGE_SIZE);

  readonly rows = signal<FollowUpCustomer[]>([]);
  readonly count = signal(0);
  readonly loading = signal(false);
  /** `''` = failed without a server message. */
  readonly error = signal<string | null>(null);
  readonly summary = signal<FollowUpSummary | null>(null);

  /** Survives paging, so a bulk action can span pages. */
  readonly selection = signal<ReadonlySet<number>>(new Set());
  readonly allOnPageSelected = computed(() => {
    const rows = this.rows();
    return rows.length > 0 && rows.every((r) => this.selection().has(r.customerId));
  });

  private readonly listRequests$ = new Subject<void>();
  private readonly summaryRequests$ = new Subject<void>();

  constructor() {
    effect(() =>
      this.memory.write({
        queue: this.queue(),
        sort: this.sort(),
        filters: this.filters(),
        pageIndex: this.pageIndex(),
        pageSize: this.pageSize(),
      }),
    );

    this.listRequests$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(() =>
          this.gateway.list(this.query()).pipe(
            map((page) => ({ page, error: null as string | null })),
            catchError((e: ApiError) => of({ page: null, error: e?.message ?? '' })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ page, error }) => (page ? this.applyPage(page) : this.applyError(error)));

    this.summaryRequests$
      .pipe(
        // The list still works without its counters: keep the last known numbers.
        switchMap(() => this.gateway.summary(this.filters()).pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(),
      )
      .subscribe((summary) => this.summary.set(summary));
  }

  /** Current page + counters (first load, refresh, after a write). */
  reload(): void {
    this.listRequests$.next();
    this.summaryRequests$.next();
  }

  setQueue(queue: FollowUpQueue): void {
    if (queue === this.queue()) return;
    this.queue.set(queue);
    this.clearSelection();
    this.loadFirstPage();
  }

  setSort(sort: FollowUpSort): void {
    this.sort.set(sort);
    this.loadFirstPage();
  }

  setFilters(filters: FollowUpFilterParams): void {
    this.filters.set(cleanFilters(filters));
    this.clearSelection();
    this.loadFirstPage();
    this.summaryRequests$.next();
  }

  patchFilters(patch: FollowUpFilterParams): void {
    this.setFilters({ ...this.filters(), ...patch });
  }

  applyView(view: { queue: FollowUpQueue; sort: FollowUpSort; filters: FollowUpFilterParams }): void {
    this.queue.set(view.queue);
    this.sort.set(view.sort);
    this.setFilters(view.filters);
  }

  setPage(pageIndex: number): void {
    this.pageIndex.set(pageIndex);
    this.listRequests$.next();
  }

  setPageSize(size: number): void {
    this.pageSize.set(Math.min(Math.max(1, size), FOLLOW_UP_MAX_PAGE_SIZE));
    this.loadFirstPage();
  }

  toggleSelected(customerId: number): void {
    this.selection.update((current) => {
      const next = new Set(current);
      if (!next.delete(customerId)) next.add(customerId);
      return next;
    });
  }

  toggleSelectPage(): void {
    const select = !this.allOnPageSelected();
    this.selection.update((current) => {
      const next = new Set(current);
      for (const { customerId } of this.rows()) {
        if (select) next.add(customerId);
        else next.delete(customerId);
      }
      return next;
    });
  }

  clearSelection(): void {
    this.selection.set(new Set());
  }

  /** Every row of the current query, walked at the server's page cap (exports). */
  fetchAll(): Observable<FollowUpCustomer[]> {
    const query = this.query();
    const fetch = (PageIndex: number) => this.gateway.list({ ...query, PageIndex, PageSize: FOLLOW_UP_MAX_PAGE_SIZE });
    return fetch(1).pipe(
      expand((page) => (page.pageIndex * page.pageSize < page.count && page.data.length ? fetch(page.pageIndex + 1) : EMPTY)),
      reduce((all, page) => all.concat(page.data), [] as FollowUpCustomer[]),
    );
  }

  private query(): FollowUpListQuery {
    return {
      ...this.filters(),
      Queue: this.queue(),
      Sort: this.sort(),
      PageIndex: this.pageIndex(),
      PageSize: this.pageSize(),
    };
  }

  private loadFirstPage(): void {
    this.setPage(1);
  }

  private applyPage(page: PagedResult<FollowUpCustomer>): void {
    // The last row of the last page just left this queue: step back.
    const lastPage = Math.max(1, Math.ceil(page.count / this.pageSize()));
    if (page.data.length === 0 && this.pageIndex() > lastPage) {
      this.setPage(lastPage);
      return;
    }
    this.rows.set(page.data);
    this.count.set(page.count);
    this.loading.set(false);
  }

  private applyError(message: string | null): void {
    this.loading.set(false);
    this.error.set(message ?? '');
  }
}
