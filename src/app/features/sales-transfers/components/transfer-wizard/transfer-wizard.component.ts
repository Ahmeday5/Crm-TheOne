import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { EMPTY, Observable, Subject, catchError, debounceTime, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { TRANSLATIONS, TranslationParams, interpolate, resolveKey } from '../../../../core/i18n';
import { DialogService } from '../../../../core/services/dialog.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ManagerBadgeComponent } from '../../../../shared/components/manager-badge/manager-badge.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { TipDirective } from '../../../../shared/directives/tip.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SalesTransfersService } from '../../data/sales-transfers.service';
import {
  CANDIDATES_MAX_PAGE_SIZE,
  SkippedCustomer,
  TRANSFER_MODES,
  TRANSFER_NOTE_MAX,
  TRANSFER_SELECTED_MAX,
  TRANSFER_STATUSES,
  TransferCandidate,
  TransferCandidates,
  TransferMode,
  TransferResult,
  TransferStatus,
  TransferSummaryRow,
} from '../../models/sales-transfers.models';
import { CustomerStatusClassPipe, CustomerStatusPipe } from '../../utils/customer-status.pipe';
import { transferFailureOf } from '../../utils/transfer.util';
import { SkippedListComponent } from '../skipped-list/skipped-list.component';

const PAGE_SIZE = 50;

const MODE_ICONS: Record<TransferMode, string> = {
  Selected: 'fa-solid fa-list-check',
  Count: 'fa-solid fa-arrow-down-1-9',
  All: 'fa-solid fa-layer-group',
};

/**
 * "Move customers from A to B" in three steps: who → how → which. The
 * candidates endpoint powers both the picker table and the live counters
 * (eligible / blocked / excluded), so the footer always says exactly how
 * many will move before the manager confirms.
 */
@Component({
  selector: 'app-transfer-wizard',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    CairoDatePipe,
    CustomerStatusPipe,
    CustomerStatusClassPipe,
    UserAvatarComponent,
    ManagerBadgeComponent,
    PaginationComponent,
    ResponsiveTableDirective,
    TipDirective,
    SkippedListComponent,
  ],
  templateUrl: './transfer-wizard.component.html',
  styleUrl: './transfer-wizard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferWizardComponent implements OnInit {
  private readonly api = inject(SalesTransfersService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly team = input<TransferSummaryRow[]>([]);
  readonly fromId = model<string | null>(null);
  readonly toId = model<string | null>(null);
  readonly completed = output<TransferResult>();

  protected readonly modes = TRANSFER_MODES;
  protected readonly modeIcons = MODE_ICONS;
  protected readonly statusOptions = TRANSFER_STATUSES;
  protected readonly noteMax = TRANSFER_NOTE_MAX;
  protected readonly pageSize = PAGE_SIZE;

  // ── form ──
  protected readonly mode = signal<TransferMode>('Selected');
  protected readonly statuses = signal<readonly TransferStatus[]>([...TRANSFER_STATUSES]);
  protected readonly count = signal<number | null>(null);
  protected readonly note = signal('');
  protected readonly search = signal('');
  protected readonly page = signal(1);

  // ── candidates ──
  protected readonly candidates = signal<TransferCandidates | null>(null);
  protected readonly loading = signal(false);
  /** Picked rows, kept across pages (id → row, for the chips + count). */
  protected readonly selected = signal<ReadonlyMap<number, TransferCandidate>>(new Map());
  /** Fetching every page for the header "select all" checkbox. */
  protected readonly selectingAll = signal(false);
  /** How many selectable rows the last "select all" found for the current filters. */
  private readonly allSelectableTotal = signal<number | null>(null);

  // ── submit ──
  protected readonly submitting = signal(false);
  protected readonly fieldErrors = signal<Partial<Record<string, string[]>>>({});
  protected readonly failureSkipped = signal<SkippedCustomer[]>([]);
  protected readonly failureMessage = signal<string | null>(null);

  protected readonly fromRow = computed(() => this.team().find((r) => r.userId === this.fromId()) ?? null);
  protected readonly toRow = computed(() => this.team().find((r) => r.userId === this.toId()) ?? null);
  protected readonly fromOptions = computed(() => this.team().filter((r) => r.own > 0 || r.userId === this.fromId()));
  protected readonly toOptions = computed(() => this.team().filter((r) => r.userId !== this.fromId()));
  protected readonly ready = computed(() => !!this.fromId() && !!this.toId() && this.fromId() !== this.toId());

  protected readonly eligible = computed(() => this.candidates()?.eligible ?? 0);
  protected readonly rows = computed(() => this.candidates()?.customers.data ?? []);
  protected readonly total = computed(() => this.candidates()?.customers.count ?? 0);
  protected readonly selectableOnPage = computed(() => this.rows().filter((r) => !r.previouslyWithTarget));
  /** Header checkbox: every selectable customer across all pages is picked. */
  protected readonly allSelected = computed(() => {
    const size = this.selected().size;
    if (!size) return false;
    const total = this.allSelectableTotal() ?? (this.search().trim() ? null : this.eligible());
    return total != null && size >= total;
  });
  protected readonly someSelected = computed(() => this.selected().size > 0 && !this.allSelected());

  /** Exactly how many the server will move (before per-row skips). */
  protected readonly willMove = computed(() => {
    switch (this.mode()) {
      case 'Selected':
        return this.selected().size;
      case 'Count':
        return Math.min(Math.max(0, Math.floor(this.count() ?? 0)), this.eligible());
      default:
        return this.eligible();
    }
  });

  protected readonly countInvalid = computed(() => {
    if (this.mode() !== 'Count') return false;
    const n = this.count();
    return n == null || !Number.isFinite(n) || n < 1 || n > this.eligible();
  });

  protected readonly canSubmit = computed(
    () =>
      this.ready() &&
      !this.submitting() &&
      this.statuses().length > 0 &&
      this.willMove() > 0 &&
      !this.countInvalid() &&
      this.selected().size <= TRANSFER_SELECTED_MAX &&
      this.note().length <= TRANSFER_NOTE_MAX,
  );

  private readonly reload$ = new Subject<void>();

  constructor() {
    // A new source drops the picks; a new recipient changes who's blocked
    // (`previouslyWithTarget` is computed against them) — refetch either way.
    effect(
      () => {
        this.fromId();
        this.toId();
        untracked(() => {
          this.clearSelection();
          this.page.set(1);
          this.clearFailure();
          this.reload();
        });
      },
      { allowSignalWrites: true },
    );
  }

  ngOnInit(): void {
    this.reload$
      .pipe(
        debounceTime(200),
        switchMap(() => {
          const from = this.fromId();
          if (!from) {
            this.candidates.set(null);
            this.loading.set(false);
            return EMPTY;
          }
          this.loading.set(true);
          return this.api
            .candidates({
              fromUserId: from,
              toUserId: this.toId(),
              statuses: [...this.statuses()],
              search: this.search().trim() || null,
              pageIndex: this.page(),
              pageSize: Math.min(PAGE_SIZE, CANDIDATES_MAX_PAGE_SIZE),
            })
            .pipe(
              catchError(() => EMPTY),
              finalize(() => this.loading.set(false)),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((c) => this.candidates.set(c));
    this.reload();
  }

  // ── who ──

  protected setFrom(id: string): void {
    this.fromId.set(id || null);
    if (this.toId() === id) this.toId.set(null);
  }

  protected setTo(id: string): void {
    this.toId.set(id || null);
  }

  protected swap(): void {
    const from = this.fromId();
    const to = this.toId();
    if (!from || !to) return;
    this.fromId.set(to);
    this.toId.set(from);
  }

  // ── how ──

  protected setMode(mode: TransferMode): void {
    this.mode.set(mode);
    this.clearFailure();
    if (mode === 'Count' && this.count() == null) this.count.set(Math.min(10, this.eligible()) || null);
  }

  protected toggleStatus(status: TransferStatus): void {
    this.statuses.update((list) => (list.includes(status) ? list.filter((s) => s !== status) : [...list, status]));
    this.clearSelection();
    this.page.set(1);
    this.reload();
  }

  protected hasStatus(status: TransferStatus): boolean {
    return this.statuses().includes(status);
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    this.allSelectableTotal.set(null);
    this.page.set(1);
    this.reload();
  }

  protected onPage(page: number): void {
    this.page.set(page);
    this.reload();
  }

  // ── which ──

  protected isSelected(id: number): boolean {
    return this.selected().has(id);
  }

  protected toggleRow(row: TransferCandidate): void {
    if (row.previouslyWithTarget) return;
    this.selected.update((m) => {
      const next = new Map(m);
      if (next.has(row.id)) next.delete(row.id);
      else next.set(row.id, row);
      return next;
    });
  }

  /**
   * Header checkbox: picks every selectable customer on every page (current
   * statuses + search), fetched in max-size pages. Clicking again clears.
   */
  protected toggleAll(): void {
    if (this.selectingAll()) return;
    if (this.allSelected()) {
      this.clearSelection();
      return;
    }
    const from = this.fromId();
    if (!from) return;

    const query = {
      fromUserId: from,
      toUserId: this.toId(),
      statuses: [...this.statuses()],
      search: this.search().trim() || null,
      pageSize: CANDIDATES_MAX_PAGE_SIZE,
    };
    const fetchPage = (pageIndex: number) => this.api.candidates({ ...query, pageIndex }).pipe(map((c) => c.customers.data));

    this.selectingAll.set(true);
    this.api
      .candidates({ ...query, pageIndex: 1 })
      .pipe(
        switchMap((first): Observable<TransferCandidate[]> => {
          const pages = Math.ceil(first.customers.count / CANDIDATES_MAX_PAGE_SIZE);
          if (pages <= 1) return of(first.customers.data);
          const rest = Array.from({ length: pages - 1 }, (_, i) => fetchPage(i + 2));
          return forkJoin(rest).pipe(map((more) => first.customers.data.concat(...more)));
        }),
        finalize(() => this.selectingAll.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (all) => {
          let picks = all.filter((r) => !r.previouslyWithTarget);
          if (picks.length > TRANSFER_SELECTED_MAX) {
            this.toast.warning(this.t('salesTransfers.wizard.selectAllCapped', { n: TRANSFER_SELECTED_MAX }));
            picks = picks.slice(0, TRANSFER_SELECTED_MAX);
          }
          this.selected.set(new Map(picks.map((r) => [r.id, r])));
          this.allSelectableTotal.set(picks.length);
        },
        error: () => this.toast.error(this.t('salesTransfers.errors.generic')),
      });
  }

  protected clearSelection(): void {
    this.selected.set(new Map());
    this.allSelectableTotal.set(null);
  }

  // ── submit ──

  protected async submit(): Promise<void> {
    const from = this.fromRow();
    const to = this.toRow();
    if (!this.canSubmit() || !from || !to) return;

    const ok = await this.dialog.confirm({
      title: this.t('salesTransfers.wizard.confirmTitle'),
      message: this.t('salesTransfers.wizard.confirmMessage', { n: this.willMove(), from: from.fullName, to: to.fullName }),
      confirmText: this.t('salesTransfers.wizard.confirmCta'),
      cancelText: this.t('common.cancel'),
      type: 'info',
    });
    if (!ok) return;

    const mode = this.mode();
    this.submitting.set(true);
    this.clearFailure();
    this.api
      .transfer({
        fromUserId: from.userId,
        toUserId: to.userId,
        mode,
        count: mode === 'Count' ? Math.floor(this.count() ?? 0) : null,
        customerIds: mode === 'Selected' ? [...this.selected().keys()] : null,
        statuses: mode === 'Selected' ? null : [...this.statuses()],
        note: this.note().trim() || null,
      })
      .pipe(
        finalize(() => this.submitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.clearSelection();
          this.note.set('');
          this.reload();
          this.completed.emit(result);
        },
        error: (err) => this.onFailure(err),
      });
  }

  private onFailure(err: unknown): void {
    const f = transferFailureOf(err);
    switch (f.reason) {
      case 'no_eligible_customers':
        this.failureSkipped.set(f.skipped);
        this.failureMessage.set(this.t('salesTransfers.errors.noEligible'));
        break;
      case 'same_user':
        this.failureMessage.set(this.t('salesTransfers.errors.sameUser'));
        break;
      case 'user_not_sales':
        this.failureMessage.set(this.t(f.field === 'toUserId' ? 'salesTransfers.errors.toNotSales' : 'salesTransfers.errors.fromNotSales'));
        break;
      default:
        this.fieldErrors.set(f.fieldErrors);
        this.failureMessage.set(f.message || this.t('salesTransfers.errors.generic'));
    }
    this.toast.error(this.failureMessage() ?? this.t('salesTransfers.errors.generic'));
  }

  private clearFailure(): void {
    this.fieldErrors.set({});
    this.failureSkipped.set([]);
    this.failureMessage.set(null);
  }

  private reload(): void {
    this.reload$.next();
  }

  private t(key: string, params?: TranslationParams): string {
    return interpolate(resolveKey(TRANSLATIONS[this.language.lang()], key), params);
  }
}
