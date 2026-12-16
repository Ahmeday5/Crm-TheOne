import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { NAV_SECTIONS, flattenNavItems } from '../constants/nav-sections.const';
import { ROLE_HOME } from '../constants/role-home.const';
import { customRoleCanOpen } from '../constants/custom-role-access.const';
import { departmentOf } from '../utils/role-access.util';
import { firstHubPath } from '../../features/marketing/layout/marketing-nav.const';
import { MarketingPermission } from '../../features/marketing/marketing.permissions';
import { AccessStore } from './access.store';
import { AuthService } from './auth.service';

/** Open to every signed-in user — the landing page of last resort. */
export const SAFE_PAGE = '/account';

/**
 * Where a user starts (after login, or when bounced off a page they can't
 * open). Built-in roles: their department's home. Custom (admin-made) roles:
 * the first page their codes open, in menu order — never a page that would
 * just bounce them again.
 */
@Injectable({ providedIn: 'root' })
export class LandingService {
  private readonly auth = inject(AuthService);
  private readonly access = inject(AccessStore);

  /** The start page once the user's permissions are known. */
  home$(): Observable<string> {
    return this.access.load().pipe(map(() => this.home()));
  }

  /** The start page from what is known now (call after `home$()` / `AccessStore.load()`). */
  home(): string {
    const role = this.auth.currentRole();
    if (!role) return '/auth/login';
    if (!this.access.isCustomRole()) return ROLE_HOME[departmentOf(role)] ?? SAFE_PAGE;
    return this.firstCustomRolePage() ?? SAFE_PAGE;
  }

  /** Like `home()`, but never the page that was just denied. */
  homeExcept(deniedUrl: string): string {
    const home = this.home();
    const denied = (deniedUrl ?? '').split(/[?#]/)[0] || '/';
    return home === denied ? SAFE_PAGE : home;
  }

  private firstCustomRolePage(): string | null {
    const mkt = this.access.marketingCodes();
    const hub = firstHubPath(false, (c: MarketingPermission) => mkt.has(c));
    // The hub first for marketing roles; everyone else starts on their first menu page.
    if (hub && this.access.department() === 'Marketing') return `/marketing/${hub}`;
    const holds = (r: string) => this.access.canViewResource(r);
    const page = flattenNavItems(NAV_SECTIONS).find(
      (i) => !i.path.startsWith('/marketing') && customRoleCanOpen(i.path, holds, () => false),
    );
    return page?.path ?? (hub ? `/marketing/${hub}` : null);
  }
}
