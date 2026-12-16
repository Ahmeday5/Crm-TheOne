import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Observable, forkJoin, map } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { AccessStore } from '../../../core/services/access.store';
import { LandingService } from '../../../core/services/landing.service';
import { ToastService } from '../../../core/services/toast.service';
import { departmentOf } from '../../../core/utils/role-access.util';
import { HubAccess, canOpenHubItem, firstHubPath } from '../layout/marketing-nav.const';
import { MarketingPermission } from '../marketing.permissions';
import { MarketingAccessStore } from './marketing-access.store';

/** What the hub guards decide on, once both permission sources have answered. */
interface HubAccessContext {
  /** Built-in hub role (Admin / Marketing staff) — opens the `'hub'` pages. Never a custom role. */
  isHub: boolean;
  holds: (code: MarketingPermission) => boolean;
}

/** Waits for `Marketing/permissions/me` + `Rbac/permissions/me`, then builds the context. */
function hubAccess$(): Observable<HubAccessContext> {
  const hub = inject(MarketingAccessStore);
  const rbac = inject(AccessStore);
  const role = inject(AuthService).currentRole();
  return forkJoin([hub.load(), rbac.load()]).pipe(
    map(([mine]) => {
      const codes = new Set<string>(mine.permissions);
      const builtInHubRole = role === 'Admin' || departmentOf(role) === 'Marketing';
      return {
        isHub: !rbac.isCustomRole() && builtInHubRole,
        holds: (c: MarketingPermission) => codes.has(c),
      };
    }),
  );
}

/**
 * Route guard on hub access: `canActivate: [canMarketing(['budget.view'])]`
 * (any of the codes) or `canMarketing('hub')` (built-in Admin / Marketing
 * roles only — a custom admin-made role passes on its codes alone, so the
 * department-wide pages stay closed to it).
 *
 * Denied → the first hub page the user may open, else their start page;
 * never the denied page itself (that redirect loop froze the browser).
 */
export function canMarketing(access: HubAccess): CanActivateFn {
  return (_route, state) => {
    const router = inject(Router);
    const toast = inject(ToastService);
    const landing = inject(LandingService);
    return hubAccess$().pipe(
      map(({ isHub, holds }): boolean | UrlTree => {
        if (canOpenHubItem(access, isHub, holds)) return true;
        toast.warning('ليس لديك صلاحية للوصول إلى هذه الصفحة');
        const first = firstHubPath(isHub, holds);
        const target = first ? `/marketing/${first}` : landing.homeExcept(state.url);
        return router.parseUrl(target === state.url.split(/[?#]/)[0] ? landing.homeExcept(state.url) : target);
      }),
    );
  };
}

/** `/marketing` itself → the first hub page this user may open (overview for hub roles). No toast. */
export const marketingEntry: CanActivateFn = (_route, state) => {
  const router = inject(Router);
  const landing = inject(LandingService);
  return hubAccess$().pipe(
    map(({ isHub, holds }) => {
      const first = firstHubPath(isHub, holds);
      return router.parseUrl(first ? `/marketing/${first}` : landing.homeExcept(state.url));
    }),
  );
};
