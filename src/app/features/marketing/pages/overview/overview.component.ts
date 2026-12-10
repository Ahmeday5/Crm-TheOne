import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { ApexOptions } from 'apexcharts';
import { NgApexchartsModule } from 'ng-apexcharts';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { LanguageService } from '../../../../core/services/language.service';
import { ThemeService } from '../../../../core/services/theme.service';
import { localeFor } from '../../../../core/utils/cairo-time.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktBudgetMeterComponent } from '../../components/budget-meter/budget-meter.component';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktPeriodPickerComponent } from '../../components/period-picker/period-picker.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MarketingAnalyticsService } from '../../data/analytics.gateway';
import { DateWindow, MarketingOverview } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { presetWindow } from '../../utils/marketing-ui.util';

interface AttentionItem {
  key: string;
  icon: string;
  tone: 'danger' | 'warning' | 'info' | 'brand';
  count: number;
  link: string;
  query: Record<string, string>;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `/marketing/overview` — §6: the hub's front page. Period KPIs against the
 * previous period of the same length, 30-day lead trend, what needs attention
 * today, lead sources, top campaigns and the latest leads.
 */
@Component({
  selector: 'app-mkt-overview',
  standalone: true,
  imports: [
    RouterLink,
    NgApexchartsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    MoneyPipe,
    PercentLabelPipe,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
    MktPeriodPickerComponent,
    MktStatusChipComponent,
    MktBudgetMeterComponent,
  ],
  templateUrl: './overview.component.html',
  styleUrl: './overview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOverviewComponent implements OnInit {
  private readonly analytics = inject(MarketingAnalyticsService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly language = inject(LanguageService);
  private readonly theme = inject(ThemeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly window = signal<DateWindow>(presetWindow('last30'));
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly data = signal<MarketingOverview | null>(null);

  readonly canCampaigns = computed(() => this.access.can('campaigns.view'));
  readonly canBudget = computed(() => this.access.can('budget.view'));

  readonly attention = computed<AttentionItem[]>(() => {
    const a = this.data()?.attention;
    if (!a) return [];
    const items: AttentionItem[] = [
      { key: 'overdueTasks', icon: 'fa-solid fa-triangle-exclamation', tone: 'danger', count: a.overdueTasks, link: '/marketing/tasks', query: { overdue: 'true' } },
      { key: 'tasksDueToday', icon: 'fa-solid fa-calendar-day', tone: 'warning', count: a.tasksDueToday, link: '/marketing/tasks', query: {} },
      { key: 'overduePosts', icon: 'fa-solid fa-clock-rotate-left', tone: 'danger', count: a.overduePosts, link: '/marketing/content', query: { overdue: 'true' } },
      { key: 'postsAwaitingApproval', icon: 'fa-solid fa-user-check', tone: 'info', count: a.postsAwaitingApproval, link: '/marketing/content', query: { status: 'InReview' } },
    ];
    if (this.access.can('requests.manage')) {
      items.push({ key: 'newRequests', icon: 'fa-solid fa-inbox', tone: 'brand', count: a.newRequests, link: '/marketing/requests', query: { status: 'New' } });
    }
    if (a.pendingExpenses) {
      items.push({ key: 'pendingExpenses', icon: 'fa-solid fa-receipt', tone: 'warning', count: a.pendingExpenses.count, link: '/marketing/budget', query: { status: 'Pending' } });
    }
    return items;
  });

  readonly allClear = computed(() => this.attention().every((x) => x.count === 0));
  readonly sourcesMax = computed(() => Math.max(1, ...(this.data()?.sources.map((s) => s.leads) ?? [1])));
  readonly trendTotal = computed(() => this.data()?.dailyLeads.reduce((a, d) => a + d.count, 0) ?? 0);

  readonly chart = computed<ApexOptions | null>(() => {
    const d = this.data();
    if (!d?.dailyLeads.length) return null;
    const dark = this.theme.mode() === 'dark';
    const text = dark ? '#94a3b8' : '#64748b';
    const grid = dark ? '#232c42' : '#e5e7eb';
    const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand-500').trim() || '#0066cc';
    const locale = localeFor(this.language.lang());
    const dayFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return {
      series: [{ name: this.feedback.t('marketing.overview.leads'), data: d.dailyLeads.map((p) => ({ x: Date.parse(`${p.date}T00:00:00Z`), y: p.count })) }],
      chart: { type: 'bar', height: 240, toolbar: { show: false }, zoom: { enabled: false }, fontFamily: 'inherit', background: 'transparent', animations: { enabled: true, speed: 600 } },
      colors: [brand],
      plotOptions: { bar: { columnWidth: '62%', borderRadius: 3 } },
      dataLabels: { enabled: false },
      grid: { borderColor: grid, strokeDashArray: 4 },
      xaxis: {
        type: 'datetime',
        labels: { style: { colors: text }, formatter: (v: string) => dayFmt.format(new Date(Number(v))) },
        axisBorder: { show: false },
        axisTicks: { show: false },
        tooltip: { enabled: false },
      },
      yaxis: { tickAmount: 4, opposite: this.language.lang() === 'ar', labels: { style: { colors: text }, formatter: (v: number) => String(Math.round(v)) } },
      tooltip: { theme: dark ? 'dark' : 'light', x: { formatter: (v: number) => dayFmt.format(new Date(v)) } },
    };
  });

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const from = qp.get('from');
    const to = qp.get('to');
    if (from && to && DAY_RE.test(from) && DAY_RE.test(to) && from <= to) this.window.set({ from, to });

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() =>
          this.analytics.gateway.overview(this.window()).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((d) => {
        this.error.set(null);
        this.data.set(d);
        this.loading.set(false);
      });

    this.events
      .on('tasks', 'content', 'requests', 'expenses', 'budget', 'ads')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.reload$.next());
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setWindow(w: DateWindow): void {
    this.window.set(w);
    this.router.navigate([], { relativeTo: this.route, queryParams: { from: w.from, to: w.to }, queryParamsHandling: 'merge', replaceUrl: true });
    this.reload();
  }

  /** Lead links carry the period so the leads page opens on the same slice. */
  leadsQuery(extra: Record<string, string | number> = {}): Record<string, string | number> {
    return { from: this.window().from, to: this.window().to, ...extra };
  }
}
