import { Injectable, inject } from '@angular/core';
import { ALL_ROLES, ROLE_LABELS_AR, ROLE_LABELS_EN } from '../constants/roles.const';
import {
  ALL_PERMISSION_CODES,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
} from '../constants/permissions-catalog.const';
import { MockStore, fail } from '../mocks/mock-http.util';
import { UserRole } from '../models/auth.model';
import { AppRole, AppRoleSummary, Department, MyAccess, PermissionCatalog, RoleInput } from '../models/rbac.model';
import { MANAGER_DEPARTMENT, isManagerRole } from '../utils/role-access.util';
import { AuthService } from '../services/auth.service';

interface RoleRecord {
  id: string;
  name: string;
  displayNameAr: string;
  displayNameEn: string;
  isSystem: boolean;
  isManager: boolean;
  department: Department | null;
  permissions: string[];
  /** Seeded user count for the list (mock only). */
  usersCount: number;
}

interface RbacState {
  roles: RoleRecord[];
  /** userId → roleId overrides the admin made in the mock (so `permissions/me` reflects them). */
  userRoleOverrides: Record<string, string>;
}

/** Rough seed counts so the roles list looks alive. */
const SEED_USER_COUNTS: Partial<Record<UserRole, number>> = {
  Admin: 2, Sales: 12, Support: 5, Developer: 8, Marketing: 4,
  SalesManager: 1, SupportManager: 1, DeveloperManager: 1, MarketingManager: 1, Client: 0,
};

function seed(): RbacState {
  const roles: RoleRecord[] = ALL_ROLES.filter((r) => r !== 'Client').map((role) => {
    const manager = isManagerRole(role);
    return {
      id: `sys-${role}`,
      name: role,
      displayNameAr: ROLE_LABELS_AR[role],
      displayNameEn: ROLE_LABELS_EN[role],
      isSystem: true,
      isManager: manager,
      department: manager ? MANAGER_DEPARTMENT[role as keyof typeof MANAGER_DEPARTMENT] : departmentOfSystem(role),
      permissions:
        role === 'Admin'
          ? [...ALL_PERMISSION_CODES]
          : [...(DEFAULT_ROLE_PERMISSIONS[role as keyof typeof DEFAULT_ROLE_PERMISSIONS] ?? [])],
      usersCount: SEED_USER_COUNTS[role] ?? 1,
    };
  });
  return { roles, userRoleOverrides: {} };
}

/** A non-manager system role's "department" for scoping display. */
function departmentOfSystem(role: UserRole): Department | null {
  if (role === 'Sales' || role === 'Support' || role === 'Developer' || role === 'Marketing') return role;
  return null;
}

/**
 * In-memory RBAC store for `CONTRACT_MOCKS.rbac`. Seeds the ten system roles
 * with the same permissions the app grants today, persists the admin's edits
 * across reloads, and answers `permissions/me` from the signed-in user's role.
 */
@Injectable({ providedIn: 'root' })
export class RbacMockStore {
  private readonly auth = inject(AuthService);
  private readonly store = new MockStore<RbacState>('mock.rbac.v1', seed);

  catalog(): PermissionCatalog {
    return PERMISSION_CATALOG;
  }

  // ── roles ──

  roles(): AppRoleSummary[] {
    return this.store.get().roles.map(summaryOf);
  }

  role(id: string): AppRole | null {
    const r = this.store.get().roles.find((x) => x.id === id);
    return r ? { ...summaryOf(r), permissions: [...r.permissions] } : null;
  }

  createRole(input: RoleInput): AppRole {
    this.validate(input);
    const name = this.uniqueName(input.displayNameEn);
    const rec: RoleRecord = {
      id: `role-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      displayNameAr: input.displayNameAr.trim(),
      displayNameEn: input.displayNameEn.trim(),
      isSystem: false,
      isManager: !!input.isManager,
      department: input.department || null,
      permissions: dedupe(input.permissions),
      usersCount: 0,
    };
    this.store.update((s) => s.roles.push(rec));
    return { ...summaryOf(rec), permissions: [...rec.permissions] };
  }

  updateRole(id: string, input: RoleInput): AppRole {
    this.validate(input);
    const current = this.store.get().roles.find((x) => x.id === id);
    if (!current) fail(404, 'not_found', 'الدور غير موجود');
    // Admin must always keep every permission.
    const nextPerms = current.name === 'Admin' ? [...ALL_PERMISSION_CODES] : dedupe(input.permissions);
    this.store.update((s) => {
      const r = s.roles.find((x) => x.id === id)!;
      r.displayNameAr = input.displayNameAr.trim();
      r.displayNameEn = input.displayNameEn.trim();
      if (!r.isSystem) {
        r.department = input.department || null;
        r.isManager = !!input.isManager;
      }
      r.permissions = nextPerms;
    });
    return this.role(id)!;
  }

  deleteRole(id: string): { ok: true } {
    const r = this.store.get().roles.find((x) => x.id === id);
    if (!r) fail(404, 'not_found', 'الدور غير موجود');
    if (r.isSystem) fail(409, 'role_is_system', 'لا يمكن حذف دور نظامي');
    if (r.usersCount > 0) fail(409, 'role_in_use', `الدور مُسنَد إلى ${r.usersCount} مستخدم`);
    this.store.update((s) => (s.roles = s.roles.filter((x) => x.id !== id)));
    return { ok: true };
  }

  setUserRole(userId: string, roleId: string): { id: string; roleId: string; roleName: string } {
    const role = this.store.get().roles.find((x) => x.id === roleId);
    if (!role) fail(404, 'not_found', 'الدور غير موجود');
    this.store.update((s) => {
      // Move the seeded count from the user's previous override role to the new one.
      const prevId = s.userRoleOverrides[userId];
      if (prevId && prevId !== roleId) {
        const prev = s.roles.find((r) => r.id === prevId);
        if (prev && prev.usersCount > 0) prev.usersCount -= 1;
      }
      if (prevId !== roleId) {
        const next = s.roles.find((r) => r.id === roleId);
        if (next) next.usersCount += 1;
      }
      s.userRoleOverrides[userId] = roleId;
    });
    return { id: userId, roleId, roleName: role.name };
  }

  // ── permissions/me ──

  myAccess(): MyAccess {
    const user = this.auth.currentUser();
    const state = this.store.get();
    // An admin override wins; otherwise map the signed-in role to its system role.
    const overrideId = user ? state.userRoleOverrides[user.userId] : undefined;
    const rec =
      (overrideId && state.roles.find((r) => r.id === overrideId)) ||
      state.roles.find((r) => r.name === (user?.role ?? 'Admin')) ||
      state.roles.find((r) => r.name === 'Admin')!;
    const isAdmin = rec.name === 'Admin';
    return {
      roleId: rec.id,
      roleName: rec.name,
      isAdmin,
      department: rec.department,
      isManager: rec.isManager,
      permissions: isAdmin ? [...ALL_PERMISSION_CODES] : [...rec.permissions],
    };
  }

  // ── helpers ──

  private validate(input: RoleInput): void {
    if (!input.displayNameAr?.trim() || !input.displayNameEn?.trim()) {
      fail(400, 'invalid_input', 'اسم الدور مطلوب بالعربي والإنجليزي');
    }
    const known = new Set(ALL_PERMISSION_CODES);
    const bad = dedupe(input.permissions).find((c) => !known.has(c));
    if (bad) fail(400, 'unknown_permission', `صلاحية غير معروفة: ${bad}`);
  }

  private uniqueName(displayNameEn: string): string {
    const base = displayNameEn.replace(/[^A-Za-z0-9]/g, '') || 'Role';
    const taken = new Set(this.store.get().roles.map((r) => r.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    let i = 2;
    while (taken.has(`${base}${i}`.toLowerCase())) i++;
    return `${base}${i}`;
  }
}

function summaryOf(r: RoleRecord): AppRoleSummary {
  return {
    id: r.id, name: r.name, displayNameAr: r.displayNameAr, displayNameEn: r.displayNameEn,
    isSystem: r.isSystem, isManager: r.isManager, department: r.department,
    usersCount: r.usersCount, permissionsCount: r.permissions.length,
  };
}

function dedupe(codes: string[] | null | undefined): string[] {
  return Array.from(new Set(Array.isArray(codes) ? codes : []));
}
