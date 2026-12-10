import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { DateWindow } from '../../models/common.models';
import { PERIOD_PRESETS, PeriodPreset, matchPreset, presetWindow } from '../../utils/marketing-ui.util';

/**
 * Period filter: preset chips + a custom from/to (Cairo days, `to` inclusive).
 * Emits a new `DateWindow` only when it's valid (from ≤ to).
 */
@Component({
  selector: 'app-mkt-period-picker',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pp" role="group" [attr.aria-label]="'marketing.common.period' | translate">
      <select class="form-select form-select-sm pp__select" [value]="preset() ?? 'custom'" (change)="onPreset($any($event.target).value)"
              [attr.aria-label]="'marketing.common.period' | translate">
        @for (p of presets(); track p) { <option [value]="p">{{ 'marketing.common.periodPresets.' + p | translate }}</option> }
        <option value="custom">{{ 'marketing.common.periodPresets.custom' | translate }}</option>
      </select>
      @if (showCustom()) {
        <label class="pp__date">
          <span>{{ 'marketing.common.from' | translate }}</span>
          <input type="date" class="form-control form-control-sm" [value]="value().from" [max]="value().to" (change)="onDate('from', $any($event.target).value)" />
        </label>
        <label class="pp__date">
          <span>{{ 'marketing.common.to' | translate }}</span>
          <input type="date" class="form-control form-control-sm" [value]="value().to" [min]="value().from" (change)="onDate('to', $any($event.target).value)" />
        </label>
      }
    </div>
  `,
  styles: `
    :host { display: inline-flex; min-width: 0; }
    .pp { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
    .pp__select { width: auto; min-width: 9.5rem; }
    .pp__date {
      display: inline-flex; align-items: center; gap: 0.35rem; margin: 0;
      span { font-size: var(--fs-xs); color: var(--text-3); font-weight: var(--fw-600); }
      input { width: 9.5rem; }
    }
  `,
})
export class MktPeriodPickerComponent {
  readonly value = input.required<DateWindow>();
  readonly presets = input<readonly PeriodPreset[]>(PERIOD_PRESETS);
  readonly valueChange = output<DateWindow>();

  private readonly customOpen = signal(false);
  protected readonly preset = computed(() => matchPreset(this.value()));
  protected readonly showCustom = computed(() => this.customOpen() || this.preset() === null);

  protected onPreset(v: string): void {
    if (v === 'custom') {
      this.customOpen.set(true);
      return;
    }
    this.customOpen.set(false);
    this.valueChange.emit(presetWindow(v as PeriodPreset));
  }

  protected onDate(edge: 'from' | 'to', day: string): void {
    if (!day) return;
    const next = { ...this.value(), [edge]: day };
    if (next.from > next.to) return;
    this.valueChange.emit(next);
  }
}
