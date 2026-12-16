import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { AccessStore } from '../../../../core/services/access.store';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingBadgesLoader } from '../../state/marketing-badges.loader';
import { MarketingBadgesStore } from '../../state/marketing-badges.store';
import { HubNavGroup, MARKETING_NAV, canOpenHubItem } from '../marketing-nav.const';
import { MarketingPermission } from '../../marketing.permissions';

/**
 * `/marketing` frame: the hub's own sidebar (8 groups, permission-filtered,
 * live counters) next to the page. On phones the sidebar becomes a drawer
 * opened from a slim top bar.
 */
@Component({
  selector: 'app-marketing-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-shell.component.html',
  styleUrl: './marketing-shell.component.scss',
})
export class MarketingShellComponent {
  private readonly access = inject(MarketingAccessStore);
  private readonly auth = inject(AuthService);
  private readonly rbac = inject(AccessStore);
  private readonly router = inject(Router);
  protected readonly badges = inject(MarketingBadgesStore).all;

  protected readonly drawerOpen = signal(false);
  protected readonly currentLabel = signal<string>('marketing.nav.title');

  /** Groups with only the links this user may open. */
  protected readonly groups = computed<HubNavGroup[]>(() => {
    const codes = this.access.permissions(); // re-filters when the codes arrive
    const custom = this.rbac.isCustomRole();
    // A custom (admin-made) role: nothing until its own codes are known, then only those pages.
    if (custom && !(this.access.ready() && this.rbac.ready())) return [];
    const dept = this.auth.department();
    const isHub = !custom && (dept === 'Admin' || dept === 'Marketing');
    const holds = (c: MarketingPermission) => codes.has(c);
    return MARKETING_NAV.map((g) => ({ ...g, items: g.items.filter((i) => canOpenHubItem(i.access, isHub, holds)) })).filter(
      (g) => g.items.length,
    );
  });

  constructor() {
    inject(MarketingBadgesLoader).start();
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.drawerOpen.set(false);
        this.syncLabel();
      });
    this.syncLabel();
  }

  protected toggleDrawer(): void {
    this.drawerOpen.update((v) => !v);
  }

  private syncLabel(): void {
    const seg = this.router.url.split(/[?#]/)[0].split('/')[2] ?? '';
    const item = MARKETING_NAV.flatMap((g) => g.items).find((i) => i.path === seg);
    this.currentLabel.set(item ? `marketing.nav.items.${item.key}` : 'marketing.nav.title');
  }
}
