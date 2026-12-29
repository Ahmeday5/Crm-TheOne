/**
 * Single source of truth for backend endpoints.
 * Paths are relative to `environment.apiUrl` — `ApiService` strips/adds the
 * leading slash so both forms work.
 */
export const API_ENDPOINTS = {
  auth: {
    login: 'Auth/login',
    refresh: 'Auth/refresh-token',
    logout: 'Auth/logout',
    me: 'Auth/me',
    /** PUT (multipart `image`) uploads/replaces, DELETE removes — any signed-in user. */
    profileImage: 'Auth/profile-image',
    sales: 'Auth/sales',
    support: 'Auth/support',
    developers: 'Auth/developers',
    /** Includes the department manager (`role: "MarketingManager"`), like the other rosters. */
    marketing: 'Auth/marketing',
    admins: 'Auth/admins',
  },
  users: {
    list: 'Auth/GetAllUsers',
    byId: (id: string) => `Auth/GetUserbyId?userid=${encodeURIComponent(id)}`,
    add: 'Auth/AddApplicationUser',
    update: (id: string) => `Auth/update-user/${encodeURIComponent(id)}`,
    delete: (id: string) => `Auth/delete-user/${encodeURIComponent(id)}`,
    /** Available role names for the role pickers (`["Marketing","Sales",…]`). */
    roles: 'Auth/roles',
    /** PUT `{ roleId }` — assign/change a user's RBAC role (`docs/backend-prompt-rbac-and-marketing-routing.md` §A.11). */
    setRole: (id: string) => `Auth/users/${encodeURIComponent(id)}/role`,
  },
  /**
   * Dynamic roles & permissions (RBAC) — `docs/backend-prompt-rbac-and-marketing-routing.md` §A.
   * Admin manages roles and their per-resource/per-action permissions; every
   * signed-in user reads their own effective codes from `permissions/me`.
   * Runs on the shared mock while `CONTRACT_MOCKS.rbac` is on.
   */
  rbac: {
    /** GET — the full permission catalog (groups → resources → actions). Static, cacheable. §A.3 */
    permissionsCatalog: 'Rbac/permissions/catalog',
    /** GET — the caller's effective permissions (`{ roleName, isAdmin, permissions[] }`). §A.5 */
    permissionsMe: 'Rbac/permissions/me',
    /** GET list (with user counts) · POST create. §A.6/§A.8 */
    roles: 'Rbac/roles',
    /** GET one role with its codes · PUT replace · DELETE. §A.7/§A.9/§A.10 */
    role: (id: string) => `Rbac/roles/${encodeURIComponent(id)}`,
    /** GET paged — the users holding this role. */
    roleUsers: (id: string) => `Rbac/roles/${encodeURIComponent(id)}/users`,
  },
  campaigns: {
    list: 'Campaigns/GetAllCampaigns',
    dropdown: 'Campaigns/dropdown',
    dropdownCountries: 'Campaigns/dropdownCountries',
    statistics: 'Campaigns/StatisticsDashboard',
    performance: 'Campaigns/CampaignPerformance',
    byId: (id: number | string) => `Campaigns/${id}/getCampaignById`,
    add: 'Campaigns/CreateCampaign',
    update: (id: number | string) => `Campaigns/UpdateCampaign/${id}`,
    delete: (id: number | string) => `Campaigns/${id}/deleteCampaign`,
    toggleStatus: (id: number | string) => `Campaigns/${id}/toggleStatus`,
    // ── Marketing Hub additions (docs/backend-prompt-marketing-hub.md §7, §17) ──
    /** GET — same filters as the list → KPI strip. */
    summary: 'Campaigns/summary',
    /** GET paged — the customers a campaign brought in. */
    customers: (id: number | string) => `Campaigns/${id}/customers`,
    /** GET `?from&to` · POST upsert a manual day. */
    spend: (id: number | string) => `Campaigns/${id}/spend`,
    spendEntry: (id: number | string, entryId: number | string) => `Campaigns/${id}/spend/${entryId}`,
    /** GET history · POST launch ads on the connected ad accounts. */
    adLaunches: (id: number | string) => `Campaigns/${id}/ad-launches`,
    ads: (id: number | string) => `Campaigns/${id}/ads`,
  },
  reports: {
    list: 'Reports',
    myReports: 'Reports/myreports',
    byId: (id: number | string) => `Reports/${id}`,
    create: 'Reports',
    update: (id: number | string) => `Reports/${id}`,
    delete: (id: number | string) => `Reports/${id}`,
  },
  channelSources: {
    list: 'ChannelSources',
    add: 'ChannelSources',
  },
  services: {
    list: 'Services',
    byId: (id: number | string) => `Services/${id}`,
    add: 'Services',
    update: (id: number | string) => `Services/${id}`,
    delete: (id: number | string) => `Services/${id}`,
  },
  customers: {
    list: 'Customers/getLeadCustomer',
    salesCustomers: 'Customers/getSalesCustomers',
    supportCustomers: 'Customers/getSupportCustomers',
    /**
     * GET (Admin: all buyers; Sales / Support: buyers assigned to them;
     * Marketing: 403) — paged, same filters as the other lists minus status.
     */
    buyers: 'Customers/buyers',
    /** GET — `?SearchPhoneOrName=` (+ `From` / `To`); not paged. */
    search: 'Customers/search',
    byId: (id: number | string) => `Customers/${id}/getCustomerById`,
    create: 'Customers/CreateCustomer',
    update: (id: number | string) => `Customers/updateCustomer/${id}`,
    delete: (id: number | string) => `Customers/${id}`,
    assign: (id: number | string) => `Customers/${id}/assign`,
    assignSupport: (id: number | string) => `Customers/${id}/AssignToSupportPerson`,
    changeStatus: (id: number | string) => `Customers/${id}/status`,
    followUp: (id: number | string) => `Customers/${id}/followUp`,
    statuses: 'Customers/statuses',
    /** Log a contact attempt (call result + optional notes) for this customer. */
    contact: (id: number | string) => `Customers/${id}/contact`,
    /** Customer picker for price quotations — each item carries its services. */
    dropdown: 'Customers/dropdownCustomers',
    /** Egypt's 27 governorates (`code` = ISO 3166-2, e.g. `EG-C`). Static. */
    governorates: 'Customers/governorates',
    /**
     * GET (Admin, Sales — Sales sees only own customers) customers per country
     * and per Egyptian governorate. All filters optional.
     */
    map: 'Customers/map',
    /** GET `{ total, new, transferredToSales, unassigned }` — same filters as `getLeadCustomer` minus status/paging (Marketing Hub §9). */
    leadStats: 'Customers/lead-stats',
  },
  /** Moving customers between sales reps (Admin + SalesManager; reps read what they received). */
  /** GET — live sales floor (Admin + sales manager); the team list excludes the manager. */
  salesOpsRoom: 'SalesOpsRoom',
  salesTransfers: {
    /** GET per-rep counts (potential / own / transferred in & out / by status). */
    summary: 'SalesTransfers/summary',
    /** GET who can move from → to (`previouslyWithTarget` rows are blocked). */
    candidates: 'SalesTransfers/candidates',
    /** POST run a transfer (`Selected` | `Count` | `All`). */
    transfer: 'SalesTransfers',
    /** POST send transferred customers back to their original rep. */
    return: 'SalesTransfers/return',
    /** GET paged operations log (`kind`, `userId`, `from`, `to`). */
    history: 'SalesTransfers/history',
    historyById: (id: number | string) => `SalesTransfers/history/${id}`,
    /** GET one customer's transfer timeline, newest first. */
    customer: (customerId: number | string) => `SalesTransfers/customers/${customerId}`,
  },
  /** Buyers + their contracts + the follow-up log (`/customer-follow-up`). Runs on a mock while `CONTRACT_MOCKS.customerFollowUps` is on. */
  customerFollowUps: {
    /** GET — may the caller open the page, and on whose customers? Never 403. */
    access: 'CustomerFollowUps/access',
    /** GET · PUT (Admin) — the "open to sales reps" switch and the day thresholds. */
    settings: 'CustomerFollowUps/settings',
    /** GET paged. */
    list: 'CustomerFollowUps',
    /** GET — tab counters + KPIs, same filters as the list. */
    summary: 'CustomerFollowUps/summary',
    customer: (customerId: number) => `CustomerFollowUps/customers/${customerId}`,
    /** GET paged (newest first) · POST a contact or a note. */
    logs: (customerId: number) => `CustomerFollowUps/customers/${customerId}/logs`,
    /** PUT `{ note }` · DELETE. */
    log: (logId: number) => `CustomerFollowUps/logs/${logId}`,
    /** PUT `{ doNotContact, reason }`. */
    doNotContact: (customerId: number) => `CustomerFollowUps/customers/${customerId}/do-not-contact`,
    /** POST `{ customerIds, nextFollowUpAt }`. */
    bulkSchedule: 'CustomerFollowUps/bulk/schedule',
  },
  customerNotes: {
    /** GET every note on the customer, each with its writer's name (several sales reps after a transfer). */
    list: (customerId: number | string) => `CustomerNotes/customer/${customerId}`,
    /**
     * Upserts the note slot for the caller's role (Marketing / Sales / Support).
     * Backend rejects (400) when the caller isn't the current assignee.
     */
    myNote: (customerId: number | string) =>
      `CustomerNotes/customer/${customerId}/myNote`,
  },
  priceQuotations: {
    list: 'PriceQuotations',
    byId: (id: number | string) => `PriceQuotations/${id}`,
    add: 'PriceQuotations',
    update: (id: number | string) => `PriceQuotations/${id}`,
    delete: (id: number | string) => `PriceQuotations/${id}`,
  },
  contracts: {
    list: 'Contracts/GetContracts',
    byId: (id: number | string) => `Contracts/GetContractById/${id}`,
    create: 'Contracts/CreateContract',
    update: (id: number | string) => `Contracts/UpdateContract/${id}`,
    delete: (id: number | string) => `Contracts/DeleteContract/${id}`,
    statistics: 'Contracts/ContractStatistics',
    /** POST (Admin; Sales: own) — extends the same contract and logs the old period. */
    renew: (id: number | string) => `Contracts/RenewContract/${id}`,
    /** GET renewal history, newest first. */
    renewals: (id: number | string) => `Contracts/ContractRenewals/${id}`,
  },
  /**
   * Accounts vault (Admin only) — email / server credentials. Reads never
   * carry the password; `password` is the only way to get it (logged
   * server-side). Nothing from here is ever cached client-side.
   */
  vault: {
    /** GET `?type=&search=&customerId=&projectId=&pageIndex=&pageSize=` (paged). POST creates. */
    list: 'Vault',
    /** GET / PUT / DELETE one account. */
    byId: (id: number | string) => `Vault/${id}`,
    /** GET `{ id, password }`. */
    password: (id: number | string) => `Vault/${id}/password`,
    // ── Page lock (separate password; every call above then needs `X-Vault-Token`) ──
    /** GET `{ isConfigured }`. */
    lockStatus: 'Vault/lock-status',
    /** POST `{ password }` — first time only (409 once configured). */
    lockSetup: 'Vault/lock/setup',
    /** POST `{ password }` → `{ vaultToken, expiresAt }`; 401 wrong, 429 locked out. */
    unlock: 'Vault/unlock',
    /** POST `{ currentPassword, newPassword }` — revokes every open vault token. */
    lockChangePassword: 'Vault/lock/change-password',
    /** GET paged lock audit (needs `X-Vault-Token`). */
    lockAudit: 'Vault/lock/audit',
  },
  appointments: {
    list: 'Appointments/GetAppointments',
    byId: (id: number | string) => `Appointments/GetAppointmentById/${id}`,
    create: 'Appointments/CreateAppointment',
    update: (id: number | string) => `Appointments/UpdateAppointment/${id}`,
    delete: (id: number | string) => `Appointments/DeleteAppointment/${id}`,
    changeStatus: (id: number | string) => `Appointments/${id}/status`,
    stats: 'Appointments/GetStats',
  },
  support: {
    returnToSalesPerson: (customerId: number | string) =>
      `Support/${customerId}/ReturnToSalesPerson`,
    /** KPI strip + status breakdown + weekly-resolved trend for the dashboard. */
    dashboard: 'Support/Dashboard',
    /** Live KPI counts for the designated-clients page. */
    customerStats: 'Support/CustomerStats',
  },
  supportTickets: {
    list: 'SupportTickets/GetTickets',
    byId: (id: number | string) => `SupportTickets/GetTicketById/${id}`,
    create: 'SupportTickets/CreateTicket',
    update: (id: number | string) => `SupportTickets/UpdateTicket/${id}`,
    delete: (id: number | string) => `SupportTickets/DeleteTicket/${id}`,
    statistics: 'SupportTickets/TicketStatistics',
    statuses: 'SupportTickets/TicketStatuses',
    priorities: 'SupportTickets/TicketPriorities',
    customerServices: (customerId: number | string) => `SupportTickets/CustomerServices/${customerId}`,
  },
  marketing: {
    statistics: 'Marketing/DashboardsStatistics',
    sourcePerformance: 'Marketing/SourcePerformance',
    last7Days: 'Marketing/potentialCustomersLastdays',
    salesStatistics: 'Marketing/statistics',
  },
  /**
   * Marketing Hub (`/marketing`) — the whole contract lives in
   * `docs/backend-prompt-marketing-hub.md`; section numbers below point at it.
   * Every area runs on the shared mock while its `CONTRACT_MOCKS.marketing*` flag is on.
   */
  marketingHub: {
    // §3 permissions
    permissionsMe: 'Marketing/permissions/me',
    permissionsMatrix: 'Marketing/permissions/matrix',
    // §4 settings
    settings: 'Marketing/settings',
    // §5 media
    media: 'Marketing/media',
    mediaById: (id: number | string) => `Marketing/media/${id}`,
    // §6 overview
    overview: 'Marketing/overview',
    // §8 performance
    performance: 'Marketing/campaign-performance',
    funnel: (campaignId: number | string) => `Marketing/campaign-performance/${campaignId}/funnel`,
    // §10 lead forms
    leadForms: 'Marketing/lead-forms',
    leadForm: (id: number | string) => `Marketing/lead-forms/${id}`,
    leadFormActive: (id: number | string) => `Marketing/lead-forms/${id}/active`,
    leadFormRegenerateKey: (id: number | string) => `Marketing/lead-forms/${id}/regenerate-key`,
    leadFormSubmissions: (id: number | string) => `Marketing/lead-forms/${id}/submissions`,
    publicLeadForm: (publicKey: string) => `Public/LeadForms/${encodeURIComponent(publicKey)}`,
    webForm: 'Leads/WebForm',
    // §11 requests
    requests: 'Marketing/requests',
    requestsSummary: 'Marketing/requests/summary',
    request: (id: number | string) => `Marketing/requests/${id}`,
    requestAction: (id: number | string, action: 'accept' | 'start' | 'deliver' | 'reject' | 'cancel' | 'comments') =>
      `Marketing/requests/${id}/${action}`,
    // §12 content
    content: 'Marketing/content',
    contentSummary: 'Marketing/content/summary',
    contentCalendar: 'Marketing/content/calendar',
    contentById: (id: number | string) => `Marketing/content/${id}`,
    contentStatus: (id: number | string) => `Marketing/content/${id}/status`,
    contentApprove: (id: number | string) => `Marketing/content/${id}/approve`,
    contentRequestChanges: (id: number | string) => `Marketing/content/${id}/request-changes`,
    contentSchedule: (id: number | string) => `Marketing/content/${id}/schedule`,
    contentMarkPublished: (id: number | string) => `Marketing/content/${id}/mark-published`,
    contentDuplicate: (id: number | string) => `Marketing/content/${id}/duplicate`,
    contentCategories: 'Marketing/content-categories',
    contentCategory: (id: number | string) => `Marketing/content-categories/${id}`,
    // §13 social accounts
    socialAccounts: 'Marketing/social-accounts',
    socialAccount: (id: number | string) => `Marketing/social-accounts/${id}`,
    socialAccountMetrics: (id: number | string) => `Marketing/social-accounts/${id}/metrics`,
    socialAccountSync: (id: number | string) => `Marketing/social-accounts/${id}/sync`,
    // §14 integrations
    integrations: 'Marketing/integrations',
    integrationConnect: (provider: string) => `Marketing/integrations/${provider}/connect`,
    integrationAssets: (provider: string) => `Marketing/integrations/${provider}/assets`,
    integration: (provider: string) => `Marketing/integrations/${provider}`,
    adAccounts: 'Marketing/ad-accounts',
    // §15 publishing
    platformRules: 'Marketing/platform-rules',
    contentPublish: (id: number | string) => `Marketing/content/${id}/publish`,
    contentPublications: (id: number | string) => `Marketing/content/${id}/publications`,
    publicationRetry: (id: number | string) => `Marketing/publications/${id}/retry`,
    publicationCancel: (id: number | string) => `Marketing/publications/${id}/cancel`,
    // §16 social inbox
    // §17 ads
    adPause: (adId: number | string) => `Marketing/ads/${adId}/pause`,
    adResume: (adId: number | string) => `Marketing/ads/${adId}/resume`,
    adSync: (adId: number | string) => `Marketing/ads/${adId}/sync`,
    // §18 tasks
    tasks: 'Marketing/tasks',
    tasksBoard: 'Marketing/tasks/board',
    tasksSummary: 'Marketing/tasks/summary',
    task: (id: number | string) => `Marketing/tasks/${id}`,
    taskStatus: (id: number | string) => `Marketing/tasks/${id}/status`,
    taskAssignee: (id: number | string) => `Marketing/tasks/${id}/assignee`,
    /** GET / POST `{ text?, attachmentIds? }` — a worker's reply with file + note (§B.3). */
    taskComments: (id: number | string) => `Marketing/tasks/${id}/comments`,
    // §19 projects
    projects: 'Marketing/projects',
    projectsSummary: 'Marketing/projects/summary',
    project: (id: number | string) => `Marketing/projects/${id}`,
    projectStatus: (id: number | string) => `Marketing/projects/${id}/status`,
    projectTimeline: (id: number | string) => `Marketing/projects/${id}/timeline`,
    // §20 team
    team: 'Marketing/team',
    teamMembers: 'Marketing/team/members',
    teamTitle: (userId: string) => `Marketing/team/${encodeURIComponent(userId)}/title`,
    teamRating: (userId: string, year: number, month: number) =>
      `Marketing/team/${encodeURIComponent(userId)}/ratings/${year}/${month}`,
    teamRatings: (userId: string) => `Marketing/team/${encodeURIComponent(userId)}/ratings`,
    // §21 budget
    budgets: 'Marketing/budgets',
    budget: (year: number, month: number) => `Marketing/budgets/${year}/${month}`,
    budgetCopyPrevious: (year: number, month: number) => `Marketing/budgets/${year}/${month}/copy-from-previous`,
    expenses: 'Marketing/expenses',
    expensesExport: 'Marketing/expenses/export',
    expense: (id: number | string) => `Marketing/expenses/${id}`,
    expenseApprove: (id: number | string) => `Marketing/expenses/${id}/approve`,
    expenseReject: (id: number | string) => `Marketing/expenses/${id}/reject`,
    // §22 reports
    report: (key: string) => `Marketing/reports/${key}`,
    reportExport: (key: string) => `Marketing/reports/${key}/export`,
    // §23 sales analysis
    salesAnalysis: 'Marketing/sales-analysis',
    salesAnalysisCustomers: 'Marketing/sales-analysis/customers',
    // §24 competitors
    competitorsInsights: 'Marketing/competitors/insights',
    // §25 ideas
    ideas: 'Marketing/ideas',
    ideasSummary: 'Marketing/ideas/summary',
    idea: (id: number | string) => `Marketing/ideas/${id}`,
    ideaVote: (id: number | string) => `Marketing/ideas/${id}/vote`,
    ideaReview: (id: number | string) => `Marketing/ideas/${id}/review`,
    ideaConvert: (id: number | string) => `Marketing/ideas/${id}/convert`,
    // §26 automation
    automations: 'Marketing/automations',
    automation: (key: string) => `Marketing/automations/${key}`,
    automationRun: (key: string) => `Marketing/automations/${key}/run`,
    automationRuns: 'Marketing/automations/runs',
    weeklyReportPreview: 'Marketing/automations/weekly-report/preview',
    // §27 AI
    aiStatus: 'Marketing/ai/status',
    aiGenerate: 'Marketing/ai/generate',
  },
  /** Admin-facing project management — full CRUD across every project. */
  managerProjects: {
    list: 'ManagerProjects/GetProjects',
    active: 'ManagerProjects/GetActiveProjects',
    byId: (id: number | string) => `ManagerProjects/GetProjectById/${id}`,
    create: 'ManagerProjects/CreateProject',
    update: (id: number | string) => `ManagerProjects/UpdateProject/${id}`,
    delete: (id: number | string) => `ManagerProjects/DeleteProject/${id}`,
    // ── Project workspace (everything about one project, one place) ──
    /** GET list · PUT replaces the whole team `{ developers: [...] }`. */
    developers: (pid: number | string) => `ManagerProjects/${pid}/developers`,
    developer: (pid: number | string, devId: string) => `ManagerProjects/${pid}/developers/${devId}`,
    /** Paged, newest first. */
    timeline: (pid: number | string) => `ManagerProjects/${pid}/timeline`,
    /** GET the customer's portal link as seen from this project · POST create one. */
    clientLink: (pid: number | string) => `ManagerProjects/${pid}/client-link`,
    clientRequests: (pid: number | string) => `ManagerProjects/${pid}/client-requests`,
    clientRequest: (pid: number | string, id: number | string) => `ManagerProjects/${pid}/client-requests/${id}`,
    clientRequestComments: (pid: number | string, id: number | string) =>
      `ManagerProjects/${pid}/client-requests/${id}/comments`,
    /** What the project is made of (website / dashboard / each app) — the client's request picker. */
    surfaces: (pid: number | string) => `ManagerProjects/${pid}/surfaces`,
    surface: (pid: number | string, id: number | string) => `ManagerProjects/${pid}/surfaces/${id}`,
    surfacesOrder: (pid: number | string) => `ManagerProjects/${pid}/surfaces/order`,
    ...projectDeliverables('ManagerProjects'),
  },
  /** Developer-facing, read-only view scoped to the signed-in developer. */
  developerProjects: {
    myProjects: 'DeveloperProjects/GetMyProjects',
    myActive: 'DeveloperProjects/GetMyActiveProjects',
    myById: (id: number | string) => `DeveloperProjects/GetMyProjectById/${id}`,
    ...projectDeliverables('DeveloperProjects'),
  },
  /**
   * Client portal — opened from a private magic link (no username/password).
   * `session` trades the link token for a short-lived portal JWT; everything
   * else is scoped server-side to that link's customer.
   */
  clientPortal: {
    session: 'ClientPortal/session',
    /** Anonymous, cacheable — company identity for the portal chrome. */
    branding: 'ClientPortal/branding',
    me: 'ClientPortal/me',
    myProjects: 'ClientPortal/MyProjects',
    project: (pid: number | string) => `ClientPortal/Projects/${pid}`,
    progressHistory: (pid: number | string) => `ClientPortal/Projects/${pid}/progress-history`,
    timeline: (pid: number | string) => `ClientPortal/Projects/${pid}/timeline`,
    credentials: (pid: number | string) => `ClientPortal/Projects/${pid}/credentials`,
    credentialReveal: (pid: number | string, id: number | string) =>
      `ClientPortal/Projects/${pid}/credentials/${id}/reveal`,
    releases: (pid: number | string) => `ClientPortal/Projects/${pid}/releases`,
    releasesLatest: (pid: number | string) => `ClientPortal/Projects/${pid}/releases/latest`,
    /** POST → `{ url, expiresAt }` — a signed, session-free URL (QR / phone install). */
    releaseDownloadLink: (pid: number | string, id: number | string) =>
      `ClientPortal/Projects/${pid}/releases/${id}/download-link`,
    /** GET paged (own) · POST multipart create. */
    requests: (pid: number | string) => `ClientPortal/Projects/${pid}/requests`,
    /** What the "new request" picker offers for this project. */
    requestOptions: (pid: number | string) => `ClientPortal/Projects/${pid}/request-options`,
    request: (id: number | string) => `ClientPortal/requests/${id}`,
    requestComments: (id: number | string) => `ClientPortal/requests/${id}/comments`,
  },
  /** Admin triage of client requests across all projects (Admin only). */
  clientRequests: {
    list: 'ClientRequests',
    summary: 'ClientRequests/summary',
    byId: (id: number | string) => `ClientRequests/${id}`,
    approve: (id: number | string) => `ClientRequests/${id}/approve`,
    reject: (id: number | string) => `ClientRequests/${id}/reject`,
    clarify: (id: number | string) => `ClientRequests/${id}/clarify`,
    reopenReview: (id: number | string) => `ClientRequests/${id}/reopen-review`,
    classification: (id: number | string) => `ClientRequests/${id}/classification`,
    comments: (id: number | string) => `ClientRequests/${id}/comments`,
  },
  /** Admin — the per-customer private portal links. */
  clientPortalLinks: {
    list: 'ClientPortalLinks',
    create: 'ClientPortalLinks',
    byId: (id: number | string) => `ClientPortalLinks/${id}`,
    reveal: (id: number | string) => `ClientPortalLinks/${id}/reveal`,
    regenerate: (id: number | string) => `ClientPortalLinks/${id}/regenerate`,
    accessLog: (id: number | string) => `ClientPortalLinks/${id}/access-log`,
  },
  /** Admin-facing task management — full CRUD + board statistics + control panel. */
  managerTasks: {
    list: 'ManagerTasks/GetTasks',
    byId: (id: number | string) => `ManagerTasks/GetTaskById/${id}`,
    create: 'ManagerTasks/CreateTask',
    update: (id: number | string) => `ManagerTasks/UpdateTask/${id}`,
    delete: (id: number | string) => `ManagerTasks/DeleteTask/${id}`,
    statistics: 'ManagerTasks/GetStatistics',
    controlPanel: 'ManagerTasks/GetControlPanel',
  },
  /** Developer-team analytics page — single unified endpoint. */
  developerAnalytics: {
    all: 'DeveloperAnalytics',
    /** Project picker for the analytics filters — admin may pass `developerId` to scope it. */
    projectOptions: 'DeveloperAnalytics/ProjectOptions',
  },
  /** Developer-facing tasks — read-only scope + status/hours updates only. */
  developerTasks: {
    myTasks: 'DeveloperTasks/GetMyTasks',
    myById: (id: number | string) => `DeveloperTasks/GetMyTaskById/${id}`,
    updateMyStatus: (id: number | string) =>
      `DeveloperTasks/UpdateMyTaskStatus/${id}`,
    statistics: 'DeveloperTasks/GetMyStatistics',
    controlPanel: 'DeveloperTasks/GetMyControlPanel',
  },
  sales: {
    dashboardStatistics: 'Sales/SalesDashboardStatistics',
    customerStatusCount: 'Sales/SalesCustomerStatusCount',
    notBuyingReasons: 'Sales/NotBuyingReasons',
    /** Kanban board — stats + one column per customer status. */
    pipeline: 'Sales/Pipeline',
  },
  /** Resource-management board — team workload + per-developer distribution. */
  resourceManagement: {
    teamWorkload: 'ResourceManagement/TeamWorkload',
    workloadDistribution: 'ResourceManagement/WorkloadDistribution',
  },
  /** White-label company settings — branding, contact info, default currency. */
  companySettings: {
    get: 'CompanySettings',
    update: 'CompanySettings/Update',
  },
  /** Admin/manager landing dashboard — aggregate KPIs, revenue + buyers trends. */
  adminDashboard: {
    get: 'AdminDashboard',
  },
  /** Goals & motivation — Admin CRUD + employee progress tracking. */
  goals: {
    list: 'Goals',
    my: 'Goals/my',
    byId: (id: number | string) => `Goals/${id}`,
    create: 'Goals',
    update: (id: number | string) => `Goals/${id}`,
    delete: (id: number | string) => `Goals/${id}`,
    /** Aggregate stats — admin sees all, employee sees own. */
    stats: 'Goals/stats',
    /** GET: `{ current, active, upcoming, expired, all }` — same filters as the list minus `Status`, scoped by role. */
    statusCounts: 'Goals/status-counts',
    /** PATCH (Sales, multipart): log an amount — `Value`, `Details`, optional `attachment`. */
    progress: (id: number | string) => `Goals/${id}/progress`,
    /** PUT (Admin, multipart) edits / DELETE (Admin) removes one logged amount — `entryId` is a `progressEntries[].id`. */
    progressEntry: (entryId: number | string) => `Goals/progress-entries/${entryId}`,
    /** GET: per-goal stats (full goal object — same shape as byId). */
    goalStats: (id: number | string) => `Goals/${id}/stats`,
    /** GET: ranked leaderboard by points/reward — filterable by type, date range, user. */
    leaderboard: 'Goals/Leaderboard',
    /** GET: the caller's own currently-active goal(s) — auto-removed server-side once the goal's end date passes. */
    active: 'Goals/active',
  },
  /** Per-user notification center + bell badge + FCM push registration. */
  /**
   * Announcements board + sticky banner (`docs/api/announcements.md`).
   * Live updates arrive on the shared `/hubs/app` SignalR hub.
   */
  announcements: {
    /** GET `?includeExpired=&search=` — scoped to the caller; Admin also gets read stats. */
    list: 'Announcements',
    /** GET: live today for the caller (banner), pinned first. */
    active: 'Announcements/Active',
    create: 'Announcements',
    update: (id: number) => `Announcements/${id}`,
    delete: (id: number) => `Announcements/${id}`,
    /** POST: mark read for the caller. */
    read: (id: number) => `Announcements/${id}/Read`,
    /** GET (Admin): `[{ userId, fullName, hasRead, readAt }]`. */
    readers: (id: number) => `Announcements/${id}/Readers`,
  },
  /**
   * Sales playbook (`/sales-playbook`). Reads are open to every role; content
   * writes are Admin-only; competitor mentions are Admin / Sales / Support.
   * Mention endpoints answer 401 "Unauthorized access." for a customer the
   * caller doesn't own — a permission error, not an expired session.
   */
  salesPlaybook: {
    /** GET `?serviceId=&search=` → `CallScriptDto[]` (not paged). POST (Admin). */
    scripts: 'SalesPlaybook/CallScripts',
    script: (id: number | string) => `SalesPlaybook/CallScripts/${id}`,
    /** GET `?pageIndex=&pageSize=(≤100)&search=&category=` → paged. POST (Admin). */
    objections: 'SalesPlaybook/Objections',
    objection: (id: number | string) => `SalesPlaybook/Objections/${id}`,
    /** GET → `[{ category, count }]`. */
    objectionCategories: 'SalesPlaybook/Objections/Categories',
    /** GET `?search=` → `CompetitorDto[]` with `mentions = null`. POST (Admin). */
    competitors: 'SalesPlaybook/Competitors',
    /** GET → the competitor with its `mentions`. PUT / DELETE (Admin). */
    competitor: (id: number | string) => `SalesPlaybook/Competitors/${id}`,
    /** POST `{ customerId, note }` — upserts the customer's mention. */
    competitorMentions: (id: number | string) => `SalesPlaybook/Competitors/${id}/Mentions`,
    mention: (mentionId: number | string) => `SalesPlaybook/Mentions/${mentionId}`,
    /** GET → `CompetitorMentionDto[]` for one customer. */
    customerCompetitors: (customerId: number) => `SalesPlaybook/Customers/${customerId}/Competitors`,
    /** GET `?search=&category=&serviceId=` → `QuickReplyDto[]` (not paged). POST (Admin). */
    quickReplies: 'SalesPlaybook/QuickReplies',
    quickReply: (id: number | string) => `SalesPlaybook/QuickReplies/${id}`,
    /** GET `?customerId=` → `{ id, text }` with placeholders filled server-side. */
    renderQuickReply: (id: number | string) => `SalesPlaybook/QuickReplies/${id}/Render`,
    /** POST (Admin), no body — idempotent. */
    loadDefaultContent: 'SalesPlaybook/LoadDefaultContent',
  },
  /** Attendance & leave (`docs/api/attendance.md`). Times are Cairo wall-clock. */
  attendance: {
    today: 'Attendance/Today',
    checkIn: 'Attendance/CheckIn',
    checkOut: 'Attendance/CheckOut',
    /** GET `?year=&month=` — the caller's month. */
    my: 'Attendance/My',
    /** GET (Admin): who checked in / out today. */
    todayAll: 'Attendance/TodayAll',
    /** GET (Admin) `?year=&month=&userId=` — one month summary per employee. */
    monthly: 'Attendance/Monthly',
    /** POST: request leave. GET (Admin) `?status=&userId=&year=`: every request. */
    leaves: 'Attendance/Leaves',
    /** GET `?year=` — the caller's requests. */
    myLeaves: 'Attendance/Leaves/My',
    /** DELETE: cancel the caller's pending request. */
    leave: (id: number) => `Attendance/Leaves/${id}`,
    /** PUT (Admin): `{ approve, note }`. */
    reviewLeave: (id: number) => `Attendance/Leaves/${id}/Review`,
  },
  /** SignalR hubs (mapped at the API origin, not under `/api`). */
  realtime: {
    appHub: 'hubs/app',
  },
  notifications: {
    list: 'Notifications',
    unreadCount: 'Notifications/unread-count',
    markRead: (id: number | string) => `Notifications/${id}/read`,
    markAllRead: 'Notifications/read-all',
    generateFollowupReminders: 'Notifications/generate-followup-reminders',
    send: 'Notifications/send',
    /** Register this device's Firebase Cloud Messaging token for push. */
    registerFcmToken: 'Notifications/register-fcm-token',
    /** Remove this device's FCM token (on logout). */
    removeFcmToken: 'Notifications/fcm-token',
  },
  /**
   * In-CRM WhatsApp + Messenger (Mihwar behind the backend — the browser
   * never talks to the provider). Scoped server-side: Admin sees every
   * channel, employees only their own; a 401 with "Unauthorized access."
   * means "not allowed", not logout. Live updates arrive on `/hubs/whatsapp`.
   */
  whatsapp: {
    /** GET the caller's own WhatsApp number (`NOT_ASSIGNED` when none). */
    status: 'WhatsApp/status',
    /** GET channels — Admin: every channel; employee: own (≤ 1 number + ≤ 1 page). */
    instances: 'WhatsApp/instances',
    /** GET one channel with its live status. */
    instance: (instanceId: string) => `WhatsApp/instances/${encodeURIComponent(instanceId)}`,
    /** PUT (Admin) `{ instanceId }` assigns (replaces the same type), `{ instanceId: null }` removes all. */
    userNumber: (userId: string) => `WhatsApp/users/${encodeURIComponent(userId)}/number`,
    /** GET approved templates of my WhatsApp number — `instanceId?` (Admin). */
    templates: 'WhatsApp/templates',
    /** POST `{ chatId | customerId | phone, instanceId?, clientMessageId, templateId, template?, language?, parameters? }`. */
    sendTemplate: 'WhatsApp/send-template',
    /** POST (Admin) `?max=` — imports past conversations from the provider; idempotent, ~1 min. */
    import: 'WhatsApp/import',
    /** GET paged, newest first — `pageIndex`, `pageSize`, `search?`, `instanceId?`, `unreadOnly?`. */
    chats: 'WhatsApp/chats',
    /** GET oldest → newest — `take` (≤ 200), `beforeId?`. */
    chatMessages: (chatId: number | string) => `WhatsApp/chats/${chatId}/messages`,
    /** POST — resets the CRM unread counter (no blue ticks to the customer). */
    markChatRead: (chatId: number | string) => `WhatsApp/chats/${chatId}/read`,
    /** DELETE (Admin / channel owner) — soft delete; a new customer message brings it back. */
    chat: (chatId: number | string) => `WhatsApp/chats/${chatId}`,
    /** POST `{ customerId }` (Admin / channel owner) — links the chat to a CRM customer, returns the chat. */
    linkCustomer: (chatId: number | string) => `WhatsApp/chats/${chatId}/link-customer`,
    // ── inbox v4 (docs/backend-prompt-inbox-v4.md) ──
    /** PUT `{ labels: string[] }` — replaces the chat's labels (§2). */
    chatLabels: (chatId: number | string) => `WhatsApp/chats/${chatId}/labels`,
    /** GET / POST `{ text }` — internal team notes (§3). */
    chatNotes: (chatId: number | string) => `WhatsApp/chats/${chatId}/notes`,
    /** DELETE — author or Admin (§3). */
    chatNote: (chatId: number | string, noteId: number | string) => `WhatsApp/chats/${chatId}/notes/${noteId}`,
    /** POST `{ dueAt, note? }` (§4). */
    chatReminders: (chatId: number | string) => `WhatsApp/chats/${chatId}/reminders`,
    /** GET the caller's reminders — `status=pending|due|done` (§4). */
    reminders: 'WhatsApp/reminders',
    reminder: (id: number | string) => `WhatsApp/reminders/${id}`,
    reminderDone: (id: number | string) => `WhatsApp/reminders/${id}/done`,
    /** GET `{ awaitingReply, overdueReminders, thresholdMinutes }` (§5). */
    chatCounters: 'WhatsApp/chats/counters',
    /** POST `{ toUserId, message? }` — Sales rep only; chat must be linked (§6). */
    chatTransfer: (chatId: number | string) => `WhatsApp/chats/${chatId}/transfer`,
    /** GET oldest → newest — `take`. */
    customerMessages: (customerId: number | string) =>
      `WhatsApp/customers/${customerId}/messages`,
    /** POST JSON `{ chatId | customerId | phone, instanceId?, clientMessageId, text }`. */
    send: 'WhatsApp/send',
    /** POST multipart — `file` + `chatId` + `caption?` + `clientMessageId` (≤ 16 MB). */
    sendMedia: 'WhatsApp/send-media',
    /** GET (Admin) configuration, provider channels, webhook queue health. */
    diagnostics: 'WhatsApp/diagnostics',
    /** SignalR hub — relative to the API origin (without `/api`). */
    hub: 'hubs/whatsapp',
  },
  /**
   * Manual payment links — `docs/api/payments.md`. Methods: GET = any staff
   * (active only), `?includeInactive=true` + writes = Admin. `publicPayment*`
   * are anonymous (the `/pay/:token` page).
   */
  /** Manager approval for discounts above the limit (docs/backend-prompt-inbox-v4.md §9). */
  discountApprovals: {
    list: 'DiscountApprovals',
    byId: (id: number | string) => `DiscountApprovals/${id}`,
    approve: (id: number | string) => `DiscountApprovals/${id}/approve`,
    reject: (id: number | string) => `DiscountApprovals/${id}/reject`,
    /** GET `{ discountApprovalThresholdPercent, awaitingReplyThresholdMinutes }`. */
    salesRules: 'Settings/sales-rules',
  },
  payments: {
    methods: 'PaymentMethods',
    method: (id: number | string) => `PaymentMethods/${id}`,
    requests: 'PaymentRequests',
    request: (id: number | string) => `PaymentRequests/${id}`,
    markPaid: (id: number | string) => `PaymentRequests/${id}/mark-paid`,
    cancel: (id: number | string) => `PaymentRequests/${id}/cancel`,
    publicPayment: (token: string) => `PublicPayments/${encodeURIComponent(token)}`,
    publicConfirm: (token: string) => `PublicPayments/${encodeURIComponent(token)}/confirm`,
  },
  /** Knowledge-base articles — CRUD + category option pickers. */
  articles: {
    list: 'Articles/GetArticles',
    byId: (id: number | string) => `Articles/GetArticleById/${id}`,
    create: 'Articles/CreateArticle',
    update: (id: number | string) => `Articles/UpdateArticle/${id}`,
    delete: (id: number | string) => `Articles/DeleteArticle/${id}`,
    deleteAttachment: (id: number | string) => `Articles/DeleteAttachment/${id}`,
    projectOptions: 'Articles/ProjectOptions',
    customerOptions: 'Articles/CustomerOptions',
  },
  /** Per-project team responsibility split, earned progress + daily reports. */
  projectProgress: {
    team: (projectId: number | string) => `ProjectProgress/${projectId}/team`,
    summary: (projectId: number | string) => `ProjectProgress/${projectId}/summary`,
    myProgress: (projectId: number | string) => `ProjectProgress/${projectId}/my-progress`,
    adjust: (projectId: number | string, developerId: string) =>
      `ProjectProgress/${projectId}/developers/${developerId}/adjust`,
    history: (projectId: number | string) => `ProjectProgress/${projectId}/history`,
    reports: {
      create: 'ProjectProgress/reports',
      byId: (reportId: number | string) => `ProjectProgress/reports/${reportId}`,
      update: (reportId: number | string) => `ProjectProgress/reports/${reportId}`,
      byProject: (projectId: number | string) => `ProjectProgress/${projectId}/reports`,
      my: 'ProjectProgress/my-reports',
    },
  },
} as const;

/**
 * Milestones + deliverables (access credentials, app releases) — the same
 * contract under `ManagerProjects/{pid}` (Admin) and `DeveloperProjects/{pid}`
 * (developers assigned to the project).
 */
function projectDeliverables(root: 'ManagerProjects' | 'DeveloperProjects') {
  return {
    milestones: (pid: number | string) => `${root}/${pid}/milestones`,
    milestone: (pid: number | string, id: number | string) => `${root}/${pid}/milestones/${id}`,
    milestoneStatus: (pid: number | string, id: number | string) => `${root}/${pid}/milestones/${id}/status`,
    milestonesOrder: (pid: number | string) => `${root}/${pid}/milestones/order`,
    credentials: (pid: number | string) => `${root}/${pid}/credentials`,
    credential: (pid: number | string, id: number | string) => `${root}/${pid}/credentials/${id}`,
    credentialReveal: (pid: number | string, id: number | string) => `${root}/${pid}/credentials/${id}/reveal`,
    credentialsOrder: (pid: number | string) => `${root}/${pid}/credentials/order`,
    releases: (pid: number | string) => `${root}/${pid}/releases`,
    release: (pid: number | string, id: number | string) => `${root}/${pid}/releases/${id}`,
    releaseDownload: (pid: number | string, id: number | string) => `${root}/${pid}/releases/${id}/download`,
  } as const;
}
