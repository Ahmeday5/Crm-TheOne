import { Attachment, AttachmentKind, ContentStatus, ContentType, PublicationStatus, SocialPlatform, UserRef } from './common.models';

export interface ContentAccountRef {
  id: number;
  name: string;
  platform: SocialPlatform;
  isConnected: boolean;
}

export interface ContentHistoryItem {
  id: number;
  fromStatus: ContentStatus | null;
  toStatus: ContentStatus;
  by: UserRef | null;
  note: string | null;
  at: string;
}

/** §15.2 */
export interface Publication {
  id: number;
  contentId: number;
  socialAccountId: number;
  accountName: string;
  platform: SocialPlatform;
  status: PublicationStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  externalPostId: string | null;
  permalink: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
  createdBy: UserRef | null;
  createdAt: string;
}

/** §12.1 */
export interface ContentPost {
  id: number;
  title: string;
  idea: string | null;
  body: string | null;
  hashtags: string[];
  platforms: SocialPlatform[];
  accounts: ContentAccountRef[];
  categoryId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  contentType: ContentType;
  status: ContentStatus;
  owner: UserRef | null;
  designer: UserRef | null;
  campaignId: number | null;
  campaignName: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  media: Attachment[];
  isOverdue: boolean;
  reviewNote: string | null;
  approvedBy: UserRef | null;
  approvedAt: string | null;
  publicationsSummary: { total: number; published: number; failed: number; scheduled: number };
  createdBy: UserRef | null;
  createdAt: string;
  updatedAt: string | null;
  /** Detail only. */
  history?: ContentHistoryItem[];
  /** Detail only. */
  publications?: Publication[];
}

export type ContentSort = 'Newest' | 'ScheduledAsc' | 'ScheduledDesc' | 'UpdatedDesc';

export interface ContentQuery {
  status?: ContentStatus | null;
  platform?: SocialPlatform | null;
  ownerId?: string | null;
  designerId?: string | null;
  categoryId?: number | null;
  campaignId?: number | null;
  contentType?: ContentType | null;
  search?: string | null;
  from?: string | null;
  to?: string | null;
  overdue?: boolean | null;
  sort?: ContentSort | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface ContentSummary {
  ideasAndDrafts: number;
  inReview: number;
  approvedOrScheduled: number;
  publishedThisMonth: number;
  overdue: number;
}

export interface ContentInput {
  title: string;
  idea: string | null;
  body: string | null;
  hashtags: string[];
  platforms: SocialPlatform[];
  accountIds: number[];
  categoryId: number | null;
  contentType: ContentType;
  /** Create only: `Idea` | `Draft`; ignored on update. */
  status: ContentStatus;
  ownerId: string | null;
  designerId: string | null;
  campaignId: number | null;
  scheduledAt: string | null;
  mediaIds: number[];
}

export interface ContentCategory {
  id: number;
  name: string;
  color: string;
  postsCount: number;
}

export interface ContentCategoryInput {
  name: string;
  color: string;
}

/** §12.4 */
export interface CalendarItem {
  id: number;
  title: string;
  status: ContentStatus;
  platforms: SocialPlatform[];
  contentType: ContentType;
  scheduledAt: string | null;
  publishedAt: string | null;
  owner: UserRef | null;
  categoryColor: string | null;
  isOverdue: boolean;
  thumbnailUrl: string | null;
}

export interface CalendarQuery {
  from: string;
  to: string;
  platform?: SocialPlatform | null;
  accountId?: number | null;
  status?: ContentStatus | null;
  ownerId?: string | null;
}

// ─── §15 publishing ───

export interface PlatformRule {
  platform: SocialPlatform;
  maxTextLength: number | null;
  maxHashtags: number | null;
  requiresMedia: boolean;
  videoOnly: boolean;
  maxImages: number | null;
  maxVideoSeconds: number | null;
  allowedMediaKinds: AttachmentKind[];
  supportsPublishing: boolean;
  supportsScheduling: boolean;
}

export type PlatformRuleKey = 'maxTextLength' | 'maxHashtags' | 'requiresMedia' | 'videoOnly' | 'maxImages' | 'maxVideoSeconds' | 'mediaKind';

export interface PlatformViolation {
  socialAccountId: number;
  platform: SocialPlatform;
  rule: PlatformRuleKey;
  message: string;
}

export interface PublishInput {
  socialAccountIds: number[];
  mode: 'Now' | 'Scheduled';
  scheduledAt: string | null;
}
