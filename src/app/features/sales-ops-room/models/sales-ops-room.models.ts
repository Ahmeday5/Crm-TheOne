/** `GET api/SalesOpsRoom` — the live sales floor. */

export type TargetStatus = 'NoTarget' | 'Achieved' | 'OnTrack' | 'Behind' | (string & {});

export interface OpsRules {
  minDailyCalls: number;
  liveWindowMinutes: number;
  stalledAfterDays: number;
  expectedCloseWindowDays: number;
}

export interface OpsSummary {
  teamSize: number;
  workingNow: number;
  talkingNow: number;
  membersWithOverdueFollowUps: number;
  overdueFollowUps: number;
  targetAchieved: number;
  targetBehind: number;
  belowMinimumCalls: number;
  callsToday: number;
  answeredCallsToday: number;
  conversionRate: number;
}

export interface OpsDailySales {
  contractsValue: number;
  contractsCount: number;
  collectedAmount: number;
  collectedCount: number;
  closedDeals: number;
  newCustomers: number;
  quotesCount: number;
  quotesValue: number;
}

export interface OpsPipeline {
  openDeals: number;
  negotiatingDeals: number;
  openDealsValue: number;
  expectedToClose: number;
  expectedToCloseValue: number;
}

export interface OpsMember {
  userId: string;
  fullName: string;
  imageUrl: string | null;
  isWorking: boolean;
  checkInAt: string | null;
  checkOutAt: string | null;
  lastActivityAt: string | null;
  isTalkingNow: boolean;
  talkingChannel: string | null;
  talkingCustomerId: number | null;
  talkingCustomerName: string | null;
  callsToday: number;
  answeredCallsToday: number;
  belowMinimumCalls: boolean;
  overdueFollowUps: number;
  openDeals: number;
  quotesToday: number;
  closedToday: number;
  salesToday: number;
  conversionRate: number;
  targetStatus: TargetStatus;
  targetValue: number;
  targetProgress: number;
  targetPercent: number;
  expectedPercent: number;
}

/** Shape not fixed by the contract yet — read defensively. */
export interface OpsBestEmployee {
  userId?: string | null;
  fullName?: string | null;
  imageUrl?: string | null;
  reason?: string | null;
  salesToday?: number | null;
  closedToday?: number | null;
  callsToday?: number | null;
  [key: string]: unknown;
}

export interface OpsAttentionItem {
  kind: string | null;
  severity: string | null;
  title: string;
  userId: string | null;
  fullName: string | null;
  customerId: number | null;
  customerName: string | null;
  at: string | null;
}

export interface SalesOpsRoom {
  generatedAt: string | null;
  rules: OpsRules;
  summary: OpsSummary;
  dailySales: OpsDailySales;
  pipeline: OpsPipeline;
  team: OpsMember[];
  bestEmployee: OpsBestEmployee | null;
  needsAttention: { total: number; items: OpsAttentionItem[] };
}
