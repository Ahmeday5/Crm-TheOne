import {
  AdCallToAction,
  AdObjective,
  AdStatus,
  CampaignStatusName,
  CustomerStatusName,
  FirstContactStats,
  IntegrationProvider,
  KpiDelta,
  NotBuyingCode,
  NotBuyingReasonCount,
  SpendSource,
  UserRef,
} from './common.models';
import { Campaign } from '../../../shared/models';

// ─── §6 overview ───

export interface OverviewBudget {
  year: number;
  month: number;
  isSet: boolean;
  totalBudget: number;
  approvedSpent: number;
  usagePercent: number;
  level: 'Ok' | 'Warning' | 'Exceeded';
}

export interface MarketingOverview {
  from: string;
  to: string;
  kpis: {
    leads: KpiDelta;
    transferredToSales: KpiDelta;
    buyers: KpiDelta;
    conversionRate: KpiDelta;
    campaignSpend: KpiDelta;
    costPerLead: KpiDelta;
    costPerBuyer: KpiDelta;
  };
  activeCampaigns: number;
  spendIsEstimated: boolean;
  dailyLeads: { date: string; count: number }[];
  attention: {
    overdueTasks: number;
    tasksDueToday: number;
    overduePosts: number;
    postsAwaitingApproval: number;
    newRequests: number;
    budget: OverviewBudget | null;
    pendingExpenses: { count: number; amount: number } | null;
  };
  sources: { channelSourceId: number; sourceName: string; leads: number; buyers: number; conversionRate: number }[];
  topCampaigns: {
    campaignId: number;
    campaignName: string;
    status: CampaignStatusName;
    leads: number;
    buyers: number;
    spend: number;
    spendIsEstimated: boolean;
    costPerBuyer: number | null;
  }[];
  latestLeads: {
    id: number;
    fullName: string;
    phone: string;
    source: string | null;
    campaignName: string | null;
    status: CustomerStatusName;
    salesPersonName: string | null;
    createdAt: string;
  }[];
}

// ─── §7 campaigns additions ───

export type CampaignSort = 'Newest' | 'BudgetDesc' | 'SpentDesc' | 'LeadsDesc' | 'BuyersDesc' | 'Name';
export type GenderFilter = 'All' | 'Male' | 'Female';

export interface CampaignHubQuery {
  pageIndex?: number;
  pageSize?: number;
  search?: string | null;
  status?: number | null;
  channelSourceId?: number | null;
  gender?: GenderFilter | null;
  sort?: CampaignSort | null;
}

/** §7.2 extra fields on each `GetAllCampaigns` row (merged onto the existing `Campaign`). */
export interface CampaignHubExtras {
  spent: number;
  spentIsEstimated: boolean;
  spentPercentage: number;
  remaining: number;
  daysElapsed: number;
  daysRemaining: number;
  customersCount: number;
  buyersCount: number;
  appUserName: string | null;
}

/** A `GetAllCampaigns` / `getCampaignById` row with the §7.2/7.4 additions. */
export type CampaignHubRow = Campaign & CampaignHubExtras;

/** §7.3 */
export interface CampaignsSummary {
  totalCampaigns: number;
  activeCampaigns: number;
  totalBudget: number;
  totalSpent: number;
  spentIsEstimated: boolean;
  leadsFromCampaigns: number;
}

/** §7.5 */
export interface CampaignCustomer {
  id: number;
  fullName: string;
  phone: string;
  status: CustomerStatusName;
  salesPersonId: string | null;
  salesPersonName: string | null;
  createdAt: string;
  transferredAt: string | null;
  firstContactAt: string | null;
  notBuyingReasonCode: NotBuyingCode | null;
}

export interface CampaignCustomersQuery {
  pageIndex?: number;
  pageSize?: number;
  search?: string | null;
  status?: CustomerStatusName | null;
}

/** §7.6 */
export interface SpendEntry {
  id: number;
  campaignId: number;
  date: string;
  amount: number;
  source: SpendSource;
  note: string | null;
  adId: number | null;
  expenseId: number | null;
  createdBy: UserRef | null;
  createdAt: string;
}

export interface SpendEntryInput {
  date: string;
  amount: number;
  note: string | null;
}

// ─── §8 performance ───

export type PerformanceAlertCode = 'NoLeads' | 'LowConversion' | 'HighCostPerLead' | 'HighCostPerBuyer' | 'OverBudget' | 'EndingSoon';

export interface PerformanceAlert {
  code: PerformanceAlertCode;
  severity: 'Warning' | 'Critical';
  value: number | null;
  threshold: number | null;
}

export interface PerformanceRow {
  campaignId: number;
  campaignName: string;
  status: CampaignStatusName;
  channelSourceId: number | null;
  channelSourceName: string | null;
  budget: number;
  dailyBudget: number;
  spend: number;
  spendIsEstimated: boolean;
  leads: number;
  transferredToSales: number;
  buyers: number;
  notBuyers: number;
  costPerLead: number | null;
  costPerBuyer: number | null;
  conversionRate: number;
  alerts: PerformanceAlert[];
}

export interface CampaignPerformanceReport {
  from: string;
  to: string;
  totals: {
    spend: number;
    spendIsEstimated: boolean;
    leads: number;
    transferredToSales: number;
    buyers: number;
    costPerLead: number | null;
    costPerBuyer: number | null;
    conversionRate: number;
  };
  firstContact: FirstContactStats;
  rows: PerformanceRow[];
}

export interface PerformanceQuery {
  from: string;
  to: string;
  channelSourceId?: number | null;
  status?: CampaignStatusName | null;
  search?: string | null;
}

export type FunnelStageKey = 'Registered' | 'TransferredToSales' | 'Contacted' | 'Negotiating' | 'Buyer';

export interface CampaignFunnel {
  campaignId: number;
  campaignName: string;
  stages: { key: FunnelStageKey; count: number; percentOfFirst: number; dropOffPercent: number }[];
  notBuyers: number;
  notBuyingReasons: NotBuyingReasonCount[];
  firstContact: FirstContactStats;
}

// ─── §17 ads ───

export interface AdCreative {
  primaryText: string;
  headline: string;
  description: string | null;
  mediaIds: number[];
  imageUrls: string[];
  videoUrls: string[];
  destinationUrl: string;
  callToAction: AdCallToAction;
}

export interface AdResults {
  impressions: number;
  reach: number;
  clicks: number;
  ctr: number;
  spend: number;
  leads: number;
  costPerLead: number | null;
  lastSyncedAt: string | null;
}

export interface CampaignAd {
  id: number;
  launchId: number;
  campaignId: number;
  adAccountId: number;
  adAccountName: string;
  provider: IntegrationProvider;
  objective: AdObjective;
  budget: number;
  currency: string;
  status: AdStatus;
  reviewStatus: string | null;
  externalCampaignId: string | null;
  externalAdSetId: string | null;
  externalAdId: string | null;
  managerUrl: string | null;
  errorMessage: string | null;
  results: AdResults;
  createdAt: string;
}

export interface AdLaunch {
  id: number;
  campaignId: number;
  objective: AdObjective;
  creative: AdCreative;
  createdBy: UserRef | null;
  createdAt: string;
  ads: CampaignAd[];
}

export interface AdLaunchInput {
  objective: AdObjective;
  creative: AdCreative;
  allocations: { adAccountId: number; budget: number }[];
}

export const AD_LAUNCH_REASONS = [
  'no_ad_account_selected',
  'creative_text_required',
  'destination_url_required',
  'media_required',
  'campaign_ended',
  'campaign_no_budget',
  'allocation_exceeds_budget',
  'integration_not_connected',
  'integration_expired',
] as const;
