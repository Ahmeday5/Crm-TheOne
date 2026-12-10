import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { BudgetLevel } from '../../models/common.models';

/** Spend vs budget bar — the colour follows the server's `level`. */
@Component({
  selector: 'app-mkt-budget-meter',
  standalone: true,
  imports: [MoneyPipe, PercentLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bm" [attr.data-level]="level()">
      @if (showLabels()) {
        <div class="bm__labels">
          <span>{{ spent() | money }} <small>/ {{ budget() | money }}</small></span>
          <b>{{ percent() | pct }}</b>
        </div>
      }
      <div class="bm__track" role="progressbar" [attr.aria-valuenow]="percent()" aria-valuemin="0" aria-valuemax="100">
        <span class="bm__fill" [style.width.%]="fill()"></span>
        @if (pending() > 0) { <span class="bm__pending" [style.width.%]="pendingFill()"></span> }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .bm { --bm: var(--success); &[data-level='Warning'] { --bm: var(--warning); } &[data-level='Exceeded'] { --bm: var(--danger); } }
    .bm__labels {
      display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; margin-bottom: 0.3rem;
      font-size: var(--fs-sm); font-variant-numeric: tabular-nums;
      small { color: var(--text-3); } b { color: var(--bm); }
    }
    .bm__track { position: relative; display: flex; height: 8px; border-radius: var(--radius-pill); background: var(--surface-2); overflow: hidden; }
    .bm__fill { display: block; height: 100%; background: var(--bm); border-radius: inherit; transition: width 600ms cubic-bezier(0.2, 0.8, 0.2, 1); }
    .bm__pending { display: block; height: 100%; background: repeating-linear-gradient(45deg, var(--bm) 0 3px, transparent 3px 6px); opacity: 0.45; }
    @media (prefers-reduced-motion: reduce) { .bm__fill { transition: none; } }
  `,
})
export class MktBudgetMeterComponent {
  readonly spent = input(0);
  readonly budget = input(0);
  readonly pending = input(0);
  readonly level = input<BudgetLevel>('Ok');
  readonly usagePercent = input<number | null>(null);
  readonly showLabels = input(true);

  protected readonly percent = computed(() => this.usagePercent() ?? (this.budget() ? (this.spent() / this.budget()) * 100 : 0));
  protected readonly fill = computed(() => Math.min(100, Math.max(0, this.percent())));
  protected readonly pendingFill = computed(() => {
    const b = this.budget();
    return b ? Math.min(100 - this.fill(), (this.pending() / b) * 100) : 0;
  });
}
