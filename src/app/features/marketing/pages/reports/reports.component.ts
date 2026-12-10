import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Observable, Subject, catchError, debounceTime, expand, firstValueFrom, map, reduce, switchMap, takeWhile } from 'rxjs';
import { LanguageService } from '../../../../core/services/language.service';
import { formatMonthLabel, localeFor } from '../../../../core/utils/cairo-time.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { formatCairoDate } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { formatPercent } from '../../../../shared/pipes/percent-label.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { KpiFormat as TileFormat, MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktPeriodPickerComponent } from '../../components/period-picker/period-picker.component';
import { MarketingAnalyticsService } from '../../data/analytics.gateway';
import { saveBlob } from '../../data/budget.gateway';
import { DateWindow, KpiFormat, MarketingReport, REPORT_KEYS, ReportKey, ReportRow } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { presetWindow } from '../../utils/marketing-ui.util';

/** How a report cell renders. `enum:<Name>` → `marketing.enums.<Name>.<value>`. */
type CellKind = 'text' | 'number' | 'money' | 'percent' | 'minutes' | 'datetime' | 'month' | 'platforms' | `enum:${string}`;

interface ReportColumn {
  key: string;
  kind: CellKind;
  /** Row → router link for the main cell. */
  link?: (row: ReportRow) => { path: unknown[]; query?: Record<string, unknown> } | null;
}

interface ReportMeta {
  key: ReportKey;
  icon: string;
  tone: 'brand' | 'success' | 'warning' | 'info' | 'danger' | 'muted';
}

const REPORTS: ReportMeta[] = [
  { key: 'campaign-performance', icon: 'fa-solid fa-chart-line', tone: 'brand' },
  { key: 'leads', icon: 'fa-solid fa-address-card', tone: 'info' },
  { key: 'lead-sources', icon: 'fa-solid fa-diagram-project', tone: 'info' },
  { key: 'sales-handoff', icon: 'fa-solid fa-handshake-angle', tone: 'success' },
  { key: 'budget', icon: 'fa-solid fa-wallet', tone: 'warning' },
  { key: 'team', icon: 'fa-solid fa-people-group', tone: 'brand' },
  { key: 'content', icon: 'fa-solid fa-photo-film', tone: 'muted' },
  { key: 'roi', icon: 'fa-solid fa-sack-dollar', tone: 'success' },
];

const campaignLink = (r: ReportRow) => (r['campaignId'] ? { path: ['/marketing/campaigns', r['campaignId']] } : null);
const customerLink = (r: ReportRow) => ({ path: ['/marketing/leads'], query: { id: r['customerId'] } });

/** §22.1 row shapes, in display order. */
const REPORT_COLUMNS: Record<ReportKey, ReportColumn[]> = {
  'campaign-performance': [
    { key: 'campaignName', kind: 'text', link: campaignLink },
    { key: 'status', kind: 'enum:CampaignStatus' },
    { key: 'channelSourceName', kind: 'text' },
    { key: 'spend', kind: 'money' },
    { key: 'leads', kind: 'number' },
    { key: 'buyers', kind: 'number' },
    { key: 'costPerLead', kind: 'money' },
    { key: 'costPerBuyer', kind: 'money' },
    { key: 'conversionRate', kind: 'percent' },
  ],
  leads: [
    { key: 'fullName', kind: 'text', link: customerLink },
    { key: 'phone', kind: 'text' },
    { key: 'source', kind: 'text' },
    { key: 'campaignName', kind: 'text' },
    { key: 'status', kind: 'enum:CustomerStatus' },
    { key: 'salesPersonName', kind: 'text' },
    { key: 'createdAt', kind: 'datetime' },
  ],
  'lead-sources': [
    { key: 'sourceName', kind: 'text' },
    { key: 'leads', kind: 'number' },
    { key: 'buyers', kind: 'number' },
    { key: 'conversionRate', kind: 'percent' },
    { key: 'spend', kind: 'money' },
    { key: 'costPerLead', kind: 'money' },
  ],
  'sales-handoff': [
    { key: 'fullName', kind: 'text', link: customerLink },
    { key: 'campaignName', kind: 'text' },
    { key: 'salesPersonName', kind: 'text' },
    { key: 'transferredAt', kind: 'datetime' },
    { key: 'firstContactMinutes', kind: 'minutes' },
    { key: 'status', kind: 'enum:CustomerStatus' },
    { key: 'notBuyingReasonCode', kind: 'enum:NotBuyingCode' },
  ],
  budget: [
    { key: 'month', kind: 'month' },
    { key: 'totalBudget', kind: 'money' },
    { key: 'approvedSpent', kind: 'money' },
    { key: 'remaining', kind: 'money' },
    { key: 'usagePercent', kind: 'percent' },
    { key: 'level', kind: 'enum:BudgetLevel' },
  ],
  team: [
    { key: 'fullName', kind: 'text' },
    { key: 'title', kind: 'enum:MarketingTitle' },
    { key: 'tasksTotal', kind: 'number' },
    { key: 'tasksCompleted', kind: 'number' },
    { key: 'completionRate', kind: 'percent' },
    { key: 'overdue', kind: 'number' },
    { key: 'onTimeRate', kind: 'percent' },
    { key: 'postsPublished', kind: 'number' },
    { key: 'avgRating', kind: 'number' },
  ],
  content: [
    { key: 'title', kind: 'text', link: (r) => ({ path: ['/marketing/content'], query: { id: r['contentId'] } }) },
    { key: 'platforms', kind: 'platforms' },
    { key: 'contentType', kind: 'enum:ContentType' },
    { key: 'status', kind: 'enum:ContentStatus' },
    { key: 'scheduledAt', kind: 'datetime' },
    { key: 'publishedAt', kind: 'datetime' },
    { key: 'ownerName', kind: 'text' },
  ],
  roi: [
    { key: 'month', kind: 'month' },
    { key: 'spend', kind: 'money' },
    { key: 'leads', kind: 'number' },
    { key: 'buyers', kind: 'number' },
    { key: 'costPerLead', kind: 'money' },
    { key: 'costPerBuyer', kind: 'money' },
    { key: 'revenue', kind: 'money' },
    { key: 'roiPercent', kind: 'percent' },
  ],
};

const TILE_FORMAT: Record<KpiFormat, TileFormat> = { Number: 'number', Currency: 'money', Percent: 'percent', Minutes: 'minutes' };
const NUMERIC: CellKind[] = ['number', 'money', 'percent', 'minutes'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const PRINT_PAGE = 100;

/**
 * `/marketing/reports` — §22: the report hub (one card per report) and
 * `/marketing/reports/:key` — one report for a period: KPIs, paged rows,
 * Excel export (server) and a print / PDF view (all rows, client side).
 */
@Component({
  selector: 'app-mkt-reports',
  standalone: true,
  imports: [
    RouterLink,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    PaginationComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    TranslatePipe,
    MktKpiComponent,
    MktPeriodPickerComponent,
  ],
  providers: [MoneyPipe],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingReportsComponent implements OnInit {
  private readonly analytics = inject(MarketingAnalyticsService);
  private readonly access = inject(MarketingAccessStore);
  private readonly feedback = inject(MarketingFeedback);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly money = inject(MoneyPipe);

  readonly reports = REPORTS;
  readonly tileFormat = TILE_FORMAT;
  readonly canExport = computed(() => this.access.can('reports.export'));

  readonly key = signal<ReportKey | null>(null);
  readonly window = signal<DateWindow>(presetWindow('last30'));
  readonly pageIndex = signal(1);
  readonly pageSize = signal(20);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly report = signal<MarketingReport | null>(null);
  readonly exporting = signal(false);

  /** Rows of the print view (every page) — set only while printing. */
  readonly printRows = signal<ReportRow[] | null>(null);
  readonly preparingPrint = signal(false);

  readonly meta = computed(() => REPORTS.find((r) => r.key === this.key()) ?? null);
  readonly columns = computed(() => (this.key() ? REPORT_COLUMNS[this.key()!] : []));
  readonly rows = computed(() => this.printRows() ?? this.report()?.rows.data ?? []);

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const from = qp.get('from');
    const to = qp.get('to');
    if (from && to && DAY_RE.test(from) && DAY_RE.test(to) && from <= to) this.window.set({ from, to });

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() => {
          const key = this.key();
          if (!key) return EMPTY;
          return this.analytics.gateway.report(key, { ...this.window(), pageIndex: this.pageIndex(), pageSize: this.pageSize() }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((r) => {
        this.error.set(null);
        this.report.set(r);
        this.loading.set(false);
      });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const raw = params.get('key');
      if (raw && !(REPORT_KEYS as readonly string[]).includes(raw)) {
        this.router.navigate(['/marketing/reports'], { replaceUrl: true });
        return;
      }
      this.key.set(raw as ReportKey | null);
      this.report.set(null);
      this.pageIndex.set(1);
      if (raw) this.reload();
    });
  }

  reload(): void {
    if (!this.key()) return;
    this.loading.set(true);
    this.reload$.next();
  }

  setWindow(w: DateWindow): void {
    this.window.set(w);
    this.pageIndex.set(1);
    this.router.navigate([], { relativeTo: this.route, queryParams: { from: w.from, to: w.to }, queryParamsHandling: 'merge', replaceUrl: true });
    this.reload();
  }

  onPage(page: number): void {
    this.pageIndex.set(page);
    this.reload();
  }

  onPageSize(size: number): void {
    this.pageSize.set(size);
    this.pageIndex.set(1);
    this.reload();
  }

  export(): void {
    const key = this.key();
    if (!key || this.exporting()) return;
    this.exporting.set(true);
    this.analytics.gateway.exportReport(key, this.window()).subscribe({
      next: ({ blob, fileName }) => {
        this.exporting.set(false);
        saveBlob(blob, fileName);
      },
      error: (err) => {
        this.exporting.set(false);
        this.feedback.error(err);
      },
    });
  }

  /** Loads every row, prints the sheet, then goes back to the paged view. */
  async print(): Promise<void> {
    const key = this.key();
    const r = this.report();
    if (!key || !r || this.preparingPrint()) return;
    this.preparingPrint.set(true);
    try {
      const all = r.rows.count <= r.rows.data.length ? r.rows.data : await firstValueFrom(this.allRows(key));
      this.printRows.set(all);
      // Let the full table render before the print dialog snapshots the page.
      await new Promise((resolve) => setTimeout(resolve, 60));
      window.print();
    } catch (err) {
      this.feedback.error(err);
    } finally {
      this.printRows.set(null);
      this.preparingPrint.set(false);
    }
  }

  // ── cells ──

  isNumeric(c: ReportColumn): boolean {
    return NUMERIC.includes(c.kind);
  }

  linkOf(c: ReportColumn, row: ReportRow): { path: unknown[]; query?: Record<string, unknown> } | null {
    return c.link ? c.link(row) : null;
  }

  cell(c: ReportColumn, row: ReportRow): string {
    const v = c.kind === 'month' ? row['year'] : row[c.key];
    if (v === null || v === undefined || v === '') return '—';
    const lang = this.language.lang();
    const locale = localeFor(lang);
    switch (c.kind) {
      case 'number':
        return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Number(v));
      case 'money':
        return this.money.transform(Number(v));
      case 'percent':
        return formatPercent(Number(v), locale);
      case 'minutes':
        return this.minutes(Number(v));
      case 'datetime':
        return formatCairoDate(String(v), lang, 'datetime');
      case 'month':
        return formatMonthLabel(`${row['year']}-${String(row['month']).padStart(2, '0')}`, locale);
      case 'platforms':
        return (Array.isArray(v) ? v : [v]).map((p) => this.feedback.t(`marketing.enums.SocialPlatform.${p}`)).join('، ');
      case 'text':
        return String(v);
      default:
        return this.feedback.t(`marketing.enums.${c.kind.slice(5)}.${v}`);
    }
  }

  private minutes(m: number): string {
    if (m < 60) return this.feedback.t('marketing.reports.minutes', { n: Math.round(m) });
    const h = m / 60;
    if (h < 48) return this.feedback.t('marketing.reports.hours', { n: Math.round(h * 10) / 10 });
    return this.feedback.t('marketing.reports.days', { n: Math.round(h / 24) });
  }

  private allRows(key: ReportKey): Observable<ReportRow[]> {
    const fetch = (pageIndex: number) => this.analytics.gateway.report(key, { ...this.window(), pageIndex, pageSize: PRINT_PAGE }).pipe(map((r) => r.rows));
    return fetch(1).pipe(
      expand((p) => (p.pageIndex * p.pageSize < p.count && p.data.length ? fetch(p.pageIndex + 1) : EMPTY)),
      takeWhile((p) => p.data.length > 0, true),
      reduce((acc, p) => acc.concat(p.data), [] as ReportRow[]),
    );
  }
}
