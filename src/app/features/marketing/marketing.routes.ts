import { Routes } from '@angular/router';
import { recreateOnParamChange } from '../../core/routing/param-aware-reuse.strategy';
import { canMarketing, marketingEntry } from './state/marketing.guard';

/**
 * `/marketing/*` — the Marketing Hub. The parent is open to every staff role
 * (any of them may file a marketing request); each page then checks its own
 * hub permission (`canMarketing`). Old marketing URLs redirect here.
 */
export const MARKETING_ROUTES: Routes = [
  {
    path: 'marketing',
    loadComponent: () => import('./layout/marketing-shell/marketing-shell.component').then((m) => m.MarketingShellComponent),
    children: [
      // The first page this user may open (overview for hub roles, e.g. content for a designer).
      { path: '', pathMatch: 'full', canActivate: [marketingEntry], children: [] },
      {
        path: 'overview',
        title: 'التسويق — نظرة عامة',
        canActivate: [canMarketing('hub')],
        loadComponent: () => import('./pages/overview/overview.component').then((m) => m.MarketingOverviewComponent),
      },
      {
        path: 'campaigns',
        title: 'الحملات الإعلانية',
        canActivate: [canMarketing(['campaigns.view', 'campaigns.manage'])],
        loadComponent: () => import('./pages/campaigns/campaigns.component').then((m) => m.MarketingCampaignsComponent),
      },
      {
        path: 'campaigns/:id',
        title: 'تفاصيل الحملة',
        data: recreateOnParamChange(),
        canActivate: [canMarketing(['campaigns.view', 'campaigns.manage'])],
        loadComponent: () => import('./pages/campaign-details/campaign-details.component').then((m) => m.CampaignDetailsComponent),
      },
      {
        path: 'performance',
        title: 'أداء الحملات',
        canActivate: [canMarketing(['campaigns.view', 'campaigns.manage'])],
        loadComponent: () => import('./pages/performance/performance.component').then((m) => m.CampaignPerformanceComponent),
      },
      {
        path: 'leads',
        title: 'العملاء المحتملين',
        canActivate: [canMarketing('hub')],
        loadComponent: () => import('./pages/leads/leads.component').then((m) => m.MarketingLeadsComponent),
      },
      {
        path: 'lead-forms',
        title: 'فورم الموقع',
        canActivate: [canMarketing(['leadForms.view', 'leadForms.manage'])],
        loadComponent: () => import('./pages/lead-forms/lead-forms.component').then((m) => m.LeadFormsComponent),
      },
      {
        // `new` or an id.
        path: 'lead-forms/:id',
        title: 'بناء الفورم',
        data: recreateOnParamChange(),
        canActivate: [canMarketing(['leadForms.manage'])],
        loadComponent: () => import('./pages/lead-form-builder/lead-form-builder.component').then((m) => m.LeadFormBuilderComponent),
      },
      {
        path: 'requests',
        title: 'طلبات التسويق',
        canActivate: [canMarketing(['requests.create', 'requests.manage'])],
        loadComponent: () => import('./pages/requests/requests.component').then((m) => m.MarketingRequestsComponent),
      },
      {
        path: 'requests/:id',
        title: 'تفاصيل الطلب',
        data: recreateOnParamChange(),
        canActivate: [canMarketing(['requests.create', 'requests.manage'])],
        loadComponent: () => import('./pages/request-details/request-details.component').then((m) => m.RequestDetailsComponent),
      },
      {
        path: 'content',
        title: 'إدارة المحتوى',
        canActivate: [canMarketing(['content.view', 'content.manage', 'content.approve', 'content.publish'])],
        loadComponent: () => import('./pages/content/content.component').then((m) => m.ContentComponent),
      },
      {
        path: 'calendar',
        title: 'تقويم المحتوى',
        canActivate: [canMarketing(['content.view', 'calendar.manage'])],
        loadComponent: () => import('./pages/calendar/calendar.component').then((m) => m.ContentCalendarComponent),
      },
      {
        path: 'social',
        title: 'حسابات التواصل',
        canActivate: [canMarketing(['social.view', 'social.manage'])],
        loadComponent: () => import('./pages/social-accounts/social-accounts.component').then((m) => m.SocialAccountsComponent),
      },
      {
        path: 'connections',
        title: 'ربط المنصات',
        canActivate: [canMarketing(['integrations.manage'])],
        loadComponent: () => import('./pages/connections/connections.component').then((m) => m.ConnectionsComponent),
      },
      // Social messages live in the unified chat inbox (WhatsApp + Messenger + Instagram).
      { path: 'social-inbox', pathMatch: 'full', redirectTo: '/whatsapp' },
      {
        path: 'tasks',
        title: 'مهام التسويق',
        canActivate: [canMarketing(['tasks.view', 'tasks.viewAll', 'tasks.manage'])],
        loadComponent: () => import('./pages/tasks/tasks.component').then((m) => m.MarketingTasksComponent),
      },
      {
        path: 'projects',
        title: 'المشاريع التسويقية',
        canActivate: [canMarketing(['projects.view', 'projects.manage'])],
        loadComponent: () => import('./pages/projects/projects.component').then((m) => m.MarketingProjectsComponent),
      },
      {
        path: 'projects/:id',
        title: 'تفاصيل المشروع',
        data: recreateOnParamChange(),
        canActivate: [canMarketing(['projects.view', 'projects.manage'])],
        loadComponent: () => import('./pages/project-details/project-details.component').then((m) => m.MarketingProjectDetailsComponent),
      },
      {
        path: 'team',
        title: 'فريق التسويق',
        canActivate: [canMarketing(['team.view', 'team.rate'])],
        loadComponent: () => import('./pages/team/team.component').then((m) => m.MarketingTeamComponent),
      },
      {
        path: 'budget',
        title: 'الميزانية والمصروفات',
        canActivate: [canMarketing(['budget.view', 'budget.manage', 'budget.approve'])],
        loadComponent: () => import('./pages/budget/budget.component').then((m) => m.MarketingBudgetComponent),
      },
      {
        path: 'reports',
        title: 'مركز التقارير',
        canActivate: [canMarketing(['reports.view'])],
        loadComponent: () => import('./pages/reports/reports.component').then((m) => m.MarketingReportsComponent),
      },
      {
        path: 'reports/:key',
        title: 'مركز التقارير',
        canActivate: [canMarketing(['reports.view'])],
        loadComponent: () => import('./pages/reports/reports.component').then((m) => m.MarketingReportsComponent),
      },
      {
        path: 'sales-analysis',
        title: 'تحليل المبيعات',
        canActivate: [canMarketing(['reports.view'])],
        loadComponent: () => import('./pages/sales-analysis/sales-analysis.component').then((m) => m.SalesAnalysisComponent),
      },
      {
        path: 'competitors',
        title: 'تحليل المنافسين',
        canActivate: [canMarketing(['competitors.view', 'competitors.manage'])],
        loadComponent: () => import('./pages/competitors/competitors.component').then((m) => m.CompetitorsInsightsComponent),
      },
      {
        path: 'ideas',
        title: 'بنك الأفكار',
        canActivate: [canMarketing(['ideas.create', 'ideas.approve'])],
        loadComponent: () => import('./pages/ideas/ideas.component').then((m) => m.IdeasBankComponent),
      },
      {
        path: 'automation',
        title: 'الأتمتة التسويقية',
        canActivate: [canMarketing(['automation.view', 'automation.manage'])],
        loadComponent: () => import('./pages/automation/automation.component').then((m) => m.AutomationComponent),
      },
      {
        path: 'assistant',
        title: 'المساعد الذكي',
        canActivate: [canMarketing(['ai.use'])],
        loadComponent: () => import('./pages/assistant/assistant.component').then((m) => m.AiAssistantComponent),
      },
      {
        path: 'permissions',
        title: 'صلاحيات التسويق',
        canActivate: [canMarketing('hub')],
        loadComponent: () => import('./pages/permissions/permissions.component').then((m) => m.MarketingPermissionsComponent),
      },
      {
        path: 'settings',
        title: 'إعدادات التسويق',
        canActivate: [canMarketing(['settings.view', 'settings.manage'])],
        loadComponent: () => import('./pages/settings/settings.component').then((m) => m.MarketingSettingsComponent),
      },
      { path: '**', canActivate: [marketingEntry], children: [] },
    ],
  },
  // ── old URLs → the hub (links in notifications / bookmarks keep working) ──
  { path: 'marketing-dashboard', pathMatch: 'full', redirectTo: 'marketing/overview' },
  { path: 'marketing-campaigns', pathMatch: 'full', redirectTo: 'marketing/campaigns' },
  { path: 'leads/marketing-leadsCustomer', pathMatch: 'full', redirectTo: 'marketing/leads' },
  { path: 'sales-analysis', pathMatch: 'full', redirectTo: 'marketing/sales-analysis' },
  { path: 'ReportAndAnalytics/marketing-report', pathMatch: 'full', redirectTo: 'marketing/reports' },
];

/** Anonymous — the embeddable website form (`/f/:publicKey`, no staff shell). */
export const MARKETING_PUBLIC_ROUTES: Routes = [
  {
    path: 'f/:publicKey',
    title: 'نموذج تواصل',
    loadComponent: () => import('./pages/public-lead-form/public-lead-form.component').then((m) => m.PublicLeadFormComponent),
  },
];
