import { Injectable, computed, inject } from '@angular/core';
import { NavItem, canSeeNavItem } from '../constants/nav-sections.const';
import { customRoleCanOpen } from '../constants/custom-role-access.const';
import { UserRole } from '../models/auth.model';
import { roleAllowed } from '../utils/role-access.util';
import { opensHubBeyondRequests } from '../../features/marketing/layout/marketing-nav.const';
import { MarketingPermission } from '../../features/marketing/marketing.permissions';
import { FollowUpAccessStore } from '../../features/customer-follow-up/state/follow-up-access.store';
import { AccessStore } from './access.store';
import { AuthService } from './auth.service';

const HUB_PATH = '/marketing';
const HUB_REQUESTS_PATH = '/marketing/requests';

/**
 * One answer to "may this user see / open this page?" for every menu — main
 * sidebar, command palette, bottom bar — so they can never disagree.
 *
 * - Built-in roles: the item's role list (unchanged behaviour).
 * - Custom (admin-made) roles: only pages their permission codes open
 *   (`custom-role-access.const.ts`); the department name opens nothing.
 *   Until their codes arrive they see nothing rather than the whole department.
 */
@Injectable({ providedIn: 'root' })
export class NavAccessService {
  private readonly auth = inject(AuthService);
  private readonly access = inject(AccessStore);
  private readonly followUps = inject(FollowUpAccessStore);

  /** Re-evaluates whenever the role or the codes change — read it inside `computed`s. */
  readonly canSee = computed<(item: NavItem) => boolean>(() => {
    const role = this.auth.currentRole();
    if (!role) return () => false;
    if (!this.access.isCustomRole()) return (item) => canSeeNavItem(item, role) && this.passesGate(item);
    if (!this.access.ready()) return () => false;
    return (item) => this.canOpen(item.path);
  });

  /** Pages an Admin can open or close at runtime, whatever the role list says. */
  private passesGate(item: NavItem): boolean {
    return item.gate !== 'customerFollowUps' || this.followUps.canAccess();
  }

  /**
   * A role-gated command/shortcut (`roles` list; none = everyone). Built-in
   * roles: the list. Custom roles: the target page's codes, whatever the list says.
   */
  allows(roles: readonly UserRole[] | undefined, path?: string): boolean {
    const role = this.auth.currentRole();
    if (!role) return false;
    if (!this.access.isCustomRole()) return !roles || roleAllowed(role, roles);
    return !!path && this.access.ready() && this.canOpen(path);
  }

  /** May a custom-role user open `path`? */
  canOpen(path: string): boolean {
    const mkt = this.access.marketingCodes();
    const holds = (c: MarketingPermission) => mkt.has(c);
    const opensHub = opensHubBeyondRequests(false, holds);
    const marketing = (): boolean => {
      const clean = path.split(/[?#]/)[0];
      // The hub entry for those who work in it; just the requests page for those who only file/handle requests.
      if (clean === HUB_REQUESTS_PATH) return !opensHub && (holds('requests.create') || holds('requests.manage'));
      if (clean === HUB_PATH) return opensHub;
      return mkt.size > 0;
    };
    return customRoleCanOpen(path, (r) => this.access.canViewResource(r), marketing);
  }
}
