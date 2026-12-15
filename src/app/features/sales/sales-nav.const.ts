import { UserRole } from '../../core/models/auth.model';

/**
 * The sales shell's own sidebar (`/sales`). Mirrors the marketing hub's nav
 * shape (`marketing-nav.const.ts`): grouped links, each guarded by the roles
 * that may open it. The pages keep their original components — the shell just
 * hosts them under `/sales/*` with a persistent sidebar.
 */
export interface SalesNavItem {
  /** Path under `/sales`. */
  path: string;
  /** `sales.nav.items.<key>` */
  key: string;
  icon: string;
  /** Who may open it; empty/undefined = every role that reaches the shell. */
  roles?: readonly UserRole[];
}

export interface SalesNavGroup {
  /** `sales.nav.groups.<key>` */
  key: string;
  icon: string;
  items: SalesNavItem[];
}

/** Roles that reach the sales shell at all. */
export const SALES_SHELL_ROLES: readonly UserRole[] = ['Admin', 'Sales', 'SalesManager'];

export const SALES_NAV: readonly SalesNavGroup[] = [
  {
    key: 'home',
    icon: 'fa-solid fa-house',
    items: [{ path: 'dashboard', key: 'dashboard', icon: 'fa-solid fa-gauge-high', roles: ['Admin', 'Sales', 'SalesManager'] }],
  },
  {
    key: 'customers',
    icon: 'fa-solid fa-users',
    items: [
      { path: 'customers', key: 'customers', icon: 'fa-solid fa-user-group', roles: ['Admin', 'Sales', 'SalesManager'] },
      { path: 'buyers', key: 'buyers', icon: 'fa-solid fa-user-check', roles: ['Admin', 'Sales', 'SalesManager'] },
      { path: 'pipeline', key: 'pipeline', icon: 'fa-solid fa-diagram-project', roles: ['Admin', 'Sales', 'SalesManager'] },
      { path: 'map', key: 'map', icon: 'fa-solid fa-map-location-dot', roles: ['Admin', 'Sales', 'SalesManager'] },
    ],
  },
  {
    key: 'deals',
    icon: 'fa-solid fa-file-signature',
    items: [
      { path: 'price-offers', key: 'priceOffers', icon: 'fa-solid fa-tags', roles: ['Admin', 'Sales', 'SalesManager'] },
      { path: 'contracts', key: 'contracts', icon: 'fa-solid fa-file-contract', roles: ['Admin', 'Sales', 'SalesManager'] },
      { path: 'discounts', key: 'discounts', icon: 'fa-solid fa-percent', roles: ['Admin', 'Sales', 'SalesManager'] },
    ],
  },
  {
    key: 'operations',
    icon: 'fa-solid fa-headset',
    items: [
      { path: 'transfers', key: 'transfers', icon: 'fa-solid fa-right-left', roles: ['Admin', 'Sales', 'SalesManager'] },
      { path: 'ops-room', key: 'opsRoom', icon: 'fa-solid fa-tower-broadcast', roles: ['Admin', 'SalesManager'] },
      { path: 'playbook', key: 'playbook', icon: 'fa-solid fa-book-open', roles: ['Admin', 'Sales', 'SalesManager'] },
    ],
  },
];
