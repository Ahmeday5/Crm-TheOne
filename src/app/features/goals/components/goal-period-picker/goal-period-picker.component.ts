import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { LanguageService } from '../../../../core/services/language.service';
import { formatMonthLabel, localeFor } from '../../../../core/utils/cairo-time.util';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import {
  GoalPeriodMode,
  GoalPeriodWindow,
  currentGoalPeriod,
  isCurrentOrFutureGoalPeriod,
  monthKey,
  sameGoalPeriod,
  shiftGoalPeriod,
} from '../../utils/goal-period-window.util';

/**
 * "All time · Monthly · Yearly" switch + ‹ November 2026 › stepper.
 * Months and years only — there is deliberately no daily filter.
 */
@Component({
  selector: 'app-goal-period-picker',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="gpp" role="group" [attr.aria-label]="'goals.periodFilter.label' | translate">
      <div class="gpp-modes">
        @for (m of modes; track m) {
          <button type="button" class="gpp-mode" [class.active]="value().mode === m"
                  [attr.aria-pressed]="value().mode === m" (click)="setMode(m)">
            {{ ('goals.periodFilter.' + m) | translate }}
          </button>
        }
      </div>

      @if (value().mode !== 'all') {
        <div class="gpp-nav">
          <button type="button" class="gpp-step" (click)="step(-1)"
                  [attr.aria-label]="'goals.periodFilter.prev' | translate">
            <i class="fa-solid fa-chevron-right gpp-flip" aria-hidden="true"></i>
          </button>
          <button type="button" class="gpp-label" [class.is-now]="isNow()" [disabled]="isNow()"
                  (click)="jumpToNow()" [title]="'goals.periodFilter.backToNow' | translate">
            {{ label() }}
          </button>
          <button type="button" class="gpp-step" (click)="step(1)" [disabled]="nextDisabled()"
                  [attr.aria-label]="'goals.periodFilter.next' | translate">
            <i class="fa-solid fa-chevron-left gpp-flip" aria-hidden="true"></i>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: inline-flex; min-width: 0; }
    .gpp { display: inline-flex; align-items: center; flex-wrap: wrap; gap: .4rem; min-width: 0; }
    .gpp-modes {
      display: inline-flex; padding: 2px; gap: 2px; border-radius: 10px;
      background: var(--bs-tertiary-bg, #f1f5f9);
    }
    .gpp-mode {
      border: 0; background: none; border-radius: 8px; padding: .25rem .7rem; height: 28px;
      font-size: .78rem; color: var(--bs-secondary-color, #64748b); cursor: pointer;
      transition: background .15s ease, color .15s ease;
    }
    .gpp-mode:hover { color: var(--bs-emphasis-color, #0f172a); }
    .gpp-mode.active {
      background: var(--bs-body-bg, #fff); color: var(--bs-emphasis-color, #0f172a);
      font-weight: 600; box-shadow: 0 1px 2px rgba(15, 23, 42, .08);
    }
    .gpp-nav {
      display: inline-flex; align-items: center; gap: 2px; height: 32px; padding: 0 2px;
      border: 1px solid var(--bs-border-color, #e2e8f0); border-radius: 10px;
      background: var(--bs-body-bg, #fff);
      animation: gpp-in .18s ease-out;
    }
    .gpp-step {
      width: 26px; height: 26px; border: 0; border-radius: 7px; background: none;
      color: var(--bs-secondary-color, #64748b); font-size: .7rem; cursor: pointer;
    }
    .gpp-step:hover:not(:disabled) { background: var(--bs-tertiary-bg, #f1f5f9); color: var(--bs-emphasis-color, #0f172a); }
    .gpp-step:disabled { opacity: .35; cursor: default; }
    .gpp-label {
      border: 0; background: none; padding: 0 .5rem; min-width: 7.5rem; font-size: .8rem;
      font-weight: 600; color: #6366f1; cursor: pointer; white-space: nowrap;
    }
    .gpp-label.is-now { color: var(--bs-emphasis-color, #0f172a); cursor: default; }
    :host-context([dir='ltr']) .gpp-flip { transform: scaleX(-1); }
    @keyframes gpp-in { from { opacity: 0; transform: translateY(-2px); } to { opacity: 1; transform: none; } }
    @media (max-width: 767.98px) {
      :host, .gpp { display: flex; width: 100%; }
      .gpp-modes { flex: 1 1 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .gpp-mode { height: 34px; }
      .gpp-nav { flex: 1 1 100%; justify-content: space-between; height: 38px; }
      .gpp-step { width: 34px; height: 32px; }
    }
    @media (prefers-reduced-motion: reduce) { .gpp-nav { animation: none; } }
  `,
})
export class GoalPeriodPickerComponent {
  private readonly language = inject(LanguageService);

  readonly value = input.required<GoalPeriodWindow>();
  /** Block stepping past the current month / year (leaderboard: nothing to rank yet). */
  readonly capToNow = input(false);
  readonly valueChange = output<GoalPeriodWindow>();

  protected readonly modes: GoalPeriodMode[] = ['all', 'month', 'year'];

  protected readonly label = computed(() => {
    const v = this.value();
    if (v.mode === 'year') return v.year.toLocaleString(localeFor(this.language.lang()), { useGrouping: false });
    return formatMonthLabel(monthKey(v.year, v.month), localeFor(this.language.lang()));
  });

  protected readonly isNow = computed(() => sameGoalPeriod(this.value(), currentGoalPeriod(this.value().mode)));
  protected readonly nextDisabled = computed(() => this.capToNow() && isCurrentOrFutureGoalPeriod(this.value()));

  protected setMode(mode: GoalPeriodMode): void {
    if (mode === this.value().mode) return;
    // Switching mode lands on "now" — the window people almost always want.
    this.valueChange.emit(currentGoalPeriod(mode));
  }

  protected step(delta: number): void {
    if (delta > 0 && this.nextDisabled()) return;
    this.valueChange.emit(shiftGoalPeriod(this.value(), delta));
  }

  protected jumpToNow(): void {
    this.valueChange.emit(currentGoalPeriod(this.value().mode));
  }
}
