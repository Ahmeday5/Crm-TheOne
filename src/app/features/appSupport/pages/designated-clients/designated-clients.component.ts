import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Subject,
  debounceTime,
  distinctUntilChanged,
  takeUntil,
} from 'rxjs';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { AuthService } from '../../../../core/services/auth.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ExportColumn } from '../../../../core/services/table-export.service';
import { isDateRangeActive, toDateRangeParams } from '../../../../core/utils/date-range.util';
import { CreatedAtComponent } from '../../../../shared/components/created-at/created-at.component';
import { CustomerDateRangeFilterComponent } from '../../../../shared/components/customer-date-range-filter/customer-date-range-filter.component';
import { DateRangeChipComponent } from '../../../../shared/components/customer-date-range-filter/date-range-chip.component';
import { formatCairoDate } from '../../../../shared/pipes/cairo-date.pipe';
import { fetchAllPages } from '../../../leads/utils/fetch-all-pages.util';
import { UNASSIGNED_SALES, salesPersonQuery } from '../../../leads/utils/sales-person-query.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { StatCardComponent } from '../../../../shared/components/stat-card/stat-card.component';
import { TableToolsComponent } from '../../../../shared/components/table-tools/table-tools.component';
import { TipDirective } from '../../../../shared/directives/tip.directive';
import {
  CustomerDateFilter,
  CustomerListItem,
  CustomerListQuery,
  CustomerNoteResponse,
  CustomerStatus,
  SalesPerson,
  SupportCustomerStats,
} from '../../../../shared/models';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import {
  CustomerActionsConfig,
  CustomerActionsMenuComponent,
} from '../../../leads/components/customer-actions-menu/customer-actions-menu.component';
import { CustomerActivitiesDialogComponent } from '../../../leads/components/customer-activities-dialog/customer-activities-dialog.component';
import {
  CustomerDetailsDialogComponent,
  CustomerDetailsTab,
} from '../../../leads/components/customer-details-dialog/customer-details-dialog.component';
import { CustomerNoteDialogComponent } from '../../../leads/components/customer-note-dialog/customer-note-dialog.component';
import { CustomerNotesCellComponent } from '../../../leads/components/customer-notes-cell/customer-notes-cell.component';
import { CustomersService } from '../../../leads/services/customers.service';
import {
  customerStatusBadgeClass,
  resolveCustomerStatus,
} from '../../../leads/utils/customer-status.util';
import { ChannelSourcesService } from '../../../marketing-campaigns/services/channel-sources.service';
import { ConsultationDialogComponent } from '../../components/consultation-dialog/consultation-dialog.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';

const DEFAULT_PAGE_SIZE = 10;

interface SourceItem {
  id: number;
  name: string;
}

/**
 * Support-team customer queue.
 *
 * The support agent's only action here is the **consultation** flow: review the
 * customer + the sales note, then either keep following up or hand the customer
 * back to a sales rep (`<app-consultation-dialog>`). Status changes, follow-ups
 * and note editing are owned by the sales/marketing surfaces — this page is
 * intentionally read-only beyond the consultation. Shares the customer-table
 * visual language via `<app-customer-notes-cell>` + `_customers-table.scss`.
 */
@Component({
  selector: 'app-designated-clients',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    PageHeaderComponent,
    PaginationComponent,
    StatCardComponent,
    LoadErrorComponent,
    EmptyStateComponent,
    TableToolsComponent,
    TipDirective,
    CustomerNotesCellComponent,
    CustomerActionsMenuComponent,
    CustomerActivitiesDialogComponent,
    CustomerDetailsDialogComponent,
    CustomerNoteDialogComponent,
    ConsultationDialogComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CustomerDateRangeFilterComponent,
    DateRangeChipComponent,
    CreatedAtComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './designated-clients.component.html',
  styleUrl: './designated-clients.component.scss',
})
export class DesignatedClientsComponent implements OnInit, OnDestroy {
  private readonly customers = inject(CustomersService);
  private readonly channelSources = inject(ChannelSourcesService);
  private readonly language = inject(LanguageService);
  private readonly auth = inject(AuthService);

  // ─────────── search / filter ───────────
  searchTerm = '';
  private readonly searchInput$ = new Subject<string>();
  private readonly destroy$ = new Subject<void>();

  readonly searchSignal = signal('');
  readonly selectedStatusId = signal<number | null>(null);
  readonly selectedSourceId = signal<number | null>(null);
  /** Sales-rep filter (Admin only): `SalesPersonId`, or `Unassigned=true` for `UNASSIGNED_SALES`. */
  readonly selectedSalesPersonId = signal<string | null>(null);
  readonly salesTeam = signal<SalesPerson[]>([]);
  readonly unassignedSales = UNASSIGNED_SALES;
  /** "Date added" range (`From` / `To`). */
  readonly dateFilter = signal<CustomerDateFilter>({});

  readonly hasActiveFilters = computed(
    () =>
      !!this.searchSignal() ||
      this.selectedStatusId() !== null ||
      this.selectedSourceId() !== null ||
      this.selectedSalesPersonId() !== null ||
      isDateRangeActive(this.dateFilter()),
  );

  // ─────────── data ───────────
  readonly rows = signal<CustomerListItem[]>([]);
  readonly count = signal(0);
  readonly pageIndex = signal(1);
  readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);

  // ─────────── stats ───────────
  readonly stats = signal<SupportCustomerStats | null>(null);
  readonly statsLoading = signal(false);

  // ─────────── dropdown data ───────────
  readonly statuses = signal<CustomerStatus[]>([]);
  readonly sources = signal<SourceItem[]>([]);

  // ─────────── dialogs ───────────
  readonly consultDialog = signal<CustomerListItem | null>(null);
  readonly activitiesDialog = signal<CustomerListItem | null>(null);
  readonly detailsDialog = signal<number | null>(null);
  /** Which tab the details dialog opens on (the WhatsApp button opens the chat). */
  readonly detailsTab = signal<CustomerDetailsTab>('details');
  readonly noteDialog = signal<CustomerListItem | null>(null);

  /**
   * Row toolbar for the support queue: view details + edit-my-note inline, the
   * in-CRM WhatsApp chat, and a tel: anchor derived from the phone. The
   * dedicated "Start consultation" CTA stays separate so it never gets buried.
   */
  readonly actionsConfig: CustomerActionsConfig = {
    view: true,
    note: true,
    whatsapp: true,
    activities: true,
  };

  /** Admin or the support manager — every support customer + the employee filter. */
  readonly isAdmin = computed(() => this.auth.seesAllOf('Support'));

  readonly subtitleKey = computed(() =>
    this.isAdmin() ? 'customers.support.subtitleAdmin' : 'customers.support.subtitle',
  );

  readonly emptyMessageKey = computed(() =>
    this.isAdmin() ? 'customers.support.emptyAdmin' : 'customers.support.empty',
  );

  readonly welcomeSubtitleKey = computed(() =>
    this.isAdmin()
      ? 'customers.support.welcomeSubtitleAdmin'
      : 'customers.support.welcomeSubtitle',
  );

  readonly kpis = computed(() => {
    const s = this.stats();
    return {
      total: s?.totalCustomers ?? this.count(),
      consulted: s?.consultedCustomers ?? 0,
      pending: s?.waitingConsultation ?? 0,
      withNotes: s?.customersWithNotes ?? 0,
    };
  });

  ngOnInit(): void {
    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe((term) => {
        this.searchSignal.set(term);
        this.pageIndex.set(1);
        this.reload();
      });

    this.loadFilters();
    this.reload();
    this.loadStats();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ─────────── data loading ───────────

  loadStats(force = false): void {
    this.statsLoading.set(true);
    this.customers.supportStats(force).subscribe({
      next: (s) => {
        this.stats.set(s);
        this.statsLoading.set(false);
      },
      error: () => this.statsLoading.set(false),
    });
  }

  private loadFilters(): void {
    this.customers.statuses().subscribe({
      next: (items) => this.statuses.set(items),
    });
    this.channelSources.list().subscribe({
      next: (items: SourceItem[]) => this.sources.set(items),
    });
    if (this.isAdmin()) {
      this.customers.salesTeam().subscribe({
        next: (team) => this.salesTeam.set([...(team ?? [])].sort((a, b) => (a.fullName ?? '').localeCompare(b.fullName ?? '', 'ar'))),
        error: () => undefined,
      });
    }
  }

  reload(force = false): void {
    this.loading.set(true);
    this.loadError.set(null);
    if (force) this.loadStats(true);
    this.customers
      .listForSupport(this.listQuery(this.pageIndex(), this.pageSize()), force)
      .subscribe({
        next: (page) => {
          this.rows.set(page.data ?? []);
          this.count.set(page.count ?? 0);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.loadError.set(this.t('customers.messages.loadFailed'));
        },
      });
  }

  /** The list query for the current filters (table, export). Empty filters stay `undefined`. */
  private listQuery(pageIndex: number, pageSize: number): CustomerListQuery {
    return {
      PageIndex: pageIndex,
      PageSize: pageSize,
      Search: this.searchSignal().trim() || undefined,
      CustomerStatusId: this.selectedStatusId() ?? undefined,
      SourceId: this.selectedSourceId() ?? undefined,
      ...toDateRangeParams(this.dateFilter()),
      ...salesPersonQuery(this.isAdmin() ? this.selectedSalesPersonId() : null),
    };
  }

  // ─────────── search / filters / pagination ───────────

  /** Date-added range changed (picker, preset or chip): back to page 1. */
  onDateFilterChange(range: CustomerDateFilter): void {
    this.dateFilter.set(range);
    this.pageIndex.set(1);
    this.reload();
  }

  onSearchInput(value: string): void {
    this.searchTerm = value;
    this.searchInput$.next(value);
  }

  onStatusChange(id: string): void {
    this.selectedStatusId.set(id ? Number(id) : null);
    this.pageIndex.set(1);
    this.reload();
  }

  onSalesPersonChange(id: string): void {
    this.selectedSalesPersonId.set(id || null);
    this.pageIndex.set(1);
    this.reload();
  }

  onSourceChange(id: string): void {
    this.selectedSourceId.set(id ? Number(id) : null);
    this.pageIndex.set(1);
    this.reload();
  }

  onPageChange(page: number): void {
    this.pageIndex.set(page);
    this.reload();
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.pageIndex.set(1);
    this.reload();
  }

  // ─────────── consultation ───────────

  openConsult(row: CustomerListItem): void {
    this.consultDialog.set(row);
  }

  closeConsult(): void {
    this.consultDialog.set(null);
  }

  onConsulted(): void {
    this.closeConsult();
    this.reload();
  }

  // ─────────── details / note dialogs ───────────

  openDetails(row: CustomerListItem): void {
    this.detailsTab.set('details');
    this.detailsDialog.set(row.id);
  }

  openWhatsApp(row: CustomerListItem): void {
    this.detailsTab.set('whatsapp');
    this.detailsDialog.set(row.id);
  }

  closeDetails(): void {
    this.detailsDialog.set(null);
  }

  openActivities(row: CustomerListItem): void {
    this.activitiesDialog.set(row);
  }

  closeActivities(): void {
    this.activitiesDialog.set(null);
  }

  openNote(row: CustomerListItem): void {
    this.noteDialog.set(row);
  }

  closeNote(): void {
    this.noteDialog.set(null);
  }

  onNoteSaved(res: CustomerNoteResponse): void {
    this.rows.update((list) =>
      list.map((row) =>
        row.id === res.customerId
          ? {
              ...row,
              noteMarketing: res.noteMarketing,
              noteSales: res.noteSales,
              noteSupport: res.noteSupport,
            }
          : row,
      ),
    );
    this.closeNote();
  }

  // ─────────── helpers ───────────

  initials(name: string): string {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  resolveStatus(status: string | null): string {
    if (!status || status === 'none') return this.t('customers.table.unknownStatus');
    return resolveCustomerStatus(status, this.language.lang(), status);
  }

  statusBadgeClass(status: string | null): string {
    if (!status) return 'badge-status-unknown';
    return customerStatusBadgeClass(status);
  }

  localizeStatusName(name: string): string {
    return resolveCustomerStatus(name, this.language.lang(), name);
  }

  formatDate(dateStr: string | null | undefined): string {
    return formatCairoDate(dateStr, this.language.lang(), 'date');
  }

  consultationLabel(row: CustomerListItem): string {
    return this.t(
      row.isConsulted
        ? 'customers.consultation.badgeDone'
        : 'customers.consultation.badgePending',
    );
  }

  trackById = (_: number, r: CustomerListItem) => r.id;

  // ─────────── export / print ───────────

  get exportColumns(): ExportColumn<CustomerListItem>[] {
    return [
      { header: this.t('customers.table.fullName'), value: (r) => r.fullName },
      { header: this.t('customers.table.phone'), value: (r) => r.phone },
      { header: this.t('customers.table.address'), value: (r) => r.address },
      { header: this.t('customers.table.source'), value: (r) => r.source },
      { header: this.t('customers.table.campaign'), value: (r) => r.campaignName },
      {
        header: this.t('customers.table.services'),
        value: (r) => (r.services ?? []).map((s) => s.name).join(', '),
      },
      {
        header: this.t('customers.table.status'),
        value: (r) => this.resolveStatus(r.status),
      },
      {
        header: this.t('customers.consultation.column'),
        value: (r) => this.consultationLabel(r),
      },
      {
        header: this.t('customers.table.salesPerson'),
        value: (r) => r.salesPersonName,
      },
      {
        header: this.t('customers.details.noteSales'),
        value: (r) => r.noteSales || this.t('customers.details.notAvailable'),
      },
      {
        header: this.t('customers.details.noteSupport'),
        value: (r) => r.noteSupport || this.t('customers.details.notAvailable'),
      },
      {
        header: this.t('dateFilter.createdAt'),
        value: (r) => this.formatDate(r.createdAt),
      },
    ];
  }

  /** Export: every matching row, page by page (the server caps a page at 50). */
  readonly fetchAllRows = (): Promise<CustomerListItem[]> =>
    fetchAllPages((pageIndex, pageSize) => this.customers.listForSupport(this.listQuery(pageIndex, pageSize)));

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.language.lang()], key);
  }
}
