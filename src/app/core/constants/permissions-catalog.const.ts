import { UserRole } from '../models/auth.model';
import { CatalogGroup, PermissionAction, PermissionCatalog, PermissionCode, PermissionLabel } from '../models/rbac.model';

/**
 * Seed permission catalog + the default per-role matrix.
 *
 * The LIVE catalog and matrix come from the backend (§A.3/§A.4). This file is
 * the mock's source of truth AND the client-side fallback, and it is written to
 * reproduce today's static-role behaviour exactly, so flipping `CONTRACT_MOCKS.rbac`
 * on changes nothing for existing users. Keep it in step with the backend seed.
 */

type Res = { key: string; ar: string; en: string; actions?: PermissionAction[] };

/** Default action set when a resource doesn't narrow it. */
const DEFAULT_ACTIONS: PermissionAction[] = ['view', 'create', 'edit', 'delete'];
const VIEW_ONLY: PermissionAction[] = ['view'];
const CRUD_PRINT_EXPORT: PermissionAction[] = ['view', 'create', 'edit', 'delete', 'print', 'export'];
const CRUD_EXPORT: PermissionAction[] = ['view', 'create', 'edit', 'delete', 'export'];

function res(key: string, ar: string, en: string, actions: PermissionAction[] = DEFAULT_ACTIONS): Res {
  return { key, ar, en, actions };
}

interface Grp {
  key: string;
  ar: string;
  en: string;
  resources: Res[];
}

const GROUPS: Grp[] = [
  {
    key: 'sales', ar: 'المبيعات', en: 'Sales',
    resources: [
      res('customers', 'العملاء', 'Customers', CRUD_EXPORT),
      res('leads', 'العملاء المحتملون', 'Leads', CRUD_EXPORT),
      res('pipeline', 'خط الأنابيب', 'Pipeline', VIEW_ONLY),
      res('contracts', 'العقود', 'Contracts', CRUD_PRINT_EXPORT),
      res('priceQuotations', 'عروض الأسعار', 'Price quotations', CRUD_PRINT_EXPORT),
      res('salesTransfers', 'تحويلات المبيعات', 'Sales transfers', ['view', 'create']),
      res('salesOpsRoom', 'غرفة عمليات المبيعات', 'Sales ops room', VIEW_ONLY),
      res('customerFollowUps', 'متابعة العملاء', 'Customer follow-up', ['view', 'viewAll', 'create', 'edit', 'delete', 'export']),
      res('salesPlaybook', 'دليل المبيعات', 'Sales playbook', ['view', 'create', 'edit', 'delete']),
      res('appointments', 'المواعيد', 'Appointments', DEFAULT_ACTIONS),
      res('customerMap', 'خريطة العملاء', 'Customer map', VIEW_ONLY),
    ],
  },
  {
    key: 'support', ar: 'الدعم الفني', en: 'Support',
    resources: [
      res('supportTickets', 'تذاكر الدعم', 'Support tickets', CRUD_EXPORT),
      res('supportCustomers', 'عملاء الدعم', 'Support customers', ['view', 'edit']),
      res('articles', 'قاعدة المعرفة', 'Knowledge base', DEFAULT_ACTIONS),
    ],
  },
  {
    key: 'developers', ar: 'المطورون', en: 'Developers',
    resources: [
      res('projects', 'المشاريع', 'Projects', CRUD_EXPORT),
      res('projectTasks', 'مهام المشاريع', 'Project tasks', DEFAULT_ACTIONS),
      res('developerAnalytics', 'تحليلات المطورين', 'Developer analytics', VIEW_ONLY),
      res('projectProgress', 'تقدّم المشاريع', 'Project progress', ['view', 'edit']),
      res('resourceManagement', 'إدارة الموارد', 'Resource management', VIEW_ONLY),
      res('vault', 'الخزنة', 'Vault', DEFAULT_ACTIONS),
    ],
  },
  {
    key: 'marketing', ar: 'التسويق', en: 'Marketing',
    // Marketing uses richer actions than CRUD (manage/approve/publish/…), matching
    // the backend catalog. These are the codes the server actually enforces.
    resources: [
      res('mkt.campaigns', 'الحملات', 'Campaigns', ['view', 'manage', 'delete', 'launchAds']),
      res('mkt.content', 'المحتوى', 'Content', ['view', 'manage', 'approve', 'publish']),
      res('mkt.social', 'السوشيال ميديا', 'Social', ['view', 'manage']),
      res('mkt.socialInbox', 'وارد السوشيال', 'Social inbox', ['view', 'reply']),
      res('mkt.tasks', 'المهام', 'Tasks', ['view', 'viewAll', 'manage']),
      res('mkt.requests', 'الطلبات', 'Requests', ['create', 'manage']),
      res('mkt.projects', 'مشاريع التسويق', 'Marketing projects', ['view', 'manage']),
      res('mkt.team', 'الفريق', 'Team', ['view', 'rate']),
      res('mkt.budget', 'الميزانية', 'Budget', ['view', 'manage', 'approve']),
      res('mkt.ideas', 'الأفكار', 'Ideas', ['create', 'approve']),
      res('mkt.leadForms', 'نماذج العملاء', 'Lead forms', ['view', 'manage']),
      res('mkt.reports', 'التقارير', 'Reports', ['view', 'export']),
      res('mkt.competitors', 'المنافسون', 'Competitors', ['view', 'manage']),
      res('mkt.automation', 'الأتمتة', 'Automation', ['view', 'manage']),
      res('mkt.ai', 'المساعد الذكي', 'AI assistant', ['use']),
      res('mkt.integrations', 'الربط', 'Integrations', ['manage']),
      res('mkt.settings', 'إعدادات التسويق', 'Marketing settings', ['view', 'manage']),
    ],
  },
  {
    key: 'comms', ar: 'التواصل والمشترك', en: 'Communication & shared',
    resources: [
      res('whatsapp', 'المحادثات', 'Conversations', ['view', 'create', 'delete']),
      res('announcements', 'الإعلانات', 'Announcements', DEFAULT_ACTIONS),
      res('notifications', 'الإشعارات', 'Notifications', ['view', 'create']),
      res('payments', 'روابط الدفع', 'Payment links', DEFAULT_ACTIONS),
      res('goals', 'الأهداف', 'Goals', CRUD_EXPORT),
      res('clientRequests', 'طلبات العملاء', 'Client requests', ['view', 'edit']),
      res('clientPortalLinks', 'روابط بوابة العملاء', 'Portal links', DEFAULT_ACTIONS),
      res('attendance', 'الحضور والإجازات', 'Attendance', ['view', 'edit']),
    ],
  },
  {
    key: 'system', ar: 'النظام', en: 'System',
    resources: [
      res('users', 'إدارة المستخدمين', 'User management', DEFAULT_ACTIONS),
      res('roles', 'الأدوار والصلاحيات', 'Roles & permissions', DEFAULT_ACTIONS),
      res('companySettings', 'إعدادات الشركة', 'Company settings', ['view', 'edit']),
    ],
  },
];

/** Labels for every action key the catalog may use (the server sends these live). */
export const ACTION_LABELS: PermissionLabel[] = [
  { key: 'view', labelAr: 'عرض', labelEn: 'View' },
  { key: 'create', labelAr: 'إضافة', labelEn: 'Create' },
  { key: 'edit', labelAr: 'تعديل', labelEn: 'Edit' },
  { key: 'delete', labelAr: 'حذف', labelEn: 'Delete' },
  { key: 'print', labelAr: 'طباعة', labelEn: 'Print' },
  { key: 'export', labelAr: 'تصدير', labelEn: 'Export' },
  { key: 'manage', labelAr: 'إدارة', labelEn: 'Manage' },
  { key: 'approve', labelAr: 'اعتماد', labelEn: 'Approve' },
  { key: 'publish', labelAr: 'نشر', labelEn: 'Publish' },
  { key: 'launchAds', labelAr: 'إطلاق إعلانات', labelEn: 'Launch ads' },
  { key: 'viewAll', labelAr: 'عرض الكل', labelEn: 'View all' },
  { key: 'reply', labelAr: 'رد', labelEn: 'Reply' },
  { key: 'rate', labelAr: 'تقييم', labelEn: 'Rate' },
  { key: 'use', labelAr: 'استخدام', labelEn: 'Use' },
];

/** Every distinct action across the catalog, in label order. */
const ALL_ACTIONS: PermissionAction[] = ACTION_LABELS.map((l) => l.key).filter((a) =>
  GROUPS.some((g) => g.resources.some((r) => (r.actions ?? DEFAULT_ACTIONS).includes(a))),
);

/** `PermissionCatalog` for the mock + fallback. */
export const PERMISSION_CATALOG: PermissionCatalog = {
  actions: ALL_ACTIONS,
  actionLabels: ACTION_LABELS,
  groups: GROUPS.map<CatalogGroup>((g) => ({
    key: g.key, labelAr: g.ar, labelEn: g.en,
    resources: g.resources.map((r) => ({ key: r.key, labelAr: r.ar, labelEn: r.en, actions: r.actions ?? DEFAULT_ACTIONS })),
  })),
};

/** Every code in the catalog (used to grant Admin "everything"). */
export const ALL_PERMISSION_CODES: PermissionCode[] = GROUPS.flatMap((g) =>
  g.resources.flatMap((r) => (r.actions ?? DEFAULT_ACTIONS).map((a) => `${r.key}.${a}`)),
);

/** All codes of one resource (helper for the seed matrix). */
function all(resourceKey: string): PermissionCode[] {
  for (const g of GROUPS) {
    const r = g.resources.find((x) => x.key === resourceKey);
    if (r) return (r.actions ?? DEFAULT_ACTIONS).map((a) => `${resourceKey}.${a}`);
  }
  return [];
}
/** Specific actions of one resource. */
function some(resourceKey: string, ...actions: PermissionAction[]): PermissionCode[] {
  return actions.map((a) => `${resourceKey}.${a}`);
}

/** Every marketing resource, full CRUD — for marketing manager. */
const ALL_MARKETING: PermissionCode[] = GROUPS.find((g) => g.key === 'marketing')!
  .resources.flatMap((r) => (r.actions ?? DEFAULT_ACTIONS).map((a) => `${r.key}.${a}`));

const SHARED_STAFF: PermissionCode[] = [
  ...some('announcements', 'view'),
  ...some('notifications', 'view'),
  ...some('goals', 'view'),
];

/**
 * §A.4 — the default codes each SYSTEM role gets, reproducing today's behaviour.
 * The backend owns the live values; this mirrors them so the mock is faithful.
 * (`Admin` is handled as "everything" in the store, not listed here.)
 */
export const DEFAULT_ROLE_PERMISSIONS: Readonly<Record<Exclude<UserRole, 'Admin' | 'Client'>, PermissionCode[]>> = {
  Sales: [
    ...some('customers', 'view', 'create', 'edit', 'export'),
    ...all('leads'),
    ...some('pipeline', 'view'),
    ...some('contracts', 'view', 'create', 'edit', 'print'),
    ...all('priceQuotations'),
    ...some('salesPlaybook', 'view'),
    ...all('appointments'),
    ...some('customerMap', 'view'),
    ...some('salesTransfers', 'view'),
    ...some('whatsapp', 'view', 'create'),
    ...some('payments', 'view', 'create'),
    ...SHARED_STAFF,
  ],
  Support: [
    ...all('supportTickets'),
    ...some('supportCustomers', 'view', 'edit'),
    ...all('articles'),
    ...some('salesPlaybook', 'view'),
    ...some('whatsapp', 'view', 'create'),
    ...SHARED_STAFF,
  ],
  Developer: [
    ...some('projects', 'view'),
    ...some('projectTasks', 'view', 'edit'),
    ...some('developerAnalytics', 'view'),
    ...some('projectProgress', 'view', 'edit'),
    ...some('vault', 'view'),
    ...some('mkt.requests', 'create'),
    ...SHARED_STAFF,
  ],
  // Marketing staff baseline — the admin refines per employee/role. Mirrors
  // the old MarketingStaff title defaults, generalized.
  Marketing: [
    ...some('mkt.campaigns', 'view'),
    ...some('mkt.content', 'view'),
    ...some('mkt.socialInbox', 'view'),
    ...some('mkt.team', 'view'),
    ...some('mkt.requests', 'create'),
    ...some('mkt.ideas', 'create'),
    ...some('mkt.ai', 'use'),
    ...some('whatsapp', 'view', 'create'),
    ...SHARED_STAFF,
  ],
  SalesManager: [
    ...all('customers'), ...all('leads'), ...some('pipeline', 'view'), ...all('contracts'),
    ...all('priceQuotations'), ...all('salesTransfers'), ...some('salesOpsRoom', 'view'),
    ...all('customerFollowUps'),
    ...all('salesPlaybook'), ...all('appointments'), ...some('customerMap', 'view'),
    ...all('whatsapp'), ...all('goals'), ...all('payments'),
    ...some('announcements', 'view'), ...some('notifications', 'view'),
  ],
  SupportManager: [
    ...all('supportTickets'), ...all('supportCustomers'), ...all('articles'),
    ...all('salesPlaybook'), ...all('whatsapp'), ...all('goals'),
    ...some('announcements', 'view'), ...some('notifications', 'view'),
  ],
  DeveloperManager: [
    ...all('projects'), ...all('projectTasks'), ...some('developerAnalytics', 'view'),
    ...all('projectProgress'), ...some('resourceManagement', 'view'), ...all('vault'),
    ...all('goals'), ...some('announcements', 'view'), ...some('notifications', 'view'),
  ],
  MarketingManager: [
    ...ALL_MARKETING, ...all('whatsapp'), ...all('goals'),
    ...some('announcements', 'view'), ...some('notifications', 'view'),
  ],
};
