import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { ALL_PERMISSION_CODES, DEFAULT_ROLE_PERMISSIONS } from '../constants/permissions-catalog.const';
import { RbacService } from '../data/rbac.gateway';
import { MyAccess, PermissionAction, PermissionCode } from '../models/rbac.model';
import { AuthService } from './auth.service';

/**
 * The signed-in user's effective permissions (`GET Rbac/permissions/me`),
 * loaded once per user. This is the global generalization of the marketing
 * `MarketingAccessStore`: every page/section is a resource, every button an
 * action, and `can('customers', 'edit')` hides what the user can't do. The
 * server still enforces every code.
 *
 * Until the codes arrive (or if the call fails), the role's default matrix
 * applies, so the shell never flashes empty and nothing regresses while the
 * backend is still on the old `[Authorize(Roles)]` checks.
 */
@Injectable({ providedIn: 'root' })
export class AccessStore {
  private readonly auth = inject(AuthService);
  private readonly rbac = inject(RbacService);

  private readonly access = signal<MyAccess | null>(null);
  private loaded$: Observable<MyAccess> | null = null;
  private loadedFor: string | null = null;

  readonly isAdmin = computed(() => this.access()?.isAdmin ?? this.auth.currentRole() === 'Admin');
  readonly ready = computed(() => this.access() !== null);

  /** The effective set of `resource.action` codes. */
  readonly permissions = computed<ReadonlySet<PermissionCode>>(() => {
    const a = this.access();
    if (a) return new Set(a.isAdmin ? ALL_PERMISSION_CODES : a.permissions);
    return new Set(this.fallbackCodes());
  });

  constructor() {
    effect(
      () => {
        const id = this.auth.currentUser()?.userId ?? null;
        if (id !== this.loadedFor) {
          this.loadedFor = id;
          this.loaded$ = null;
          this.access.set(null);
          if (id) this.load().subscribe();
        }
      },
      { allowSignalWrites: true },
    );
  }

  /** `can('customers', 'edit')` or `can('customers.edit')`. */
  can(resource: string, action?: PermissionAction): boolean {
    if (this.isAdmin()) return true;
    const code = action ? `${resource}.${action}` : resource;
    return this.permissions().has(code);
  }

  /** True if the user holds any of the given codes. Accepts `'res.action'` strings. */
  canAny(...codes: PermissionCode[]): boolean {
    if (this.isAdmin()) return true;
    const set = this.permissions();
    return codes.some((c) => set.has(c));
  }

  /** Any action at all on a resource — for "can I open this page?". */
  canViewResource(resource: string): boolean {
    if (this.isAdmin()) return true;
    const prefix = `${resource}.`;
    for (const code of this.permissions()) if (code.startsWith(prefix)) return true;
    return false;
  }

  /** Resolves once the codes are known (guards wait on it). */
  load(): Observable<MyAccess> {
    if (!this.loaded$) {
      this.loaded$ = this.rbac.gateway.myAccess().pipe(
        catchError(() =>
          of<MyAccess>({
            roleId: '',
            roleName: this.auth.currentRole() ?? 'Admin',
            isAdmin: this.auth.currentRole() === 'Admin',
            department: null,
            isManager: false,
            permissions: this.fallbackCodes(),
          }),
        ),
        tap((a) => this.access.set(a)),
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

  private fallbackCodes(): PermissionCode[] {
    const role = this.auth.currentRole();
    if (!role || role === 'Client') return [];
    if (role === 'Admin') return [...ALL_PERMISSION_CODES];
    return [...(DEFAULT_ROLE_PERMISSIONS[role as keyof typeof DEFAULT_ROLE_PERMISSIONS] ?? [])];
  }
}
