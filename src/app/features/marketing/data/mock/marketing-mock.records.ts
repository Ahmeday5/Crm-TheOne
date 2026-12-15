import { UserRole } from '../../../../core/models/auth.model';
import {
  AdCallToAction,
  AdObjective,
  AdStatus,
  Attachment,
  AutomationKey,
  AutomationRunStatus,
  AutomationTrigger,
  ContentStatus,
  ContentType,
  ConversationKind,
  ExpenseCategory,
  ExpenseStatus,
  IdeaCategory,
  IdeaStatus,
  IntegrationProvider,
  MarketingProjectStatus,
  MarketingRequestStatus,
  MarketingRequestType,
  MarketingTaskStatus,
  MarketingTaskType,
  MarketingTitle,
  MessageDirection,
  Priority,
  PublicationStatus,
  SocialPlatform,
  SpendSource,
} from '../../models/common.models';
import { MarketingSettings } from '../../models/core.models';
import { IntegrationAsset, IntegrationStatus } from '../../models/social.models';
import { LeadFormAppearance, LeadFormField, SubmissionStatus, UtmParams } from '../../models/leads.models';
import { RequestTimelineAction } from '../../models/requests.models';
import { ProjectTimelineKind } from '../../models/work.models';
import { AutomationConfigMap, DayOfWeek } from '../../models/tools.models';

/**
 * Storage rows of the Marketing Hub mock ("the server's tables"). They hold
 * ids, not denormalized names — each mock gateway projects them to the
 * contract DTOs, exactly like the backend would.
 */

export interface MockUser {
  id: string;
  fullName: string;
  imageUrl: string | null;
  role: UserRole;
  title: MarketingTitle | null;
}

interface Row {
  id: number;
  isDeleted?: boolean;
}

export interface RequestRecord extends Row {
  code: string;
  title: string;
  type: MarketingRequestType;
  description: string;
  priority: Priority;
  dueDate: string | null;
  status: MarketingRequestStatus;
  requesterId: string;
  requesterRole: UserRole;
  assigneeId: string | null;
  taskId: number | null;
  rejectionReason: string | null;
  cancellationReason: string | null;
  deliveryNote: string | null;
  attachmentIds: number[];
  deliverableIds: number[];
  createdAt: string;
  acceptedAt: string | null;
  deliveredAt: string | null;
  updatedAt: string | null;
  timeline: { id: number; action: RequestTimelineAction; byId: string | null; note: string | null; at: string }[];
}

export interface TaskRecord extends Row {
  title: string;
  description: string | null;
  type: MarketingTaskType;
  status: MarketingTaskStatus;
  priority: Priority;
  assigneeId: string | null;
  createdById: string;
  dueDate: string | null;
  startedAt: string | null;
  completedAt: string | null;
  projectId: number | null;
  campaignId: number | null;
  /** Denormalized like the server's join — campaigns live in the real API. */
  campaignName?: string | null;
  contentId: number | null;
  requestId: number | null;
  ideaId: number | null;
  attachmentIds: number[];
  /** §B.3 — the worker's reply thread (note + files). */
  comments?: TaskCommentRecord[];
  createdAt: string;
  updatedAt: string | null;
}

export interface TaskCommentRecord {
  id: number;
  byId: string;
  text: string | null;
  isDelivery: boolean;
  attachmentIds: number[];
  at: string;
}

export interface CategoryRecord extends Row {
  name: string;
  color: string;
}

export interface ContentRecord extends Row {
  title: string;
  idea: string | null;
  body: string | null;
  hashtags: string[];
  platforms: SocialPlatform[];
  accountIds: number[];
  categoryId: number | null;
  contentType: ContentType;
  status: ContentStatus;
  ownerId: string | null;
  designerId: string | null;
  campaignId: number | null;
  campaignName: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  mediaIds: number[];
  reviewNote: string | null;
  approvedById: string | null;
  approvedAt: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string | null;
  history: { id: number; fromStatus: ContentStatus | null; toStatus: ContentStatus; byId: string | null; note: string | null; at: string }[];
}

export interface PublicationRecord extends Row {
  contentId: number;
  socialAccountId: number;
  status: PublicationStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  externalPostId: string | null;
  permalink: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
  createdById: string;
  createdAt: string;
}

export interface ProjectRecord extends Row {
  name: string;
  description: string | null;
  status: MarketingProjectStatus;
  goals: { id: number; title: string; isAchieved: boolean }[];
  budget: number;
  startDate: string;
  endDate: string;
  managerId: string;
  members: { userId: string; role: string }[];
  createdById: string;
  createdAt: string;
  updatedAt: string | null;
  timeline: { id: number; kind: ProjectTimelineKind; title: string; byId: string | null; at: string; entityId: number | null }[];
}

export interface RatingRecord {
  userId: string;
  year: number;
  month: number;
  stars: number;
  notes: string | null;
  ratedById: string;
  ratedAt: string;
}

export interface BudgetRecord {
  year: number;
  month: number;
  totalBudget: number;
  categories: Partial<Record<ExpenseCategory, number>>;
}

export interface ExpenseRecord extends Row {
  title: string;
  amount: number;
  category: ExpenseCategory;
  date: string;
  status: ExpenseStatus;
  campaignId: number | null;
  campaignName: string | null;
  projectId: number | null;
  vendor: string | null;
  notes: string | null;
  receiptId: number | null;
  createdById: string;
  createdAt: string;
  reviewedById: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
}

export interface SpendRecord extends Row {
  campaignId: number;
  date: string;
  amount: number;
  source: SpendSource;
  note: string | null;
  adId: number | null;
  expenseId: number | null;
  createdById: string | null;
  createdAt: string;
}

export interface IdeaRecord extends Row {
  title: string;
  description: string | null;
  category: IdeaCategory;
  status: IdeaStatus;
  authorId: string;
  voterIds: string[];
  reviewNote: string | null;
  reviewedById: string | null;
  reviewedAt: string | null;
  convertedTo: { type: 'Task' | 'Campaign'; id: number; title: string } | null;
  attachmentIds: number[];
  createdAt: string;
  updatedAt: string | null;
}

export interface SocialAccountRecord extends Row {
  platform: SocialPlatform;
  name: string;
  handle: string | null;
  url: string | null;
  pictureUrl: string | null;
  isConnected: boolean;
  provider: IntegrationProvider | null;
  externalId: string | null;
  engagementRate: number;
  postsLast30d: number;
  /** Daily snapshots, oldest first. */
  history: { date: string; followers: number }[];
  lastSyncedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface IntegrationRecord {
  provider: IntegrationProvider;
  status: IntegrationStatus;
  connectionId: number | null;
  externalUserName: string | null;
  connectedById: string | null;
  connectedAt: string | null;
  expiresAt: string | null;
  scopes: string[];
  /** Assets the provider offers once connected (`isSelected` = chosen). */
  assets: IntegrationAsset[];
  /** Pending OAuth state (mock). */
  pendingState: string | null;
}

export interface AdAccountRecord extends Row {
  provider: IntegrationProvider;
  externalId: string;
  name: string;
  currency: string;
  status: 'Active' | 'Disabled';
}

export interface ConversationRecord extends Row {
  socialAccountId: number;
  kind: ConversationKind;
  participant: { externalId: string; name: string; pictureUrl: string | null; profileUrl: string | null };
  customerId: number | null;
  customerName: string | null;
  unreadCount: number;
  post: { externalPostId: string; permalink: string | null; text: string | null; thumbnailUrl: string | null } | null;
}

export interface MessageRecord extends Row {
  conversationId: number;
  direction: MessageDirection;
  text: string | null;
  attachments: { kind: 'Image' | 'Video' | 'Document'; url: string }[];
  sentById: string | null;
  status: 'Pending' | 'Sent' | 'Failed';
  errorMessage: string | null;
  externalId: string | null;
  parentMessageId: number | null;
  clientMessageId: string | null;
  isHidden: boolean;
  createdAt: string;
}

export interface AdLaunchRecord extends Row {
  campaignId: number;
  objective: AdObjective;
  creative: {
    primaryText: string;
    headline: string;
    description: string | null;
    mediaIds: number[];
    imageUrls: string[];
    videoUrls: string[];
    destinationUrl: string;
    callToAction: AdCallToAction;
  };
  createdById: string;
  createdAt: string;
}

export interface AdRecord extends Row {
  launchId: number;
  campaignId: number;
  adAccountId: number;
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
  impressions: number;
  reach: number;
  clicks: number;
  spend: number;
  leads: number;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface LeadFormRecord extends Row {
  name: string;
  description: string | null;
  publicKey: string;
  isActive: boolean;
  campaignId: number | null;
  campaignName: string | null;
  channelSourceId: number | null;
  channelSourceName: string | null;
  serviceIds: number[];
  assignToSalesTeam: boolean;
  fields: LeadFormField[];
  appearance: LeadFormAppearance;
  allowedDomains: string[];
  createdById: string;
  createdAt: string;
  updatedAt: string | null;
}

export interface SubmissionRecord extends Row {
  formId: number;
  submittedAt: string;
  status: SubmissionStatus;
  customerId: number | null;
  customerName: string | null;
  phone: string | null;
  duplicateOfCustomerId: number | null;
  values: Record<string, string | string[]>;
  utm: UtmParams;
  pageUrl: string | null;
  referrer: string | null;
}

export interface AutomationRecord<K extends AutomationKey = AutomationKey> {
  key: K;
  isEnabled: boolean;
  schedule: { time: string | null; dayOfWeek: DayOfWeek | null };
  config: AutomationConfigMap[K];
  updatedById: string | null;
  updatedAt: string | null;
}

export interface AutomationRunRecord extends Row {
  key: AutomationKey;
  trigger: AutomationTrigger;
  status: AutomationRunStatus;
  startedAt: string;
  finishedAt: string | null;
  summary: string | null;
  itemsCount: number;
  triggeredById: string | null;
  errorMessage: string | null;
}

/** The whole mock database (one localStorage key). */
export interface MarketingMockState {
  version: number;
  /** Next id per table. */
  seq: Record<string, number>;
  users: MockUser[];
  settings: MarketingSettings;
  media: Attachment[];
  requests: RequestRecord[];
  tasks: TaskRecord[];
  categories: CategoryRecord[];
  content: ContentRecord[];
  publications: PublicationRecord[];
  projects: ProjectRecord[];
  ratings: RatingRecord[];
  budgets: BudgetRecord[];
  expenses: ExpenseRecord[];
  spend: SpendRecord[];
  ideas: IdeaRecord[];
  socialAccounts: SocialAccountRecord[];
  integrations: IntegrationRecord[];
  adAccounts: AdAccountRecord[];
  conversations: ConversationRecord[];
  messages: MessageRecord[];
  adLaunches: AdLaunchRecord[];
  ads: AdRecord[];
  leadForms: LeadFormRecord[];
  submissions: SubmissionRecord[];
  automations: AutomationRecord[];
  automationRuns: AutomationRunRecord[];
  /** Cairo day the daily automations last ran (mock "scheduler"). */
  automationsLastDailyRun: string | null;
}

export type MockTable = Exclude<keyof MarketingMockState, 'version' | 'seq' | 'settings' | 'automationsLastDailyRun'>;
