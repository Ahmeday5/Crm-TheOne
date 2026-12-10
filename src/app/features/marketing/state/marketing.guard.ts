import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HubAccess } from '../layout/marketing-nav.const';
import { MarketingAccessStore } from './marketing-access.store';
import { departmentOf } from '../../../core/utils/role-access.util';

/**
 * Route guard on hub access: `canActivate: [canMarketing(['budget.view'])]`
 * (any of the codes) or `canMarketing('hub')` (any Admin / Marketing user).
 * Without it the user lands on the first hub page they can open.
 */
export function canMarketing(access: HubAccess): CanActivateFn {
  return () => {
    const store = inject(MarketingAccessStore);
    const router = inject(Router);
    const toast = inject(ToastService);
    // Admin + the marketing manager hold every code, and hub entry is known from
    // the role — let them in at once (permissions/me keeps loading in the background).
    const role = inject(AuthService).currentRole();
    if (role === 'Admin' || role === 'MarketingManager' || (access === 'hub' && departmentOf(role) === 'Marketing')) {
      store.load().subscribe();
      return true;
    }
    return store.load().pipe(
      map((a) => {
        const isHub = a.role === 'Admin' || departmentOf(a.role) === 'Marketing';
        const ok = access === 'hub' ? isHub : access.some((c) => a.permissions.includes(c));
        if (ok) return true;
        toast.warning('ليس لديك صلاحية للوصول إلى هذه الصفحة');
        return router.parseUrl(isHub ? '/marketing/overview' : '/marketing/requests');
      }),
    );
  };
}
