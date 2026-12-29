/**
 * What a user on an admin-created (custom) RBAC role may open, by permission
 * resource instead of role name. Built-in roles keep the role lists in
 * `nav-sections.const.ts` / `ROUTE_ROLE_MAP`; a custom role (e.g. "مصمم جرافيك")
 * sees a page only when it holds ANY code on one of the listed resources.
 *
 * Keys are URL paths; the longest matching prefix wins. A path missing here is
 * closed to custom roles (the safe default) unless listed in `CUSTOM_ROLE_OPEN`.
 * Several resource keys per page = aliases for backend naming differences.
 */
export const CUSTOM_ROLE_PAGE_RESOURCES: Readonly<Record<string, readonly string[]>> = {
  // Dashboards
  '/sales-dashboard': ['customers', 'leads', 'pipeline'],
  '/appsupport-dashboard': ['supportTickets'],
  '/dashboardSupport': ['supportTickets'],
  '/developer-dashboard': ['projects', 'projectTasks'],

  // Sales
  '/leads/sales-leadsCustomer': ['customers', 'leads'],
  '/leads/buyers': ['customers'],
  '/leads/sales-pipeline': ['pipeline'],
  '/leads': ['customers', 'leads'],
  '/customer-follow-up': ['customerFollowUps'],
  '/customers/map': ['customerMap'],
  '/customers': ['customers'],
  '/price-offers': ['priceQuotations'],
  '/price-offer-contract': ['priceQuotations', 'contracts'],
  '/discount-approvals': ['priceQuotations', 'contracts'],
  '/sales-ops-room': ['salesOpsRoom'],
  '/sales-transfers': ['salesTransfers'],
  '/contracts-management': ['contracts'],
  '/contracts': ['contracts'],
  '/sale-contract': ['contracts'],
  '/sales-playbook': ['salesPlaybook'],
  '/schedule': ['appointments'],
  '/goals': ['goals'],

  // Support
  '/Designated-clients': ['supportCustomers', 'supportTickets'],
  '/SupportTickets': ['supportTickets'],
  '/SupportTicketsBoard': ['supportTickets'],
  '/SupportLog': ['supportTickets'],
  '/knowledge-base': ['articles', 'knowledgeBase'],

  // Developers
  '/ProjectManage': ['projects'],
  '/TasksManage': ['projectTasks'],
  '/projects': ['projects', 'projectTasks'],
  '/developer-analytics': ['developerAnalytics'],
  '/project-progress': ['projectProgress'],
  '/resources': ['resourceManagement'],
  '/vault': ['vault'],
  '/client-requests': ['clientRequests'],

  // Shared
  '/whatsapp/settings': ['whatsappSettings'],
  '/whatsapp': ['whatsapp'],
  '/payments': ['payments'],
  '/announcements': ['announcements'],
  '/notifications': ['notifications'],
  '/attendance': ['attendance'],

  // System
  '/settings': ['users', 'roles', 'companySettings'],
  '/ReportAndAnalytics': ['reports'],
};

/** Open to every signed-in staff user, whatever their codes. */
export const CUSTOM_ROLE_OPEN: readonly string[] = ['/account', '/404', '/team-chat'];

/** `/marketing/*` checks its own codes (`Marketing/permissions/me`) in its guard. */
export const CUSTOM_ROLE_MARKETING_PREFIX = '/marketing';

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** The resources guarding `url` (longest matching prefix), `null` if none matches. */
export function resourcesForPath(url: string): readonly string[] | null {
  const path = (url.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/';
  let best: string | null = null;
  for (const key of Object.keys(CUSTOM_ROLE_PAGE_RESOURCES)) {
    if (under(path, key) && (!best || key.length > best.length)) best = key;
  }
  return best ? CUSTOM_ROLE_PAGE_RESOURCES[best] : null;
}

/**
 * May a custom-role user open `url`? `holds(resource)` = has any code on it;
 * `marketing()` = has any Marketing Hub code.
 */
export function customRoleCanOpen(url: string, holds: (resource: string) => boolean, marketing: () => boolean): boolean {
  const path = url.split(/[?#]/)[0] || '/';
  if (CUSTOM_ROLE_OPEN.some((p) => under(path, p))) return true;
  if (under(path, CUSTOM_ROLE_MARKETING_PREFIX)) return marketing();
  const resources = resourcesForPath(path);
  return !!resources && resources.some(holds);
}
