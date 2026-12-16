import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Observable, map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { AccessStore } from '../services/access.store';
import { LandingService } from '../services/landing.service';
import { ToastService } from '../services/toast.service';
import { UserRole } from '../models/auth.model';
import { ROUTE_ROLE_MAP } from '../constants/nav-sections.const';
import { ROLE_HOME } from '../constants/role-home.const';
import { customRoleCanOpen } from '../constants/custom-role-access.const';
import { isKnownRole, roleAllowed } from '../utils/role-access.util';

/**
 * Generic role guard:
 *
 *   1. If the user is not logged in, redirect to /auth/login.
 *   2. If `route.data['roles']` is provided, accept only those roles
 *      (a department manager passes wherever their department does).
 *   3. Otherwise look up the URL's first segment in `ROUTE_ROLE_MAP`.
 *   4. If neither restricts the route, allow it.
 *   5. A custom (admin-made) RBAC role must ALSO hold a permission code for the
 *      page (`custom-role-access.const.ts`) — its department name alone opens nothing.
 *
 * On a mismatch we redirect to the user's start page (`LandingService`) and
 * toast "no access". The redirect never points back at the denied page — that
 * loop is what froze the browser for custom roles.
 */
export const roleGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);
  const access = inject(AccessStore);
  const landing = inject(LandingService);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/auth/login'], {
      queryParams: state.url && state.url !== '/' ? { returnUrl: state.url } : {},
    });
  }

  const role = auth.currentRole();
  if (!role) return router.createUrlTree(['/auth/login']);

  // Clients are external: no staff page at all — their whole app is `/portal`.
  if (role === 'Client') return router.parseUrl(ROLE_HOME.Client);

  const deny = (): UrlTree => {
    toast.warning('ليس لديك صلاحية للوصول إلى هذه الصفحة');
    return router.parseUrl(landing.homeExcept(state.url));
  };

  const allowed = (route.data?.['roles'] as UserRole[] | undefined) ?? rolesFromUrl(state.url);
  if (allowed?.length && !roleAllowed(role, allowed)) {
    // A custom role whose department isn't resolved yet still gets its codes checked below.
    if (isKnownRole(role)) return deny();
  }

  // Built-in roles stop here; custom roles are checked against their codes.
  const check = (): boolean | UrlTree => {
    if (!access.isCustomRole()) return !allowed?.length || roleAllowed(role, allowed) ? true : deny();
    const ok = customRoleCanOpen(
      state.url,
      (r) => access.canViewResource(r),
      // `/marketing/*` pages run their own code guard (`canMarketing`).
      () => true,
    );
    return ok ? true : deny();
  };

  if (access.ready()) return check();
  return access.load().pipe(map(() => check())) as Observable<boolean | UrlTree>;
};

function firstSegment(url: string): string {
  return (url ?? '').split(/[?#]/)[0].replace(/^\//, '').split('/')[0] ?? '';
}

/**
 * Pulls the first non-empty path segment and looks it up in the static map.
 * `/leads/sales-leadsCustomer` → first segment is `leads` (not in map),
 * so deep routes fall through to "any authenticated user". This is fine —
 * `leads/*` routes already attach their own `data.roles` if needed.
 */
function rolesFromUrl(url: string): UserRole[] | undefined {
  if (!url) return undefined;
  return ROUTE_ROLE_MAP[firstSegment(url)];
}
