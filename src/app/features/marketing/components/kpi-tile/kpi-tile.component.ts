import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AnimatedNumberDirective } from '../../../../shared/directives/animated-number.directive';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { Tone } from '../../utils/marketing-ui.util';

export type KpiFormat = 'number' | 'money' | 'percent' | 'minutes';

/**
 * A KPI card: icon, value (number / money / percent), label, optional sub
 * line and change vs the previous period. `clickable` turns it into a filter
 * button (emits `pick`). `inverse` = a rise is bad (costs).
 */
@Component({
  selector: 'app-mkt-kpi',
  standalone: true,
  imports: [TranslatePipe, MoneyPipe, PercentLabelPipe, AnimatedNumberDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kpi-tile.component.html',
  styleUrl: './kpi-tile.component.scss',
})
export class MktKpiComponent {
  readonly label = input.required<string>();
  readonly value = input<number | null | undefined>(null);
  readonly format = input<KpiFormat>('number');
  readonly icon = input<string>('fa-solid fa-chart-simple');
  readonly tone = input<Tone>('brand');
  readonly sub = input<string | null>(null);
  readonly changePercent = input<number | null | undefined>(undefined);
  readonly inverse = input(false);
  readonly estimated = input(false);
  readonly loading = input(false);
  readonly clickable = input(false);
  readonly active = input(false);

  readonly pick = output<void>();

  protected readonly trend = computed<'up' | 'down' | 'flat' | null>(() => {
    const c = this.changePercent();
    if (c === undefined || c === null) return null;
    return c > 0.005 ? 'up' : c < -0.005 ? 'down' : 'flat';
  });

  protected readonly trendGood = computed(() => {
    const t = this.trend();
    if (!t || t === 'flat') return null;
    return (t === 'up') !== this.inverse();
  });

  protected onClick(): void {
    if (this.clickable()) this.pick.emit();
  }
}
