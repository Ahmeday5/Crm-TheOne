/**
 * Shared types + every enum of the Marketing Hub contract
 * (`docs/backend-prompt-marketing-hub.md` §2). Values are the exact strings
 * the API sends — never translate or rename them here; labels live in i18n
 * (`marketing.enums.<Enum>.<Value>`).
 */
export type { PagedResult } from '../../../shared/models/paged-result.model';

/** §2.1 */
export interface UserRef {
  id: string;
  fullName: string;
  imageUrl: string | null;
}

export type AttachmentKind = 'Image' | 'Video' | 'Document';

/** §2.2 */
export interface Attachment {
  id: number;
  fileName: string;
  url: string;
  contentType: string;
  kind: AttachmentKind;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  uploadedBy: UserRef | null;
  uploadedAt: string;
}

/** §2.3 */
export interface KpiDelta {
  value: number | null;
  previous: number | null;
  changePercent: number | null;
}

/** §1.6 */
export type ChangeType = 'Created' | 'Updated' | 'Deleted' | 'StatusChanged';

/** `from` / `to` window — `yyyy-MM-dd`, `to` inclusive, Cairo days (§1.5). */
export interface DateWindow {
  from: string;
  to: string;
}

// ─── enums (§2.4) — `as const` arrays drive pickers, the types drive the compiler ───

export const MARKETING_TITLES = ['MarketingManager', 'ContentCreator', 'Designer', 'SocialMediaManager', 'MarketingStaff'] as const;
export type MarketingTitle = (typeof MARKETING_TITLES)[number];

export const SOCIAL_PLATFORMS = ['Facebook', 'Instagram', 'GoogleAds', 'TikTok', 'LinkedIn', 'Snapchat', 'X', 'YouTube', 'Website', 'Other'] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const INTEGRATION_PROVIDERS = ['Meta', 'TikTok', 'Google', 'Snapchat', 'LinkedIn', 'X'] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const CONTENT_TYPES = ['ImagePost', 'Carousel', 'Video', 'Reel', 'Story', 'Article', 'Text'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const CONTENT_STATUSES = ['Idea', 'Draft', 'InProgress', 'InReview', 'Approved', 'Scheduled', 'Published'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const PUBLICATION_STATUSES = ['Pending', 'Scheduled', 'Publishing', 'Published', 'Failed', 'Cancelled'] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export const TASK_TYPES = ['ContentWriting', 'GraphicDesign', 'VideoEditing', 'CampaignManagement', 'SocialMediaManagement', 'MarketResearch', 'Reporting', 'Other'] as const;
export type MarketingTaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = ['New', 'InProgress', 'InReview', 'Completed', 'Cancelled'] as const;
export type MarketingTaskStatus = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PROJECT_STATUSES = ['Planning', 'Active', 'OnHold', 'Completed', 'Cancelled'] as const;
export type MarketingProjectStatus = (typeof PROJECT_STATUSES)[number];

export const EXPENSE_CATEGORIES = ['Ads', 'Design', 'Production', 'Tools', 'Events', 'Other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const BUDGET_LEVELS = ['Ok', 'Warning', 'Exceeded'] as const;
export type BudgetLevel = (typeof BUDGET_LEVELS)[number];

export const REQUEST_TYPES = ['Design', 'AdCampaign', 'Brochure', 'Video', 'Content', 'NewServiceAnnouncement', 'Other'] as const;
export type MarketingRequestType = (typeof REQUEST_TYPES)[number];

export const REQUEST_STATUSES = ['New', 'Accepted', 'InProgress', 'Delivered', 'Rejected', 'Cancelled'] as const;
export type MarketingRequestStatus = (typeof REQUEST_STATUSES)[number];

export const IDEA_STATUSES = ['New', 'UnderReview', 'Approved', 'Rejected', 'Converted'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const IDEA_CATEGORIES = ['Campaign', 'Content', 'Event', 'Partnership', 'Branding', 'Offer', 'Other'] as const;
export type IdeaCategory = (typeof IDEA_CATEGORIES)[number];

export const AD_OBJECTIVES = ['Awareness', 'Traffic', 'Leads', 'Messages', 'Sales', 'AppInstalls', 'VideoViews'] as const;
export type AdObjective = (typeof AD_OBJECTIVES)[number];

export const AD_CTAS = ['LearnMore', 'SignUp', 'ContactUs', 'SendMessage', 'ShopNow', 'CallNow', 'GetQuote'] as const;
export type AdCallToAction = (typeof AD_CTAS)[number];

export const AD_STATUSES = ['Pending', 'InReview', 'Paused', 'Active', 'Rejected', 'Failed', 'Completed'] as const;
export type AdStatus = (typeof AD_STATUSES)[number];

export const AUTOMATION_KEYS = ['OverdueAlerts', 'BudgetAlerts', 'CampaignsEndingSoon', 'WeeklyReport', 'NotifySalesOnNewLead', 'AutoAssignLeads'] as const;
export type AutomationKey = (typeof AUTOMATION_KEYS)[number];

export const AUTOMATION_RUN_STATUSES = ['Running', 'Success', 'Failed', 'Skipped'] as const;
export type AutomationRunStatus = (typeof AUTOMATION_RUN_STATUSES)[number];

export type AutomationTrigger = 'Schedule' | 'Manual' | 'Event';

export const AI_KINDS = ['Post', 'Caption', 'Hashtags', 'CampaignIdeas', 'CampaignAnalysis'] as const;
export type AiKind = (typeof AI_KINDS)[number];

export const AI_TONES = ['Professional', 'Friendly', 'Enthusiastic', 'Formal', 'Humorous'] as const;
export type AiTone = (typeof AI_TONES)[number];

export const AI_LENGTHS = ['Short', 'Medium', 'Long'] as const;
export type AiLength = (typeof AI_LENGTHS)[number];

export const CONTENT_LANGUAGES = ['ar', 'arEg', 'en'] as const;
export type ContentLanguage = (typeof CONTENT_LANGUAGES)[number];

export const LEAD_FORM_FIELD_TYPES = ['Text', 'Phone', 'Email', 'Textarea', 'Select', 'Radio', 'Checkbox', 'Number', 'Date', 'Hidden'] as const;
export type LeadFormFieldType = (typeof LEAD_FORM_FIELD_TYPES)[number];

export const LEAD_FORM_FIELD_MAPS = ['FullName', 'Phone', 'Email', 'CompanyName', 'Address', 'Notes', 'Service', 'Custom'] as const;
export type LeadFormFieldMap = (typeof LEAD_FORM_FIELD_MAPS)[number];

export type SpendSource = 'Manual' | 'AdPlatform' | 'Expense';
export type ConversationKind = 'Message' | 'Comment';
export type MessageDirection = 'Inbound' | 'Outbound';

/** Existing backend enums the hub reuses. */
export type CampaignStatusName = 'Active' | 'NotActive' | 'Completed' | 'Cancelled';
export type CustomerStatusName = 'New' | 'Negotiating' | 'Buyer' | 'NotBuyer';
export const NOT_BUYING_CODES = ['PriceTooHigh', 'ChoseCompetitor', 'BudgetTooLow', 'NotNeededNow', 'NoResponse', 'Other'] as const;
export type NotBuyingCode = (typeof NOT_BUYING_CODES)[number];

export interface NotBuyingReasonCount {
  code: NotBuyingCode;
  label: string;
  count: number;
}

/** First-contact speed block (§8). */
export interface FirstContactStats {
  measured: number;
  neverContacted: number;
  avgMinutes: number | null;
  medianMinutes: number | null;
  buckets: { key: 'Under1h' | 'From1To4h' | 'From4To24h' | 'Over24h'; count: number }[];
}
