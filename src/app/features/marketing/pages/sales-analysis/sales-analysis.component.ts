import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CampaignDropdownItem, ChannelSource } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CustomersService } from '../../../leads/services/customers.service';
import { ChannelSourcesService } from '../../../marketing-campaigns/services/channel-sources.service';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktPeriodPickerComponent } from '../../components/period-picker/period-picker.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MarketingAnalyticsService } from '../../data/analytics.gateway';
import { DateWindow, NOT_BUYING_CODES, NotBuyingCode, SalesAnalysis, SalesAnalysisCustomer, SalesAnalysisQuery, SalesOutcome } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { presetWindow } from '../../utils/marketing-ui.util';

const OUTCOMES: SalesOutcome[] = ['Closed', 'Buyer', 'NotBuyer'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `/marketing/sales-analysis` — §23: what happened to the leads marketing
 * handed to sales in a period: bought / didn't (and why) / still open, by
 * source, plus the closed customers behind each number.
 */
@Component({
  selector: 'app-mkt-sales-analysis',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    PaginationComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    PercentLabelPipe,
    TranslatePipe,
    MktKpiComponent,
    MktPeriodPickerComponent,
    MktStatusChipComponent,
  ],
  templateUrl: './sales-analysis.component.html',
  styleUrl: './sales-analysis.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SalesAnalysisComponent implements OnInit {
  private readonly analytics = inject(MarketingAnalyticsService);
  private readonly customersApi = inject(CustomersService);
  private readonly sourcesApi = inject(ChannelSourcesService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly outcomes = OUTCOMES;
  readonly reasonCodes = NOT_BUYING_CODES;

  // filters (shared by the summary and the list)
  readonly window = signal<DateWindow>(presetWindow('last90'));
  readonly sourceId = signal<number | null>(null);
  readonly campaignId = signal<number | null>(null);
  // list-only filters
  readonly outcome = signal<SalesOutcome>('Closed');
  readonly reason = signal<NotBuyingCode | null>(null);
  readonly search = signal('');
  readonly pageIndex = signal(1);
  readonly pageSize = signal(20);

  readonly sources = signal<ChannelSource[]>([]);
  readonly campaigns = signal<CampaignDropdownItem[]>([]);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly summary = signal<SalesAnalysis | null>(null);

  readonly listLoading = signal(true);
  readonly listError = signal<string | null>(null);
  readonly customers = signal<SalesAnalysisCustomer[]>([]);
  readonly count = signal(0);

  readonly reasonsMax = computed(() => Math.max(1, ...(this.summary()?.notBuyingReasons.map((r) => r.count) ?? [1])));
  readonly reasonsTotal = computed(() => this.summary()?.notBuyingReasons.reduce((a, r) => a + r.count, 0) ?? 0);
  readonly hasFilters = computed(() => !!(this.sourceId() || this.campaignId()));
  readonly hasListFilters = computed(() => !!(this.search() || this.reason() || this.outcome() !== 'Closed'));

  private readonly summary$ = new Subject<void>();
  private readonly list$ = new Subject<void>();

  ngOnInit(): void {
    this.readQuery();
    this.sourcesApi.list().subscribe({ next: (s) => this.sources.set(s ?? []), error: () => undefined });
    this.customersApi.campaignsDropdown().subscribe({ next: (c) => this.campaigns.set(c ?? []), error: () => undefined });

    this.summary$
      .pipe(
        debounceTime(150),
        switchMap(() =>
          this.analytics.gateway.salesAnalysis(this.baseQuery()).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((s) => {
        this.error.set(null);
        this.summary.set(s);
        this.loading.set(false);
      });

    this.list$
      .pipe(
        debounceTime(200),
        switchMap(() =>
          this.analytics.gateway
            .salesAnalysisCustomers({
              ...this.baseQuery(),
              outcome: this.outcome(),
              notBuyingReasonCode: this.reason(),
              search: this.search().trim() || null,
              pageIndex: this.pageIndex(),
              pageSize: this.pageSize(),
            })
            .pipe(
              catchError((err) => {
                this.listLoading.set(false);
                this.listError.set(this.feedback.message(err));
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((p) => {
        this.listError.set(null);
        this.customers.set(p.data);
        this.count.set(p.count);
        this.listLoading.set(false);
      });

    this.reloadAll();
  }

  reloadAll(): void {
    this.loading.set(true);
    this.summary$.next();
    this.reloadList();
  }

  reloadList(): void {
    this.listLoading.set(true);
    this.list$.next();
  }

  // ── filters ──

  setWindow(w: DateWindow): void {
    this.window.set(w);
    this.refilterAll();
  }

  setSource(id: number | null): void {
    this.sourceId.set(id);
    this.refilterAll();
  }

  setCampaign(id: number | null): void {
    this.campaignId.set(id);
    this.refilterAll();
  }

  clearFilters(): void {
    this.sourceId.set(null);
    this.campaignId.set(null);
    this.refilterAll();
  }

  setOutcome(o: SalesOutcome): void {
    this.outcome.set(o);
    if (o === 'Buyer') this.reason.set(null);
    this.refilterList();
  }

  /** Clicking a reason narrows the list to that reason's not-buyers (click again to clear). */
  pickReason(code: NotBuyingCode): void {
    if (this.reason() === code) {
      this.reason.set(null);
    } else {
      this.reason.set(code);
      this.outcome.set('NotBuyer');
    }
    this.refilterList();
    document.getElementById('sa-customers')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  setReason(code: NotBuyingCode | null): void {
    this.reason.set(code);
    if (code) this.outcome.set('NotBuyer');
    this.refilterList();
  }

  setSearch(term: string): void {
    this.search.set(term);
    this.refilterList();
  }

  clearListFilters(): void {
    this.search.set('');
    this.reason.set(null);
    this.outcome.set('Closed');
    this.refilterList();
  }

  onPage(page: number): void {
    this.pageIndex.set(page);
    this.reloadList();
  }

  onPageSize(size: number): void {
    this.pageSize.set(size);
    this.pageIndex.set(1);
    this.reloadList();
  }

  share(part: number, total: number): number {
    return total > 0 ? (part / total) * 100 : 0;
  }

  // ── internals ──

  private refilterAll(): void {
    this.pageIndex.set(1);
    this.syncUrl();
    this.reloadAll();
  }

  private refilterList(): void {
    this.pageIndex.set(1);
    this.reloadList();
  }

  private baseQuery(): SalesAnalysisQuery {
    return { from: this.window().from, to: this.window().to, channelSourceId: this.sourceId(), campaignId: this.campaignId() };
  }

  private readQuery(): void {
    const qp = this.route.snapshot.queryParamMap;
    const from = qp.get('from');
    const to = qp.get('to');
    if (from && to && DAY_RE.test(from) && DAY_RE.test(to) && from <= to) this.window.set({ from, to });
    const num = (k: string) => {
      const n = Number(qp.get(k));
      return Number.isInteger(n) && n > 0 ? n : null;
    };
    this.sourceId.set(num('sourceId'));
    this.campaignId.set(num('campaignId'));
    const reason = qp.get('reason') as NotBuyingCode | null;
    if (reason && NOT_BUYING_CODES.includes(reason)) {
      this.reason.set(reason);
      this.outcome.set('NotBuyer');
    }
  }

  private syncUrl(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { from: this.window().from, to: this.window().to, sourceId: this.sourceId(), campaignId: this.campaignId() },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
