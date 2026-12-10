import { Routes } from '@angular/router';

/**
 * Sales customer transfers. Admin + sales manager run them; reps open the
 * same page to read what was moved to them (the server scopes the log).
 */
export const SALES_TRANSFERS_ROUTES: Routes = [
  {
    path: 'sales-transfers',
    data: { roles: ['Admin', 'Sales'] },
    children: [
      {
        path: '',
        title: 'تحويل العملاء',
        loadComponent: () => import('./pages/sales-transfers/sales-transfers.component').then((m) => m.SalesTransfersComponent),
      },
      {
        // Deep link from notifications 54 / 55 — opens the operation's details.
        path: 'history/:id',
        title: 'تفاصيل التحويل',
        loadComponent: () => import('./pages/sales-transfers/sales-transfers.component').then((m) => m.SalesTransfersComponent),
      },
    ],
  },
];
