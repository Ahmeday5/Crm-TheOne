import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { cairoToday, diffDays, rangesOverlap } from '../../../core/utils/cairo-time.util';
import { Campaign, CustomerListItem } from '../../../shared/models';
import { CampaignsService } from '../../marketing-campaigns/services/campaigns.service';
import {
  CampaignCustomer,
  CampaignCustomersQuery,
  CampaignFunnel,
  CampaignHubExtras,
  CampaignHubQuery,
  CampaignHubRow,
  CampaignPerformanceReport,
  CampaignStatusName,
  CampaignsSummary,
  DateWindow,
  MarketingSettings,
  PagedResult,
  PerformanceAlert,
  PerformanceQuery,
  PerformanceRow,
} from '../models';
import { campaignSpend, dayOf, totalSpend } from '../utils/spend.util';
import { arr, cleanParams, mapPage, num, numOrNull, pageOf, pct, ratio, readCtx } from './marketing-http.util';
import { cohort, firstContactMinutes, firstContactStats, inWindow, isTransferred, leadStatus, leadsOf, notBuyingCode, notBuyingReasons, transferredAt } from './mock/lead-analytics';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { MarketingMockState } from './mock/marketing-mock.records';
import { MockLiveDataService } from './mock/mock-live-data.service';

/**
 * §7.2–7.5 campaign additions + §8 performance / funnel — flag
 * `marketingAnalytics`. Create / update / delete stay on the existing
 * `CampaignsService` (unchanged endpoints).
 */
export interface MarketingCampaignsGateway {
  list(query: CampaignHubQuery): Observable<PagedResult<CampaignHubRow>>;
  summary(query: CampaignHubQuery): Observable<CampaignsSummary>;
  get(id: number): Observable<CampaignHubRow>;
  customers(id: number, query: CampaignCustomersQuery): Observable<PagedResult<CampaignCustomer>>;
  performance(query: PerformanceQuery): Observable<CampaignPerformanceReport>;
  funnel(campaignId: number, window: DateWindow): Observable<CampaignFunnel>;
}

const CEP = API_ENDPOINTS.campaigns;
const EP = API_ENDPOINTS.marketingHub;

export const CAMPAIGN_STATUS_CODES: Record<CampaignStatusName, number> = { Active: 1, NotActive: 2, Completed: 3, Cancelled: 4 };

/** Fills §7.2 fields an older backend may not send yet. */
function normalizeRow(raw: CampaignHubRow): CampaignHubRow {
  const budget = num(raw.budget);
  const spent = num(raw.spent);
  return {
    ...raw,
    countries: arr(raw.countries),
    spent,
    spentIsEstimated: !!raw.spentIsEstimated,
    spentPercentage: num(raw.spentPercentage, pct(spent, budget)),
    remaining: num(raw.remaining, Math.max(budget - spent, 0)),
    daysElapsed: num(raw.daysElapsed),
    daysRemaining: num(raw.daysRemaining),
    customersCount: num(raw.customersCount),
    buyersCount: num(raw.buyersCount),
    appUserName: raw.appUserName ?? null,
  };
}

class HttpCampaignsGateway implements MarketingCampaignsGateway {
  constructor(private readonly api: ApiService) {}

  list(query: CampaignHubQuery): Observable<PagedResult<CampaignHubRow>> {
    return this.api.get<PagedResult<CampaignHubRow>>(CEP.list, { params: cleanParams(query), context: readCtx() }).pipe(map((p) => mapPage(p, normalizeRow)));
  }

  summary(query: CampaignHubQuery): Observable<CampaignsSummary> {
    const { pageIndex: _i, pageSize: _s, sort: _o, ...filters } = query;
    return this.api.get<CampaignsSummary>(CEP.summary, { params: cleanParams(filters), context: readCtx() });
  }

  get(id: number): Observable<CampaignHubRow> {
    // `getCampaignById` may answer without its own id (or as `campaignId`) —
    // keep the one we asked for so follow-up calls never send `undefined`.
    return this.api.get<CampaignHubRow>(CEP.byId(id), { context: readCtx() }).pipe(
      map((raw) => {
        const r = (raw ?? {}) as CampaignHubRow & { campaignId?: number; Id?: number };
        return normalizeRow({ ...r, id: num(r.id ?? r.campaignId ?? r.Id, id) });
      }),
    );
  }

  customers(id: number, query: CampaignCustomersQuery): Observable<PagedResult<CampaignCustomer>> {
    return this.api.get<PagedResult<CampaignCustomer>>(CEP.customers(id), { params: cleanParams(query), context: readCtx() }).pipe(map((p) => mapPage(p, (c) => c)));
  }

  performance(query: PerformanceQuery): Observable<CampaignPerformanceReport> {
    return this.api.get<CampaignPerformanceReport>(EP.performance, { params: cleanParams(query), context: readCtx() }).pipe(
      map((r) => ({
        ...r,
        rows: arr(r.rows).map((row) => ({ ...row, alerts: arr(row.alerts), costPerLead: numOrNull(row.costPerLead), costPerBuyer: numOrNull(row.costPerBuyer) })),
      })),
    );
  }

  funnel(campaignId: number, window: DateWindow): Observable<CampaignFunnel> {
    return this.api.get<CampaignFunnel>(EP.funnel(campaignId), { params: { ...window }, context: readCtx() }).pipe(
      map((f) => ({ ...f, stages: arr(f.stages), notBuyingReasons: arr(f.notBuyingReasons) })),
    );
  }
}

// ─── mock ───

interface LiveData {
  campaigns: Campaign[];
  leads: CustomerListItem[];
}

@Injectable({ providedIn: 'root' })
export class MockCampaignsGateway implements MarketingCampaignsGateway {
  private readonly db = inject(MarketingMockDb);
  private readonly live = inject(MockLiveDataService);
  private readonly campaignsApi = inject(CampaignsService);

  list(query: CampaignHubQuery): Observable<PagedResult<CampaignHubRow>> {
    return this.withLive((s, data) => {
      this.db.require('campaigns.view', s);
      const rows = this.filtered(data.campaigns, query).map((c) => this.withExtras(s, c, data.leads));
      const sort = query.sort ?? 'Newest';
      rows.sort((a, b) => {
        switch (sort) {
          case 'BudgetDesc':
            return b.budget - a.budget;
          case 'SpentDesc':
            return b.spent - a.spent;
          case 'LeadsDesc':
            return b.customersCount - a.customersCount;
          case 'BuyersDesc':
            return b.buyersCount - a.buyersCount;
          case 'Name':
            return a.name.localeCompare(b.name, 'ar');
          default:
            return (b.createdAt ?? b.startDate).localeCompare(a.createdAt ?? a.startDate) || b.id - a.id;
        }
      });
      return pageOf(rows, query.pageIndex, query.pageSize);
    });
  }

  summary(query: CampaignHubQuery): Observable<CampaignsSummary> {
    return this.withLive((s, data) => {
      this.db.require('campaigns.view', s);
      const list = this.filtered(data.campaigns, query);
      const spend = totalSpend(list, s.spend.filter((e) => !e.isDeleted), null);
      return {
        totalCampaigns: list.length,
        activeCampaigns: list.filter((c) => c.status === 'Active').length,
        totalBudget: list.reduce((a, c) => a + (Number(c.budget) || 0), 0),
        totalSpent: spend.spend,
        spentIsEstimated: spend.spendIsEstimated,
        leadsFromCampaigns: list.reduce((a, c) => a + leadsOf(c, data.leads).length, 0),
      };
    });
  }

  get(id: number): Observable<CampaignHubRow> {
    return forkJoin({ detail: this.campaignsApi.getById(id), leads: this.live.leads() }).pipe(
      switchMap(({ detail, leads }) =>
        mockReply(() => {
          const s = this.db.read();
          this.db.require('campaigns.view', s);
          return this.withExtras(s, detail as Campaign, leads);
        }, 120),
      ),
    );
  }

  customers(id: number, query: CampaignCustomersQuery): Observable<PagedResult<CampaignCustomer>> {
    return this.withLive((s, data) => {
      this.db.require('campaigns.view', s);
      const campaign = this.findCampaign(data, id);
      const q = query.search?.trim().toLowerCase();
      const rows = leadsOf(campaign, data.leads)
        .filter((l) => !query.status || leadStatus(l) === query.status)
        .filter((l) => !q || l.fullName.toLowerCase().includes(q) || (l.phone ?? '').includes(q))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map<CampaignCustomer>((l) => {
          const from = transferredAt(l);
          const minutes = firstContactMinutes(l);
          return {
            id: l.id,
            fullName: l.fullName,
            phone: l.phone,
            status: leadStatus(l),
            salesPersonId: l.salesPersonId ?? null,
            salesPersonName: l.salesPersonName,
            createdAt: l.createdAt,
            transferredAt: from,
            firstContactAt: from && minutes !== null ? new Date(Date.parse(from) + minutes * 60_000).toISOString() : null,
            notBuyingReasonCode: notBuyingCode(l),
          };
        });
      return pageOf(rows, query.pageIndex, query.pageSize);
    });
  }

  performance(query: PerformanceQuery): Observable<CampaignPerformanceReport> {
    return this.withLive((s, data) => {
      this.db.require('campaigns.view', s);
      if (!query.from || !query.to || query.from > query.to) throw { status: 400, message: 'حدد الفترة', fieldErrors: { from: ['الفترة مطلوبة'] }, reason: 'validation' };
      const window: DateWindow = { from: query.from, to: query.to };
      const entries = s.spend.filter((e) => !e.isDeleted);
      const q = query.search?.trim().toLowerCase();
      const rows: PerformanceRow[] = [];
      const allLeads: CustomerListItem[] = [];
      for (const c of data.campaigns) {
        if (query.channelSourceId && c.channelSourceId !== query.channelSourceId) continue;
        if (query.status && c.status !== query.status) continue;
        if (q && !c.name.toLowerCase().includes(q)) continue;
        const leads = leadsOf(c, data.leads).filter((l) => inWindow(l, window));
        const overlaps = rangesOverlap(dayOf(c.startDate), dayOf(c.endDate), window.from, window.to);
        if (!overlaps && !leads.length) continue;
        allLeads.push(...leads);
        const spend = campaignSpend(c, entries, window);
        const n = cohort(leads);
        const row: PerformanceRow = {
          campaignId: c.id,
          campaignName: c.name,
          status: c.status,
          channelSourceId: c.channelSourceId ?? null,
          channelSourceName: c.channelSource ?? null,
          budget: Number(c.budget) || 0,
          dailyBudget: Number(c.dailyBudget) || 0,
          spend: spend.spend,
          spendIsEstimated: spend.spendIsEstimated,
          ...n,
          costPerLead: ratio(spend.spend, n.leads),
          costPerBuyer: ratio(spend.spend, n.buyers),
          alerts: [],
        };
        row.alerts = this.alerts(s.settings, c, row, campaignSpend(c, entries, null).spend);
        rows.push(row);
      }
      rows.sort((a, b) => b.spend - a.spend);
      const totalsSpend = rows.reduce((a, r) => a + r.spend, 0);
      const n = cohort(allLeads);
      return {
        from: window.from,
        to: window.to,
        totals: {
          spend: Math.round(totalsSpend * 100) / 100,
          spendIsEstimated: rows.some((r) => r.spendIsEstimated && r.spend > 0),
          leads: n.leads,
          transferredToSales: n.transferredToSales,
          buyers: n.buyers,
          costPerLead: ratio(totalsSpend, n.leads),
          costPerBuyer: ratio(totalsSpend, n.buyers),
          conversionRate: n.conversionRate,
        },
        firstContact: firstContactStats(allLeads),
        rows,
      };
    });
  }

  funnel(campaignId: number, window: DateWindow): Observable<CampaignFunnel> {
    return this.withLive((s, data) => {
      this.db.require('campaigns.view', s);
      const c = this.findCampaign(data, campaignId);
      const leads = leadsOf(c, data.leads).filter((l) => inWindow(l, window));
      const transferred = leads.filter(isTransferred);
      const contacted = transferred.filter((l) => firstContactMinutes(l) !== null);
      const negotiating = leads.filter((l) => leadStatus(l) !== 'New');
      const buyers = leads.filter((l) => leadStatus(l) === 'Buyer');
      const counts: [CampaignFunnel['stages'][number]['key'], number][] = [
        ['Registered', leads.length],
        ['TransferredToSales', transferred.length],
        ['Contacted', contacted.length],
        ['Negotiating', negotiating.length],
        ['Buyer', buyers.length],
      ];
      const first = counts[0][1];
      return {
        campaignId: c.id,
        campaignName: c.name,
        stages: counts.map(([key, count], i) => ({
          key,
          count,
          percentOfFirst: i === 0 ? (first ? 100 : 0) : pct(count, first),
          dropOffPercent: i === 0 ? 0 : counts[i - 1][1] ? Math.round((1 - count / counts[i - 1][1]) * 10_000) / 100 : 0,
        })),
        notBuyers: leads.filter((l) => leadStatus(l) === 'NotBuyer').length,
        notBuyingReasons: notBuyingReasons(leads),
        firstContact: firstContactStats(leads),
      };
    });
  }

  // ── internals ──

  private withLive<T>(project: (s: MarketingMockState, data: LiveData) => T): Observable<T> {
    return forkJoin({ campaigns: this.live.campaigns(), leads: this.live.leads() }).pipe(switchMap((data) => mockReply(() => project(this.db.read(), data), 150)));
  }

  private filtered(campaigns: Campaign[], query: CampaignHubQuery): Campaign[] {
    const q = query.search?.trim().toLowerCase();
    const status = query.status ? (Object.entries(CAMPAIGN_STATUS_CODES).find(([, code]) => code === Number(query.status))?.[0] as CampaignStatusName | undefined) : undefined;
    return campaigns
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.description ?? '').toLowerCase().includes(q))
      .filter((c) => !status || c.status === status)
      .filter((c) => !query.channelSourceId || c.channelSourceId === query.channelSourceId)
      .filter((c) => !query.gender || query.gender === 'All' || c.gender === query.gender);
  }

  private findCampaign(data: LiveData, id: number): Campaign {
    const c = data.campaigns.find((x) => x.id === id);
    if (!c) fail(404, 'not_found', 'الحملة مش موجودة');
    return c!;
  }

  private withExtras(s: MarketingMockState, c: Campaign, leads: CustomerListItem[]): CampaignHubRow {
    const today = cairoToday();
    const start = dayOf(c.startDate);
    const end = dayOf(c.endDate);
    const spend = campaignSpend(c, s.spend.filter((e) => !e.isDeleted), null, today);
    const own = leadsOf(c, leads);
    const budget = Number(c.budget) || 0;
    const extras: CampaignHubExtras = {
      spent: spend.spend,
      spentIsEstimated: spend.spendIsEstimated,
      spentPercentage: pct(spend.spend, budget),
      remaining: Math.max(budget - spend.spend, 0),
      daysElapsed: today < start ? 0 : Math.min(diffDays(start, today > end ? end : today) + 1, diffDays(start, end) + 1),
      daysRemaining: today > end ? 0 : diffDays(today < start ? start : today, end),
      customersCount: own.length,
      buyersCount: own.filter((l) => leadStatus(l) === 'Buyer').length,
      appUserName: c.appUserName ?? null,
    };
    return { ...c, countries: c.countries ?? [], ...extras };
  }

  private alerts(settings: MarketingSettings, c: Campaign, row: PerformanceRow, lifetimeSpend: number): PerformanceAlert[] {
    const out: PerformanceAlert[] = [];
    const today = cairoToday();
    const running = c.status === 'Active' && dayOf(c.startDate) <= today;
    const runDays = running ? diffDays(dayOf(c.startDate), today) : 0;
    if (running && runDays >= settings.noLeadsAfterDays && row.leads === 0) out.push({ code: 'NoLeads', severity: 'Critical', value: runDays, threshold: settings.noLeadsAfterDays });
    if (row.leads >= 20 && row.conversionRate < settings.lowConversionPercent) out.push({ code: 'LowConversion', severity: 'Warning', value: row.conversionRate, threshold: settings.lowConversionPercent });
    if (settings.maxCostPerLead != null && row.costPerLead != null && row.costPerLead > settings.maxCostPerLead) out.push({ code: 'HighCostPerLead', severity: 'Warning', value: row.costPerLead, threshold: settings.maxCostPerLead });
    if (settings.maxCostPerBuyer != null && row.costPerBuyer != null && row.costPerBuyer > settings.maxCostPerBuyer) out.push({ code: 'HighCostPerBuyer', severity: 'Warning', value: row.costPerBuyer, threshold: settings.maxCostPerBuyer });
    if (row.budget > 0 && lifetimeSpend > row.budget) out.push({ code: 'OverBudget', severity: 'Critical', value: lifetimeSpend, threshold: row.budget });
    const left = diffDays(today, dayOf(c.endDate));
    if (c.status === 'Active' && left >= 0 && left <= settings.campaignEndingSoonDays) out.push({ code: 'EndingSoon', severity: 'Warning', value: left, threshold: settings.campaignEndingSoonDays });
    return out;
  }
}

@Injectable({ providedIn: 'root' })
export class MarketingCampaignsService {
  private readonly http = new HttpCampaignsGateway(inject(ApiService));
  private readonly mock = inject(MockCampaignsGateway);
  private readonly live = inject(MockLiveDataService);

  get gateway(): MarketingCampaignsGateway {
    return isMocked('marketingAnalytics') ? this.mock : this.http;
  }

  /** Call after a campaign create / update / delete (`CampaignsService`) so mocked reads see it. */
  campaignsChanged(): void {
    this.live.invalidate();
  }
}
