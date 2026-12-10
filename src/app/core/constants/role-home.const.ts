import { BaseRole } from '../models/auth.model';

/** Landing dashboard per role. Managers resolve through `departmentOf()`. */
export const ROLE_HOME: Readonly<Record<BaseRole, string>> = {
  Admin: '/',
  Marketing: '/marketing/overview',
  Sales: '/sales-dashboard',
  Support: '/appsupport-dashboard',
  Developer: '/developer-dashboard',
  Client: '/portal',
};

/** The page each role works in all day (customers, or tasks for developers). */
export const ROLE_WORKSPACE: Readonly<Record<BaseRole, { path: string; labelKey: string; icon: string }>> = {
  Admin: { path: '/leads/sales-leadsCustomer', labelKey: 'bottomNav.customers', icon: 'fa-solid fa-users' },
  Sales: { path: '/leads/sales-leadsCustomer', labelKey: 'bottomNav.customers', icon: 'fa-solid fa-users' },
  Marketing: { path: '/marketing/leads', labelKey: 'bottomNav.customers', icon: 'fa-solid fa-users' },
  Support: { path: '/Designated-clients', labelKey: 'bottomNav.customers', icon: 'fa-solid fa-users' },
  Developer: { path: '/TasksManage', labelKey: 'bottomNav.tasks', icon: 'fa-solid fa-list-check' },
  Client: { path: '/portal', labelKey: 'bottomNav.myProjects', icon: 'fa-solid fa-diagram-project' },
};

/**
 * Customer-facing roles chat on WhatsApp. Team chat (`/team-chat`) is HIDDEN
 * until it has a real backend, so Marketing / Developer get no chat shortcut
 * (`null`) — restore `{ path: '/team-chat', labelKey: 'bottomNav.chat', icon: 'fa-solid fa-comments' }`.
 */
export const ROLE_CHAT: Readonly<Record<BaseRole, { path: string; labelKey: string; icon: string } | null>> = {
  Admin: { path: '/whatsapp', labelKey: 'bottomNav.whatsapp', icon: 'fa-brands fa-whatsapp' },
  Sales: { path: '/whatsapp', labelKey: 'bottomNav.whatsapp', icon: 'fa-brands fa-whatsapp' },
  Support: { path: '/whatsapp', labelKey: 'bottomNav.whatsapp', icon: 'fa-brands fa-whatsapp' },
  Marketing: null,
  Developer: null,
  // Clients talk to the team through their project's requests, not chat.
  Client: { path: '/portal', labelKey: 'bottomNav.requests', icon: 'fa-solid fa-message' },
};
