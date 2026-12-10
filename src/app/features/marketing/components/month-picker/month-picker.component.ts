import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { LanguageService } from '../../../../core/services/language.service';
import { formatMonthLabel, localeFor } from '../../../../core/utils/cairo-time.util';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { currentYearMonth, shiftYearMonth } from '../../utils/marketing-ui.util';

export interface YearMonth {
  year: number;
  month: number;
}

/** ‹ ديسمبر 2026 › stepper — `allowFuture=false` stops at the current month. */
@Component({
  selector: 'app-mkt-month-picker',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mp" role="group" [attr.aria-label]="'marketing.common.month' | translate">
      <button type="button" class="mp__btn" (click)="shift(-1)" [attr.aria-label]="'marketing.common.prevMonth' | translate">
        <i class="fa-solid fa-chevron-right mp__chev" aria-hidden="true"></i>
      </button>
      <span class="mp__label">{{ label() }}</span>
      <button type="button" class="mp__btn" (click)="shift(1)" [disabled]="!canNext()" [attr.aria-label]="'marketing.common.nextMonth' | translate">
        <i class="fa-solid fa-chevron-left mp__chev" aria-hidden="true"></i>
      </button>
      @if (!isCurrent()) {
        <button type="button" class="btn btn-sm btn-link mp__now" (click)="goCurrent()">{{ 'marketing.common.thisMonth' | translate }}</button>
      }
    </div>
  `,
  styles: `
    :host { display: inline-flex; }
    .mp { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.15rem; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface-0); }
    .mp__btn {
      display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: var(--radius-sm);
      background: transparent; color: var(--text-2);
      &:hover:not(:disabled) { background: var(--surface-2); color: var(--text-1); }
      &:disabled { opacity: 0.35; }
      &:focus-visible { outline: 2px solid var(--brand-500); }
    }
    :host-context([dir='ltr']) .mp__chev { transform: scaleX(-1); }
    .mp__label { min-width: 7.5rem; text-align: center; font-size: var(--fs-sm); font-weight: var(--fw-700); }
    .mp__now { padding-inline: 0.4rem; font-size: var(--fs-xs); }
  `,
})
export class MktMonthPickerComponent {
  private readonly lang = inject(LanguageService);

  readonly value = input.required<YearMonth>();
  readonly allowFuture = input(true);
  readonly valueChange = output<YearMonth>();

  protected readonly label = computed(() => {
    const v = this.value();
    return formatMonthLabel(`${v.year}-${String(v.month).padStart(2, '0')}`, localeFor(this.lang.lang()));
  });

  protected readonly isCurrent = computed(() => {
    const c = currentYearMonth();
    return c.year === this.value().year && c.month === this.value().month;
  });

  protected readonly canNext = computed(() => {
    if (this.allowFuture()) return true;
    const c = currentYearMonth();
    const v = this.value();
    return v.year * 12 + v.month < c.year * 12 + c.month;
  });

  protected shift(delta: number): void {
    this.valueChange.emit(shiftYearMonth(this.value(), delta));
  }

  protected goCurrent(): void {
    this.valueChange.emit(currentYearMonth());
  }
}
