import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../../core/services/language.service';
import { cairoToday, diffDays } from '../../../../core/utils/cairo-time.util';
import { formatCalendarDate } from '../../../../core/utils/calendar-date.util';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { FollowUpContract } from '../../models/customer-follow-up.models';
import { CONTRACT_STATE_META } from '../../utils/follow-up-meta.const';

/** One contract at a glance: state, dates, price and how much of the period has passed. */
@Component({
  selector: 'app-contract-summary',
  standalone: true,
  imports: [MoneyPipe, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contract-summary.component.html',
  styleUrl: './contract-summary.component.scss',
})
export class ContractSummaryComponent {
  private readonly language = inject(LanguageService);

  readonly contract = input.required<FollowUpContract>();
  /** The title opens the contract's page. */
  readonly linked = input(false);

  protected readonly meta = computed(() => CONTRACT_STATE_META[this.contract().state]);
  protected readonly isRtl = computed(() => this.language.lang() === 'ar');
  protected readonly start = computed(() => this.day(this.contract().startDate));
  protected readonly end = computed(() => this.day(this.contract().endDate));

  /** Elapsed share of the period (0–100); `null` when a bar would say nothing. */
  protected readonly progress = computed(() => {
    const { startDate, endDate, state } = this.contract();
    if (!endDate || state === 'Cancelled' || state === 'Upcoming') return null;
    const total = diffDays(startDate, endDate);
    if (total <= 0) return 100;
    return Math.min(100, Math.max(0, Math.round((diffDays(startDate, cairoToday()) / total) * 100)));
  });

  /** Translation key + count of the "days left" line. */
  protected readonly remaining = computed(() => {
    const { daysRemaining: days, state, startDate } = this.contract();
    if (state === 'Cancelled') return null;
    if (state === 'Upcoming') return { key: 'startsIn', n: diffDays(cairoToday(), startDate) };
    if (days === null) return { key: 'openEnded', n: 0 };
    if (days === 0) return { key: 'endsToday', n: 0 };
    return days < 0 ? { key: 'endedAgo', n: -days } : { key: 'daysLeft', n: days };
  });

  private day(value: string | null): string {
    return value ? formatCalendarDate(value, this.isRtl() ? 'ar-EG' : 'en-GB') : '—';
  }
}
