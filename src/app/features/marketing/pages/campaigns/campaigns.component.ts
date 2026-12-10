import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, forkJoin, of, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { RowMenuComponent, RowMenuItem } from '../../../../shared/components/row-menu/row-menu.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { Campaign, ChannelSource } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CampaignFormDialogComponent } from '../../../marketing-campaigns/components/campaign-form-dialog/campaign-form-dialog.component';
import { CampaignsService } from '../../../marketing-campaigns/services/campaigns.service';
import { ChannelSourcesService } from '../../../marketing-campaigns/services/channel-sources.service';
import { MktBudgetMeterComponent } from '../../components/budget-meter/budget-meter.component';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { CAMPAIGN_STATUS_CODES, MarketingCampaignsService } from '../../data/campaigns.gateway';
import { CampaignHubQuery, CampaignHubRow, CampaignSort, CampaignStatusName, CampaignsSummary, GenderFilter } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { budgetLevelOf } from '../../utils/marketing-ui.util';

const STATUSES: CampaignStatusName[] = ['Active', 'NotActive', 'Completed', 'Cancelled'];
const SORTS: CampaignSort[] = ['Newest', 'SpentDesc', 'BudgetDesc', 'LeadsDesc', 'BuyersDesc', 'Name'];
const GENDERS: GenderFilter[] = ['All', 'Male', 'Female'];

/** `/marketing/campaigns` — §7: campaigns with spend, leads and buyers; CRUD via the existing dialog. */
@Component({
  selector: 'app-mkt-campaigns',
  standalone: true,
  imports: [
    FormsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    PaginationComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    RowMenuComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    MoneyPipe,
    PercentLabelPipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktBudgetMeterComponent,
    CampaignFormDialogComponent,
  ],
  templateUrl: './campaigns.component.html',
  styleUrl: './campaigns.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingCampaignsComponent implements OnInit {
  private readonly hub = inject(MarketingCampaignsService);
  private readonly campaignsApi = inject(CampaignsService);
  private readonly sourcesApi = inject(ChannelSourcesService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly statuses = STATUSES;
  readonly sorts = SORTS;
  readonly genders = GENDERS;

  readonly canManage = computed(() => this.access.can('campaigns.manage'));
  readonly canDelete = computed(() => this.access.can('campaigns.delete'));

  readonly search = signal('');
  readonly status = signal<CampaignStatusName | ''>('');
  readonly sourceId = signal<number | null>(null);
  readonly gender = signal<GenderFilter>('All');
  readonly sort = signal<CampaignSort>('Newest');
  readonly pageIndex = signal(1);
  readonly pageSize = signal(20);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly summary = signal<CampaignsSummary | null>(null);
  readonly rows = signal<CampaignHubRow[]>([]);
  readonly count = signal(0);
  readonly sources = signal<ChannelSource[]>([]);
  readonly busyId = signal<number | null>(null);

  readonly formOpen = signal(false);
  readonly editing = signal<Campaign | null>(null);

  readonly hasFilters = computed(() => !!(this.search() || this.status() || this.sourceId() || this.gender() !== 'All'));

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const st = qp.get('status') as CampaignStatusName | null;
    if (st && STATUSES.includes(st)) this.status.set(st);

    this.reload$
      .pipe(
        debounceTime(150),
        switchMap(() => {
          const query = this.query();
          return forkJoin({ summary: this.hub.gateway.summary(query), page: this.hub.gateway.list(query) }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ summary, page }) => {
        this.error.set(null);
        this.summary.set(summary);
        this.rows.set(page.data);
        this.count.set(page.count);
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
    if (qp.get('new') === '1' && this.canManage()) this.openForm(null);
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  refilter(): void {
    this.pageIndex.set(1);
    this.reload();
  }

  clearFilters(): void {
    this.search.set('');
    this.status.set('');
    this.sourceId.set(null);
    this.gender.set('All');
    this.refilter();
  }

  onPage(i: number): void {
    this.pageIndex.set(i);
    this.reload();
  }

  onPageSize(n: number): void {
    this.pageSize.set(n);
    this.refilter();
  }

  open(c: CampaignHubRow): void {
    void this.router.navigate(['/marketing/campaigns', c.id]);
  }

  levelOf(c: CampaignHubRow) {
    return budgetLevelOf(c.spent, c.budget);
  }

  conversion(c: CampaignHubRow): number {
    return c.customersCount ? Math.round((c.buyersCount / c.customersCount) * 1000) / 10 : 0;
  }

  menuFor(c: CampaignHubRow): RowMenuItem[] {
    const items: RowMenuItem[] = [{ id: 'open', labelKey: 'marketing.campaigns.open', icon: 'fa-solid fa-arrow-up-right-from-square' }];
    if (this.canManage()) {
      items.push({ id: 'edit', labelKey: 'marketing.common.edit', icon: 'fa-regular fa-pen-to-square' });
      if (c.status === 'Active' || c.status === 'NotActive') {
        items.push({ id: 'toggle', labelKey: c.status === 'Active' ? 'marketing.campaigns.pause' : 'marketing.campaigns.activate', icon: c.status === 'Active' ? 'fa-solid fa-pause' : 'fa-solid fa-play' });
      }
    }
    if (this.canDelete()) items.push({ id: 'delete', labelKey: 'marketing.common.delete', icon: 'fa-regular fa-trash-can', tone: 'danger' });
    return items;
  }

  onMenu(c: CampaignHubRow, id: string): void {
    if (id === 'open') this.open(c);
    else if (id === 'edit') this.openForm(c);
    else if (id === 'toggle') this.toggle(c);
    else if (id === 'delete') void this.remove(c);
  }

  // ── CRUD (existing endpoints) ──

  openForm(c: Campaign | null): void {
    this.editing.set(c);
    this.formOpen.set(true);
  }

  onFormDone(): void {
    this.formOpen.set(false);
    if (this.route.snapshot.queryParamMap.get('new')) void this.router.navigate([], { relativeTo: this.route, queryParams: { new: null }, queryParamsHandling: 'merge', replaceUrl: true });
    this.hub.campaignsChanged();
    this.reload();
  }

  toggle(c: CampaignHubRow): void {
    this.busyId.set(c.id);
    this.campaignsApi
      .toggleStatus(c.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.feedback.success('marketing.common.saved');
          this.hub.campaignsChanged();
          this.reload$.next();
        },
        error: (err) => {
          this.busyId.set(null);
          this.feedback.error(err);
        },
      });
  }

  async remove(c: CampaignHubRow): Promise<void> {
    if (!(await this.feedback.confirmDelete(c.name))) return;
    this.campaignsApi
      .delete(c.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          this.hub.campaignsChanged();
          this.reload$.next();
        },
        error: (err) => this.feedback.error(err),
      });
  }

  private query(): CampaignHubQuery {
    return {
      search: this.search().trim() || null,
      status: this.status() ? CAMPAIGN_STATUS_CODES[this.status() as CampaignStatusName] : null,
      channelSourceId: this.sourceId(),
      gender: this.gender() === 'All' ? null : this.gender(),
      sort: this.sort(),
      pageIndex: this.pageIndex(),
      pageSize: this.pageSize(),
    };
  }
}
