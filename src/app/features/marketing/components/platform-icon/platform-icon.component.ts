import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SocialPlatform } from '../../models/common.models';
import { PLATFORM_META } from '../../utils/marketing-ui.util';

/** Round brand badge for a platform; `[label]="true"` adds the name. */
@Component({
  selector: 'app-mkt-platform-icon',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="pi" [style.--pi-color]="meta().color" [attr.data-size]="size()"
          [attr.title]="'marketing.enums.SocialPlatform.' + platform() | translate">
      <i [class]="meta().icon" aria-hidden="true"></i>
    </span>
    @if (label()) { <span class="pi-label">{{ 'marketing.enums.SocialPlatform.' + platform() | translate }}</span> }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 0.4rem; min-width: 0; }
    .pi {
      display: inline-grid; place-items: center; flex-shrink: 0; width: 24px; height: 24px; border-radius: 50%;
      background: color-mix(in srgb, var(--pi-color) 12%, transparent); color: var(--pi-color); font-size: 0.75rem;
      &[data-size='sm'] { width: 20px; height: 20px; font-size: 0.65rem; }
      &[data-size='lg'] { width: 36px; height: 36px; font-size: 1rem; }
    }
    .pi-label { font-size: var(--fs-sm); color: var(--text-2); white-space: nowrap; }
  `,
})
export class MktPlatformIconComponent {
  readonly platform = input.required<SocialPlatform>();
  readonly label = input(false);
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  protected readonly meta = computed(() => PLATFORM_META[this.platform()] ?? PLATFORM_META.Other);
}
