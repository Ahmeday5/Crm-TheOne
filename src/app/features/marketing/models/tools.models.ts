import {
  AiKind,
  AiLength,
  AiTone,
  Attachment,
  AutomationKey,
  AutomationRunStatus,
  AutomationTrigger,
  ContentLanguage,
  IdeaCategory,
  IdeaStatus,
  SocialPlatform,
  UserRef,
} from './common.models';
import { TaskInput } from './work.models';

// ─── §25 ideas ───

export interface Idea {
  id: number;
  title: string;
  description: string | null;
  category: IdeaCategory;
  status: IdeaStatus;
  author: UserRef;
  votesCount: number;
  hasVoted: boolean;
  reviewNote: string | null;
  reviewedBy: UserRef | null;
  reviewedAt: string | null;
  convertedTo: { type: 'Task' | 'Campaign'; id: number; title: string } | null;
  attachments: Attachment[];
  permissions: { canEdit: boolean; canDelete: boolean; canReview: boolean; canConvert: boolean };
  createdAt: string;
  updatedAt: string | null;
}

export interface IdeasQuery {
  status?: IdeaStatus | null;
  category?: IdeaCategory | null;
  search?: string | null;
  mine?: boolean | null;
  sort?: 'Votes' | 'Newest' | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface IdeasSummary {
  new: number;
  underReview: number;
  approved: number;
  rejected: number;
  converted: number;
  total: number;
}

export interface IdeaInput {
  title: string;
  description: string | null;
  category: IdeaCategory;
  attachmentIds: number[];
}

export interface IdeaReviewInput {
  decision: 'UnderReview' | 'Approved' | 'Rejected';
  note: string | null;
}

/** `campaign` = the existing `CreateCampaignRequest` body. */
export type IdeaConvertInput =
  | { target: 'Task'; task: TaskInput }
  | { target: 'Campaign'; campaign: Record<string, unknown> };

export interface IdeaConvertResult {
  idea: Idea;
  taskId: number | null;
  campaignId: number | null;
}

// ─── §26 automation ───

export type DayOfWeek = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

export interface AutomationConfigMap {
  OverdueAlerts: { includeTasks: boolean; includePosts: boolean; notifyAssignee: boolean; notifyManagers: boolean };
  BudgetAlerts: { warningPercent: number };
  CampaignsEndingSoon: { daysBefore: number };
  WeeklyReport: { dayOfWeek: DayOfWeek; recipientIds: string[]; sendAsNotification: boolean };
  NotifySalesOnNewLead: { target: 'AllSales' | 'AssignedOnly' };
  AutoAssignLeads: { salesPersonIds: string[]; skipOnLeave: boolean; skipNotCheckedIn: boolean; onlyCampaignLeads: boolean };
}

export interface AutomationRun {
  id: number;
  key: AutomationKey;
  trigger: AutomationTrigger;
  status: AutomationRunStatus;
  startedAt: string;
  finishedAt: string | null;
  summary: string | null;
  itemsCount: number;
  triggeredBy: UserRef | null;
  errorMessage: string | null;
}

export interface Automation<K extends AutomationKey = AutomationKey> {
  key: K;
  isEnabled: boolean;
  trigger: AutomationTrigger;
  schedule: { time: string | null; dayOfWeek: DayOfWeek | null };
  config: AutomationConfigMap[K];
  lastRun: Omit<AutomationRun, 'key' | 'trigger' | 'triggeredBy' | 'errorMessage'> | null;
  nextRunAt: string | null;
  updatedBy: UserRef | null;
  updatedAt: string | null;
}

export interface AutomationInput<K extends AutomationKey = AutomationKey> {
  isEnabled: boolean;
  schedule: { time: string | null; dayOfWeek: DayOfWeek | null };
  config: AutomationConfigMap[K];
}

export interface AutomationRunsQuery {
  key?: AutomationKey | null;
  status?: AutomationRunStatus | null;
  from?: string | null;
  to?: string | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface WeeklyReportPreview {
  from: string;
  to: string;
  text: string;
  sections: {
    tasks: { created: number; completed: number; overdue: number };
    content: { published: number; scheduled: number; overdue: number };
    expenses: { approvedAmount: number; pendingAmount: number; approvedCount: number; pendingCount: number };
    leads: { total: number; transferredToSales: number; buyers: number };
    campaigns: { active: number; endingSoon: number };
  };
}

// ─── §27 AI ───

export interface AiStatus {
  available: boolean;
  provider: string | null;
  model: string | null;
  dailyLimit: number | null;
  usedToday: number;
}

export interface AiGenerateInput {
  kind: AiKind;
  prompt: string;
  tone: AiTone;
  length: AiLength;
  language: ContentLanguage;
  platform: SocialPlatform | null;
  campaignId: number | null;
  serviceId: number | null;
  variants: number;
}

export interface AiGenerateResult {
  kind: AiKind;
  /** `Template` = built by the frontend fallback (`utils/ai-templates.ts`). */
  source: 'Ai' | 'Template';
  variants: { text: string; hashtags: string[] }[];
  model: string | null;
  generatedAt: string;
}
