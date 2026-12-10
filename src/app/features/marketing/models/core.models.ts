import { UserRole } from '../../../core/models/auth.model';
import { MarketingPermission, PermissionGroup } from '../marketing.permissions';
import { MarketingTitle, UserRef } from './common.models';

/** §3.4 `GET Marketing/permissions/me` */
export interface MyMarketingAccess {
  role: UserRole;
  title: MarketingTitle | null;
  permissions: MarketingPermission[];
}

/** §3.4 `GET Marketing/permissions/matrix` */
export interface PermissionsMatrix {
  permissions: { code: MarketingPermission; group: PermissionGroup }[];
  titles: { title: MarketingTitle; permissions: MarketingPermission[] }[];
}

/** §20.2 `GET Marketing/team/members` */
export interface TeamMemberLite {
  id: string;
  fullName: string;
  imageUrl: string | null;
  title: MarketingTitle;
}

/** §4 `GET/PUT Marketing/settings` */
export interface MarketingSettings {
  budgetWarningPercent: number;
  campaignEndingSoonDays: number;
  lowConversionPercent: number;
  maxCostPerLead: number | null;
  maxCostPerBuyer: number | null;
  noLeadsAfterDays: number;
  /** `HH:mm`, Cairo. */
  automationRunTime: string;
  /** Read-only (CompanySettings). */
  currency: string;
}

export type MediaPurpose = 'Content' | 'Request' | 'Expense' | 'Task' | 'Ad' | 'Idea';

/** Realtime `MarketingChanged` on `/hubs/app` (§28.2). */
export const MARKETING_AREAS = [
  'requests',
  'tasks',
  'content',
  'publications',
  'expenses',
  'budget',
  'projects',
  'ideas',
  'socialInbox',
  'ads',
  'automations',
  'leadForms',
] as const;
export type MarketingArea = (typeof MARKETING_AREAS)[number];

export interface MarketingChangedEvent {
  area: MarketingArea;
  id: number | string | null;
  changeType: 'Created' | 'Updated' | 'Deleted' | 'StatusChanged';
  at: string;
}

/** Status history row shared by content / requests timelines. */
export interface ActorNote {
  by: UserRef | null;
  note: string | null;
  at: string;
}
