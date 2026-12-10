import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TipDirective } from '../../../../shared/directives/tip.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';

/**
 * "محوَّل من X — date" chip for a customer currently held through a sales
 * transfer. `canReturn` adds a one-tap "return to owner" button (Admin /
 * sales manager); the parent runs the return.
 */
@Component({
  selector: 'app-transferred-badge',
  standalone: true,
  imports: [TranslatePipe, CairoDatePipe, TipDirective],
  template: `
    <span class="tb" [appTip]="'salesTransfers.leads.transferredFrom' | translate: { name: from() || '—' }">
      <i class="fa-solid fa-people-arrows tb__icon" aria-hidden="true"></i>
      <span class="tb__text">
        {{ 'salesTransfers.leads.transferredFrom' | translate: { name: from() || '—' } }}
        @if (at()) { <span class="tb__date">· {{ at() | cairoDate }}</span> }
      </span>
      @if (canReturn()) {
        <button type="button" class="tb__return" [appTip]="'salesTransfers.leads.returnOne' | translate"
                [attr.aria-label]="'salesTransfers.leads.returnOne' | translate"
                (click)="$event.stopPropagation(); returnClicked.emit()">
          <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
        </button>
      }
    </span>
  `,
  styles: `
    :host { display: inline-flex; max-width: 100%; }

    .tb {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      max-width: 100%;
      padding: 0.15rem 0.3rem 0.15rem 0.55rem;
      border: 1px solid var(--brand-100);
      border-radius: 999px;
      background: var(--surface-0);
      color: var(--brand-600);
      font-size: var(--fs-xs);
      font-weight: var(--fw-600);
      line-height: 1.4;
      animation: tb-in 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }
    .tb__icon { font-size: 0.75em; }
    .tb__text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tb__date { color: var(--text-2); font-weight: var(--fw-500); }
    .tb__return {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 1.45rem;
      height: 1.45rem;
      border: 0;
      border-radius: 50%;
      background: var(--brand-soft);
      color: var(--brand-600);
      font-size: 0.7rem;
      cursor: pointer;
      transition: background-color 0.18s ease, color 0.18s ease, transform 0.25s ease;

      &:hover { background: var(--brand-500); color: #fff; transform: rotate(-90deg); }
      &:focus-visible { outline: 2px solid var(--brand-500); outline-offset: 1px; }
    }

    @keyframes tb-in {
      from { opacity: 0; transform: translateY(3px) scale(0.96); }
      to { opacity: 1; transform: none; }
    }
    @media (prefers-reduced-motion: reduce) { .tb, .tb__return { animation: none; transition: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferredBadgeComponent {
  readonly from = input<string | null | undefined>(null);
  readonly at = input<string | null | undefined>(null);
  readonly canReturn = input(false);
  readonly returnClicked = output<void>();
}
