import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { NgApexchartsModule } from 'ng-apexcharts';
import { forkJoin } from 'rxjs';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { LanguageService } from '../../../../core/services/language.service';
import { AuthService } from '../../../../core/services/auth.service';
import { CountUpDirective } from '../../../../shared/directives/count-up.directive';
import { CustomersService } from '../../../leads/services/customers.service';
import { ContractsService } from '../../../salesPhases/services/contracts.service';
import { ProjectsService } from '../../../ProjectsTasks/services/projects.service';
import { SupportTicketsService } from '../../../appSupport/services/support-tickets.service';
import { MarketingService } from '../../services/marketing.service';
import { AdminDashboardService } from '../../services/admin-dashboard.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import {
  AdminDashboardData,
  ContractListItem,
  CustomerListItem,
  ProjectListItem,
  SourcePerformanceItem,
  SupportTicket,
  SUPPORT_TICKET_PRIORITY_MAP,
  SUPPORT_TICKET_STATUS_MAP,
} from '../../../../shared/models';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';

/** Ordered month keys — backend `month` (1–12) indexes into this for i18n. */
const MONTH_KEYS = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
] as const;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    RefreshButtonComponent,
    CommonModule,
    NgApexchartsModule,
    TranslatePipe,
    MoneyPipe,
    PageHeaderComponent,
    LoadErrorComponent,
    EmptyStateComponent,
    ResponsiveTableDirective,
    ClampTextDirective,
    CairoDatePipe,
    CountUpDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent {
  private readonly lang = inject(LanguageService);
  private readonly adminDashboard = inject(AdminDashboardService);
  private readonly marketing = inject(MarketingService);
  private readonly customers = inject(CustomersService);
  private readonly contracts = inject(ContractsService);
  private readonly tickets = inject(SupportTicketsService);
  private readonly projects = inject(ProjectsService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  // ─────────── hero ───────────
  readonly today = new Date().toISOString();
  readonly firstName = computed(() => (this.auth.currentUser()?.fullName ?? '').trim().split(/\s+/)[0] ?? '');
  /** Greeting by Cairo-local hour; a variant without the name when we don't know it. */
  readonly greetingKey = computed(() => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Cairo' }).format(new Date()));
    const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    return `dashboard.admin.hero.${part}${this.firstName() ? '' : 'Plain'}`;
  });

  /** The four headline tiles, in reading order. */
  readonly kpis = computed(() => {
    const d = this.data();
    return [
      { key: 'dashboard.admin.buyers', icon: 'fa-solid fa-handshake', tone: 'brand', value: d?.buyers?.count ?? 0, change: d?.buyers?.changePercent ?? 0 },
      { key: 'dashboard.admin.nonBuyers', icon: 'fa-solid fa-users', tone: 'info', value: d?.nonBuyers?.count ?? 0, change: d?.nonBuyers?.changePercent ?? 0 },
      { key: 'dashboard.kpi.activeProjects', icon: 'fa-solid fa-briefcase', tone: 'warning', value: d?.activeProjects?.count ?? 0, change: d?.activeProjects?.changePercent ?? 0 },
      { key: 'dashboard.kpi.pendingTasks', icon: 'fa-solid fa-list-check', tone: 'success', value: d?.pendingTasks?.count ?? 0, change: d?.pendingTasks?.changePercent ?? 0 },
    ];
  });

  // ─────────── state ───────────
  readonly data = signal<AdminDashboardData | null>(null);
  readonly sourcePerformance = signal<SourcePerformanceItem[]>([]);
  readonly recentLeads = signal<CustomerListItem[]>([]);
  readonly recentDeals = signal<ContractListItem[]>([]);
  readonly recentTickets = signal<SupportTicket[]>([]);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  /** Loaded on its own so a failure here never blanks the whole dashboard. */
  readonly activeProjects = signal<ProjectListItem[]>([]);
  readonly activeProjectsLoading = signal(true);
  readonly activeProjectsError = signal<string | null>(null);

  // ─────────── charts (rebuilt when language or data changes) ───────────

  /** Revenue overview — monthly revenue line/area. */
  readonly revenueChart = computed(() => {
    const points = this.data()?.monthlyRevenue ?? [];
    return {
      series: [
        {
          name: this.t('dashboard.admin.revenueSeries'),
          data: points.map((p) => p.revenue),
        },
      ],
      chart: {
        type: 'area' as const,
        height: 300,
        toolbar: { show: false },
        fontFamily: 'inherit',
        zoom: { enabled: false },
        animations: { enabled: true, speed: 700 },
      },
      xaxis: { categories: points.map((p) => this.monthLabel(p.month, p.monthName)) },
      yaxis: {
        labels: { formatter: (v: number) => this.formatCurrency(Math.round(v)) },
        title: { text: this.revenueAxisTitle() },
      },
      stroke: { curve: 'smooth' as const, width: 3 },
      colors: ['#0066cc'],
      // Solid tint — the design system has no gradients.
      fill: { type: 'solid', opacity: 0.12 },
      markers: { size: 4, strokeWidth: 2, strokeColors: '#fff', hover: { size: 6 } },
      dataLabels: { enabled: false },
      grid: { borderColor: 'var(--border)', strokeDashArray: 4 },
      tooltip: { y: { formatter: (v: number) => this.formatCurrency(v) } },
    };
  });

  /** Sales conversion rate — monthly buyers as columns. */
  readonly conversionChart = computed(() => {
    const points = this.data()?.monthlyBuyers ?? [];
    return {
      series: [
        {
          name: this.t('dashboard.admin.buyersSeries'),
          data: points.map((p) => p.count),
        },
      ],
      chart: {
        type: 'bar' as const,
        height: 300,
        toolbar: { show: false },
        fontFamily: 'inherit',
      },
      xaxis: { categories: points.map((p) => this.monthLabel(p.month, p.monthName)) },
      yaxis: { labels: { formatter: (v: number) => `${Math.round(v)}` } },
      plotOptions: { bar: { columnWidth: '55%', borderRadius: 6, borderRadiusApplication: 'end' as const } },
      colors: ['#0066cc'],
      dataLabels: { enabled: false },
      grid: { borderColor: 'var(--border)', strokeDashArray: 4 },
      tooltip: { y: { formatter: (v: number) => `${v}` } },
    };
  });

  /** Leads sources — customers per platform as a donut. */
  readonly leadsSourcesChart = computed(() => {
    const items = this.sourcePerformance();
    return {
      series: items.map((i) => i.customersCount),
      chart: {
        type: 'donut' as const,
        height: 300,
        fontFamily: 'inherit',
      },
      labels: items.map((i) => i.sourceName),
      colors: ['#0066cc', '#2d6fc4', '#5e94d6', '#10b981', '#f59e0b', '#9bbfe8', '#8b5cf6'],
      legend: { position: 'bottom' as const },
      dataLabels: { enabled: true, formatter: (val: number) => `${Math.round(val)}%` },
      plotOptions: {
        pie: {
          donut: {
            size: '62%',
            labels: {
              show: true,
              total: {
                show: true,
                label: this.t('dashboard.marketing.customers'),
                formatter: () =>
                  `${items.reduce((sum, i) => sum + (i.customersCount ?? 0), 0)}`,
              },
            },
          },
        },
      },
      stroke: { width: 2, colors: ['var(--surface, #fff)'] },
      responsive: [
        {
          breakpoint: 480,
          options: { chart: { height: 280 }, legend: { position: 'bottom' as const } },
        },
      ],
    };
  });

  private readonly revenueAxisTitle = computed(() => {
    const d = TRANSLATIONS[this.lang.lang()];
    return `${resolveKey(d, 'dashboard.revenue')} ( ${resolveKey(d, 'dashboard.currency')} )`;
  });

  // ─────────── load ───────────

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loadActiveProjects();
    this.loading.set(true);
    this.loadError.set(null);

    forkJoin({
      admin: this.adminDashboard.dashboard(),
      sources: this.marketing.sourcePerformance(),
      leads: this.customers.list({ PageIndex: 1, PageSize: 5 }),
      deals: this.contracts.list({ pageIndex: 1, pageSize: 5 }),
      tickets: this.tickets.list({ PageIndex: 1, PageSize: 5 }),
    }).subscribe({
      next: (res) => {
        this.data.set(res.admin);
        this.sourcePerformance.set(res.sources ?? []);
        this.recentLeads.set(res.leads.data ?? []);
        this.recentDeals.set(res.deals.data ?? []);
        this.recentTickets.set(res.tickets.data ?? []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.t('dashboard.admin.loadFailed'));
      },
    });
  }

  /** GET /ManagerProjects/GetActiveProjects — "in progress" only, newest first (server-ordered). */
  loadActiveProjects(): void {
    this.activeProjectsLoading.set(true);
    this.activeProjectsError.set(null);
    this.projects.activeList({ PageIndex: 1, PageSize: 5 }).subscribe({
      next: (page) => {
        this.activeProjects.set(page?.data ?? []);
        this.activeProjectsLoading.set(false);
      },
      error: () => {
        this.activeProjectsLoading.set(false);
        this.activeProjectsError.set(this.t('dashboard.admin.activeProjectsFailed'));
      },
    });
  }

  /** Overall completion, clamped 0–100 (falls back to the legacy `progress`). */
  projectProgress(p: ProjectListItem): number {
    const raw = Number(p.overallProgressPercentage ?? p.progress ?? 0);
    return Number.isFinite(raw) ? Math.min(100, Math.max(0, Math.round(raw))) : 0;
  }

  progressTone(pct: number): 'success' | 'brand' | 'warning' {
    if (pct >= 75) return 'success';
    if (pct >= 40) return 'brand';
    return 'warning';
  }

  initials(name: string | null | undefined): string {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '؟';
  }

  // ─────────── ticket badges ───────────

  ticketStatusLabel(status: number): string {
    const meta = SUPPORT_TICKET_STATUS_MAP[status];
    return meta ? this.t(meta.i18nKey) : '—';
  }

  ticketStatusBadge(status: number): string {
    switch (status) {
      case 0: return 'bg-primary-subtle text-primary'; // Open
      case 1: return 'bg-info-subtle text-info'; // InProgress
      case 2: return 'bg-warning-subtle text-warning'; // WaitingCustomer
      case 3: return 'bg-success-subtle text-success'; // Resolved
      case 4: return 'bg-secondary-subtle text-secondary'; // Closed
      default: return 'bg-secondary-subtle text-secondary';
    }
  }

  ticketPriorityLabel(priority: number): string {
    const meta = SUPPORT_TICKET_PRIORITY_MAP[priority];
    return meta ? this.t(meta.i18nKey) : '—';
  }

  ticketPriorityBadge(priority: number): string {
    switch (priority) {
      case 1: return 'bg-danger-subtle text-danger'; // High
      case 2: return 'bg-warning-subtle text-warning'; // Medium
      case 3: return 'bg-success-subtle text-success'; // Low
      default: return 'bg-secondary-subtle text-secondary';
    }
  }

  // ─────────── KPI change indicator ───────────

  changeValue(pct: number | null | undefined): number {
    return Math.abs(pct ?? 0);
  }

  // ─────────── helpers ───────────

  formatCurrency(value: number | null | undefined): string {
    if (value == null) return '0';
    return new Intl.NumberFormat(
      this.lang.lang() === 'ar' ? 'ar-EG' : 'en-US',
    ).format(value);
  }

  formatDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString(
        this.lang.lang() === 'ar' ? 'ar-EG' : 'en-US',
        { day: '2-digit', month: 'short', year: 'numeric' },
      );
    } catch {
      return iso;
    }
  }

  /** Localized month name from the backend month number, falling back to the served name. */
  private monthLabel(month: number, fallback: string): string {
    const key = MONTH_KEYS[month - 1];
    if (!key) return fallback;
    const label = this.t(`dashboard.months.${key}`);
    return label.startsWith('dashboard.') ? fallback : label;
  }

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.lang.lang()], key);
  }

  // ─────────── navigation ───────────

  goToLeads(): void {
    this.router.navigate(['/marketing/leads']);
  }

  goToDeals(): void {
    this.router.navigate(['/contracts']);
  }

  goToTickets(): void {
    this.router.navigate(['/SupportTickets']);
  }

  goToProjects(): void {
    this.router.navigate(['/ProjectManage'], { queryParams: { tab: 'active' } });
  }
}
