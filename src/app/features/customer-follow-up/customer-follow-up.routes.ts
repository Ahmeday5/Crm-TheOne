import { Routes } from '@angular/router';
import { customerFollowUpGuard } from './customer-follow-up.guard';

/** Admin + sales manager; sales reps while the Admin's switch is on (`customerFollowUpGuard`). */
export const CUSTOMER_FOLLOW_UP_ROUTES: Routes = [
  {
    path: 'customer-follow-up',
    title: 'متابعة العملاء',
    data: { roles: ['Admin', 'Sales'] },
    canActivate: [customerFollowUpGuard],
    loadComponent: () =>
      import('./pages/customer-follow-up/customer-follow-up.component').then((m) => m.CustomerFollowUpComponent),
  },
];
