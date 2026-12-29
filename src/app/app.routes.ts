import { Routes } from '@angular/router';

import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { AUTH_ROUTES } from './features/auth/auth.routes';
import { DASHBOARD_ROUTES } from './features/dashboard/dashboard.routes';
import { LEADS_ROUTES } from './features/leads/leads.routes';
import { SALES_PHASES_ROUTES } from './features/salesPhases/salesPhases.routes';
import { APP_SUPPORT_ROUTES } from './features/appSupport/appSupport.routes';
import { PROJECTS_TASKS_ROUTES } from './features/ProjectsTasks/projectsTasks.routes';
import { REPORT_ROUTES } from './features/report-and-analytics/reportsAnalytics.routes';
import { SETTINGS_ROUTES } from './features/settings/settings.routes';
import { MARKETING_PUBLIC_ROUTES, MARKETING_ROUTES } from './features/marketing/marketing.routes';
import { SALES_TRANSFERS_ROUTES } from './features/sales-transfers/sales-transfers.routes';
import { SALES_OPS_ROOM_ROUTES } from './features/sales-ops-room/sales-ops-room.routes';
import { CUSTOMER_FOLLOW_UP_ROUTES } from './features/customer-follow-up/customer-follow-up.routes';
import { SERVICES_ROUTES } from './features/services/services.routes';
import { DAILY_REPORTS_ROUTES } from './features/daily-reports/dailyReports.routes';
import { WHATSAPP_ROUTES } from './features/whatsapp/whatsapp.routes';
import { NOTIFICATIONS_ROUTES } from './features/notifications/notifications.routes';
import { GOALS_ROUTES } from './features/goals/goals.routes';
import { PROJECT_PROGRESS_ROUTES } from './features/project-progress/projectProgress.routes';
import { ANNOUNCEMENTS_ROUTES } from './features/announcements/announcements.routes';
import { TEAM_CHAT_ROUTES } from './features/team-chat/team-chat.routes';
import { SMART_ANALYTICS_ROUTES } from './features/smart-analytics/smart-analytics.routes';
import { SALES_PLAYBOOK_ROUTES } from './features/sales-playbook/sales-playbook.routes';
import { ATTENDANCE_ROUTES } from './features/attendance/attendance.routes';
import { CUSTOMER_MAP_ROUTES } from './features/customer-map/customer-map.routes';
import { VAULT_ROUTES } from './features/vault/vault.routes';
import { PROJECT_WORKSPACE_ROUTES } from './features/project-workspace/project-workspace.routes';
import { CLIENT_PORTAL_ROUTES } from './features/client-portal/client-portal.routes';
import { PAYMENTS_PUBLIC_ROUTES, PAYMENTS_STAFF_ROUTES } from './features/payments/payments.routes';
import { CLIENT_REQUESTS_ROUTES } from './features/client-requests/client-requests.routes';
import { DISCOUNT_APPROVALS_ROUTES } from './features/discount-approvals/discount-approvals.routes';


export const routes: Routes = [
  ...AUTH_ROUTES,
  // Client portal — its own minimal shell, before the staff shell so `/portal`
  // never falls into the staff routes.
  ...CLIENT_PORTAL_ROUTES,
  // Customer payment page — anonymous, no staff shell.
  ...PAYMENTS_PUBLIC_ROUTES,
  // Embeddable website lead form — anonymous, no staff shell.
  ...MARKETING_PUBLIC_ROUTES,
  {
    path: '',
    canActivate: [authGuard],
    canActivateChild: [roleGuard],
    loadComponent: () =>
      import('./core/layouts/main-layout/main-layout.component').then(
        (m) => m.MainLayoutComponent,
      ),
    children: [
      // Marketing Hub first: its redirects replace the old marketing URLs below.
      ...MARKETING_ROUTES,
      ...SALES_TRANSFERS_ROUTES,
      ...SALES_OPS_ROOM_ROUTES,
      ...CUSTOMER_FOLLOW_UP_ROUTES,
      ...DASHBOARD_ROUTES,
      ...LEADS_ROUTES,
      ...SALES_PHASES_ROUTES,
      ...APP_SUPPORT_ROUTES,
      ...PROJECTS_TASKS_ROUTES,
      ...SERVICES_ROUTES,
      ...DAILY_REPORTS_ROUTES,
      ...WHATSAPP_ROUTES,
      ...PAYMENTS_STAFF_ROUTES,
      ...DISCOUNT_APPROVALS_ROUTES,
      ...CLIENT_REQUESTS_ROUTES,
      ...NOTIFICATIONS_ROUTES,
      ...ANNOUNCEMENTS_ROUTES,
      ...TEAM_CHAT_ROUTES,
      ...SMART_ANALYTICS_ROUTES,
      ...SALES_PLAYBOOK_ROUTES,
      ...ATTENDANCE_ROUTES,
      ...CUSTOMER_MAP_ROUTES,
      ...VAULT_ROUTES,
      ...PROJECT_WORKSPACE_ROUTES,
      ...GOALS_ROUTES,
      ...PROJECT_PROGRESS_ROUTES,
      {
        // Every signed-in role manages their own profile here.
        path: 'account',
        title: 'حسابي',
        loadComponent: () =>
          import('./features/account/pages/my-account/my-account.component').then(
            (m) => m.MyAccountComponent,
          ),
      },
      {
        path: 'resources',
        title: 'إدارة الموارد',
        data: { roles: ['Admin'] },
        loadComponent: () =>
          import(
            './features/resource-management/pages/resource-management/resource-management.component'
          ).then((m) => m.ResourceManagementComponent),
      },
      {
        path: 'knowledge-base',
        title: 'قاعدة المعرفة',
        data: { roles: ['Admin', 'Support', 'Developer'] },
        loadComponent: () =>
          import(
            './features/knowledge-base/pages/knowledge-base/knowledge-base.component'
          ).then((m) => m.KnowledgeBaseComponent),
      },
      {
        path: 'ReportAndAnalytics',
        data: { roles: ['Admin'] },
        children: REPORT_ROUTES,
      },
      {
        path: 'settings',
        // Per-tab roles live in SETTINGS_ROUTES (Marketing only sees Services).
        data: { roles: ['Admin', 'Marketing'] },
        children: SETTINGS_ROUTES,
      },
      {
        path: '404',
        title: '404',
        loadComponent: () =>
          import('./features/not-found/not-found.component').then(
            (m) => m.NotFoundComponent,
          ),
      },
      // In-shell wildcard: everything authenticated-but-unmatched lands on /404.
      { path: '**', redirectTo: '404' },
    ],
  },

  // Last-resort wildcard (only fires if the shell load fails).
  { path: '**', redirectTo: '/auth/login' },
];
