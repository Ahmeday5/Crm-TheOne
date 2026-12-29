import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, firstValueFrom, map } from 'rxjs';
import { isMocked } from '../../../../core/constants/contract-mocks.const';
import { ApiError } from '../../../../core/models/api-response.model';
import { TRANSLATIONS, TranslationParams, interpolate, resolveKey } from '../../../../core/i18n';
import { AccessStore } from '../../../../core/services/access.store';
import { LanguageService } from '../../../../core/services/language.service';
import { ExportColumn } from '../../../../core/services/table-export.service';
import { ToastService } from '../../../../core/services/toast.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { StatCardComponent } from '../../../../shared/components/stat-card/stat-card.component';
import { TableToolsComponent } from '../../../../shared/components/table-tools/table-tools.component';
import { ContractListItem } from '../../../../shared/models';
import { formatCairoDate } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SupportTicketFormDialogComponent } from '../../../appSupport/components/support-ticket-form-dialog/support-ticket-form-dialog.component';
import { ContractFormDialogComponent } from '../../../salesPhases/components/contract-form-dialog/contract-form-dialog.component';
import { RenewContractDialogComponent } from '../../../salesPhases/components/renew-contract-dialog/renew-contract-dialog.component';
import { BulkScheduleDialogComponent } from '../../components/bulk-schedule-dialog/bulk-schedule-dialog.component';
import { FollowUpCustomerPanelComponent } from '../../components/customer-panel/customer-panel.component';
import { DoNotContactDialogComponent } from '../../components/do-not-contact-dialog/do-not-contact-dialog.component';
import { FollowUpFiltersPanelComponent } from '../../components/filters-panel/filters-panel.component';
import { FollowUpTableComponent } from '../../components/follow-up-table/follow-up-table.component';
import { FollowUpTicketDialogComponent } from '../../components/ticket-dialog/ticket-dialog.component';
import { FollowUpLogDialogComponent, FollowUpSaved } from '../../components/log-dialog/log-dialog.component';
import { SavedViewsComponent } from '../../components/saved-views/saved-views.component';
import { FollowUpSettingsDialogComponent } from '../../components/settings-dialog/settings-dialog.component';
import { CUSTOMER_FOLLOW_UP_GATEWAY } from '../../data/customer-follow-up.gateway';
import {
  BulkScheduleResult,
  CONTRACT_STATES,
  ContractState,
  FOLLOW_UP_MAX_PAGE_SIZE,
  FOLLOW_UP_QUEUES,
  FOLLOW_UP_SORTS,
  FollowUpContract,
  FollowUpCustomer,
  FollowUpFilterParams,
  FollowUpLookups,
  FollowUpTicket,
} from '../../models/customer-follow-up.models';
import { FollowUpAccessStore } from '../../state/follow-up-access.store';
import { FollowUpListStore } from '../../state/follow-up-list.store';
import { FilterChip, filterChips, withoutFilter } from '../../utils/follow-up-filters.util';
import { CONTRACT_STATE_META, QUEUE_ICONS, isOpenTicket } from '../../utils/follow-up-meta.const';

const SEARCH_DEBOUNCE_MS = 300;
const T = 'customerFollowUp';

type RenewTarget = Pick<ContractListItem, 'id' | 'title' | 'customerName' | 'status' | 'startDate' | 'endDate' | 'price'>;

/**
 * `/customer-follow-up` — buyers merged with their contracts, worked as call
 * queues. Hosts the dialogs; the list state lives in `FollowUpListStore`.
 */
@Component({
  selector: 'app-customer-follow-up',
  standalone: true,
  imports: [
    BulkScheduleDialogComponent,
    ContractFormDialogComponent,
    DoNotContactDialogComponent,
    EmptyStateComponent,
    FollowUpCustomerPanelComponent,
    FollowUpFiltersPanelComponent,
    FollowUpLogDialogComponent,
    FollowUpSettingsDialogComponent,
    FollowUpTableComponent,
    FollowUpTicketDialogComponent,
    FormsModule,
    LoadErrorComponent,
    MockRibbonComponent,
    MoneyPipe,
    PageHeaderComponent,
    PaginationComponent,
    RenewContractDialogComponent,
    SavedViewsComponent,
    StatCardComponent,
    SupportTicketFormDialogComponent,
    TableToolsComponent,
    TranslatePipe,
  ],
  providers: [FollowUpListStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-follow-up.component.html',
  styleUrl: './customer-follow-up.component.scss',
})
export class CustomerFollowUpComponent implements OnInit {
  protected readonly store = inject(FollowUpListStore);
  private readonly accessStore = inject(FollowUpAccessStore);
  private readonly permissions = inject(AccessStore);
  private readonly gateway = inject(CUSTOMER_FOLLOW_UP_GATEWAY);
  private readonly language = inject(LanguageService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly isDemo = isMocked('customerFollowUps');
  protected readonly access = this.accessStore.access;
  /** Demo contracts don't exist on the contracts API, and that API refuses custom roles. */
  protected readonly contractActions = computed(() => !this.isDemo && !this.permissions.isCustomRole());

  protected readonly queues = FOLLOW_UP_QUEUES;
  protected readonly queueIcons = QUEUE_ICONS;
  protected readonly sorts = FOLLOW_UP_SORTS;
  protected readonly contractStates = CONTRACT_STATES;
  protected readonly contractStateMeta = CONTRACT_STATE_META;
  protected readonly pageSizeOptions = [10, 20, 50, FOLLOW_UP_MAX_PAGE_SIZE];

  protected readonly lookups = signal<FollowUpLookups | null>(null);

  // ── open dialogs ──
  protected readonly filtersOpen = signal(false);
  protected readonly settingsOpen = signal(false);
  protected readonly bulkOpen = signal(false);
  protected readonly openCustomerId = signal<number | null>(null);
  protected readonly logTarget = signal<FollowUpCustomer | null>(null);
  protected readonly blockTarget = signal<FollowUpCustomer | null>(null);
  protected readonly renewTarget = signal<RenewTarget | null>(null);
  protected readonly newContractFor = signal<number | null>(null);
  protected readonly ticketTarget = signal<{ ticket: FollowUpTicket; customerName: string } | null>(null);
  protected readonly editTicketId = signal<number | null>(null);
  protected readonly ticketsLoadingId = signal<number | null>(null);
  /** The panel was opened to pick one of several tickets. */
  protected readonly panelOnTickets = signal(false);
  protected readonly canEditTickets = computed(() => !this.isDemo && this.permissions.can('supportTickets', 'edit'));
  /** Bumped after every write, so an open customer panel re-reads. */
  protected readonly panelVersion = signal(0);
  protected readonly panelCovered = computed(
    () => !!(this.logTarget() || this.blockTarget() || this.renewTarget() || this.ticketTarget() || this.editTicketId()) || this.newContractFor() !== null,
  );

  protected readonly selectedIds = computed(() => [...this.store.selection()]);
  /** The server takes at most this many ids per bulk request. */
  protected readonly bulkMax = FOLLOW_UP_MAX_PAGE_SIZE;

  protected readonly chips = computed<FilterChip[]>(() => filterChips(this.store.filters(), this.lookups(), (key) => this.t(key)));

  /** Who follows the logged customer in the list ("Save & next"), skipping whoever shouldn't get a call now. */
  private readonly nextInLine = computed<FollowUpCustomer | null>(() => {
    const target = this.logTarget();
    if (!target) return null;
    const rows = this.store.rows();
    const index = rows.findIndex((r) => r.customerId === target.customerId);
    return index === -1 ? null : rows.slice(index + 1).find((r) => !r.doNotContact && !r.isRecentlyContacted && r.status !== 'NotInterested') ?? null;
  });
  protected readonly hasNext = computed(() => this.nextInLine() !== null);

  protected readonly exportColumns = computed<ExportColumn<FollowUpCustomer>[]>(() => this.buildExportColumns());
  protected readonly fetchAllRows = () => firstValueFrom(this.store.fetchAll());

  private readonly searchInput$ = new Subject<string>();

  constructor() {
    this.searchInput$
      .pipe(
        map((term) => term.trim()),
        debounceTime(SEARCH_DEBOUNCE_MS),
        distinctUntilChanged((_, term) => term === (this.store.filters().Search ?? '')),
        takeUntilDestroyed(),
      )
      .subscribe((term) => this.store.patchFilters({ Search: term }));

    // `?customer=<id>` (reminder notifications) opens that customer, then leaves the URL.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = Number(params.get('customer'));
      if (!Number.isInteger(id) || id <= 0) return;
      this.openCustomer(id);
      void this.router.navigate([], { relativeTo: this.route, queryParams: { customer: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
  }

  ngOnInit(): void {
    this.store.reload();
    this.gateway.lookups().subscribe({ next: (l) => this.lookups.set(l), error: () => undefined });
  }

  // ─────────── filters ───────────

  protected onSearch(term: string): void {
    this.searchInput$.next(term);
  }

  protected applyFilters(filters: FollowUpFilterParams): void {
    this.filtersOpen.set(false);
    this.store.setFilters(filters);
  }

  protected removeChip(chip: FilterChip): void {
    this.store.setFilters(withoutFilter(this.store.filters(), chip.keys));
  }

  protected clearFilters(): void {
    this.store.setFilters({ Search: this.store.filters().Search });
  }

  protected isStateOn(state: ContractState): boolean {
    return !!this.store.filters().ContractState?.includes(state);
  }

  protected toggleState(state: ContractState): void {
    const current = this.store.filters().ContractState ?? [];
    this.store.patchFilters({ ContractState: current.includes(state) ? current.filter((s) => s !== state) : [...current, state] });
  }

  // ─────────── opening things ───────────

  protected openCustomer(customerId: number, onTickets = false): void {
    this.panelOnTickets.set(onTickets);
    this.openCustomerId.set(customerId);
  }

  /** One open ticket opens directly; several open the customer at the tickets list. */
  protected openTickets(row: FollowUpCustomer): void {
    if (this.ticketsLoadingId() !== null) return;
    this.ticketsLoadingId.set(row.customerId);
    this.gateway
      .customer(row.customerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ tickets, fullName }) => {
          this.ticketsLoadingId.set(null);
          const open = tickets.filter(isOpenTicket);
          if (open.length === 1) this.ticketTarget.set({ ticket: open[0], customerName: fullName });
          else this.openCustomer(row.customerId, true);
        },
        error: (err: ApiError) => {
          this.ticketsLoadingId.set(null);
          this.toast.error(err?.message?.trim() || this.t(`${T}.ticket.failed`));
        },
      });
  }

  protected onTicketUpdated(): void {
    this.editTicketId.set(null);
    this.ticketTarget.set(null);
    this.onChanged();
  }

  // ─────────── writes ───────────

  protected onLogSaved({ next }: FollowUpSaved): void {
    this.logTarget.set(next ? this.nextInLine() : null);
    this.onChanged();
  }

  protected onBlocked(): void {
    this.blockTarget.set(null);
    this.onChanged();
  }

  protected onContractSaved(): void {
    this.renewTarget.set(null);
    this.newContractFor.set(null);
    this.onChanged();
  }

  protected onSettingsSaved(): void {
    this.settingsOpen.set(false);
    this.toast.success(this.t(`${T}.settings.saved`));
    this.onChanged();
  }

  protected onBulkSaved({ updated, skipped }: BulkScheduleResult): void {
    this.bulkOpen.set(false);
    this.store.clearSelection();
    if (updated) this.toast.success(this.t(`${T}.bulk.done`, { n: updated }));
    if (skipped.length) {
      const reasons = [...new Set(skipped.map((s) => this.t(`${T}.bulk.skip.${s.reason}`)))].join('، ');
      this.toast.warning(this.t(`${T}.bulk.skipped`, { n: skipped.length, reasons }));
    }
    this.onChanged();
  }

  protected openRenew({ customer, contract }: { customer: FollowUpCustomer; contract: FollowUpContract }): void {
    this.renewTarget.set({ ...contract, customerName: customer.fullName });
  }

  /** List, counters and the open customer panel, after any write. */
  private onChanged(): void {
    this.store.reload();
    this.panelVersion.update((v) => v + 1);
  }

  // ─────────── export ───────────

  private buildExportColumns(): ExportColumn<FollowUpCustomer>[] {
    const lang = this.language.lang();
    const date = (value: string | null) => formatCairoDate(value, lang, 'datetime', '');
    const current = (r: FollowUpCustomer) => r.contracts.find((c) => c.id === r.currentContractId);
    const label = (key: string) => this.t(`${T}.${key}`);
    return [
      { header: label('table.customer'), value: (r) => r.fullName },
      { header: label('panel.company'), value: (r) => r.companyName },
      { header: this.t('common.phone'), value: (r) => r.phone },
      { header: label('filters.salesPerson'), value: (r) => r.salesPersonName ?? label('unassigned') },
      { header: label('filters.contractsCount'), value: (r) => r.contractsCount, align: 'center' },
      { header: label('table.contract'), value: (r) => current(r)?.title },
      { header: label('filters.contractState'), value: (r) => label(`contractState.${current(r)?.state ?? 'None'}`) },
      { header: label('filters.contractStart'), value: (r) => current(r)?.startDate },
      { header: label('filters.contractEnd'), value: (r) => current(r)?.endDate },
      { header: label('filters.price'), value: (r) => current(r)?.price, align: 'end' },
      { header: label('table.status'), value: (r) => label(`status.${r.status}`) },
      { header: label('doNotContact'), value: (r) => this.t(r.doNotContact ? 'common.yes' : 'common.no') },
      { header: label('table.lastContact'), value: (r) => date(r.lastContactedAt) },
      { header: label('filters.lastContactedBy'), value: (r) => r.lastContactedByName },
      { header: label('table.next'), value: (r) => date(r.nextFollowUpAt) },
      { header: label('table.priority'), value: (r) => label(`priority.${r.priority}`) },
      { header: this.t('common.notes'), value: (r) => r.lastNote },
    ];
  }

  private t(key: string, params?: TranslationParams): string {
    return interpolate(resolveKey(TRANSLATIONS[this.language.lang()], key), params);
  }
}
