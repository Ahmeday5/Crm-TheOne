import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { isManagerRole } from '../../../core/utils/role-access.util';
import { TranslatePipe } from '../../pipes/translate.pipe';

/**
 * "Manager" pill next to a person's name — renders nothing unless `role`
 * is a department manager (`SalesManager`, …).
 *
 *   <app-manager-badge [role]="person.role" />
 */
@Component({
  selector: 'app-manager-badge',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (show()) {
      <span class="manager-badge"><i class="fa-solid fa-user-tie" aria-hidden="true"></i>{{ 'roles.managerBadge' | translate }}</span>
    }
  `,
  styles: `
    :host { display: contents; }
    .manager-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.05rem 0.45rem;
      border-radius: var(--radius-pill, 999px);
      background: var(--brand-soft);
      color: var(--brand-700);
      font-size: var(--fs-xs, 0.72rem);
      font-weight: var(--fw-700, 700);
      line-height: 1.5;
      white-space: nowrap;
      vertical-align: middle;
    }
    .manager-badge i { font-size: 0.65rem; }
  `,
})
export class ManagerBadgeComponent {
  readonly role = input<string | null | undefined>(null);
  protected readonly show = computed(() => isManagerRole(this.role()));
}
