import { BaseRole, Department, ManagerRole, UserRole } from '../models/auth.model';

/** Manager role → the department it runs. */
export const MANAGER_DEPARTMENT: Readonly<Record<ManagerRole, Department>> = {
  SalesManager: 'Sales',
  SupportManager: 'Support',
  DeveloperManager: 'Developer',
  MarketingManager: 'Marketing',
};

/** Department → its manager role. */
export const DEPARTMENT_MANAGER: Readonly<Record<Department, ManagerRole>> = {
  Sales: 'SalesManager',
  Support: 'SupportManager',
  Developer: 'DeveloperManager',
  Marketing: 'MarketingManager',
};

export const MANAGER_ROLES: readonly ManagerRole[] = ['SalesManager', 'SupportManager', 'DeveloperManager', 'MarketingManager'];

export function isManagerRole(role: string | null | undefined): role is ManagerRole {
  return !!role && role in MANAGER_DEPARTMENT;
}

/**
 * The role a user acts as in guards, menus and role-keyed lookups:
 * a manager acts as their department (`SalesManager` → `Sales`).
 */
export function departmentOf(role: UserRole): BaseRole;
export function departmentOf(role: UserRole | null | undefined): BaseRole | null;
export function departmentOf(role: UserRole | null | undefined): BaseRole | null {
  if (!role) return null;
  return isManagerRole(role) ? MANAGER_DEPARTMENT[role] : role;
}

/**
 * Admin, or the manager of `dept` — the people who get the "employee"
 * filters and see the whole department's data.
 */
export function seesAllOf(role: UserRole | null | undefined, dept: Department): boolean {
  return role === 'Admin' || (isManagerRole(role) && MANAGER_DEPARTMENT[role] === dept);
}

/** Admin or any department manager. */
export function isAdminOrManager(role: UserRole | null | undefined): boolean {
  return role === 'Admin' || isManagerRole(role);
}

/**
 * Whether `role` passes an allow-list. A manager passes wherever their
 * department does (`['Admin','Sales']` admits `SalesManager`); a list that
 * names a manager role explicitly (`['Admin','SalesManager']`) admits only it.
 */
export function roleAllowed(role: UserRole | null | undefined, allowed: readonly UserRole[]): boolean {
  if (!role) return false;
  return allowed.includes(role) || allowed.includes(departmentOf(role));
}

const KNOWN_ROLES: readonly UserRole[] = ['Admin', 'Developer', 'Sales', 'Marketing', 'Support', 'Client', ...MANAGER_ROLES];

/** One of the ten built-in roles (anything else is an admin-created RBAC role). */
export function isKnownRole(role: unknown): role is UserRole {
  return typeof role === 'string' && KNOWN_ROLES.includes(role as UserRole);
}

/** The first role name in a login/JWT role value that isn't built-in — a custom RBAC role. */
export function customRoleOf(raw: unknown): string | null {
  const list = Array.isArray(raw) ? raw : [raw];
  return (list.find((r) => typeof r === 'string' && r.trim() && !isKnownRole(r)) as string | undefined) ?? null;
}

/**
 * Reads a role from the login response or a JWT claim. A manager's token
 * carries two claims (`["SalesManager","Sales"]`) — the manager one wins.
 */
export function normalizeRole(raw: unknown): UserRole | null {
  const list = (Array.isArray(raw) ? raw : [raw]).filter((r): r is UserRole => typeof r === 'string' && KNOWN_ROLES.includes(r as UserRole));
  return list.find(isManagerRole) ?? list[0] ?? null;
}
