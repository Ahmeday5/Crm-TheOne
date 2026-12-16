import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { ALL_PERMISSION_CODES, DEFAULT_ROLE_PERMISSIONS } from '../constants/permissions-catalog.const';
import { RbacService } from '../data/rbac.gateway';
import { Department } from '../models/auth.model';
import { MyAccess, PermissionAction, PermissionCode } from '../models/rbac.model';
import { departmentOf, isKnownRole } from '../utils/role-access.util';
import { AuthService } from './auth.service';

/** Prefix of Marketing Hub codes in the global catalog (`mkt.content.view` ↔ hub `content.view`). */
const MARKETING_PREFIX = 'mkt.';

/**
 * `permissions/me` may carry the role's display names. Optional: when the
 * backend omits them the raw role name is shown (non-admins can't read
 * `Rbac/roles` — it answers 403 — so there's no other place to look them up).
 */
type MyAccessWithNames = MyAccess & { displayNameAr?: string | null; displayNameEn?: string | null };

/**
 * The signed-in user's effective permissions (`GET Rbac/permissions/me`),
 * loaded once per user. Every page/section is a resource, every button an
 * action: `can('customers', 'edit')` hides what the user can't do. The server
 * still enforces every code.
 *
 * Built-in roles (the ten system roles) keep working off their role name
 * until the codes arrive. A **custom** (admin-made) role has no such fallback:
 * menus, guards and the landing page follow its codes only.
 */
@Injectable({ providedIn: 'root' })
export class AccessStore {
  private readonly auth = inject(AuthService);
  private readonly rbac = inject(RbacService);

  private readonly access = signal<MyAccessWithNames | null>(null);
  private loaded$: Observable<MyAccess> | null = null;
  private loadedFor: string | null = null;

  readonly ready = computed(() => this.access() !== null);
  readonly isAdmin = computed(() => this.access()?.isAdmin ?? this.auth.currentRole() === 'Admin');

  /**
   * The user holds an admin-created role (not one of the ten built-in ones).
   * Known from the login role name at once, confirmed by `permissions/me`.
   */
  readonly isCustomRole = computed(() => {
    const a = this.access();
    if (a) return !a.isAdmin && !!a.roleName && !isKnownRole(a.roleName);
    return !!this.auth.currentUser()?.customRole;
  });

  /** The department the role belongs to (`null` for Admin / department-less roles). */
  readonly department = computed<Department | null>(() => {
    const a = this.access();
    if (a) return a.department;
    const dept = departmentOf(this.auth.currentRole());
    return dept === 'Admin' || dept === 'Client' || !isKnownRole(dept) ? null : dept;
  });

  /** The effective set of `resource.action` codes. */
  readonly permissions = computed<ReadonlySet<PermissionCode>>(() => {
    const a = this.access();
    if (a) return new Set(a.isAdmin ? ALL_PERMISSION_CODES : a.permissions);
    return new Set(this.fallbackCodes());
  });

  /** Marketing Hub codes in the hub's own spelling (`mkt.content.view` → `content.view`). */
  readonly marketingCodes = computed<ReadonlySet<string>>(() => {
    const out = new Set<string>();
    for (const code of this.permissions()) {
      if (code.startsWith(MARKETING_PREFIX)) out.add(code.slice(MARKETING_PREFIX.length));
    }
    return out;
  });

  constructor() {
    // Another account signed in → forget the previous user's codes and load theirs.
    effect(() => {
      const id = this.auth.currentUser()?.userId ?? null;
      untracked(() => {
        if (id) this.load().subscribe();
        else this.reset(null);
      });
    });
  }

  /** `can('customers', 'edit')` or `can('customers.edit')`. */
  can(resource: string, action?: PermissionAction): boolean {
    if (this.isAdmin()) return true;
    return this.permissions().has(action ? `${resource}.${action}` : resource);
  }

  /** True if the user holds any of the given codes. */
  canAny(...codes: PermissionCode[]): boolean {
    if (this.isAdmin()) return true;
    const set = this.permissions();
    return codes.some((c) => set.has(c));
  }

  /** Any action at all on a resource — "may I open this page?". */
  canViewResource(resource: string): boolean {
    if (this.isAdmin()) return true;
    const prefix = `${resource}.`;
    for (const code of this.permissions()) if (code.startsWith(prefix)) return true;
    return false;
  }

  /** The custom role's name for the header ("مصمم جرافيك"); `null` for built-in roles. */
  roleLabel(lang: 'ar' | 'en'): string | null {
    if (!this.isCustomRole()) return null;
    const a = this.access();
    const named = lang === 'en' ? a?.displayNameEn || a?.displayNameAr : a?.displayNameAr || a?.displayNameEn;
    return named || a?.roleName || this.auth.currentUser()?.customRole || null;
  }

  /** Resolves once the current user's codes are known (guards and the login redirect wait on it). */
  load(): Observable<MyAccess> {
    const userId = this.auth.currentUser()?.userId ?? null;
    if (userId !== this.loadedFor) this.reset(userId);
    if (!this.loaded$) {
      this.loaded$ = this.rbac.gateway.myAccess().pipe(
        catchError(() => of(this.fallbackAccess())),
        tap((a) => {
          if (this.loadedFor !== userId) return; // signed out / switched meanwhile
          this.access.set(a);
          this.auth.adoptRbacRole(a);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.loaded$;
  }

  /** After the admin changes the current user's role or a role's codes. */
  reload(): void {
    this.loaded$ = null;
    this.load().subscribe();
  }

  has$(code: PermissionCode): Observable<boolean> {
    return this.load().pipe(map((a) => a.isAdmin || a.permissions.includes(code)));
  }

  private reset(userId: string | null): void {
    this.loadedFor = userId;
    this.loaded$ = null;
    this.access.set(null);
  }

  /** `permissions/me` failed: built-in roles fall back to their default matrix, custom roles to nothing. */
  private fallbackAccess(): MyAccess {
    const role = this.auth.currentRole();
    const custom = this.auth.currentUser()?.customRole ?? null;
    return {
      roleId: null,
      roleName: custom ?? role,
      isAdmin: !custom && role === 'Admin',
      department: this.department(),
      isManager: false,
      permissions: this.fallbackCodes(),
    };
  }

  private fallbackCodes(): PermissionCode[] {
    const role = this.auth.currentRole();
    if (!role || role === 'Client' || this.auth.currentUser()?.customRole) return [];
    if (role === 'Admin') return [...ALL_PERMISSION_CODES];
    return [...(DEFAULT_ROLE_PERMISSIONS[role as keyof typeof DEFAULT_ROLE_PERMISSIONS] ?? [])];
  }
}
