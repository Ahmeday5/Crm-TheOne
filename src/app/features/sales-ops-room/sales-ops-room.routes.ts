import { Routes } from '@angular/router';

/** Live sales floor — Admin + sales manager only. */
export const SALES_OPS_ROOM_ROUTES: Routes = [
  {
    path: 'sales-ops-room',
    title: 'غرفة عمليات المبيعات',
    data: { roles: ['Admin', 'SalesManager'] },
    loadComponent: () => import('./pages/sales-ops-room/sales-ops-room.component').then((m) => m.SalesOpsRoomComponent),
  },
];
