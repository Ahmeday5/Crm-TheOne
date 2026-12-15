/**
 * Dynamic roles & permissions (RBAC) — the contract in
 * `docs/backend-prompt-rbac-and-marketing-routing.md` §A.
 *
 * A permission code is `"<resource>.<action>"` (e.g. `customers.view`,
 * `contracts.delete`). The admin builds roles and grants codes per resource ×
 * action; every signed-in user reads their own effective codes from
 * `GET Rbac/permissions/me`. The server still enforces them — the UI only hides
 * what the user can't do.
 */

/**
 * Actions are not a fixed set — the catalog defines them (14 across the app,
 * e.g. `view, create, edit, delete, print, export, manage, approve, publish,
 * launchAds, viewAll, reply, rate, use`). Each resource exposes only its own.
 * Never hardcode this list; read it from the catalog.
 */
export type PermissionAction = string;

export const DEPARTMENTS = ['Sales', 'Support', 'Developer', 'Marketing'] as const;
export type Department = (typeof DEPARTMENTS)[number];

/** `"<resource>.<action>"`. */
export type PermissionCode = string;

/** A translated label keyed by a stable `key` (action, resource or group). */
export interface PermissionLabel {
  key: string;
  labelAr: string;
  labelEn: string;
}

/** One resource (≈ a page/section) and the actions it offers. */
export interface CatalogResource extends PermissionLabel {
  /** Only the actions this resource actually exposes. */
  actions: PermissionAction[];
}

/** A group of resources on the admin matrix (e.g. "Sales"). */
export interface CatalogGroup extends PermissionLabel {
  resources: CatalogResource[];
}

/** `GET Rbac/permissions/catalog`. Static — cache for the session. */
export interface PermissionCatalog {
  actions: PermissionAction[];
  /** Human labels for each action key (header cells). */
  actionLabels: PermissionLabel[];
  groups: CatalogGroup[];
}

/** `GET Rbac/permissions/me` (`no-store`). */
export interface MyAccess {
  roleId: string | null;
  roleName: string | null;
  isAdmin: boolean;
  department: Department | null;
  isManager: boolean;
  permissions: PermissionCode[];
}

/** A row on the roles list (`GET Rbac/roles`). System roles first. */
export interface AppRoleSummary {
  id: string;
  name: string;
  displayNameAr: string;
  displayNameEn: string;
  isSystem: boolean;
  isManager: boolean;
  department: Department | null;
  usersCount: number;
  permissionsCount: number;
}

/** One role with its full code set (`GET Rbac/roles/{id}`). */
export interface AppRole extends AppRoleSummary {
  permissions: PermissionCode[];
}

/**
 * Body of POST/PUT a role. `permissions` is a full replacement (`[]` clears
 * it). `name` may be sent on create only (2–50 letters/digits, starts with a
 * letter); the server generates it from `displayNameEn` otherwise, and ignores
 * it — along with `department`/`isManager` — for system roles.
 */
export interface RoleInput {
  name?: string;
  displayNameAr: string;
  displayNameEn: string;
  department: Department | null;
  isManager: boolean;
  permissions: PermissionCode[];
}

/** A user holding a role (`GET Rbac/roles/{id}/users`, paged). */
export interface RoleUser {
  id: string;
  fullName: string | null;
  email: string | null;
  imageUrl: string | null;
}
