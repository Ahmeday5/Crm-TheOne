import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, distinctUntilChanged, forkJoin, of, switchMap } from 'rxjs';
import { ApiError } from '../../../../core/models/api-response.model';
import { AuthService } from '../../../../core/services/auth.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ExportColumn } from '../../../../core/services/table-export.service';
import { isDateRangeActive, isIsoDay, toDateRangeParams } from '../../../../core/utils/date-range.util';
import { CreatedAtComponent } from '../../../../shared/components/created-at/created-at.component';
import { CustomerDateRangeFilterComponent } from '../../../../shared/components/customer-date-range-filter/customer-date-range-filter.component';
import { DateRangeChipComponent } from '../../../../shared/components/customer-date-range-filter/date-range-chip.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { TableToolsComponent } from '../../../../shared/components/table-tools/table-tools.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { TipDirective } from '../../../../shared/directives/tip.directive';
import {
  CampaignDropdownItem,
  ChannelSource,
  CustomerDateFilter,
  CustomerListItem,
  CustomerNoteResponse,
  CustomerStatus,
  SalesPerson,
} from '../../../../shared/models';
import { formatCairoDate } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { AssignSalesDialogComponent } from '../../../leads/components/assign-sales-dialog/assign-sales-dialog.component';
import { CustomerActionsConfig, CustomerActionsMenuComponent } from '../../../leads/components/customer-actions-menu/customer-actions-menu.component';
import { CustomerActivitiesDialogComponent } from '../../../leads/components/customer-activities-dialog/customer-activities-dialog.component';
import { CustomerDetailsDialogComponent } from '../../../leads/components/customer-details-dialog/customer-details-dialog.component';
import { CustomerEditDialogComponent } from '../../../leads/components/customer-edit-dialog/customer-edit-dialog.component';
import { CustomerNoteDialogComponent } from '../../../leads/components/customer-note-dialog/customer-note-dialog.component';
import { CustomerNotesCellComponent } from '../../../leads/components/customer-notes-cell/customer-notes-cell.component';
import { CustomersService } from '../../../leads/services/customers.service';
import { customerStatusBadgeClass, resolveCustomerStatus } from '../../../leads/utils/customer-status.util';
import { fetchAllPages } from '../../../leads/utils/fetch-all-pages.util';
import { UNASSIGNED_SALES, salesPersonQuery } from '../../../leads/utils/sales-person-query.util';
import { ChannelSourcesService } from '../../../marketing-campaigns/services/channel-sources.service';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MarketingAnalyticsService } from '../../data/analytics.gateway';
import { LeadListQuery, LeadStats, LeadStatsQuery } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';

const DEFAULT_PAGE_SIZE = 20;

interface AssignTarget {
  customerId: number;
  customerName: string;
  currentSalesPersonId: string | null;
  currentSalesPersonName: string | null;
}

/**
 * `/marketing/leads` — §9: the marketing leads queue (server paging on
 * `getLeadCustomer`), `lead-stats` cards for the active filters, a campaign
 * filter and the shared customer actions (details, note, edit, hand to sales,
 * activity log, delete).
 *
 * Deep links: `?id=` opens a customer, `?campaignId=` / `?sourceId=` /
 * `?from=&to=` preset the filters (overview, campaign details).
 */
@Component({
  selector: 'app-mkt-leads',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    MockRibbonComponent,
    LoadErrorComponent,
    EmptyStateComponent,
    PaginationComponent,
    TableToolsComponent,
    TableSkeletonComponent,
    TipDirective,
    ClampTextDirective,
    ResponsiveTableDirective,
    CustomerDateRangeFilterComponent,
    DateRangeChipComponent,
    CreatedAtComponent,
    AssignSalesDialogComponent,
    CustomerActivitiesDialogComponent,
    CustomerDetailsDialogComponent,
    CustomerEditDialogComponent,
    CustomerNoteDialogComponent,
    CustomerNotesCellComponent,
    CustomerActionsMenuComponent,
    MktKpiComponent,
  ],
  templateUrl: './leads.component.html',
  styleUrl: './leads.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingLeadsComponent implements OnInit {
  private readonly analytics = inject(MarketingAnalyticsService);
  private readonly customers = inject(CustomersService);
  private readonly channelSources = inject(ChannelSourcesService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly language = inject(LanguageService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly unassignedSales = UNASSIGNED_SALES;

  // filters
  readonly searchTerm = signal('');
  readonly search = signal('');
  readonly statusId = signal<number | null>(null);
  readonly sourceId = signal<number | null>(null);
  readonly campaignId = signal<number | null>(null);
  readonly salesPersonId = signal<string | null>(null);
  readonly dateFilter = signal<CustomerDateFilter>({});

  // data
  readonly rows = signal<CustomerListItem[]>([]);
  readonly count = signal(0);
  readonly pageIndex = signal(1);
  readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly stats = signal<LeadStats | null>(null);

  // dropdowns
  readonly statuses = signal<CustomerStatus[]>([]);
  readonly sources = signal<ChannelSource[]>([]);
  readonly campaigns = signal<CampaignDropdownItem[]>([]);
  readonly salesTeam = signal<SalesPerson[]>([]);

  // dialogs
  readonly assignDialog = signal<AssignTarget | null>(null);
  readonly detailsDialog = signal<number | null>(null);
  readonly editDialog = signal<number | null>(null);
  readonly activitiesDialog = signal<CustomerListItem | null>(null);
  readonly noteDialog = signal<CustomerListItem | null>(null);
  readonly busyId = signal<number | null>(null);

  readonly actionsConfig: CustomerActionsConfig = {
    view: true,
    note: true,
    edit: true,
    assignSales: true,
    activities: true,
    // Marketing has no delete permission on the backend — don't offer a guaranteed 403.
    delete: this.auth.currentRole() === 'Admin',
  };

  readonly newStatusId = computed(() => this.statuses().find((s) => s.name.trim().toLowerCase() === 'new')?.id ?? null);

  readonly hasFilters = computed(
    () =>
      !!this.search() ||
      this.statusId() !== null ||
      this.sourceId() !== null ||
      this.campaignId() !== null ||
      this.salesPersonId() !== null ||
      isDateRangeActive(this.dateFilter()),
  );

  private readonly reload$ = new Subject<boolean>();
  private readonly searchInput$ = new Subject<string>();

  ngOnInit(): void {
    this.readQuery();
    this.loadDropdowns();

    this.searchInput$.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe((term) => {
      this.search.set(term.trim());
      this.refilter();
    });

    this.reload$
      .pipe(
        debounceTime(80),
        switchMap((force) =>
          forkJoin({
            page: this.analytics.gateway.leads(this.listQuery(this.pageIndex(), this.pageSize()), force),
            // Stats are a bonus — a failure there must not hide the list.
            stats: this.analytics.gateway.leadStats(this.statsQuery()).pipe(catchError(() => of(null))),
          }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ page, stats }) => {
        this.error.set(null);
        this.rows.set(page.data ?? []);
        this.count.set(page.count ?? 0);
        this.stats.set(stats);
        this.loading.set(false);
      });

    this.customers.statusChanged$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload(true));
    this.reload();
  }

  reload(force = false): void {
    this.loading.set(true);
    this.reload$.next(force);
  }

  refilter(): void {
    this.pageIndex.set(1);
    this.syncUrl();
    this.reload();
  }

  // ── filters ──

  onSearchInput(value: string): void {
    this.searchTerm.set(value);
    this.searchInput$.next(value);
  }

  setStatus(id: number | null): void {
    this.statusId.set(id);
    this.refilter();
  }

  setSource(id: number | null): void {
    this.sourceId.set(id);
    this.refilter();
  }

  setCampaign(id: number | null): void {
    this.campaignId.set(id);
    this.refilter();
  }

  setSalesPerson(id: string | null): void {
    this.salesPersonId.set(id || null);
    this.refilter();
  }

  setDates(range: CustomerDateFilter): void {
    this.dateFilter.set(range);
    this.refilter();
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.search.set('');
    this.statusId.set(null);
    this.sourceId.set(null);
    this.campaignId.set(null);
    this.salesPersonId.set(null);
    this.dateFilter.set({});
    this.refilter();
  }

  /** KPI tiles double as quick filters. */
  pickKpi(kind: 'total' | 'new' | 'unassigned'): void {
    if (kind === 'total') {
      this.statusId.set(null);
      this.salesPersonId.set(null);
    } else if (kind === 'new') {
      this.statusId.set(this.statusId() === this.newStatusId() ? null : this.newStatusId());
    } else {
      this.salesPersonId.set(this.salesPersonId() === UNASSIGNED_SALES ? null : UNASSIGNED_SALES);
    }
    this.refilter();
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

  // ── dialogs ──

  openAssign(row: CustomerListItem): void {
    if (row.salesPersonId !== undefined) {
      this.assignDialog.set({ customerId: row.id, customerName: row.fullName, currentSalesPersonId: row.salesPersonId ?? null, currentSalesPersonName: row.salesPersonName ?? null });
      return;
    }
    // The list row may lack the rep id while the customer IS assigned — ask the
    // details endpoint, or the dialog opens in "new assignment" mode and the
    // server rejects the current rep as a duplicate.
    this.busyId.set(row.id);
    this.customers.getById(row.id).subscribe({
      next: (d) => {
        this.busyId.set(null);
        this.assignDialog.set({ customerId: row.id, customerName: row.fullName, currentSalesPersonId: d.salesPersonId ?? null, currentSalesPersonName: d.salesPersonName ?? row.salesPersonName ?? null });
      },
      error: () => {
        this.busyId.set(null);
        this.assignDialog.set({ customerId: row.id, customerName: row.fullName, currentSalesPersonId: null, currentSalesPersonName: row.salesPersonName ?? null });
      },
    });
  }

  onAssigned(): void {
    this.assignDialog.set(null);
    this.reload(true);
  }

  openDetails(id: number): void {
    this.detailsDialog.set(id);
  }

  closeDetails(): void {
    this.detailsDialog.set(null);
    if (this.route.snapshot.queryParamMap.has('id')) {
      this.router.navigate([], { relativeTo: this.route, queryParams: { id: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }

  onEdited(): void {
    this.editDialog.set(null);
    this.reload(true);
  }

  onNoteSaved(res: CustomerNoteResponse): void {
    this.rows.update((list) =>
      list.map((r) => (r.id === res.customerId ? { ...r, noteMarketing: res.noteMarketing, noteSales: res.noteSales, noteSupport: res.noteSupport } : r)),
    );
    this.noteDialog.set(null);
  }

  async confirmDelete(row: CustomerListItem): Promise<void> {
    if (!(await this.feedback.confirmDelete(row.fullName))) return;
    this.busyId.set(row.id);
    this.customers.delete(row.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.feedback.success('customers.messages.deleted');
        if (this.rows().length === 1 && this.pageIndex() > 1) this.pageIndex.update((p) => p - 1);
        this.reload(true);
      },
      error: (err: ApiError) => {
        this.busyId.set(null);
        if (err?.status === 409) this.feedback.error({ message: this.feedback.t('customers.messages.deleteFkError') });
        else this.feedback.error(err);
      },
    });
  }

  // ── view helpers ──

  initials(name: string): string {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  statusLabel(status: string | null): string {
    if (!status || status === 'none') return this.feedback.t('customers.table.unknownStatus');
    return resolveCustomerStatus(status, this.language.lang(), status);
  }

  statusClass(status: string | null): string {
    return status ? customerStatusBadgeClass(status) : 'badge-status-unknown';
  }

  statusName(name: string): string {
    return resolveCustomerStatus(name, this.language.lang(), name);
  }

  // ── export ──

  get exportColumns(): ExportColumn<CustomerListItem>[] {
    const t = (k: string) => this.feedback.t(k);
    const na = t('customers.details.notAvailable');
    return [
      { header: t('customers.table.fullName'), value: (r) => r.fullName },
      { header: t('customers.table.phone'), value: (r) => r.phone },
      { header: t('customers.table.address'), value: (r) => r.address },
      { header: t('customers.table.source'), value: (r) => r.source },
      { header: t('customers.table.campaign'), value: (r) => r.campaignName },
      { header: t('customers.table.services'), value: (r) => (r.services ?? []).map((s) => s.name).join(', ') },
      { header: t('customers.table.status'), value: (r) => this.statusLabel(r.status) },
      { header: t('customers.table.salesPerson'), value: (r) => r.salesPersonName },
      { header: t('customers.details.noteMarketing'), value: (r) => r.noteMarketing || na },
      { header: t('customers.details.noteSales'), value: (r) => r.noteSales || na },
      { header: t('customers.details.noteSupport'), value: (r) => r.noteSupport || na },
      { header: t('dateFilter.createdAt'), value: (r) => formatCairoDate(r.createdAt, this.language.lang(), 'date') },
    ];
  }

  readonly fetchAllRows = (): Promise<CustomerListItem[]> =>
    fetchAllPages((PageIndex, PageSize) => this.analytics.gateway.leads(this.listQuery(PageIndex, PageSize)));

  // ── internals ──

  private listQuery(PageIndex: number, PageSize: number): LeadListQuery {
    return {
      PageIndex,
      PageSize,
      Search: this.search() || undefined,
      CustomerStatusId: this.statusId() ?? undefined,
      SourceId: this.sourceId() ?? undefined,
      CampaignId: this.campaignId() ?? undefined,
      ...toDateRangeParams(this.dateFilter()),
      ...salesPersonQuery(this.salesPersonId()),
    };
  }

  private statsQuery(): LeadStatsQuery {
    return {
      Search: this.search() || undefined,
      SourceId: this.sourceId() ?? undefined,
      CampaignId: this.campaignId() ?? undefined,
      ...toDateRangeParams(this.dateFilter()),
    };
  }

  private readQuery(): void {
    const qp = this.route.snapshot.queryParamMap;
    const num = (k: string) => {
      const n = Number(qp.get(k));
      return Number.isInteger(n) && n > 0 ? n : null;
    };
    this.campaignId.set(num('campaignId'));
    this.sourceId.set(num('sourceId'));
    const from = qp.get('from');
    const to = qp.get('to');
    if (isIsoDay(from) || isIsoDay(to)) this.dateFilter.set({ ...(isIsoDay(from) ? { from } : {}), ...(isIsoDay(to) ? { to } : {}) });
    const id = num('id');
    if (id) this.detailsDialog.set(id);
  }

  private syncUrl(): void {
    const range = this.dateFilter();
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { campaignId: this.campaignId(), sourceId: this.sourceId(), from: range.from ?? null, to: range.to ?? null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private loadDropdowns(): void {
    this.customers.statuses().subscribe({ next: (s) => this.statuses.set(s ?? []), error: () => undefined });
    this.channelSources.list().subscribe({ next: (s) => this.sources.set(s ?? []), error: () => undefined });
    this.customers.campaignsDropdown().subscribe({ next: (c) => this.campaigns.set(c ?? []), error: () => undefined });
    this.customers.salesTeam().subscribe({
      next: (team) => this.salesTeam.set([...(team ?? [])].sort((a, b) => (a.fullName ?? '').localeCompare(b.fullName ?? '', 'ar'))),
      error: () => undefined,
    });
  }
}
