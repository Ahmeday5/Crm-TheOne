import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toLocalInputValue } from '../../../../core/utils/datetime-local.util';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';

const DEFAULT_HOUR = 11;

/** Date-time input for the next follow-up with one-tap shortcuts. */
@Component({
  selector: 'app-next-date-field',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './next-date-field.component.html',
  styleUrl: './next-date-field.component.scss',
})
export class NextDateFieldComponent {
  /** `<input type="datetime-local">` value; `''` = none. */
  readonly value = model.required<string>();
  readonly required = input(false);

  protected readonly min = toLocalInputValue(new Date());
  protected readonly picks = [
    { key: 'tomorrow', days: 1 },
    { key: 'threeDays', days: 3 },
    { key: 'week', days: 7 },
    { key: 'month', days: 30 },
  ].map((p) => ({ ...p, value: inDays(p.days) }));
}

function inDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(DEFAULT_HOUR, 0, 0, 0);
  return toLocalInputValue(date);
}
