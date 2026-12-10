import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso, randomToken } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { cairoToday } from '../../../core/utils/cairo-time.util';
import { AdLaunch, AdLaunchInput, CampaignAd } from '../models';
import { campaignSpend, dayOf } from '../utils/spend.util';
import { arr, ratio, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { AdLaunchRecord, AdRecord, MarketingMockState } from './mock/marketing-mock.records';
import { MockLiveDataService } from './mock/mock-live-data.service';

/** §17 ad launches — flag `marketingAds`. */
export interface MarketingAdsGateway {
  launches(campaignId: number): Observable<AdLaunch[]>;
  ads(campaignId: number): Observable<CampaignAd[]>;
  launch(campaignId: number, input: AdLaunchInput): Observable<AdLaunch>;
  pause(adId: number): Observable<CampaignAd>;
  resume(adId: number): Observable<CampaignAd>;
  sync(adId: number): Observable<CampaignAd>;
}

const CEP = API_ENDPOINTS.campaigns;
const EP = API_ENDPOINTS.marketingHub;

/** Client-side pre-check, same order as the server (§17.2) — first failing reason or null. */
export function adLaunchProblem(input: AdLaunchInput, remainingBudget: number, campaignEnded: boolean): string | null {
  const c = input.creative;
  if (!input.allocations.length) return 'no_ad_account_selected';
  if (!c.primaryText?.trim()) return 'creative_text_required';
  if (!/^https:\/\/\S+\.\S+/i.test(c.destinationUrl?.trim() ?? '')) return 'destination_url_required';
  if (!c.mediaIds.length && !c.imageUrls.length && !c.videoUrls.length) return 'media_required';
  if (campaignEnded) return 'campaign_ended';
  if (remainingBudget <= 0) return 'campaign_no_budget';
  if (input.allocations.reduce((a, x) => a + (Number(x.budget) || 0), 0) > remainingBudget) return 'allocation_exceeds_budget';
  return null;
}

class HttpAdsGateway implements MarketingAdsGateway {
  constructor(private readonly api: ApiService) {}

  launches(campaignId: number): Observable<AdLaunch[]> {
    return this.api.get<AdLaunch[]>(CEP.adLaunches(campaignId), { context: readCtx() }).pipe(map((l) => arr(l).map((x) => ({ ...x, ads: arr(x.ads) }))));
  }

  ads(campaignId: number): Observable<CampaignAd[]> {
    return this.api.get<CampaignAd[]>(CEP.ads(campaignId), { context: readCtx() }).pipe(map(arr));
  }

  launch(campaignId: number, input: AdLaunchInput): Observable<AdLaunch> {
    return this.api.post<AdLaunch>(CEP.adLaunches(campaignId), input, { context: writeCtx() });
  }

  pause(adId: number): Observable<CampaignAd> {
    return this.api.post<CampaignAd>(EP.adPause(adId), {}, { context: writeCtx() });
  }

  resume(adId: number): Observable<CampaignAd> {
    return this.api.post<CampaignAd>(EP.adResume(adId), {}, { context: writeCtx() });
  }

  sync(adId: number): Observable<CampaignAd> {
    return this.api.post<CampaignAd>(EP.adSync(adId), {}, { context: writeCtx() });
  }
}

// ─── mock ───

const MANAGER_URL: Record<string, string> = {
  Meta: 'https://adsmanager.facebook.com/adsmanager/manage/campaigns',
  TikTok: 'https://ads.tiktok.com/i18n/perf/campaign',
  Google: 'https://ads.google.com/aw/campaigns',
  Snapchat: 'https://ads.snapchat.com',
  LinkedIn: 'https://www.linkedin.com/campaignmanager',
  X: 'https://ads.x.com',
};

@Injectable({ providedIn: 'root' })
export class MockAdsGateway implements MarketingAdsGateway {
  private readonly db = inject(MarketingMockDb);
  private readonly live = inject(MockLiveDataService);

  launches(campaignId: number): Observable<AdLaunch[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('campaigns.view', s);
      return s.adLaunches
        .filter((l) => !l.isDeleted && l.campaignId === campaignId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((l) => this.launchDto(s, l));
    }, 150);
  }

  ads(campaignId: number): Observable<CampaignAd[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('campaigns.view', s);
      return s.ads.filter((a) => !a.isDeleted && a.campaignId === campaignId).map((a) => this.adDto(s, a));
    }, 150);
  }

  launch(campaignId: number, input: AdLaunchInput): Observable<AdLaunch> {
    return this.live.campaigns().pipe(
      switchMap((campaigns) =>
        mockReply(
          () =>
            this.db.write(
              'ads',
              (s) => {
                this.db.require('campaigns.launchAds', s);
                const c = campaigns.find((x) => x.id === campaignId);
                if (!c) fail(404, 'not_found', 'الحملة مش موجودة');
                const ended = c!.status === 'Completed' || c!.status === 'Cancelled' || dayOf(c!.endDate) < cairoToday();
                const spent = campaignSpend(c!, s.spend.filter((e) => !e.isDeleted), null).spend;
                const remaining = (Number(c!.budget) || 0) - spent;
                const problem = adLaunchProblem(input, remaining, ended);
                if (problem) fail(problem === 'campaign_ended' || problem === 'campaign_no_budget' ? 409 : 400, problem, problem);
                for (const alloc of input.allocations) {
                  const acc = s.adAccounts.find((x) => !x.isDeleted && x.id === alloc.adAccountId);
                  if (!acc) fail(400, 'no_ad_account_selected', 'حساب الإعلانات مش موجود');
                  const integration = s.integrations.find((i) => i.provider === acc!.provider);
                  if (!integration || integration.status === 'NotConnected') fail(409, 'integration_not_connected', 'المنصة مش مربوطة');
                  if (integration!.status === 'Expired' || (integration!.expiresAt && Date.parse(integration!.expiresAt) < Date.now())) fail(409, 'integration_expired', 'الربط انتهى');
                  if (!(Number(alloc.budget) > 0)) fail(400, 'allocation_exceeds_budget', 'ميزانية كل حساب لازم تكون أكبر من صفر');
                }
                const me = this.db.me(s).id;
                const launch: AdLaunchRecord = {
                  id: this.db.nextId(s, 'adLaunches'),
                  campaignId,
                  objective: input.objective,
                  creative: { ...input.creative, primaryText: input.creative.primaryText.trim(), headline: input.creative.headline.trim(), destinationUrl: input.creative.destinationUrl.trim() },
                  createdById: me,
                  createdAt: nowIso(),
                };
                s.adLaunches.push(launch);
                for (const alloc of input.allocations) {
                  const acc = s.adAccounts.find((x) => x.id === alloc.adAccountId)!;
                  const ext = () => `23${randomToken(14).replace(/\D/g, '').padEnd(14, '7').slice(0, 14)}`;
                  s.ads.push({
                    id: this.db.nextId(s, 'ads'),
                    launchId: launch.id,
                    campaignId,
                    adAccountId: acc.id,
                    objective: input.objective,
                    budget: Number(alloc.budget),
                    currency: acc.currency,
                    status: 'Paused',
                    reviewStatus: 'Approved',
                    externalCampaignId: ext(),
                    externalAdSetId: ext(),
                    externalAdId: ext(),
                    managerUrl: MANAGER_URL[acc.provider] ?? null,
                    errorMessage: null,
                    impressions: 0,
                    reach: 0,
                    clicks: 0,
                    spend: 0,
                    leads: 0,
                    lastSyncedAt: null,
                    createdAt: nowIso(),
                  });
                }
                return this.launchDto(s, launch);
              },
              { id: campaignId, changeType: 'Created' },
            ),
          900,
        ),
      ),
    );
  }

  pause(adId: number): Observable<CampaignAd> {
    return this.setStatus(adId, 'Paused');
  }

  resume(adId: number): Observable<CampaignAd> {
    return this.setStatus(adId, 'Active');
  }

  /** Simulates the platform's numbers since the last sync and writes `AdPlatform` spend (§17). */
  sync(adId: number): Observable<CampaignAd> {
    return mockReply(
      () =>
        this.db.write(
          'ads',
          (s) => {
            this.db.require('campaigns.view', s);
            const ad = this.find(s, adId);
            if (ad.status === 'Active') {
              const last = ad.lastSyncedAt ? Date.parse(ad.lastSyncedAt) : Date.parse(ad.createdAt);
              const hours = Math.min(Math.max((Date.now() - last) / 3_600_000, 0.5), 72);
              const dailyCap = Math.max(ad.budget / 14, 50);
              const spend = Math.min(Math.round(dailyCap * (hours / 24) * 100) / 100, Math.max(ad.budget - ad.spend, 0));
              const impressions = Math.round(spend * 22);
              const clicks = Math.round(impressions * 0.018);
              Object.assign(ad, {
                spend: Math.round((ad.spend + spend) * 100) / 100,
                impressions: ad.impressions + impressions,
                reach: ad.reach + Math.round(impressions * 0.7),
                clicks: ad.clicks + clicks,
                leads: ad.leads + Math.round(clicks * 0.12),
              });
              if (spend > 0) this.upsertPlatformSpend(s, ad, cairoToday(), spend);
              if (ad.spend >= ad.budget) ad.status = 'Completed';
            }
            ad.lastSyncedAt = nowIso();
            this.db.emit({ area: 'budget', id: ad.campaignId, changeType: 'Updated', at: nowIso() });
            return this.adDto(s, ad);
          },
          { id: adId },
        ),
      700,
    );
  }

  // ── internals ──

  private setStatus(adId: number, status: 'Active' | 'Paused'): Observable<CampaignAd> {
    return mockReply(() =>
      this.db.write(
        'ads',
        (s) => {
          this.db.require('campaigns.launchAds', s);
          const ad = this.find(s, adId);
          const allowed = status === 'Active' ? ad.status === 'Paused' : ad.status === 'Active';
          if (!allowed) fail(409, 'invalid_status_transition', 'الإعلان مش في حالة تسمح بكده');
          // first resume: "yesterday" so the next sync already shows numbers
          if (status === 'Active' && !ad.lastSyncedAt) ad.lastSyncedAt = new Date(Date.now() - 6 * 3_600_000).toISOString();
          ad.status = status;
          return this.adDto(s, ad);
        },
        { id: adId, changeType: 'StatusChanged' },
      ),
    );
  }

  private upsertPlatformSpend(s: MarketingMockState, ad: AdRecord, day: string, amount: number): void {
    const row = s.spend.find((e) => !e.isDeleted && e.adId === ad.id && e.source === 'AdPlatform' && e.date === day);
    if (row) row.amount = Math.round((row.amount + amount) * 100) / 100;
    else s.spend.push({ id: this.db.nextId(s, 'spend'), campaignId: ad.campaignId, date: day, amount, source: 'AdPlatform', note: null, adId: ad.id, expenseId: null, createdById: null, createdAt: nowIso() });
  }

  private find(s: MarketingMockState, id: number): AdRecord {
    const ad = s.ads.find((a) => a.id === id && !a.isDeleted);
    if (!ad) fail(404, 'not_found', 'الإعلان مش موجود');
    return ad!;
  }

  private adDto(s: MarketingMockState, a: AdRecord): CampaignAd {
    const acc = s.adAccounts.find((x) => x.id === a.adAccountId);
    return {
      id: a.id,
      launchId: a.launchId,
      campaignId: a.campaignId,
      adAccountId: a.adAccountId,
      adAccountName: acc?.name ?? `#${a.adAccountId}`,
      provider: acc?.provider ?? 'Meta',
      objective: a.objective,
      budget: a.budget,
      currency: a.currency,
      status: a.status,
      reviewStatus: a.reviewStatus,
      externalCampaignId: a.externalCampaignId,
      externalAdSetId: a.externalAdSetId,
      externalAdId: a.externalAdId,
      managerUrl: a.managerUrl,
      errorMessage: a.errorMessage,
      results: {
        impressions: a.impressions,
        reach: a.reach,
        clicks: a.clicks,
        ctr: a.impressions ? Math.round((a.clicks / a.impressions) * 10_000) / 100 : 0,
        spend: a.spend,
        leads: a.leads,
        costPerLead: ratio(a.spend, a.leads),
        lastSyncedAt: a.lastSyncedAt,
      },
      createdAt: a.createdAt,
    };
  }

  private launchDto(s: MarketingMockState, l: AdLaunchRecord): AdLaunch {
    const media = this.db.attachments(s, l.creative.mediaIds);
    return {
      id: l.id,
      campaignId: l.campaignId,
      objective: l.objective,
      creative: {
        ...l.creative,
        imageUrls: [...l.creative.imageUrls, ...media.filter((m) => m.kind === 'Image').map((m) => m.url)],
        videoUrls: [...l.creative.videoUrls, ...media.filter((m) => m.kind === 'Video').map((m) => m.url)],
      },
      createdBy: this.db.userRef(s, l.createdById),
      createdAt: l.createdAt,
      ads: s.ads.filter((a) => !a.isDeleted && a.launchId === l.id).map((a) => this.adDto(s, a)),
    };
  }
}

@Injectable({ providedIn: 'root' })
export class MarketingAdsService {
  private readonly http = new HttpAdsGateway(inject(ApiService));
  private readonly mock = inject(MockAdsGateway);

  get gateway(): MarketingAdsGateway {
    return isMocked('marketingAds') ? this.mock : this.http;
  }
}
