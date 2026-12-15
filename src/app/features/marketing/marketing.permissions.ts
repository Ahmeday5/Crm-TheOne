import { UserRole } from '../../core/models/auth.model';
import { MANAGER_ROLES } from '../../core/utils/role-access.util';
import { MarketingTitle } from './models/common.models';

/**
 * Marketing Hub permission codes (§3.2). The server enforces them (403);
 * the UI only hides what the user can't do. Admin = every code.
 */
export const MARKETING_PERMISSIONS = [
  'campaigns.view',
  'campaigns.manage',
  'campaigns.delete',
  'campaigns.launchAds',
  'content.view',
  'content.manage',
  'content.approve',
  'content.publish',
  'calendar.manage',
  'social.view',
  'social.manage',
  'socialInbox.view',
  'socialInbox.reply',
  'integrations.manage',
  'tasks.view',
  'tasks.viewAll',
  'tasks.manage',
  'team.view',
  'team.rate',
  'budget.view',
  'budget.manage',
  'budget.approve',
  'projects.view',
  'projects.manage',
  'requests.create',
  'requests.manage',
  'ideas.create',
  'ideas.approve',
  'competitors.view',
  'competitors.manage',
  'reports.view',
  'reports.export',
  'automation.view',
  'automation.manage',
  'ai.use',
  'leadForms.view',
  'leadForms.manage',
  'settings.view',
  'settings.manage',
] as const;

export type MarketingPermission = (typeof MARKETING_PERMISSIONS)[number];

export const PERMISSION_GROUPS = [
  'campaigns',
  'content',
  'social',
  'tasksTeam',
  'budget',
  'projectsRequestsIdeas',
  'competitorsReports',
  'tools',
] as const;
export type PermissionGroup = (typeof PERMISSION_GROUPS)[number];

/** §3.2 — which group each code is shown under on the read-only matrix page. */
export const PERMISSION_GROUP_OF: Readonly<Record<MarketingPermission, PermissionGroup>> = {
  'campaigns.view': 'campaigns',
  'campaigns.manage': 'campaigns',
  'campaigns.delete': 'campaigns',
  'campaigns.launchAds': 'campaigns',
  'content.view': 'content',
  'content.manage': 'content',
  'content.approve': 'content',
  'content.publish': 'content',
  'calendar.manage': 'social',
  'social.view': 'social',
  'social.manage': 'social',
  'socialInbox.view': 'social',
  'socialInbox.reply': 'social',
  'integrations.manage': 'social',
  'tasks.view': 'tasksTeam',
  'tasks.viewAll': 'tasksTeam',
  'tasks.manage': 'tasksTeam',
  'team.view': 'tasksTeam',
  'team.rate': 'tasksTeam',
  'budget.view': 'budget',
  'budget.manage': 'budget',
  'budget.approve': 'budget',
  'projects.view': 'projectsRequestsIdeas',
  'projects.manage': 'projectsRequestsIdeas',
  'requests.create': 'projectsRequestsIdeas',
  'requests.manage': 'projectsRequestsIdeas',
  'ideas.create': 'projectsRequestsIdeas',
  'ideas.approve': 'projectsRequestsIdeas',
  'competitors.view': 'competitorsReports',
  'competitors.manage': 'competitorsReports',
  'reports.view': 'competitorsReports',
  'reports.export': 'competitorsReports',
  'automation.view': 'tools',
  'automation.manage': 'tools',
  'ai.use': 'tools',
  'leadForms.view': 'tools',
  'leadForms.manage': 'tools',
  'settings.view': 'tools',
  'settings.manage': 'tools',
};

/**
 * §3.3 default matrix. Only the mock reads this — live, the server sends the
 * caller's codes (`permissions/me`) and the matrix (`permissions/matrix`).
 */
export const DEFAULT_TITLE_PERMISSIONS: Readonly<Record<MarketingTitle, readonly MarketingPermission[]>> = {
  MarketingManager: MARKETING_PERMISSIONS.filter((p) => p !== 'integrations.manage'),
  ContentCreator: [
    'campaigns.view', 'content.view', 'content.manage', 'calendar.manage', 'team.view',
    'requests.create', 'ideas.create', 'reports.view', 'ai.use',
  ],
  Designer: ['campaigns.view', 'content.view', 'content.manage', 'team.view', 'requests.create', 'ideas.create', 'ai.use'],
  SocialMediaManager: [
    'campaigns.view', 'content.view', 'content.manage', 'content.publish', 'calendar.manage', 'social.manage',
    'socialInbox.reply', 'team.view', 'requests.create', 'ideas.create', 'reports.view', 'reports.export', 'ai.use',
  ],
  MarketingStaff: ['campaigns.view', 'content.view', 'socialInbox.reply', 'team.view', 'requests.create', 'ideas.create', 'ai.use'],
};

/** What a non-marketing staff role gets (§3.1). */
export const OTHER_ROLE_PERMISSIONS: readonly MarketingPermission[] = ['requests.create', 'ideas.create'];

/** Roles that enter the hub shell at all (others only reach `/marketing/requests`). */
export const HUB_ROLES: readonly UserRole[] = ['Admin', 'Marketing', 'MarketingManager'];

/** Roles that may file marketing requests. */
export const REQUESTER_ROLES: readonly UserRole[] = ['Admin', 'Marketing', 'Sales', 'Support', 'Developer', ...MANAGER_ROLES];

export function permissionsFor(role: UserRole | null, title: MarketingTitle | null): MarketingPermission[] {
  if (!role || role === 'Client') return [];
  if (role === 'Admin') return [...MARKETING_PERMISSIONS];
  // The marketing manager's title is fixed by their role (the server never lets it change).
  if (role === 'MarketingManager') return [...DEFAULT_TITLE_PERMISSIONS.MarketingManager];
  if (role === 'Marketing') return [...DEFAULT_TITLE_PERMISSIONS[title ?? 'MarketingStaff']];
  return [...OTHER_ROLE_PERMISSIONS];
}
