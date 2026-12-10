import { PagedResult } from '../../../shared/models/paged-result.model';
import { CustomerStatusName, NotBuyingCode, NotBuyingReasonCount } from './common.models';

// ─── §22 reports ───

export const REPORT_KEYS = ['campaign-performance', 'leads', 'lead-sources', 'sales-handoff', 'budget', 'team', 'content', 'roi'] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export type KpiFormat = 'Number' | 'Currency' | 'Percent' | 'Minutes';

export interface ReportKpi {
  key: string;
  value: number | null;
  format: KpiFormat;
}

/** Rows are typed per report key (§22.1 table) — see `REPORT_COLUMNS` in the reports page. */
export type ReportRow = Record<string, string | number | boolean | string[] | null>;

export interface MarketingReport {
  key: ReportKey;
  from: string;
  to: string;
  generatedAt: string;
  kpis: ReportKpi[];
  rows: PagedResult<ReportRow>;
}

export interface ReportQuery {
  from: string;
  to: string;
  pageIndex?: number;
  pageSize?: number;
}

// ─── §23 sales analysis ───

export interface SalesAnalysis {
  kpis: { totalCustomers: number; buyers: number; notBuyers: number; inProgress: number; conversionRate: number };
  notBuyingReasons: NotBuyingReasonCount[];
  bySource: {
    channelSourceId: number;
    sourceName: string;
    total: number;
    buyers: number;
    notBuyers: number;
    inProgress: number;
    conversionRate: number;
  }[];
}

export interface SalesAnalysisQuery {
  from?: string | null;
  to?: string | null;
  channelSourceId?: number | null;
  campaignId?: number | null;
}

export type SalesOutcome = 'Closed' | 'Buyer' | 'NotBuyer';

export interface SalesAnalysisCustomer {
  customerId: number;
  fullName: string;
  phone: string;
  source: string | null;
  campaignName: string | null;
  salesPersonName: string | null;
  outcome: Extract<CustomerStatusName, 'Buyer' | 'NotBuyer'>;
  notBuyingReasonCode: NotBuyingCode | null;
  notBuyerReason: string | null;
  closedAt: string;
}

export interface SalesAnalysisCustomersQuery extends SalesAnalysisQuery {
  outcome?: SalesOutcome | null;
  search?: string | null;
  notBuyingReasonCode?: NotBuyingCode | null;
  pageIndex?: number;
  pageSize?: number;
}

// ─── §24 competitors ───

export interface CompetitorInsights {
  days: number;
  totalLost: number;
  lostByCampaign: { campaignId: number | null; campaignName: string | null; count: number }[];
  lostByCompetitor: { competitorId: number; competitorName: string; count: number }[];
  mentions: { competitorId: number; competitorName: string; mentionsCount: number; lastMentionAt: string | null }[];
  recentLost: {
    customerId: number;
    fullName: string;
    campaignName: string | null;
    salesPersonName: string | null;
    competitorNames: string[];
    lostAt: string;
  }[];
}
