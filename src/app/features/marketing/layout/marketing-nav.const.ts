import { MarketingPermission } from '../marketing.permissions';

/** Who sees a hub link: `'hub'` = any Admin / Marketing user, otherwise any of the codes. */
export type HubAccess = 'hub' | readonly MarketingPermission[];

/** Sidebar counters fed by `MarketingBadgesStore`. */
export type HubBadge = 'requests' | 'content' | 'expenses' | 'tasks';

export interface HubNavItem {
  /** Path under `/marketing`. */
  path: string;
  /** `marketing.nav.items.<key>` */
  key: string;
  icon: string;
  access: HubAccess;
  badge?: HubBadge;
}

export interface HubNavGroup {
  /** `marketing.nav.groups.<key>` */
  key: string;
  icon: string;
  items: HubNavItem[];
}

/** The hub's own sidebar — the 8 groups of the feature guide. */
export const MARKETING_NAV: readonly HubNavGroup[] = [
  {
    key: 'home',
    icon: 'fa-solid fa-house',
    items: [{ path: 'overview', key: 'overview', icon: 'fa-solid fa-gauge-high', access: 'hub' }],
  },
  {
    key: 'campaigns',
    icon: 'fa-solid fa-bullhorn',
    items: [
      { path: 'campaigns', key: 'campaigns', icon: 'fa-solid fa-bullhorn', access: ['campaigns.view', 'campaigns.manage'] },
      { path: 'performance', key: 'performance', icon: 'fa-solid fa-chart-line', access: ['campaigns.view'] },
    ],
  },
  {
    key: 'leads',
    icon: 'fa-solid fa-user-plus',
    items: [
      { path: 'leads', key: 'leads', icon: 'fa-solid fa-users', access: 'hub' },
      { path: 'lead-forms', key: 'leadForms', icon: 'fa-solid fa-wpforms', access: ['leadForms.view', 'leadForms.manage'] },
      { path: 'requests', key: 'requests', icon: 'fa-solid fa-inbox', access: ['requests.create', 'requests.manage'], badge: 'requests' },
    ],
  },
  {
    key: 'content',
    icon: 'fa-solid fa-pen-nib',
    items: [
      { path: 'content', key: 'content', icon: 'fa-solid fa-pen-nib', access: ['content.view', 'content.manage', 'content.approve', 'content.publish'], badge: 'content' },
      { path: 'calendar', key: 'calendar', icon: 'fa-regular fa-calendar-days', access: ['content.view', 'calendar.manage'] },
      { path: 'social', key: 'social', icon: 'fa-solid fa-hashtag', access: ['social.view', 'social.manage'] },
      { path: 'connections', key: 'connections', icon: 'fa-solid fa-plug', access: ['integrations.manage'] },
    ],
  },
  {
    key: 'team',
    icon: 'fa-solid fa-people-group',
    items: [
      { path: 'tasks', key: 'tasks', icon: 'fa-solid fa-list-check', access: ['tasks.view', 'tasks.viewAll', 'tasks.manage'], badge: 'tasks' },
      { path: 'projects', key: 'projects', icon: 'fa-solid fa-diagram-project', access: ['projects.view', 'projects.manage'] },
      { path: 'team', key: 'team', icon: 'fa-solid fa-people-group', access: ['team.view', 'team.rate'] },
    ],
  },
  {
    key: 'finance',
    icon: 'fa-solid fa-wallet',
    items: [{ path: 'budget', key: 'budget', icon: 'fa-solid fa-wallet', access: ['budget.view', 'budget.manage', 'budget.approve'], badge: 'expenses' }],
  },
  {
    key: 'analytics',
    icon: 'fa-solid fa-chart-pie',
    items: [
      { path: 'reports', key: 'reports', icon: 'fa-solid fa-file-lines', access: ['reports.view'] },
      { path: 'sales-analysis', key: 'salesAnalysis', icon: 'fa-solid fa-chart-column', access: ['reports.view'] },
      { path: 'competitors', key: 'competitors', icon: 'fa-solid fa-chess', access: ['competitors.view', 'competitors.manage'] },
    ],
  },
  {
    key: 'tools',
    icon: 'fa-solid fa-toolbox',
    items: [
      { path: 'ideas', key: 'ideas', icon: 'fa-regular fa-lightbulb', access: ['ideas.create', 'ideas.approve'] },
      { path: 'automation', key: 'automation', icon: 'fa-solid fa-robot', access: ['automation.view', 'automation.manage'] },
      { path: 'assistant', key: 'assistant', icon: 'fa-solid fa-wand-magic-sparkles', access: ['ai.use'] },
      { path: 'permissions', key: 'permissions', icon: 'fa-solid fa-user-shield', access: 'hub' },
      { path: 'settings', key: 'settings', icon: 'fa-solid fa-sliders', access: ['settings.view', 'settings.manage'] },
    ],
  },
];

/**
 * Who may open a hub page: `'hub'` pages need a built-in hub role (Admin /
 * Marketing staff — never a custom admin-made role), the rest any of their codes.
 */
export function canOpenHubItem(access: HubAccess, isHub: boolean, holds: (code: MarketingPermission) => boolean): boolean {
  return access === 'hub' ? isHub : access.some(holds);
}

/** Path (under `/marketing`) of the first hub page the user may open, in menu order. */
export function firstHubPath(isHub: boolean, holds: (code: MarketingPermission) => boolean): string | null {
  for (const group of MARKETING_NAV) {
    for (const item of group.items) {
      if (canOpenHubItem(item.access, isHub, holds)) return item.path;
    }
  }
  return null;
}

/** True when the codes open any hub page besides filing/handling requests (i.e. the hub itself). */
export function opensHubBeyondRequests(isHub: boolean, holds: (code: MarketingPermission) => boolean): boolean {
  return MARKETING_NAV.some((g) =>
    g.items.some((i) => i.path !== 'requests' && canOpenHubItem(i.access, isHub, holds)),
  );
}
