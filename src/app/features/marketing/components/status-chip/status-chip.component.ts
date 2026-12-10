import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { toneOf } from '../../utils/marketing-ui.util';

/**
 * `<app-mkt-status-chip enum="ContentStatus" [value]="post.status" />` —
 * translated label (`marketing.enums.<enum>.<value>`) in the status tone.
 */
@Component({
  selector: 'app-mkt-status-chip',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (value()) {
      <span class="mkt-chip" [attr.data-tone]="tone()" [class.is-dot]="dot()">
        @if (icon()) { <i [class]="icon()" aria-hidden="true"></i> }
        {{ 'marketing.enums.' + enum() + '.' + value() | translate }}
      </span>
    }
  `,
  styles: `
    :host { display: inline-flex; }
    .mkt-chip {
      --tone: var(--text-2); --tone-soft: var(--surface-2);
      display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.15rem 0.6rem;
      border-radius: var(--radius-pill); background: var(--tone-soft); color: var(--tone);
      font-size: var(--fs-xs); font-weight: var(--fw-700); line-height: 1.5; white-space: nowrap;
      &[data-tone='brand'] { --tone: var(--brand-600); --tone-soft: var(--brand-soft); }
      &[data-tone='success'] { --tone: var(--success); --tone-soft: var(--success-soft); }
      &[data-tone='warning'] { --tone: var(--warning); --tone-soft: var(--warning-soft); }
      &[data-tone='danger'] { --tone: var(--danger); --tone-soft: var(--danger-soft); }
      &[data-tone='info'] { --tone: var(--info); --tone-soft: var(--info-soft); }
      &.is-dot::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
    }
  `,
})
export class MktStatusChipComponent {
  readonly enum = input.required<string>();
  readonly value = input<string | null | undefined>(null);
  readonly icon = input<string | null>(null);
  readonly dot = input(false);
  protected readonly tone = computed(() => toneOf(this.enum(), this.value()));
}
