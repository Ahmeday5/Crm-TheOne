import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, forkJoin, of, switchMap } from 'rxjs';
import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { Campaign } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CampaignFormDialogComponent } from '../../../marketing-campaigns/components/campaign-form-dialog/campaign-form-dialog.component';
import { CampaignsService } from '../../../marketing-campaigns/services/campaigns.service';
import { MktAdLaunchWizardComponent } from '../../components/ad-launch-wizard/ad-launch-wizard.component';
import { MktBudgetMeterComponent } from '../../components/budget-meter/budget-meter.component';
import { MktExpenseFormDialogComponent } from '../../components/expense-form-dialog/expense-form-dialog.component';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MarketingAdsService } from '../../data/ads.gateway';
import { MarketingBudgetService } from '../../data/budget.gateway';
import { MarketingCampaignsService } from '../../data/campaigns.gateway';
import { AdLaunch, CampaignAd, CampaignCustomer, CampaignFunnel, CampaignHubRow, CustomerStatusName, SpendEntry } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';
import { budgetLevelOf } from '../../utils/marketing-ui.util';
import { dayOf } from '../../utils/spend.util';

type Tab = 'overview' | 'customers' | 'spend' | 'ads';

const TABS: Tab[] = ['overview', 'customers', 'spend', 'ads'];
const CUSTOMER_STATUSES: CustomerStatusName[] = ['New', 'Negotiating', 'Buyer', 'NotBuyer'];

/** `/marketing/campaigns/:id` — §7.4–7.6 + §8 funnel + §17 ads for one campaign. */
@Component({
  selector: 'app-mkt-campaign-details',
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
    MoneyPipe,
    PercentLabelPipe,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktBudgetMeterComponent,
    MktAdLaunchWizardComponent,
    MktExpenseFormDialogComponent,
    CampaignFormDialogComponent,
  ],
  templateUrl: './campaign-details.component.html',
  styleUrl: './campaign-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignDetailsComponent implements OnInit {
  private readonly hub = inject(MarketingCampaignsService);
  private readonly budget = inject(MarketingBudgetService);
  private readonly adsService = inject(MarketingAdsService);
  private readonly campaignsApi = inject(CampaignsService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly tabs = TABS;
  readonly customerStatuses = CUSTOMER_STATUSES;
  readonly today = cairoToday();

  readonly canManage = computed(() => this.access.can('campaigns.manage'));
  readonly canLaunch = computed(() => this.access.can('campaigns.launchAds'));
  readonly canDelete = computed(() => this.access.can('campaigns.delete'));
  readonly canAddExpense = computed(() => this.access.can('budget.manage'));

  readonly id = signal(0);
  readonly tab = signal<Tab>('overview');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly campaign = signal<CampaignHubRow | null>(null);
  readonly funnel = signal<CampaignFunnel | null>(null);

  // customers
  readonly customers = signal<CampaignCustomer[]>([]);
  readonly customersCount = signal(0);
  readonly cSearch = signal('');
  readonly cStatus = signal<CustomerStatusName | ''>('');
  readonly cPage = signal(1);
  readonly cLoading = signal(false);

  // spend
  readonly spend = signal<SpendEntry[]>([]);
  readonly sDate = signal(cairoToday());
  readonly sAmount = signal<number | null>(null);
  readonly sNote = signal('');
  readonly sErrors = signal<Record<string, string[]>>({});
  readonly saving = signal(false);

  // ads
  readonly launches = signal<AdLaunch[]>([]);
  readonly ads = signal<CampaignAd[]>([]);
  readonly adBusy = signal<number | null>(null);

  // dialogs
  readonly wizardOpen = signal(false);
  readonly expenseOpen = signal(false);
  readonly editOpen = signal(false);

  readonly level = computed(() => {
    const c = this.campaign();
    return c ? budgetLevelOf(c.spent, c.budget) : 'Ok';
  });
  readonly conversion = computed(() => {
    const c = this.campaign();
    return c?.customersCount ? Math.round((c.buyersCount / c.customersCount) * 1000) / 10 : 0;
  });
  readonly costPerLead = computed(() => {
    const c = this.campaign();
    return c?.customersCount ? Math.round((c.spent / c.customersCount) * 100) / 100 : null;
  });
  readonly costPerBuyer = computed(() => {
    const c = this.campaign();
    return c?.buyersCount ? Math.round((c.spent / c.buyersCount) * 100) / 100 : null;
  });
  readonly spendTotal = computed(() => this.spend().reduce((a, e) => a + e.amount, 0));
  readonly funnelMax = computed(() => Math.max(1, ...(this.funnel()?.stages.map((s) => s.count) ?? [1])));
  readonly reasonsMax = computed(() => Math.max(1, ...(this.funnel()?.notBuyingReasons.map((r) => r.count) ?? [1])));
  readonly adsTotals = computed(() =>
    this.ads().reduce((a, x) => ({ spend: a.spend + x.results.spend, leads: a.leads + x.results.leads, clicks: a.clicks + x.results.clicks, impressions: a.impressions + x.results.impressions }), {
      spend: 0,
      leads: 0,
      clicks: 0,
      impressions: 0,
    }),
  );

  private readonly reload$ = new Subject<void>();
  private readonly customers$ = new Subject<void>();

  ngOnInit(): void {
    this.id.set(Number(this.route.snapshot.paramMap.get('id')));
    const t = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
    if (t && TABS.includes(t)) this.tab.set(t);

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() =>
          this.hub.gateway.get(this.id()).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((c) => {
        if (!c) return;
        this.error.set(null);
        this.campaign.set(c);
        this.loading.set(false);
        this.loadTab(true);
      });

    this.customers$
      .pipe(
        debounceTime(200),
        switchMap(() => {
          this.cLoading.set(true);
          return this.hub.gateway
            .customers(this.id(), { search: this.cSearch().trim() || null, status: this.cStatus() || null, pageIndex: this.cPage(), pageSize: 20 })
            .pipe(catchError((err) => (this.feedback.error(err), of(null))));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((page) => {
        this.cLoading.set(false);
        if (!page) return;
        this.customers.set(page.data);
        this.customersCount.set(page.count);
      });

    this.events.on('budget', 'ads', 'expenses').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: t === 'overview' ? null : t }, queryParamsHandling: 'merge', replaceUrl: true });
    this.loadTab(false);
  }

  // ── customers ──

  refilterCustomers(): void {
    this.cPage.set(1);
    this.customers$.next();
  }

  onCustomersPage(i: number): void {
    this.cPage.set(i);
    this.customers$.next();
  }

  // ── spend ──

  spendErr(key: string): string | null {
    return this.sErrors()[key]?.[0] ?? null;
  }

  saveSpend(): void {
    const c = this.campaign();
    if (!c) return;
    const errors: Record<string, string[]> = {};
    if (!(Number(this.sAmount()) > 0)) errors['amount'] = [this.feedback.t('marketing.budget.amountPositive')];
    if (!this.sDate() || this.sDate() > this.today || this.sDate() < dayOf(c.startDate) || this.sDate() > dayOf(c.endDate)) errors['date'] = [this.feedback.t('marketing.campaigns.spend.dateRange')];
    if (Object.keys(errors).length) {
      this.sErrors.set(errors);
      return;
    }
    this.saving.set(true);
    this.budget.gateway
      .upsertSpend(c.id, { date: this.sDate(), amount: Number(this.sAmount()), note: this.sNote().trim() || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.sAmount.set(null);
          this.sNote.set('');
          this.sErrors.set({});
          this.feedback.success('marketing.campaigns.spend.saved');
          this.reload$.next();
        },
        error: (err) => {
          this.saving.set(false);
          const fe = fieldErrorsOf(err);
          this.sErrors.set(Object.keys(fe).length ? fe : { date: [this.feedback.message(err)] });
        },
      });
  }

  async deleteSpend(e: SpendEntry): Promise<void> {
    if (!(await this.feedback.confirm('marketing.campaigns.spend.deleteTitle', 'marketing.campaigns.spend.deleteMessage', { date: e.date }, 'danger'))) return;
    this.budget.gateway
      .deleteSpend(e.campaignId, e.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          this.reload$.next();
        },
        error: (err) => this.feedback.error(err),
      });
  }

  // ── ads ──

  adAction(ad: CampaignAd, action: 'pause' | 'resume' | 'sync'): void {
    this.adBusy.set(ad.id);
    const call = action === 'pause' ? this.adsService.gateway.pause(ad.id) : action === 'resume' ? this.adsService.gateway.resume(ad.id) : this.adsService.gateway.sync(ad.id);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (updated) => {
        this.adBusy.set(null);
        this.ads.update((list) => list.map((a) => (a.id === updated.id ? updated : a)));
        this.feedback.success({ pause: 'marketing.ads.paused', resume: 'marketing.ads.resumed', sync: 'marketing.ads.synced' }[action]);
        if (action === 'sync') this.reload$.next();
      },
      error: (err) => {
        this.adBusy.set(null);
        this.feedback.error(err);
      },
    });
  }

  onLaunched(): void {
    this.wizardOpen.set(false);
    this.setTab('ads');
  }

  onExpenseSaved(): void {
    this.expenseOpen.set(false);
  }

  onEdited(): void {
    this.editOpen.set(false);
    this.hub.campaignsChanged();
    this.reload();
  }

  async remove(): Promise<void> {
    const c = this.campaign();
    if (!c || !(await this.feedback.confirmDelete(c.name))) return;
    this.campaignsApi
      .delete(c.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          this.hub.campaignsChanged();
          void this.router.navigate(['/marketing/campaigns']);
        },
        error: (err) => this.feedback.error(err),
      });
  }

  asCampaign(c: CampaignHubRow): Campaign {
    return c;
  }

  // ── internals ──

  private loadTab(quiet: boolean): void {
    const c = this.campaign();
    if (!c) return;
    switch (this.tab()) {
      case 'overview':
        this.hub.gateway
          .funnel(c.id, { from: dayOf(c.startDate), to: this.today < dayOf(c.endDate) ? this.today : dayOf(c.endDate) })
          .pipe(
            catchError(() => of(null)),
            takeUntilDestroyed(this.destroyRef),
          )
          .subscribe((f) => this.funnel.set(f));
        break;
      case 'customers':
        if (!quiet || !this.customers().length) this.customers$.next();
        break;
      case 'spend':
        this.budget.gateway
          .spend(c.id)
          .pipe(
            catchError((err) => (this.feedback.error(err), of([] as SpendEntry[]))),
            takeUntilDestroyed(this.destroyRef),
          )
          .subscribe((s) => this.spend.set(s));
        break;
      case 'ads':
        forkJoin({ launches: this.adsService.gateway.launches(c.id), ads: this.adsService.gateway.ads(c.id) })
          .pipe(
            catchError((err) => (this.feedback.error(err), of({ launches: [] as AdLaunch[], ads: [] as CampaignAd[] }))),
            takeUntilDestroyed(this.destroyRef),
          )
          .subscribe(({ launches, ads }) => {
            this.launches.set(launches);
            this.ads.set(ads);
          });
        break;
    }
  }
}
