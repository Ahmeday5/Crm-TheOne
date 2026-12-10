import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, forkJoin, switchMap } from 'rxjs';
import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktRequestFormDialogComponent } from '../../components/request-form-dialog/request-form-dialog.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MktUserPickerComponent } from '../../components/user-picker/user-picker.component';
import { MarketingRequestsService } from '../../data/requests.gateway';
import {
  MarketingRequest,
  MarketingRequestStatus,
  MarketingRequestType,
  PRIORITIES,
  Priority,
  REQUEST_STATUSES,
  REQUEST_TYPES,
  RequestsSummary,
} from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';

type Tab = MarketingRequestStatus | 'open' | 'all';

const EMPTY_SUMMARY: RequestsSummary = { new: 0, accepted: 0, inProgress: 0, delivered: 0, rejected: 0, cancelled: 0, open: 0, total: 0 };

/**
 * `/marketing/requests` — §11. Marketing managers triage everyone's
 * requests; every other role (Sales, Support, Developers…) sees and sends
 * its own.
 */
@Component({
  selector: 'app-mkt-requests',
  standalone: true,
  imports: [
    FormsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    PaginationComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    UserAvatarComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktUserPickerComponent,
    MktRequestFormDialogComponent,
  ],
  templateUrl: './requests.component.html',
  styleUrl: './requests.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingRequestsComponent implements OnInit {
  private readonly requests = inject(MarketingRequestsService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly types = REQUEST_TYPES;
  readonly priorities = PRIORITIES;
  readonly canManage = computed(() => this.access.can('requests.manage'));
  readonly canCreate = computed(() => this.access.can('requests.create'));

  readonly tab = signal<Tab>('open');
  readonly search = signal('');
  readonly type = signal<MarketingRequestType | ''>('');
  readonly priority = signal<Priority | ''>('');
  readonly assigneeId = signal<string | null>(null);
  readonly mine = signal(false);
  readonly pageIndex = signal(1);
  readonly pageSize = signal(20);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly summary = signal<RequestsSummary>(EMPTY_SUMMARY);
  readonly rows = signal<MarketingRequest[]>([]);
  readonly count = signal(0);
  readonly formOpen = signal(false);

  readonly tabs = computed(() => {
    const s = this.summary();
    const list: { id: Tab; icon: string; count: number }[] = [
      { id: 'open', icon: 'fa-solid fa-inbox', count: s.open },
      { id: 'New', icon: 'fa-solid fa-circle-plus', count: s.new },
      { id: 'Accepted', icon: 'fa-solid fa-handshake', count: s.accepted },
      { id: 'InProgress', icon: 'fa-solid fa-spinner', count: s.inProgress },
      { id: 'Delivered', icon: 'fa-solid fa-circle-check', count: s.delivered },
      { id: 'Rejected', icon: 'fa-solid fa-circle-xmark', count: s.rejected },
      { id: 'Cancelled', icon: 'fa-solid fa-ban', count: s.cancelled },
      { id: 'all', icon: 'fa-solid fa-layer-group', count: s.total },
    ];
    return list;
  });

  readonly hasFilters = computed(() => !!(this.search() || this.type() || this.priority() || this.assigneeId() || this.mine()));
  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const t = this.route.snapshot.queryParamMap.get('status') as Tab | null;
    if (t && (t === 'all' || t === 'open' || (REQUEST_STATUSES as readonly string[]).includes(t))) this.tab.set(t);
    if (this.route.snapshot.queryParamMap.get('new') === '1') this.formOpen.set(true);

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() => {
          const tab = this.tab();
          return forkJoin({
            summary: this.requests.gateway.summary({ mine: this.mine() || null }),
            page: this.requests.gateway.list({
              status: tab === 'all' || tab === 'open' ? null : tab,
              type: this.type() || null,
              priority: this.priority() || null,
              assigneeId: this.assigneeId(),
              search: this.search().trim() || null,
              mine: this.mine() || null,
              pageIndex: tab === 'open' ? 1 : this.pageIndex(),
              pageSize: tab === 'open' ? 100 : this.pageSize(),
            }),
          }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ summary, page }) => {
        this.error.set(null);
        this.summary.set(summary);
        // "open" = New + Accepted + InProgress, newest first (the server has no multi-status filter)
        if (this.tab() === 'open') {
          const open = page.data.filter((r) => r.status === 'New' || r.status === 'Accepted' || r.status === 'InProgress');
          this.rows.set(open);
          this.count.set(open.length);
        } else {
          this.rows.set(page.data);
          this.count.set(page.count);
        }
        this.loading.set(false);
      });

    this.events.on('requests').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setTab(tab: Tab): void {
    this.tab.set(tab);
    void this.router.navigate([], { relativeTo: this.route, replaceUrl: true, queryParams: { status: tab === 'open' ? null : tab } });
    this.refilter();
  }

  refilter(): void {
    this.pageIndex.set(1);
    this.reload();
  }

  clearFilters(): void {
    this.search.set('');
    this.type.set('');
    this.priority.set('');
    this.assigneeId.set(null);
    this.mine.set(false);
    this.refilter();
  }

  onPage(i: number): void {
    this.pageIndex.set(i);
    this.reload();
  }

  onPageSize(size: number): void {
    this.pageSize.set(size);
    this.refilter();
  }

  open(r: MarketingRequest): void {
    void this.router.navigate(['/marketing/requests', r.id]);
  }

  onSaved(r: MarketingRequest): void {
    this.formOpen.set(false);
    this.open(r);
  }

  isLate(r: MarketingRequest): boolean {
    return !!r.dueDate && (r.status === 'New' || r.status === 'Accepted' || r.status === 'InProgress') && r.dueDate < cairoToday();
  }
}
