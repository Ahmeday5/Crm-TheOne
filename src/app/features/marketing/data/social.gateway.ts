import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso, randomToken } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { cairoToday } from '../../../core/utils/cairo-time.util';
import {
  AdAccount,
  ConnectResult,
  INTEGRATION_PROVIDERS,
  Integration,
  IntegrationAsset,
  IntegrationAssetType,
  IntegrationProvider,
  SocialAccount,
  SocialAccountInput,
  SocialMetricInput,
  SocialPlatform,
} from '../models';
import { arr, cleanParams, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { IntegrationRecord, MarketingMockState, SocialAccountRecord } from './mock/marketing-mock.records';

/** §13 social accounts · §14 OAuth integrations — flag `marketingSocialAccounts`. */
export interface MarketingSocialGateway {
  accounts(query?: { platform?: SocialPlatform | null; isConnected?: boolean | null }): Observable<SocialAccount[]>;
  account(id: number, days?: number): Observable<SocialAccount>;
  createAccount(input: SocialAccountInput): Observable<SocialAccount>;
  updateAccount(id: number, input: SocialAccountInput): Observable<SocialAccount>;
  deleteAccount(id: number): Observable<unknown>;
  addMetric(id: number, input: SocialMetricInput): Observable<SocialAccount>;
  sync(id: number): Observable<SocialAccount>;

  integrations(): Observable<Integration[]>;
  connect(provider: IntegrationProvider, returnUrl: string): Observable<ConnectResult>;
  assets(provider: IntegrationProvider): Observable<IntegrationAsset[]>;
  saveAssets(provider: IntegrationProvider, selectedExternalIds: string[]): Observable<IntegrationAsset[]>;
  disconnect(provider: IntegrationProvider): Observable<unknown>;
  adAccounts(provider?: IntegrationProvider | null): Observable<AdAccount[]>;
}

const EP = API_ENDPOINTS.marketingHub;

/** Which social platform each asset type becomes (§14.3). */
export const ASSET_PLATFORM: Readonly<Partial<Record<IntegrationAssetType, SocialPlatform>>> = {
  Page: 'Facebook',
  InstagramAccount: 'Instagram',
  TikTokAccount: 'TikTok',
  LinkedInPage: 'LinkedIn',
  YouTubeChannel: 'YouTube',
  XAccount: 'X',
  SnapchatProfile: 'Snapchat',
};

// ───────────────────────── HTTP ─────────────────────────

class HttpSocialGateway implements MarketingSocialGateway {
  constructor(private readonly api: ApiService) {}

  accounts(query: { platform?: SocialPlatform | null; isConnected?: boolean | null } = {}): Observable<SocialAccount[]> {
    return this.api.get<SocialAccount[]>(EP.socialAccounts, { params: cleanParams(query), context: readCtx() }).pipe(map((r) => arr(r).map(normalizeAccount)));
  }

  account(id: number, days = 90): Observable<SocialAccount> {
    return this.api.get<SocialAccount>(EP.socialAccount(id), { params: { days }, context: readCtx() }).pipe(map(normalizeAccount));
  }

  createAccount(input: SocialAccountInput): Observable<SocialAccount> {
    return this.api.post<SocialAccount>(EP.socialAccounts, input, { context: writeCtx() }).pipe(map(normalizeAccount));
  }

  updateAccount(id: number, input: SocialAccountInput): Observable<SocialAccount> {
    return this.api.put<SocialAccount>(EP.socialAccount(id), input, { context: writeCtx() }).pipe(map(normalizeAccount));
  }

  deleteAccount(id: number): Observable<unknown> {
    return this.api.delete(EP.socialAccount(id), { context: writeCtx() });
  }

  addMetric(id: number, input: SocialMetricInput): Observable<SocialAccount> {
    return this.api.post<SocialAccount>(EP.socialAccountMetrics(id), input, { context: writeCtx() }).pipe(map(normalizeAccount));
  }

  sync(id: number): Observable<SocialAccount> {
    return this.api.post<SocialAccount>(EP.socialAccountSync(id), {}, { context: writeCtx() }).pipe(map(normalizeAccount));
  }

  integrations(): Observable<Integration[]> {
    return this.api.get<Integration[]>(EP.integrations, { context: readCtx() }).pipe(map(arr));
  }

  connect(provider: IntegrationProvider, returnUrl: string): Observable<ConnectResult> {
    return this.api.post<ConnectResult>(EP.integrationConnect(provider), { returnUrl }, { context: writeCtx() });
  }

  assets(provider: IntegrationProvider): Observable<IntegrationAsset[]> {
    return this.api.get<IntegrationAsset[]>(EP.integrationAssets(provider), { context: readCtx() }).pipe(map(arr));
  }

  saveAssets(provider: IntegrationProvider, selectedExternalIds: string[]): Observable<IntegrationAsset[]> {
    return this.api.put<IntegrationAsset[]>(EP.integrationAssets(provider), { selectedExternalIds }, { context: writeCtx() }).pipe(map(arr));
  }

  disconnect(provider: IntegrationProvider): Observable<unknown> {
    return this.api.delete(EP.integration(provider), { context: writeCtx() });
  }

  adAccounts(provider: IntegrationProvider | null = null): Observable<AdAccount[]> {
    return this.api.get<AdAccount[]>(EP.adAccounts, { params: cleanParams({ provider }), context: readCtx() }).pipe(map(arr));
  }
}

function normalizeAccount(a: SocialAccount): SocialAccount {
  return { ...a, followersHistory: arr(a.followersHistory) };
}

// ───────────────────────── Mock ─────────────────────────

/** What each provider "offers" after the mock OAuth consent. */
function mockAssetsFor(provider: IntegrationProvider): IntegrationAsset[] {
  const a = (externalId: string, type: IntegrationAssetType, name: string, parent: string | null = null, currency: string | null = null): IntegrationAsset => ({
    externalId,
    type,
    name,
    pictureUrl: null,
    parentExternalId: parent,
    isSelected: false,
    currency,
    timezone: currency ? 'Africa/Cairo' : null,
  });
  switch (provider) {
    case 'Meta':
      return [a('1029384756', 'Page', 'TheOne Egypt'), a('17841400000', 'InstagramAccount', '@theone.eg', '1029384756'), a('2039485761', 'Page', 'TheOne Careers'), a('act_12345', 'AdAccount', 'TheOne Ads', null, 'EGP')];
    case 'TikTok':
      return [a('tt_778899', 'TikTokAccount', '@theone.eg'), a('tt_adv_1', 'AdAccount', 'TheOne TikTok Ads', null, 'EGP')];
    case 'Google':
      return [a('yt_UC123', 'YouTubeChannel', 'TheOne System'), a('gads_998877', 'AdAccount', 'TheOne Google Ads', null, 'EGP')];
    case 'Snapchat':
      return [a('sc_profile_1', 'SnapchatProfile', 'theone.eg'), a('sc_ads_1', 'AdAccount', 'TheOne Snap Ads', null, 'USD')];
    case 'LinkedIn':
      return [a('li_org_445566', 'LinkedInPage', 'The One System')];
    case 'X':
      return [a('x_1122334455', 'XAccount', '@TheOneSystem')];
  }
}

const SCOPES: Record<IntegrationProvider, string[]> = {
  Meta: ['pages_manage_posts', 'pages_read_engagement', 'pages_messaging', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_messages', 'ads_management', 'leads_retrieval'],
  TikTok: ['user.info.basic', 'video.publish', 'ads.management'],
  Google: ['youtube.upload', 'adwords'],
  Snapchat: ['snapchat-marketing-api'],
  LinkedIn: ['w_organization_social', 'r_organization_social'],
  X: ['tweet.write', 'tweet.read', 'users.read'],
};

@Injectable({ providedIn: 'root' })
export class MockSocialGateway implements MarketingSocialGateway {
  private readonly db = inject(MarketingMockDb);

  accounts(query: { platform?: SocialPlatform | null; isConnected?: boolean | null } = {}): Observable<SocialAccount[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      return s.socialAccounts
        .filter((a) => !a.isDeleted)
        .filter((a) => !query.platform || a.platform === query.platform)
        .filter((a) => query.isConnected == null || a.isConnected === query.isConnected)
        .map((a) => this.toDto(a, 30));
    }, 150);
  }

  account(id: number, days = 90): Observable<SocialAccount> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      return this.toDto(this.find(s, id), Math.min(Math.max(days, 7), 365));
    });
  }

  createAccount(input: SocialAccountInput): Observable<SocialAccount> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.db.require('social.manage', s);
        this.validate(input);
        const row: SocialAccountRecord = {
          id: this.db.nextId(s, 'socialAccounts'),
          platform: input.platform,
          name: input.name.trim(),
          handle: input.handle?.trim() || null,
          url: input.url?.trim() || null,
          pictureUrl: null,
          isConnected: false,
          provider: null,
          externalId: null,
          engagementRate: input.engagementRate,
          postsLast30d: 0,
          history: [{ date: cairoToday(), followers: Math.max(0, Math.round(input.followers)) }],
          lastSyncedAt: null,
          notes: input.notes?.trim() || null,
          createdAt: nowIso(),
        };
        s.socialAccounts.push(row);
        return this.toDto(row, 30);
      }),
    );
  }

  updateAccount(id: number, input: SocialAccountInput): Observable<SocialAccount> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.db.require('social.manage', s);
        const a = this.find(s, id);
        a.notes = input.notes?.trim() || null;
        if (!a.isConnected) {
          this.validate(input);
          Object.assign(a, { platform: input.platform, name: input.name.trim(), handle: input.handle?.trim() || null, url: input.url?.trim() || null, engagementRate: input.engagementRate });
          this.upsertSnapshot(a, cairoToday(), input.followers);
        }
        return this.toDto(a, 30);
      }),
    );
  }

  deleteAccount(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.db.require('social.manage', s);
        const a = this.find(s, id);
        if (a.isConnected) fail(409, 'account_connected', 'افصل ربط الحساب الأول');
        a.isDeleted = true;
        return null;
      }),
    );
  }

  addMetric(id: number, input: SocialMetricInput): Observable<SocialAccount> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.db.require('social.manage', s);
        const a = this.find(s, id);
        if (a.isConnected) fail(409, 'account_connected', 'أرقام الحساب المربوط بتتحدث تلقائي');
        if (!input.date || input.date > cairoToday()) throw { status: 400, message: 'التاريخ غلط', fieldErrors: { date: ['مينفعش تاريخ في المستقبل'] }, reason: 'validation' };
        this.upsertSnapshot(a, input.date, input.followers);
        if (input.date === cairoToday() || input.date >= (a.history.at(-1)?.date ?? '')) a.engagementRate = input.engagementRate;
        return this.toDto(a, 30);
      }),
    );
  }

  sync(id: number): Observable<SocialAccount> {
    return mockReply(
      () =>
        this.db.write(null, (s) => {
          this.db.require('social.manage', s);
          const a = this.find(s, id);
          if (!a.isConnected) fail(409, 'account_not_connected', 'الحساب مش مربوط');
          const last = a.history.at(-1)?.followers ?? 0;
          this.upsertSnapshot(a, cairoToday(), last + Math.round(last * 0.002) + 3);
          a.lastSyncedAt = nowIso();
          return this.toDto(a, 30);
        }),
      700,
    );
  }

  integrations(): Observable<Integration[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.requireAdmin(s);
      return INTEGRATION_PROVIDERS.map((p) => this.toIntegration(s, this.integration(s, p)));
    }, 150);
  }

  connect(provider: IntegrationProvider, returnUrl: string): Observable<ConnectResult> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.requireAdmin(s);
        if (!/^https?:\/\//.test(returnUrl) || !returnUrl.startsWith(window.location.origin)) fail(400, 'invalid_return_url', 'رابط الرجوع مش مسموح');
        const row = this.integration(s, provider);
        const state = randomToken(24);
        // Mock OAuth: consent is instant — the "provider" redirects straight back with success.
        Object.assign(row, {
          status: 'Connected',
          connectionId: row.connectionId ?? this.db.nextId(s, 'connections'),
          externalUserName: this.db.me(s).fullName,
          connectedById: this.db.me(s).id,
          connectedAt: nowIso(),
          expiresAt: new Date(Date.now() + 60 * 86_400_000).toISOString(),
          scopes: SCOPES[provider],
          assets: row.assets.length ? row.assets : mockAssetsFor(provider),
          pendingState: state,
        });
        const sep = returnUrl.includes('?') ? '&' : '?';
        return { authorizationUrl: `${returnUrl}${sep}integration=${provider.toLowerCase()}&result=success`, state };
      }),
    );
  }

  assets(provider: IntegrationProvider): Observable<IntegrationAsset[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.requireAdmin(s);
      const row = this.integration(s, provider);
      if (row.status === 'NotConnected') fail(409, 'integration_not_connected', 'المنصة مش مربوطة');
      return row.assets.map((a) => ({ ...a }));
    });
  }

  saveAssets(provider: IntegrationProvider, selectedExternalIds: string[]): Observable<IntegrationAsset[]> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.requireAdmin(s);
        const row = this.integration(s, provider);
        if (row.status === 'NotConnected') fail(409, 'integration_not_connected', 'المنصة مش مربوطة');
        const selected = new Set(selectedExternalIds);
        for (const asset of row.assets) {
          asset.isSelected = selected.has(asset.externalId);
          if (asset.type === 'AdAccount') {
            const existing = s.adAccounts.find((x) => x.externalId === asset.externalId && x.provider === provider);
            if (asset.isSelected && !existing) {
              s.adAccounts.push({ id: this.db.nextId(s, 'adAccounts'), provider, externalId: asset.externalId, name: asset.name, currency: asset.currency ?? 'EGP', status: 'Active' });
            } else if (existing) existing.isDeleted = !asset.isSelected;
            continue;
          }
          const platform = ASSET_PLATFORM[asset.type];
          if (!platform) continue;
          let account = s.socialAccounts.find((x) => !x.isDeleted && x.externalId === asset.externalId);
          // link a manual account of the same platform + handle instead of duplicating it
          account ??= s.socialAccounts.find(
            (x) => !x.isDeleted && !x.externalId && x.platform === platform && (x.handle ?? '').toLowerCase() === asset.name.toLowerCase(),
          );
          if (asset.isSelected) {
            if (!account) {
              account = {
                id: this.db.nextId(s, 'socialAccounts'),
                platform,
                name: asset.name,
                handle: asset.name.startsWith('@') ? asset.name : null,
                url: null,
                pictureUrl: asset.pictureUrl,
                isConnected: true,
                provider,
                externalId: asset.externalId,
                engagementRate: 2.5,
                postsLast30d: 0,
                history: [{ date: cairoToday(), followers: 1000 }],
                lastSyncedAt: nowIso(),
                notes: null,
                createdAt: nowIso(),
              };
              s.socialAccounts.push(account);
            } else {
              Object.assign(account, { isConnected: true, provider, externalId: asset.externalId, lastSyncedAt: nowIso() });
            }
          } else if (account?.externalId === asset.externalId) {
            account.isConnected = false;
          }
        }
        row.pendingState = null;
        return row.assets.map((a) => ({ ...a }));
      }),
    );
  }

  disconnect(provider: IntegrationProvider): Observable<unknown> {
    return mockReply(() =>
      this.db.write(null, (s) => {
        this.requireAdmin(s);
        const row = this.integration(s, provider);
        s.socialAccounts.filter((a) => a.provider === provider).forEach((a) => (a.isConnected = false));
        s.adAccounts.filter((a) => a.provider === provider).forEach((a) => (a.isDeleted = true));
        Object.assign(row, {
          status: 'NotConnected',
          externalUserName: null,
          connectedById: null,
          connectedAt: null,
          expiresAt: null,
          scopes: [],
          pendingState: null,
          assets: row.assets.map((a) => ({ ...a, isSelected: false })),
        });
        return null;
      }),
    );
  }

  adAccounts(provider: IntegrationProvider | null = null): Observable<AdAccount[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('campaigns.view', s);
      return s.adAccounts
        .filter((a) => !a.isDeleted && (!provider || a.provider === provider))
        .map((a) => ({ id: a.id, provider: a.provider, externalId: a.externalId, name: a.name, currency: a.currency, status: a.status }));
    }, 120);
  }

  // ── internals ──

  private requireAdmin(s: MarketingMockState): void {
    if (this.db.me(s).role !== 'Admin') fail(403, 'forbidden', 'ربط المنصات للأدمن بس');
  }

  private find(s: MarketingMockState, id: number): SocialAccountRecord {
    const a = s.socialAccounts.find((x) => x.id === id && !x.isDeleted);
    if (!a) fail(404, 'not_found', 'الحساب مش موجود');
    return a;
  }

  private integration(s: MarketingMockState, provider: IntegrationProvider): IntegrationRecord {
    let row = s.integrations.find((i) => i.provider === provider);
    if (!row) {
      row = { provider, status: 'NotConnected', connectionId: null, externalUserName: null, connectedById: null, connectedAt: null, expiresAt: null, scopes: [], assets: [], pendingState: null };
      s.integrations.push(row);
    }
    return row;
  }

  private validate(input: SocialAccountInput): void {
    const errors: Record<string, string[]> = {};
    if (!input.name?.trim()) errors['name'] = ['الاسم مطلوب'];
    if (!(input.followers >= 0)) errors['followers'] = ['العدد لازم يكون صفر أو أكتر'];
    if (!(input.engagementRate >= 0 && input.engagementRate <= 100)) errors['engagementRate'] = ['من 0 لـ 100'];
    if (input.url && !/^https?:\/\//i.test(input.url.trim())) errors['url'] = ['الرابط لازم يبدأ بـ http'];
    if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };
  }

  private upsertSnapshot(a: SocialAccountRecord, date: string, followers: number): void {
    const value = Math.max(0, Math.round(followers));
    const existing = a.history.find((h) => h.date === date);
    if (existing) existing.followers = value;
    else {
      a.history.push({ date, followers: value });
      a.history.sort((x, y) => x.date.localeCompare(y.date));
    }
  }

  private toDto(a: SocialAccountRecord, days: number): SocialAccount {
    const history = a.history.slice(-days);
    const latest = a.history.at(-1)?.followers ?? 0;
    const today = cairoToday();
    const monthAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
    const base = [...a.history].reverse().find((h) => h.date <= monthAgo)?.followers ?? a.history[0]?.followers ?? latest;
    return {
      id: a.id,
      platform: a.platform,
      name: a.name,
      handle: a.handle,
      url: a.url,
      pictureUrl: a.pictureUrl,
      isConnected: a.isConnected,
      provider: a.provider,
      externalId: a.externalId,
      followers: latest,
      followersChange30d: latest - base,
      engagementRate: a.engagementRate,
      postsLast30d: a.postsLast30d,
      followersHistory: history.map((h) => ({ ...h })),
      lastSyncedAt: a.lastSyncedAt,
      notes: a.notes,
      createdAt: a.createdAt,
    };
  }

  private toIntegration(s: MarketingMockState, r: IntegrationRecord): Integration {
    const selected = r.assets.filter((a) => a.isSelected);
    const caps: Record<IntegrationProvider, Integration['capabilities']> = {
      Meta: { publish: true, inbox: true, ads: true, leadAds: true, insights: true },
      TikTok: { publish: true, inbox: false, ads: true, leadAds: false, insights: true },
      Google: { publish: true, inbox: false, ads: true, leadAds: false, insights: true },
      Snapchat: { publish: false, inbox: false, ads: true, leadAds: false, insights: true },
      LinkedIn: { publish: true, inbox: false, ads: false, leadAds: false, insights: true },
      X: { publish: true, inbox: false, ads: false, leadAds: false, insights: true },
    };
    return {
      provider: r.provider,
      status: r.status,
      connection:
        r.status === 'NotConnected'
          ? null
          : {
              id: r.connectionId ?? 0,
              externalUserName: r.externalUserName ?? '—',
              connectedBy: this.db.userRef(s, r.connectedById),
              connectedAt: r.connectedAt ?? nowIso(),
              expiresAt: r.expiresAt,
              scopes: [...r.scopes],
            },
      capabilities: caps[r.provider],
      assets: {
        pages: selected.filter((a) => a.type !== 'AdAccount' && a.type !== 'InstagramAccount').length,
        instagramAccounts: selected.filter((a) => a.type === 'InstagramAccount').length,
        adAccounts: selected.filter((a) => a.type === 'AdAccount').length,
      },
      isConfigured: true,
    };
  }
}

/** Picks the live adapter, or the mock while `CONTRACT_MOCKS.marketingSocialAccounts` is on. */
@Injectable({ providedIn: 'root' })
export class MarketingSocialService {
  private readonly http = new HttpSocialGateway(inject(ApiService));
  private readonly mock = inject(MockSocialGateway);

  get gateway(): MarketingSocialGateway {
    return isMocked('marketingSocialAccounts') ? this.mock : this.http;
  }
}
