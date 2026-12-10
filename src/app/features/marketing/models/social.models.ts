import { AttachmentKind, ConversationKind, IntegrationProvider, MessageDirection, SocialPlatform, UserRef } from './common.models';

// ─── §13 social accounts ───

export interface SocialAccount {
  id: number;
  platform: SocialPlatform;
  name: string;
  handle: string | null;
  url: string | null;
  pictureUrl: string | null;
  isConnected: boolean;
  provider: IntegrationProvider | null;
  externalId: string | null;
  followers: number;
  followersChange30d: number;
  engagementRate: number;
  postsLast30d: number;
  followersHistory: { date: string; followers: number }[];
  lastSyncedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SocialAccountInput {
  platform: SocialPlatform;
  name: string;
  handle: string | null;
  url: string | null;
  followers: number;
  engagementRate: number;
  notes: string | null;
}

export interface SocialMetricInput {
  date: string;
  followers: number;
  engagementRate: number;
}

// ─── §14 integrations ───

export type IntegrationStatus = 'NotConnected' | 'Connected' | 'Expired' | 'Error';

export interface Integration {
  provider: IntegrationProvider;
  status: IntegrationStatus;
  connection: {
    id: number;
    externalUserName: string;
    connectedBy: UserRef | null;
    connectedAt: string;
    expiresAt: string | null;
    scopes: string[];
  } | null;
  capabilities: { publish: boolean; inbox: boolean; ads: boolean; leadAds: boolean; insights: boolean };
  assets: { pages: number; instagramAccounts: number; adAccounts: number };
  isConfigured: boolean;
}

export type IntegrationAssetType =
  | 'Page'
  | 'InstagramAccount'
  | 'AdAccount'
  | 'TikTokAccount'
  | 'LinkedInPage'
  | 'YouTubeChannel'
  | 'XAccount'
  | 'SnapchatProfile';

export interface IntegrationAsset {
  externalId: string;
  type: IntegrationAssetType;
  name: string;
  pictureUrl: string | null;
  parentExternalId: string | null;
  isSelected: boolean;
  currency: string | null;
  timezone: string | null;
}

export interface ConnectResult {
  authorizationUrl: string;
  state: string;
}

export interface AdAccount {
  id: number;
  provider: IntegrationProvider;
  externalId: string;
  name: string;
  currency: string;
  status: 'Active' | 'Disabled';
}

// ─── §16 social inbox ───

export interface SocialConversation {
  id: number;
  socialAccountId: number;
  accountName: string;
  platform: SocialPlatform;
  kind: ConversationKind;
  participant: { externalId: string; name: string; pictureUrl: string | null; profileUrl: string | null };
  customerId: number | null;
  customerName: string | null;
  lastMessageText: string | null;
  lastMessageAt: string;
  lastMessageDirection: MessageDirection;
  unreadCount: number;
  windowExpiresAt: string | null;
  canReply: boolean;
  post: { externalPostId: string; permalink: string | null; text: string | null; thumbnailUrl: string | null } | null;
}

export interface SocialMessage {
  id: number;
  conversationId: number;
  direction: MessageDirection;
  text: string | null;
  attachments: { kind: AttachmentKind; url: string }[];
  sentBy: UserRef | null;
  status: 'Pending' | 'Sent' | 'Failed';
  errorMessage: string | null;
  externalId: string | null;
  parentMessageId: number | null;
  clientMessageId: string | null;
  isHidden: boolean;
  createdAt: string;
}

export interface ConversationsQuery {
  kind?: ConversationKind | null;
  unreadOnly?: boolean | null;
  search?: string | null;
  socialAccountId?: number | null;
  platform?: SocialPlatform | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface InboxCounters {
  all: number;
  messages: number;
  comments: number;
  unread: number;
}

export interface ReplyInput {
  text: string;
  clientMessageId: string;
  replyToMessageId: number | null;
}

export interface SaveLeadInput {
  fullName: string;
  phone: string;
  email: string | null;
  serviceIds: number[];
  notes: string | null;
  assignToSalesTeam: boolean;
  salesPersonId: string | null;
}
