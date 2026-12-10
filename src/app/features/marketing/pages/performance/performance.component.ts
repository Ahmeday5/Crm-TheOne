import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, of, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { ChannelSource } from '../../../../shared/models';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { ChannelSourcesService } from '../../../marketing-campaigns/services/channel-sources.service';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktPeriodPickerComponent } from '../../components/period-picker/period-picker.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MarketingCampaignsService } from '../../data/campaigns.gateway';
import { saveBlob } from '../../data/budget.gateway';
import { CampaignFunnel, CampaignPerformanceReport, CampaignStatusName, DateWindow, PerformanceAlert, PerformanceRow } from '../../models';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { presetWindow } from '../../utils/marketing-ui.util';

type SortKey = 'spend' | 'leads' | 'buyers' | 'conversionRate' | 'costPerLead' | 'costPerBuyer';

const STATUSES: CampaignStatusName[] = ['Active', 'NotActive', 'Completed', 'Cancelled'];

/**
 * `/marketing/performance` — §8: spend → leads → buyers per campaign for a
 * period, cost per lead / buyer, alerts, sales first-contact speed, and a
 * per-campaign funnel. Export is client-side (the data is small).
 */
@Component({
  selector: 'app-mkt-performance',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    SlidePanelComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    MoneyPipe,
    PercentLabelPipe,
    TranslatePipe,
    MktKpiComponent,
    MktPeriodPickerComponent,
    MktStatusChipComponent,
  ],
  templateUrl: './performance.component.html',
  styleUrl: './performance.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignPerformanceComponent implements OnInit {
  private readonly hub = inject(MarketingCampaignsService);
  private readonly sourcesApi = inject(ChannelSourcesService);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly statuses = STATUSES;

  readonly window = signal<DateWindow>(presetWindow('last30'));
  readonly search = signal('');
  readonly sourceId = signal<number | null>(null);
  readonly status = signal<CampaignStatusName | ''>('');
  readonly alertsOnly = signal(false);
  readonly sortKey = signal<SortKey>('spend');
  readonly sortDesc = signal(true);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly report = signal<CampaignPerformanceReport | null>(null);
  readonly sources = signal<ChannelSource[]>([]);

  readonly funnelRow = signal<PerformanceRow | null>(null);
  readonly funnel = signal<CampaignFunnel | null>(null);
  readonly funnelLoading = signal(false);

  readonly rows = computed(() => {
    const list = (this.report()?.rows ?? []).filter((r) => !this.alertsOnly() || r.alerts.length);
    const key = this.sortKey();
    const dir = this.sortDesc() ? -1 : 1;
    // nulls (no leads / buyers yet) always last
    return [...list].sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * dir;
    });
  });

  readonly alertCounts = computed(() => {
    const all = (this.report()?.rows ?? []).flatMap((r) => r.alerts);
    return { critical: all.filter((a) => a.severity === 'Critical').length, warning: all.filter((a) => a.severity === 'Warning').length };
  });

  readonly bucketsMax = computed(() => Math.max(1, ...(this.report()?.firstContact.buckets.map((b) => b.count) ?? [1])));
  readonly funnelMax = computed(() => Math.max(1, ...(this.funnel()?.stages.map((s) => s.count) ?? [1])));
  readonly hasFilters = computed(() => !!(this.search() || this.sourceId() || this.status() || this.alertsOnly()));

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const from = qp.get('from');
    const to = qp.get('to');
    if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to) this.window.set({ from, to });
    if (qp.get('alerts') === 'true') this.alertsOnly.set(true);

    this.reload$
      .pipe(
        debounceTime(200),
        switchMap(() =>
          this.hub.gateway
            .performance({ ...this.window(), search: this.search().trim() || null, channelSourceId: this.sourceId(), status: this.status() || null })
            .pipe(
              catchError((err) => {
                this.loading.set(false);
                this.error.set(this.feedback.message(err));
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((r) => {
        this.error.set(null);
        this.report.set(r);
        this.loading.set(false);
      });

    this.events.on('budget', 'ads', 'expenses').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.sourcesApi
      .list()
      .pipe(
        catchError(() => of([] as ChannelSource[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((s) => this.sources.set(s));
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setWindow(w: DateWindow): void {
    this.window.set(w);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { from: w.from, to: w.to }, queryParamsHandling: 'merge', replaceUrl: true });
    this.reload();
  }

  clearFilters(): void {
    this.search.set('');
    this.sourceId.set(null);
    this.status.set('');
    this.alertsOnly.set(false);
    this.reload();
  }

  sortBy(key: SortKey): void {
    if (this.sortKey() === key) this.sortDesc.update((d) => !d);
    else {
      this.sortKey.set(key);
      // cheaper is better for costs
      this.sortDesc.set(!key.startsWith('cost'));
    }
  }

  sortIcon(key: SortKey): string {
    if (this.sortKey() !== key) return 'fa-solid fa-sort mkt-muted';
    return this.sortDesc() ? 'fa-solid fa-sort-down' : 'fa-solid fa-sort-up';
  }

  alertText(a: PerformanceAlert): string {
    return this.feedback.t(`marketing.performance.alerts.${a.code}`, { value: a.value ?? '', threshold: a.threshold ?? '' });
  }

  openFunnel(r: PerformanceRow): void {
    this.funnelRow.set(r);
    this.funnel.set(null);
    this.funnelLoading.set(true);
    this.hub.gateway
      .funnel(r.campaignId, this.window())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (f) => {
          this.funnel.set(f);
          this.funnelLoading.set(false);
        },
        error: (err) => {
          this.funnelLoading.set(false);
          this.feedback.error(err);
        },
      });
  }

  /** CSV of the visible rows (Excel opens it). */
  export(): void {
    const r = this.report();
    if (!r) return;
    const t = (k: string) => this.feedback.t(k);
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      t('marketing.campaigns.campaign'),
      t('marketing.campaigns.source'),
      t('marketing.common.status'),
      t('marketing.common.budget'),
      t('marketing.performance.spend'),
      t('marketing.campaigns.leads'),
      t('marketing.performance.transferred'),
      t('marketing.campaigns.buyers'),
      t('marketing.campaigns.conversion'),
      t('marketing.campaigns.costPerLead'),
      t('marketing.campaigns.costPerBuyer'),
    ];
    const lines = this.rows().map((x) =>
      [x.campaignName, x.channelSourceName, t(`marketing.enums.CampaignStatus.${x.status}`), x.budget, x.spend, x.leads, x.transferredToSales, x.buyers, x.conversionRate, x.costPerLead, x.costPerBuyer]
        .map(esc)
        .join(','),
    );
    saveBlob(new Blob(['﻿' + [header.map(esc).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `campaign-performance-${r.from}_${r.to}.csv`);
  }
}
