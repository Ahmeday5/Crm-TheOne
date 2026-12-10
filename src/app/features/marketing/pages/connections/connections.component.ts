import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktPlatformIconComponent } from '../../components/platform-icon/platform-icon.component';
import { MarketingSocialService } from '../../data/social.gateway';
import { INTEGRATION_PROVIDERS, Integration, IntegrationAsset, IntegrationAssetType, IntegrationProvider, SocialPlatform } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';

/** The platforms a provider covers, for its card's badges. */
const PROVIDER_PLATFORMS: Record<IntegrationProvider, SocialPlatform[]> = {
  Meta: ['Facebook', 'Instagram'],
  TikTok: ['TikTok'],
  Google: ['GoogleAds', 'YouTube'],
  Snapchat: ['Snapchat'],
  LinkedIn: ['LinkedIn'],
  X: ['X'],
};

const CAPABILITIES = ['publish', 'inbox', 'ads', 'leadAds', 'insights'] as const;
type Capability = (typeof CAPABILITIES)[number];

const CAPABILITY_ICONS: Record<Capability, string> = {
  publish: 'fa-solid fa-paper-plane',
  inbox: 'fa-regular fa-comments',
  ads: 'fa-solid fa-rectangle-ad',
  leadAds: 'fa-solid fa-user-plus',
  insights: 'fa-solid fa-chart-simple',
};

/** Warn this many days before a token expires. */
const EXPIRY_WARNING_DAYS = 7;

interface AssetGroup {
  type: IntegrationAssetType;
  items: IntegrationAsset[];
}

/**
 * `/marketing/connections` — §14 (Admin only): OAuth connect per provider,
 * pick which pages / accounts / ad accounts the hub may use, disconnect.
 * The provider redirects back with `?integration=<provider>&result=success|error`.
 */
@Component({
  selector: 'app-mkt-connections',
  standalone: true,
  imports: [
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalComponent,
    CairoDatePipe,
    TimeAgoPipe,
    TranslatePipe,
    MktPlatformIconComponent,
  ],
  templateUrl: './connections.component.html',
  styleUrl: './connections.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionsComponent implements OnInit {
  private readonly social = inject(MarketingSocialService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly providerPlatforms = PROVIDER_PLATFORMS;
  readonly capabilities = CAPABILITIES;
  readonly capabilityIcons = CAPABILITY_ICONS;

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly integrations = signal<Integration[]>([]);
  readonly busy = signal<IntegrationProvider | null>(null);

  // asset picker
  readonly picking = signal<IntegrationProvider | null>(null);
  readonly assets = signal<IntegrationAsset[]>([]);
  readonly assetsLoading = signal(false);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly savingAssets = signal(false);

  readonly connectedCount = computed(() => this.integrations().filter((i) => i.status === 'Connected').length);

  readonly assetGroups = computed<AssetGroup[]>(() => {
    const groups = new Map<IntegrationAssetType, IntegrationAsset[]>();
    for (const a of this.assets()) groups.set(a.type, [...(groups.get(a.type) ?? []), a]);
    return [...groups].map(([type, items]) => ({ type, items }));
  });

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        debounceTime(80),
        switchMap(() =>
          this.social.gateway.integrations().pipe(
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
        this.integrations.set([...list].sort((a, b) => INTEGRATION_PROVIDERS.indexOf(a.provider) - INTEGRATION_PROVIDERS.indexOf(b.provider)));
        this.loading.set(false);
      });
    this.reload();
    this.handleRedirect();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  isExpiring(i: Integration): boolean {
    const exp = i.connection?.expiresAt;
    return !!exp && Date.parse(exp) - Date.now() < EXPIRY_WARNING_DAYS * 86_400_000;
  }

  enabledCapabilities(i: Integration): Capability[] {
    return CAPABILITIES.filter((c) => i.capabilities[c]);
  }

  // ── connect / disconnect ──

  connect(i: Integration): void {
    if (!i.isConfigured) {
      this.feedback.error({ message: this.feedback.t('marketing.connections.notConfigured') });
      return;
    }
    this.busy.set(i.provider);
    const returnUrl = `${window.location.origin}${this.router.serializeUrl(this.router.createUrlTree(['/marketing/connections']))}`;
    this.social.gateway
      .connect(i.provider, returnUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ authorizationUrl }) => {
          // Same-origin (mock / already-consented) → stay in the SPA; otherwise hand over to the provider.
          if (authorizationUrl.startsWith(window.location.origin)) {
            this.busy.set(null);
            void this.router.navigateByUrl(authorizationUrl.slice(window.location.origin.length)).then(() => this.handleRedirect());
          } else {
            window.location.assign(authorizationUrl);
          }
        },
        error: (err) => {
          this.busy.set(null);
          this.feedback.error(err);
        },
      });
  }

  async disconnect(i: Integration): Promise<void> {
    const name = this.feedback.t(`marketing.enums.IntegrationProvider.${i.provider}`);
    if (!(await this.feedback.confirm('marketing.connections.disconnectTitle', 'marketing.connections.disconnectMessage', { name }, 'danger'))) return;
    this.busy.set(i.provider);
    this.social.gateway
      .disconnect(i.provider)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.feedback.success('marketing.connections.disconnected');
          this.reload$.next();
        },
        error: (err) => {
          this.busy.set(null);
          this.feedback.error(err);
        },
      });
  }

  // ── assets ──

  openAssets(provider: IntegrationProvider): void {
    this.picking.set(provider);
    this.assets.set([]);
    this.assetsLoading.set(true);
    this.social.gateway
      .assets(provider)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.assets.set(list);
          this.selected.set(new Set(list.filter((a) => a.isSelected).map((a) => a.externalId)));
          this.assetsLoading.set(false);
        },
        error: (err) => {
          this.assetsLoading.set(false);
          this.picking.set(null);
          this.feedback.error(err);
        },
      });
  }

  toggleAsset(id: string): void {
    this.selected.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  toggleGroup(group: AssetGroup, on: boolean): void {
    this.selected.update((set) => {
      const next = new Set(set);
      group.items.forEach((a) => (on ? next.add(a.externalId) : next.delete(a.externalId)));
      return next;
    });
  }

  groupAllOn(group: AssetGroup): boolean {
    const set = this.selected();
    return group.items.every((a) => set.has(a.externalId));
  }

  saveAssets(): void {
    const provider = this.picking();
    if (!provider) return;
    this.savingAssets.set(true);
    this.social.gateway
      .saveAssets(provider, [...this.selected()])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.savingAssets.set(false);
          this.picking.set(null);
          this.feedback.success('marketing.connections.assetsSaved');
          this.reload$.next();
        },
        error: (err) => {
          this.savingAssets.set(false);
          this.feedback.error(err);
        },
      });
  }

  // ── internals ──

  /** Reads the provider's redirect (`?integration=meta&result=success`) once, then clears it. */
  private handleRedirect(): void {
    const qp = this.route.snapshot.queryParamMap;
    const key = qp.get('integration');
    if (!key) return;
    const provider = INTEGRATION_PROVIDERS.find((p) => p.toLowerCase() === key.toLowerCase()) ?? null;
    const result = qp.get('result');
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    if (!provider) return;
    if (result === 'success') {
      this.feedback.success('marketing.connections.connected', { name: this.feedback.t(`marketing.enums.IntegrationProvider.${provider}`) });
      this.reload$.next();
      this.openAssets(provider);
    } else {
      const reason = qp.get('reason');
      this.feedback.error({ message: this.feedback.t(reason === 'denied' ? 'marketing.connections.denied' : 'marketing.connections.failed') });
    }
  }
}
