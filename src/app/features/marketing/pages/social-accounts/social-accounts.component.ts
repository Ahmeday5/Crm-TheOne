import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ApexOptions } from 'apexcharts';
import { NgApexchartsModule } from 'ng-apexcharts';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ThemeService } from '../../../../core/services/theme.service';
import { cairoToday, localeFor } from '../../../../core/utils/cairo-time.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktPlatformIconComponent } from '../../components/platform-icon/platform-icon.component';
import { MarketingSocialService } from '../../data/social.gateway';
import { SOCIAL_PLATFORMS, SocialAccount, SocialAccountInput, SocialPlatform } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';

type HistoryRange = 30 | 90 | 365;

/** Platforms an account can be tracked for (ads-only channels excluded). */
const ACCOUNT_PLATFORMS: readonly SocialPlatform[] = SOCIAL_PLATFORMS.filter((p) => p !== 'GoogleAds' && p !== 'Website');

const SPARK_W = 120;
const SPARK_H = 36;

/**
 * `/marketing/social-accounts` — §13: followers / engagement per account.
 * API-connected accounts sync themselves; manual ones take snapshots.
 */
@Component({
  selector: 'app-mkt-social-accounts',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    NgApexchartsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalComponent,
    SlidePanelComponent,
    ClampTextDirective,
    PercentLabelPipe,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
    MktPlatformIconComponent,
  ],
  templateUrl: './social-accounts.component.html',
  styleUrl: './social-accounts.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SocialAccountsComponent implements OnInit {
  private readonly social = inject(MarketingSocialService);
  private readonly access = inject(MarketingAccessStore);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly language = inject(LanguageService);
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly platforms = ACCOUNT_PLATFORMS;
  readonly ranges: HistoryRange[] = [30, 90, 365];
  readonly sparkW = SPARK_W;
  readonly sparkH = SPARK_H;
  readonly today = cairoToday();

  readonly canManage = computed(() => this.access.can('social.manage'));
  readonly isAdmin = computed(() => this.auth.currentRole() === 'Admin');

  readonly platform = signal<SocialPlatform | ''>('');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly accounts = signal<SocialAccount[]>([]);
  readonly syncingId = signal<number | null>(null);
  readonly saving = signal(false);
  readonly fieldErrors = signal<Record<string, string[]>>({});

  // detail
  readonly detail = signal<SocialAccount | null>(null);
  readonly detailOpen = signal(false);
  readonly range = signal<HistoryRange>(90);
  readonly detailLoading = signal(false);

  // account form
  readonly formOpen = signal(false);
  readonly editing = signal<SocialAccount | null>(null);
  readonly fPlatform = signal<SocialPlatform>('Facebook');
  readonly fName = signal('');
  readonly fHandle = signal('');
  readonly fUrl = signal('');
  readonly fFollowers = signal<number | null>(0);
  readonly fEngagement = signal<number | null>(0);
  readonly fNotes = signal('');

  // metric form
  readonly metricFor = signal<SocialAccount | null>(null);
  readonly mDate = signal(cairoToday());
  readonly mFollowers = signal<number | null>(null);
  readonly mEngagement = signal<number | null>(null);

  readonly presentPlatforms = computed(() => this.platforms.filter((p) => this.accounts().some((a) => a.platform === p)));

  readonly visible = computed(() => {
    const p = this.platform();
    return p ? this.accounts().filter((a) => a.platform === p) : this.accounts();
  });

  readonly kpis = computed(() => {
    const list = this.visible();
    const followers = list.reduce((s, a) => s + a.followers, 0);
    const change = list.reduce((s, a) => s + a.followersChange30d, 0);
    const base = followers - change;
    const weighted = followers ? list.reduce((s, a) => s + a.engagementRate * a.followers, 0) / followers : 0;
    return {
      followers,
      change,
      changePercent: base > 0 ? (change / base) * 100 : null,
      engagement: Math.round(weighted * 100) / 100,
      connected: list.filter((a) => a.isConnected).length,
      total: list.length,
    };
  });

  readonly chart = computed<ApexOptions | null>(() => {
    const a = this.detail();
    if (!a || a.followersHistory.length < 2) return null;
    const dark = this.theme.mode() === 'dark';
    const text = dark ? '#94a3b8' : '#64748b';
    const grid = dark ? '#232c42' : '#e5e7eb';
    const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand-500').trim() || '#0066cc';
    const locale = localeFor(this.language.lang());
    const dayFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const numFmt = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
    return {
      series: [{ name: this.feedback.t('marketing.social.followers'), data: a.followersHistory.map((p) => ({ x: Date.parse(`${p.date}T00:00:00Z`), y: p.followers })) }],
      chart: { type: 'area', height: 260, toolbar: { show: false }, zoom: { enabled: false }, fontFamily: 'inherit', background: 'transparent', animations: { enabled: true, speed: 700 } },
      colors: [brand],
      stroke: { curve: 'smooth', width: 3 },
      fill: { type: 'solid', opacity: 0.12 },
      dataLabels: { enabled: false },
      markers: { size: 0, hover: { size: 5 } },
      grid: { borderColor: grid, strokeDashArray: 4 },
      xaxis: {
        type: 'datetime',
        labels: { style: { colors: text }, formatter: (v: string) => dayFmt.format(new Date(Number(v))) },
        axisBorder: { show: false },
        axisTicks: { show: false },
        tooltip: { enabled: false },
      },
      yaxis: { tickAmount: 4, opposite: this.language.lang() === 'ar', labels: { style: { colors: text }, formatter: (v: number) => numFmt.format(v) } },
      tooltip: { theme: dark ? 'dark' : 'light', x: { formatter: (v: number) => dayFmt.format(new Date(v)) } },
    };
  });

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        debounceTime(100),
        switchMap(() =>
          this.social.gateway.accounts().pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((list) => {
        this.error.set(null);
        this.accounts.set([...list].sort((a, b) => Number(b.isConnected) - Number(a.isConnected) || b.followers - a.followers));
        this.loading.set(false);
      });
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  compact(n: number): string {
    return new Intl.NumberFormat(localeFor(this.language.lang()), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  }

  signed(n: number): string {
    return `${n > 0 ? '+' : ''}${this.compact(n)}`;
  }

  /** SVG polyline points for a card's 30-day followers sparkline. */
  spark(a: SocialAccount): string {
    const pts = a.followersHistory;
    if (pts.length < 2) return '';
    const values = pts.map((p) => p.followers);
    const min = Math.min(...values);
    const span = Math.max(...values) - min || 1;
    return pts
      .map((p, i) => `${((i / (pts.length - 1)) * SPARK_W).toFixed(1)},${(SPARK_H - 2 - ((p.followers - min) / span) * (SPARK_H - 4)).toFixed(1)}`)
      .join(' ');
  }

  fieldError(key: string): string | null {
    return this.fieldErrors()[key]?.[0] ?? null;
  }

  // ── detail ──

  openDetail(a: SocialAccount): void {
    this.detail.set(a);
    this.detailOpen.set(true);
    this.loadDetail(a.id);
  }

  setRange(r: HistoryRange): void {
    this.range.set(r);
    const a = this.detail();
    if (a) this.loadDetail(a.id);
  }

  // ── sync ──

  sync(a: SocialAccount): void {
    this.syncingId.set(a.id);
    this.social.gateway
      .sync(a.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.syncingId.set(null);
          this.patch(updated);
          this.feedback.success('marketing.social.synced');
          if (this.detail()?.id === a.id) this.loadDetail(a.id);
        },
        error: (err) => {
          this.syncingId.set(null);
          this.feedback.error(err);
        },
      });
  }

  // ── create / edit ──

  openForm(a: SocialAccount | null): void {
    this.editing.set(a);
    this.fPlatform.set(a?.platform ?? 'Facebook');
    this.fName.set(a?.name ?? '');
    this.fHandle.set(a?.handle ?? '');
    this.fUrl.set(a?.url ?? '');
    this.fFollowers.set(a?.followers ?? 0);
    this.fEngagement.set(a?.engagementRate ?? 0);
    this.fNotes.set(a?.notes ?? '');
    this.fieldErrors.set({});
    this.formOpen.set(true);
  }

  save(): void {
    const errors: Record<string, string[]> = {};
    const required = this.feedback.t('marketing.common.required');
    const locked = !!this.editing()?.isConnected;
    if (!locked) {
      if (!this.fName().trim()) errors['name'] = [required];
      if (this.fFollowers() == null || this.fFollowers()! < 0) errors['followers'] = [required];
      const er = this.fEngagement();
      if (er == null || er < 0 || er > 100) errors['engagementRate'] = [this.feedback.t('marketing.social.engagementRange')];
      const url = this.fUrl().trim();
      if (url && !/^https?:\/\/\S+$/i.test(url)) errors['url'] = [this.feedback.t('marketing.social.invalidUrl')];
    }
    if (Object.keys(errors).length) {
      this.fieldErrors.set(errors);
      return;
    }
    const input: SocialAccountInput = {
      platform: this.fPlatform(),
      name: this.fName().trim(),
      handle: this.fHandle().trim().replace(/^@/, '') || null,
      url: this.fUrl().trim() || null,
      followers: Math.round(this.fFollowers() ?? 0),
      engagementRate: this.fEngagement() ?? 0,
      notes: this.fNotes().trim() || null,
    };
    const editing = this.editing();
    this.saving.set(true);
    (editing ? this.social.gateway.updateAccount(editing.id, input) : this.social.gateway.createAccount(input))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (a) => {
          this.saving.set(false);
          this.formOpen.set(false);
          this.feedback.success('marketing.common.saved');
          if (editing) this.patch(a);
          else this.reload$.next();
          if (this.detail()?.id === a.id) this.loadDetail(a.id);
        },
        error: (err) => {
          this.saving.set(false);
          this.fieldErrors.set(fieldErrorsOf(err));
          this.feedback.error(err);
        },
      });
  }

  async remove(a: SocialAccount): Promise<void> {
    if (!(await this.feedback.confirmDelete(a.name))) return;
    this.social.gateway
      .deleteAccount(a.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          this.accounts.update((list) => list.filter((x) => x.id !== a.id));
          if (this.detail()?.id === a.id) this.detailOpen.set(false);
        },
        error: (err) => this.feedback.error(err),
      });
  }

  // ── metric snapshot ──

  openMetric(a: SocialAccount): void {
    this.metricFor.set(a);
    this.mDate.set(cairoToday());
    this.mFollowers.set(a.followers);
    this.mEngagement.set(a.engagementRate);
    this.fieldErrors.set({});
  }

  saveMetric(): void {
    const a = this.metricFor();
    if (!a) return;
    const errors: Record<string, string[]> = {};
    if (!this.mDate() || this.mDate() > cairoToday()) errors['date'] = [this.feedback.t('marketing.social.noFuture')];
    if (this.mFollowers() == null || this.mFollowers()! < 0) errors['followers'] = [this.feedback.t('marketing.common.required')];
    const er = this.mEngagement();
    if (er == null || er < 0 || er > 100) errors['engagementRate'] = [this.feedback.t('marketing.social.engagementRange')];
    if (Object.keys(errors).length) {
      this.fieldErrors.set(errors);
      return;
    }
    this.saving.set(true);
    this.social.gateway
      .addMetric(a.id, { date: this.mDate(), followers: Math.round(this.mFollowers()!), engagementRate: er! })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.metricFor.set(null);
          this.patch(updated);
          this.feedback.success('marketing.social.metricSaved');
          if (this.detail()?.id === a.id) this.loadDetail(a.id);
        },
        error: (err) => {
          this.saving.set(false);
          this.fieldErrors.set(fieldErrorsOf(err));
          this.feedback.error(err);
        },
      });
  }

  // ── internals ──

  private loadDetail(id: number): void {
    this.detailLoading.set(true);
    this.social.gateway
      .account(id, this.range())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (a) => {
          this.detail.set(a);
          this.detailLoading.set(false);
        },
        error: (err) => {
          this.detailLoading.set(false);
          this.feedback.error(err);
        },
      });
  }

  private patch(a: SocialAccount): void {
    this.accounts.update((list) => list.map((x) => (x.id === a.id ? a : x)));
  }
}
