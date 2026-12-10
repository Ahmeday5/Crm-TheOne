import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, from, map, of, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { addDays, addMonths, cairoDayOf, cairoToday, diffDays, firstDayOfMonth, inclusiveDays, lastDayOfMonth, monthOf, serverInstantToIso } from '../../../core/utils/cairo-time.util';
import { Campaign, ChannelSource, CustomerListItem } from '../../../shared/models';
import { CustomersService } from '../../leads/services/customers.service';
import { fetchAllPages } from '../../leads/utils/fetch-all-pages.util';
import { ChannelSourcesService } from '../../marketing-campaigns/services/channel-sources.service';
import { CompetitorDto } from '../../sales-playbook/data/sales-playbook.dto';
import {
  CompetitorInsights,
  DateWindow,
  KpiDelta,
  LeadListQuery,
  LeadStats,
  LeadStatsQuery,
  MarketingOverview,
  MarketingReport,
  PagedResult,
  ReportKey,
  ReportKpi,
  ReportQuery,
  ReportRow,
  SalesAnalysis,
  SalesAnalysisCustomer,
  SalesAnalysisCustomersQuery,
  SalesAnalysisQuery,
} from '../models';
import { campaignSpend, totalSpend } from '../utils/spend.util';
import { MockBudgetGateway } from './budget.gateway';
import { MockCampaignsGateway } from './campaigns.gateway';
import { arr, cleanParams, mapPage, pageOf, pct, ratio, readCtx } from './marketing-http.util';
import { cohort, firstContactMinutes, firstContactStats, inWindow, isTransferred, leadDay, leadStatus, leadsOf, notBuyingCode, notBuyingReasons, transferredAt } from './mock/lead-analytics';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { MarketingMockState } from './mock/marketing-mock.records';
import { MockLiveDataService } from './mock/mock-live-data.service';
import { isTaskOverdue } from './work.gateway';

/**
 * §6 overview, §9 lead stats, §22 reports, §23 sales analysis, §24 competitor
 * insights — flag `marketingAnalytics`.
 */
export interface MarketingAnalyticsGateway {
  overview(window: DateWindow): Observable<MarketingOverview>;
  leadStats(query: LeadStatsQuery): Observable<LeadStats>;
  /** §9 `getLeadCustomer` + `CampaignId`. */
  leads(query: LeadListQuery, force?: boolean): Observable<PagedResult<CustomerListItem>>;
  report(key: ReportKey, query: ReportQuery): Observable<MarketingReport>;
  exportReport(key: ReportKey, window: DateWindow): Observable<{ blob: Blob; fileName: string }>;
  salesAnalysis(query: SalesAnalysisQuery): Observable<SalesAnalysis>;
  salesAnalysisCustomers(query: SalesAnalysisCustomersQuery): Observable<PagedResult<SalesAnalysisCustomer>>;
  competitorInsights(days: number): Observable<CompetitorInsights>;
}

const EP = API_ENDPOINTS.marketingHub;
const MAX_RANGE_DAYS = 366;

class HttpAnalyticsGateway implements MarketingAnalyticsGateway {
  constructor(
    private readonly api: ApiService,
    private readonly customers: CustomersService,
  ) {}

  leads(query: LeadListQuery, force = false): Observable<PagedResult<CustomerListItem>> {
    return this.customers.list(query, force);
  }

  overview(window: DateWindow): Observable<MarketingOverview> {
    return this.api.get<MarketingOverview>(EP.overview, { params: { ...window }, context: readCtx() }).pipe(
      map((o) => ({ ...o, dailyLeads: arr(o.dailyLeads), sources: arr(o.sources), topCampaigns: arr(o.topCampaigns), latestLeads: arr(o.latestLeads) })),
    );
  }

  leadStats(query: LeadStatsQuery): Observable<LeadStats> {
    return this.api.get<LeadStats>(API_ENDPOINTS.customers.leadStats, { params: cleanParams(query), context: readCtx() });
  }

  report(key: ReportKey, query: ReportQuery): Observable<MarketingReport> {
    return this.api.get<MarketingReport>(EP.report(key), { params: cleanParams(query), context: readCtx() }).pipe(
      map((r) => ({ ...r, kpis: arr(r.kpis), rows: mapPage(r.rows, (x) => x) })),
    );
  }

  exportReport(key: ReportKey, window: DateWindow): Observable<{ blob: Blob; fileName: string }> {
    return this.api
      .get<Blob>(EP.reportExport(key), { params: { ...window }, responseType: 'blob', skipUnwrap: true, context: readCtx() })
      .pipe(map((blob) => ({ blob, fileName: `${key}-${window.from}-${window.to}.xlsx` })));
  }

  salesAnalysis(query: SalesAnalysisQuery): Observable<SalesAnalysis> {
    return this.api.get<SalesAnalysis>(EP.salesAnalysis, { params: cleanParams(query), context: readCtx() }).pipe(
      map((a) => ({ ...a, notBuyingReasons: arr(a.notBuyingReasons), bySource: arr(a.bySource) })),
    );
  }

  salesAnalysisCustomers(query: SalesAnalysisCustomersQuery): Observable<PagedResult<SalesAnalysisCustomer>> {
    return this.api
      .get<PagedResult<SalesAnalysisCustomer>>(EP.salesAnalysisCustomers, { params: cleanParams(query), context: readCtx() })
      .pipe(map((p) => mapPage(p, (x) => x)));
  }

  competitorInsights(days: number): Observable<CompetitorInsights> {
    return this.api.get<CompetitorInsights>(EP.competitorsInsights, { params: { days }, context: readCtx() }).pipe(
      map((c) => ({ ...c, lostByCampaign: arr(c.lostByCampaign), lostByCompetitor: arr(c.lostByCompetitor), mentions: arr(c.mentions), recentLost: arr(c.recentLost) })),
    );
  }
}

// ─── mock ───

interface Live {
  campaigns: Campaign[];
  leads: CustomerListItem[];
  sources: ChannelSource[];
}

const REPORT_KPI_FORMATS: Record<string, ReportKpi['format']> = {
  spend: 'Currency',
  costPerLead: 'Currency',
  costPerBuyer: 'Currency',
  revenue: 'Currency',
  totalBudget: 'Currency',
  approvedSpent: 'Currency',
  remaining: 'Currency',
  conversionRate: 'Percent',
  usagePercent: 'Percent',
  teamCompletionRate: 'Percent',
  roiPercent: 'Percent',
  avgFirstContactMinutes: 'Minutes',
};

function kpis(values: Record<string, number | null>): ReportKpi[] {
  return Object.entries(values).map(([key, value]) => ({ key, value, format: REPORT_KPI_FORMATS[key] ?? 'Number' }));
}

function delta(value: number | null, previous: number | null): KpiDelta {
  return { value, previous, changePercent: value !== null && previous ? Math.round(((value - previous) / previous) * 10_000) / 100 : null };
}

/** Last Buyer / NotBuyer status change, else creation. */
function closedAt(l: CustomerListItem): string {
  const change = (l.activities ?? [])
    .filter((a) => a.activityType === 'StatusChanged' && (a.toStatus === 'Buyer' || a.toStatus === 'NotBuyer'))
    .map((a) => serverInstantToIso(a.createdAt) ?? a.createdAt)
    .sort()
    .at(-1);
  return change ?? serverInstantToIso(l.createdAt) ?? l.createdAt;
}

function checkRange(w: DateWindow): void {
  if (!w.from || !w.to || w.from > w.to) throw { status: 400, message: 'حدد الفترة', fieldErrors: { from: ['الفترة مطلوبة'] }, reason: 'validation' };
  if (inclusiveDays(w.from, w.to) > MAX_RANGE_DAYS) fail(400, 'range_too_long', 'الفترة لازم تكون سنة بالكتير');
}

function monthsIn(w: DateWindow): { year: number; month: number }[] {
  const out: { year: number; month: number }[] = [];
  for (let m = monthOf(w.from); m <= monthOf(w.to); m = addMonths(m, 1)) {
    out.push({ year: Number(m.slice(0, 4)), month: Number(m.slice(5, 7)) });
  }
  return out;
}

@Injectable({ providedIn: 'root' })
export class MockAnalyticsGateway implements MarketingAnalyticsGateway {
  private readonly db = inject(MarketingMockDb);
  private readonly live = inject(MockLiveDataService);
  private readonly sourcesApi = inject(ChannelSourcesService);
  private readonly budgetMock = inject(MockBudgetGateway);
  private readonly campaignsMock = inject(MockCampaignsGateway);
  private readonly customers = inject(CustomersService);

  overview(window: DateWindow): Observable<MarketingOverview> {
    const today = cairoToday();
    const s0 = this.db.read();
    const budget$ = this.db.can('budget.view', s0)
      ? this.budgetMock.month(Number(today.slice(0, 4)), Number(today.slice(5, 7))).pipe(catchError(() => of(null)))
      : of(null);
    return forkJoin({ live: this.liveData(), budget: budget$ }).pipe(
      switchMap(({ live, budget }) =>
        mockReply(() => {
          const s = this.db.read();
          this.db.requireHub(s);
          checkRange(window);
          const len = inclusiveDays(window.from, window.to);
          const prev: DateWindow = { from: addDays(window.from, -len), to: addDays(window.from, -1) };
          const entries = s.spend.filter((e) => !e.isDeleted);
          const figures = (w: DateWindow) => {
            const leads = live.leads.filter((l) => inWindow(l, w));
            const n = cohort(leads);
            const spend = totalSpend(live.campaigns, entries, w);
            return { n, spend };
          };
          const cur = figures(window);
          const old = figures(prev);

          const dailyFrom = addDays(window.to, -29);
          const daily = Array.from({ length: 30 }, (_, i) => ({ date: addDays(dailyFrom, i), count: 0 }));
          for (const l of live.leads) {
            const d = leadDay(l);
            const i = diffDays(dailyFrom, d);
            if (i >= 0 && i < 30) daily[i].count++;
          }

          const windowLeads = live.leads.filter((l) => inWindow(l, window));
          const bySource = new Map<string, CustomerListItem[]>();
          for (const l of windowLeads) {
            const key = l.source?.trim() || '—';
            bySource.set(key, [...(bySource.get(key) ?? []), l]);
          }

          const me = this.db.me(s).id;
          const viewAll = this.db.can('tasks.viewAll', s);
          const myTasks = s.tasks.filter((t) => !t.isDeleted && (viewAll || t.assigneeId === me));
          return {
            from: window.from,
            to: window.to,
            kpis: {
              leads: delta(cur.n.leads, old.n.leads),
              transferredToSales: delta(cur.n.transferredToSales, old.n.transferredToSales),
              buyers: delta(cur.n.buyers, old.n.buyers),
              conversionRate: delta(cur.n.conversionRate, old.n.conversionRate),
              campaignSpend: delta(cur.spend.spend, old.spend.spend),
              costPerLead: delta(ratio(cur.spend.spend, cur.n.leads), ratio(old.spend.spend, old.n.leads)),
              costPerBuyer: delta(ratio(cur.spend.spend, cur.n.buyers), ratio(old.spend.spend, old.n.buyers)),
            },
            activeCampaigns: live.campaigns.filter((c) => c.status === 'Active').length,
            spendIsEstimated: cur.spend.spendIsEstimated,
            dailyLeads: daily,
            attention: {
              overdueTasks: myTasks.filter((t) => isTaskOverdue(t)).length,
              tasksDueToday: myTasks.filter((t) => t.dueDate && cairoDayOf(t.dueDate) === today && t.status !== 'Completed' && t.status !== 'Cancelled').length,
              overduePosts: s.content.filter((c) => !c.isDeleted && c.scheduledAt && Date.parse(c.scheduledAt) < Date.now() && c.status !== 'Published').length,
              postsAwaitingApproval: s.content.filter((c) => !c.isDeleted && c.status === 'InReview').length,
              newRequests: this.db.can('requests.manage', s) ? s.requests.filter((r) => !r.isDeleted && r.status === 'New').length : 0,
              budget: budget
                ? { year: budget.year, month: budget.month, isSet: budget.isSet, totalBudget: budget.totalBudget, approvedSpent: budget.approvedSpent, usagePercent: budget.usagePercent, level: budget.level }
                : null,
              pendingExpenses: budget ? { count: budget.pendingCount, amount: budget.pendingAmount } : null,
            },
            sources: [...bySource]
              .map(([name, leads]) => {
                const n = cohort(leads);
                return { channelSourceId: this.sourceId(live, name), sourceName: name, leads: n.leads, buyers: n.buyers, conversionRate: n.conversionRate };
              })
              .sort((a, b) => b.leads - a.leads),
            topCampaigns: live.campaigns
              .map((c) => {
                const leads = leadsOf(c, windowLeads);
                const n = cohort(leads);
                const spend = campaignSpend(c, entries, window);
                return { campaignId: c.id, campaignName: c.name, status: c.status, leads: n.leads, buyers: n.buyers, spend: spend.spend, spendIsEstimated: spend.spendIsEstimated, costPerBuyer: ratio(spend.spend, n.buyers) };
              })
              .filter((c) => c.leads > 0)
              .sort((a, b) => b.buyers - a.buyers || b.leads - a.leads)
              .slice(0, 5),
            latestLeads: [...live.leads]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 8)
              .map((l) => ({
                id: l.id,
                fullName: l.fullName,
                phone: l.phone,
                source: l.source,
                campaignName: l.campaignName,
                status: leadStatus(l),
                salesPersonName: l.salesPersonName,
                createdAt: serverInstantToIso(l.createdAt) ?? l.createdAt,
              })),
          };
        }, 200),
      ),
    );
  }

  /**
   * The real list for every filter the server already has; `CampaignId` is
   * emulated by pulling every matching page and filtering on the campaign name
   * (list rows carry no campaign id yet).
   */
  leads(query: LeadListQuery, force = false): Observable<PagedResult<CustomerListItem>> {
    const { CampaignId, ...rest } = query;
    if (!CampaignId) return this.customers.list(rest, force);
    return this.live.campaigns().pipe(
      switchMap((campaigns) => {
        const name = campaigns.find((c) => c.id === CampaignId)?.name;
        if (!name) return of({ pageIndex: rest.PageIndex ?? 1, pageSize: rest.PageSize ?? 10, count: 0, data: [] } as PagedResult<CustomerListItem>);
        return from(fetchAllPages((PageIndex, PageSize) => this.customers.list({ ...rest, PageIndex, PageSize }, force))).pipe(
          map((rows) => pageOf(rows.filter((r) => r.campaignName === name), rest.PageIndex, rest.PageSize)),
        );
      }),
    );
  }

  leadStats(query: LeadStatsQuery): Observable<LeadStats> {
    return this.liveData().pipe(
      switchMap((live) =>
        mockReply(() => {
          const q = query.Search?.trim().toLowerCase();
          const campaign = query.CampaignId ? live.campaigns.find((c) => c.id === query.CampaignId) : null;
          const sourceName = query.SourceId ? live.sources.find((x) => x.id === query.SourceId)?.name : null;
          const w = query.From && query.To ? { from: query.From, to: query.To } : null;
          const leads = (campaign ? leadsOf(campaign, live.leads) : live.leads)
            .filter((l) => !sourceName || l.source === sourceName)
            .filter((l) => !q || l.fullName.toLowerCase().includes(q) || (l.phone ?? '').includes(q))
            .filter((l) => inWindow(l, w));
          return {
            total: leads.length,
            new: leads.filter((l) => leadStatus(l) === 'New' && !isTransferred(l)).length,
            transferredToSales: leads.filter(isTransferred).length,
            unassigned: leads.filter((l) => !l.salesPersonId && !l.salesPersonName).length,
          };
        }, 150),
      ),
    );
  }

  report(key: ReportKey, query: ReportQuery): Observable<MarketingReport> {
    const window: DateWindow = { from: query.from, to: query.to };
    return this.reportData(key, window).pipe(
      map(({ kpis, rows }) => ({ key, from: window.from, to: window.to, generatedAt: nowIso(), kpis, rows: pageOf(rows, query.pageIndex, query.pageSize) })),
    );
  }

  /** Mock export: CSV of all rows (the real endpoint returns xlsx). */
  exportReport(key: ReportKey, window: DateWindow): Observable<{ blob: Blob; fileName: string }> {
    return this.reportData(key, window).pipe(
      map(({ kpis, rows }) => {
        this.db.require('reports.export');
        const esc = (v: unknown) => `"${String(Array.isArray(v) ? v.join(' | ') : (v ?? '')).replace(/"/g, '""')}"`;
        const cols = rows.length ? Object.keys(rows[0]) : [];
        const lines = [...kpis.map((k) => [k.key, k.value].map(esc).join(',')), '', cols.map(esc).join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))];
        return { blob: new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileName: `${key}-${window.from}-${window.to}.csv` };
      }),
    );
  }

  salesAnalysis(query: SalesAnalysisQuery): Observable<SalesAnalysis> {
    return this.liveData().pipe(
      switchMap((live) =>
        mockReply(() => {
          this.db.require('reports.view');
          const leads = this.salesCohort(live, query);
          const groups = new Map<string, CustomerListItem[]>();
          for (const l of leads) {
            const k = l.source?.trim() || '—';
            groups.set(k, [...(groups.get(k) ?? []), l]);
          }
          const counts = (list: CustomerListItem[]) => {
            const buyers = list.filter((l) => leadStatus(l) === 'Buyer').length;
            const notBuyers = list.filter((l) => leadStatus(l) === 'NotBuyer').length;
            return { total: list.length, buyers, notBuyers, inProgress: list.length - buyers - notBuyers, conversionRate: pct(buyers, list.length) };
          };
          const all = counts(leads);
          return {
            kpis: { totalCustomers: all.total, buyers: all.buyers, notBuyers: all.notBuyers, inProgress: all.inProgress, conversionRate: all.conversionRate },
            notBuyingReasons: notBuyingReasons(leads),
            bySource: [...groups].map(([name, list]) => ({ channelSourceId: this.sourceId(live, name), sourceName: name, ...counts(list) })).sort((a, b) => b.total - a.total),
          };
        }, 180),
      ),
    );
  }

  salesAnalysisCustomers(query: SalesAnalysisCustomersQuery): Observable<PagedResult<SalesAnalysisCustomer>> {
    return this.liveData().pipe(
      switchMap((live) =>
        mockReply(() => {
          this.db.require('reports.view');
          const outcome = query.outcome ?? 'Closed';
          const q = query.search?.trim().toLowerCase();
          const rows = this.salesCohort(live, query)
            .filter((l) => {
              const st = leadStatus(l);
              return outcome === 'Closed' ? st === 'Buyer' || st === 'NotBuyer' : st === outcome;
            })
            .filter((l) => !query.notBuyingReasonCode || notBuyingCode(l) === query.notBuyingReasonCode)
            .filter((l) => !q || l.fullName.toLowerCase().includes(q) || (l.phone ?? '').includes(q) || (l.campaignName ?? '').toLowerCase().includes(q))
            .map<SalesAnalysisCustomer>((l) => ({
              customerId: l.id,
              fullName: l.fullName,
              phone: l.phone,
              source: l.source,
              campaignName: l.campaignName,
              salesPersonName: l.salesPersonName,
              outcome: leadStatus(l) as 'Buyer' | 'NotBuyer',
              notBuyingReasonCode: notBuyingCode(l),
              notBuyerReason: l.notBuyerReason ?? null,
              closedAt: closedAt(l),
            }))
            .sort((a, b) => b.closedAt.localeCompare(a.closedAt));
          return pageOf(rows, query.pageIndex, query.pageSize);
        }, 180),
      ),
    );
  }

  competitorInsights(days: number): Observable<CompetitorInsights> {
    return forkJoin({ live: this.liveData(), competitors: this.live.competitors() }).pipe(
      switchMap(({ live, competitors }) =>
        mockReply(() => {
          this.db.require('reports.view');
          const d = Math.min(Math.max(Math.round(days) || 90, 30), 365);
          const since = Date.now() - d * 86_400_000;
          const lost = live.leads.filter((l) => notBuyingCode(l) === 'ChoseCompetitor' && Date.parse(closedAt(l)) >= since);
          const lostIds = new Set(lost.map((l) => l.id));
          const mentionsOf = (c: CompetitorDto) => c.mentions ?? [];

          const byCampaign = new Map<string, { campaignId: number | null; campaignName: string | null; count: number }>();
          for (const l of lost) {
            const name = l.campaignName ?? null;
            const id = name ? (live.campaigns.find((c) => c.name === name)?.id ?? null) : null;
            const k = name ?? '∅';
            const cur = byCampaign.get(k) ?? { campaignId: id, campaignName: name, count: 0 };
            cur.count++;
            byCampaign.set(k, cur);
          }
          return {
            days: d,
            totalLost: lost.length,
            lostByCampaign: [...byCampaign.values()].sort((a, b) => b.count - a.count),
            lostByCompetitor: competitors
              .map((c) => ({ competitorId: c.id, competitorName: c.name, count: new Set(mentionsOf(c).filter((m) => lostIds.has(m.customerId)).map((m) => m.customerId)).size }))
              .filter((x) => x.count > 0)
              .sort((a, b) => b.count - a.count),
            mentions: competitors
              .map((c) => {
                const inRange = mentionsOf(c).filter((m) => Date.parse(serverInstantToIso(m.createdAt) ?? m.createdAt) >= since);
                const last = inRange.map((m) => serverInstantToIso(m.createdAt) ?? m.createdAt).sort().at(-1) ?? null;
                return { competitorId: c.id, competitorName: c.name, mentionsCount: inRange.length, lastMentionAt: last };
              })
              .filter((x) => x.mentionsCount > 0)
              .sort((a, b) => b.mentionsCount - a.mentionsCount),
            recentLost: lost
              .sort((a, b) => closedAt(b).localeCompare(closedAt(a)))
              .slice(0, 20)
              .map((l) => ({
                customerId: l.id,
                fullName: l.fullName,
                campaignName: l.campaignName,
                salesPersonName: l.salesPersonName,
                competitorNames: competitors.filter((c) => mentionsOf(c).some((m) => m.customerId === l.id)).map((c) => c.name),
                lostAt: closedAt(l),
              })),
          };
        }, 180),
      ),
    );
  }

  // ── reports ──

  private reportData(key: ReportKey, w: DateWindow): Observable<{ kpis: ReportKpi[]; rows: ReportRow[] }> {
    const s0 = this.db.read();
    this.db.require('reports.view', s0);
    checkRange(w);
    switch (key) {
      case 'campaign-performance':
        return this.campaignsMock.performance({ from: w.from, to: w.to }).pipe(
          map((r) => ({
            kpis: kpis({ spend: r.totals.spend, leads: r.totals.leads, buyers: r.totals.buyers, costPerLead: r.totals.costPerLead, costPerBuyer: r.totals.costPerBuyer, conversionRate: r.totals.conversionRate }),
            rows: r.rows.map((x) => ({
              campaignId: x.campaignId,
              campaignName: x.campaignName,
              status: x.status,
              channelSourceName: x.channelSourceName,
              spend: x.spend,
              spendIsEstimated: x.spendIsEstimated,
              leads: x.leads,
              buyers: x.buyers,
              costPerLead: x.costPerLead,
              costPerBuyer: x.costPerBuyer,
              conversionRate: x.conversionRate,
            })),
          })),
        );
      case 'budget':
        return forkJoin(monthsIn(w).map((m) => this.budgetMock.month(m.year, m.month))).pipe(
          map((months) => {
            const total = months.reduce((a, m) => a + m.totalBudget, 0);
            const spent = months.reduce((a, m) => a + m.approvedSpent, 0);
            return {
              kpis: kpis({ totalBudget: total, approvedSpent: spent, remaining: Math.max(total - spent, 0), usagePercent: pct(spent, total) }),
              rows: months.map((m) => ({ year: m.year, month: m.month, totalBudget: m.totalBudget, approvedSpent: m.approvedSpent, remaining: m.remaining, usagePercent: m.usagePercent, level: m.level })),
            };
          }),
        );
      case 'team':
      case 'content':
        return mockReply(() => (key === 'team' ? this.teamReport(this.db.read(), w) : this.contentReport(this.db.read(), w)), 150);
      default:
        return this.liveData().pipe(switchMap((live) => mockReply(() => this.liveReport(key, live, this.db.read(), w), 180)));
    }
  }

  private liveReport(key: ReportKey, live: Live, s: MarketingMockState, w: DateWindow): { kpis: ReportKpi[]; rows: ReportRow[] } {
    const leads = live.leads.filter((l) => inWindow(l, w));
    const entries = s.spend.filter((e) => !e.isDeleted);
    switch (key) {
      case 'leads': {
        const n = cohort(leads);
        return {
          kpis: kpis({ leads: n.leads, transferredToSales: n.transferredToSales, unassigned: leads.filter((l) => !l.salesPersonId && !l.salesPersonName).length, buyers: n.buyers }),
          rows: [...leads]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((l) => ({ customerId: l.id, fullName: l.fullName, phone: l.phone, source: l.source, campaignName: l.campaignName, status: leadStatus(l), salesPersonName: l.salesPersonName, createdAt: serverInstantToIso(l.createdAt) ?? l.createdAt })),
        };
      }
      case 'lead-sources': {
        const groups = new Map<string, CustomerListItem[]>();
        for (const l of leads) {
          const k = l.source?.trim() || '—';
          groups.set(k, [...(groups.get(k) ?? []), l]);
        }
        const n = cohort(leads);
        return {
          kpis: kpis({ leads: n.leads, buyers: n.buyers, conversionRate: n.conversionRate }),
          rows: [...groups]
            .map(([name, list]) => {
              const g = cohort(list);
              const spend = totalSpend(live.campaigns.filter((c) => c.channelSource === name), entries, w).spend;
              return { channelSourceId: this.sourceId(live, name), sourceName: name, leads: g.leads, buyers: g.buyers, conversionRate: g.conversionRate, spend, costPerLead: ratio(spend, g.leads) };
            })
            .sort((a, b) => (b.leads as number) - (a.leads as number)),
        };
      }
      case 'sales-handoff': {
        const handed = leads.filter(isTransferred);
        const fc = firstContactStats(handed);
        return {
          kpis: kpis({ transferredToSales: handed.length, contacted: fc.measured, avgFirstContactMinutes: fc.avgMinutes, buyers: handed.filter((l) => leadStatus(l) === 'Buyer').length }),
          rows: handed
            .map((l) => {
              const at = transferredAt(l);
              const mins = firstContactMinutes(l);
              return {
                customerId: l.id,
                fullName: l.fullName,
                campaignName: l.campaignName,
                salesPersonName: l.salesPersonName,
                transferredAt: at,
                firstContactAt: at && mins !== null ? new Date(Date.parse(at) + mins * 60_000).toISOString() : null,
                firstContactMinutes: mins,
                status: leadStatus(l),
                notBuyingReasonCode: notBuyingCode(l),
              };
            })
            .sort((a, b) => (b.transferredAt ?? '').localeCompare(a.transferredAt ?? '')),
        };
      }
      default: {
        // roi — per month inside the window
        const rows = monthsIn(w).map(({ year, month }) => {
          const ym = `${year}-${String(month).padStart(2, '0')}`;
          const first = firstDayOfMonth(ym);
          const last = lastDayOfMonth(ym);
          const monthWindow: DateWindow = { from: first < w.from ? w.from : first, to: last > w.to ? w.to : last };
          const ml = live.leads.filter((l) => inWindow(l, monthWindow));
          const n = cohort(ml);
          const spend = totalSpend(live.campaigns, entries, monthWindow).spend;
          return { year, month, spend, leads: n.leads, buyers: n.buyers, costPerLead: ratio(spend, n.leads), costPerBuyer: ratio(spend, n.buyers), revenue: null, roiPercent: null };
        });
        const spend = rows.reduce((a, r) => a + r.spend, 0);
        const buyers = rows.reduce((a, r) => a + r.buyers, 0);
        return { kpis: kpis({ spend, buyers, costPerBuyer: ratio(spend, buyers), revenue: null, roiPercent: null }), rows };
      }
    }
  }

  private teamReport(s: MarketingMockState, w: DateWindow): { kpis: ReportKpi[]; rows: ReportRow[] } {
    const inW = (iso: string | null) => !!iso && cairoDayOf(iso) >= w.from && cairoDayOf(iso) <= w.to;
    const months = monthsIn(w);
    const rows = this.db.team(s).map((u) => {
      const tasks = s.tasks.filter((t) => !t.isDeleted && t.assigneeId === u.id && t.status !== 'Cancelled' && (inW(t.dueDate) || inW(t.createdAt)));
      const done = tasks.filter((t) => t.status === 'Completed');
      const onTime = done.filter((t) => !t.dueDate || (t.completedAt && t.completedAt <= t.dueDate));
      const ratings = s.ratings.filter((r) => r.userId === u.id && months.some((m) => m.year === r.year && m.month === r.month));
      return {
        userId: u.id,
        fullName: u.fullName,
        title: u.title,
        tasksTotal: tasks.length,
        tasksCompleted: done.length,
        completionRate: pct(done.length, tasks.length),
        overdue: tasks.filter((t) => isTaskOverdue(t)).length,
        onTimeRate: pct(onTime.length, done.length),
        postsPublished: s.content.filter((c) => !c.isDeleted && c.ownerId === u.id && c.status === 'Published' && inW(c.publishedAt)).length,
        avgRating: ratings.length ? Math.round((ratings.reduce((a, r) => a + r.stars, 0) / ratings.length) * 10) / 10 : null,
      };
    });
    const total = rows.reduce((a, r) => a + r.tasksTotal, 0);
    const done = rows.reduce((a, r) => a + r.tasksCompleted, 0);
    return {
      kpis: kpis({ tasksCompleted: done, teamCompletionRate: pct(done, total), overdueTasks: rows.reduce((a, r) => a + r.overdue, 0), postsPublished: rows.reduce((a, r) => a + r.postsPublished, 0) }),
      rows: rows.sort((a, b) => b.completionRate - a.completionRate),
    };
  }

  private contentReport(s: MarketingMockState, w: DateWindow): { kpis: ReportKpi[]; rows: ReportRow[] } {
    const inW = (iso: string | null) => !!iso && cairoDayOf(iso) >= w.from && cairoDayOf(iso) <= w.to;
    const posts = s.content.filter((c) => !c.isDeleted && (inW(c.scheduledAt) || inW(c.publishedAt)));
    return {
      kpis: kpis({
        scheduled: posts.filter((c) => c.status === 'Scheduled').length,
        published: posts.filter((c) => c.status === 'Published').length,
        overdue: posts.filter((c) => c.scheduledAt && Date.parse(c.scheduledAt) < Date.now() && c.status !== 'Published').length,
      }),
      rows: posts
        .sort((a, b) => (a.scheduledAt ?? a.publishedAt ?? '').localeCompare(b.scheduledAt ?? b.publishedAt ?? ''))
        .map((c) => ({ contentId: c.id, title: c.title, platforms: [...c.platforms], contentType: c.contentType, status: c.status, scheduledAt: c.scheduledAt, publishedAt: c.publishedAt, ownerName: this.db.userRef(s, c.ownerId)?.fullName ?? null })),
    };
  }

  // ── internals ──

  private liveData(): Observable<Live> {
    return forkJoin({ campaigns: this.live.campaigns(), leads: this.live.leads(), sources: this.sourcesApi.list().pipe(catchError(() => of([] as ChannelSource[]))) });
  }

  private sourceId(live: Live, name: string): number {
    return live.sources.find((x) => x.name === name)?.id ?? 0;
  }

  /** §23: marketing leads handed to sales, by transfer date when a window is given. */
  private salesCohort(live: Live, query: SalesAnalysisQuery): CustomerListItem[] {
    const sourceName = query.channelSourceId ? live.sources.find((x) => x.id === query.channelSourceId)?.name : null;
    const campaign = query.campaignId ? live.campaigns.find((c) => c.id === query.campaignId) : null;
    return (campaign ? leadsOf(campaign, live.leads) : live.leads)
      .filter(isTransferred)
      .filter((l) => !sourceName || l.source === sourceName)
      .filter((l) => {
        if (!query.from && !query.to) return true;
        const at = transferredAt(l);
        const d = at ? cairoDayOf(at) : leadDay(l);
        return (!query.from || d >= query.from) && (!query.to || d <= query.to);
      });
  }
}

@Injectable({ providedIn: 'root' })
export class MarketingAnalyticsService {
  private readonly http = new HttpAnalyticsGateway(inject(ApiService), inject(CustomersService));
  private readonly mock = inject(MockAnalyticsGateway);

  get gateway(): MarketingAnalyticsGateway {
    return isMocked('marketingAnalytics') ? this.mock : this.http;
  }
}
