import { cairoDayOf, cairoToday, inclusiveDays } from '../../../core/utils/cairo-time.util';
import { DateWindow } from '../models';

/**
 * Campaign spend rules (contract §7.1), shared by every mock that returns
 * `spend` so overview, performance, reports and the campaigns list agree:
 *
 * - Spend in a window = sum of the campaign's spend entries dated inside it.
 * - A campaign with NO entries at all is estimated instead:
 *   `dailyBudget × days(window ∩ campaign run ∩ ..today)`, capped at `budget`,
 *   and flagged `spendIsEstimated`.
 *
 * Pure functions on `yyyy-MM-dd` Cairo days, so no timezone drift.
 */

export interface SpendCampaign {
  id: number;
  budget: number;
  dailyBudget: number;
  startDate: string;
  endDate: string;
}

export interface SpendEntryLike {
  campaignId: number;
  date: string;
  amount: number;
}

export interface CampaignSpend {
  spend: number;
  spendIsEstimated: boolean;
}

/** Normalizes a date or date-time to a Cairo `yyyy-MM-dd` day. */
export function dayOf(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : cairoDayOf(value);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Spend of one campaign. `window` null = all time.
 * `entries` may hold every campaign's entries; they are filtered here.
 */
export function campaignSpend(
  campaign: SpendCampaign,
  entries: readonly SpendEntryLike[],
  window: DateWindow | null,
  today: string = cairoToday(),
): CampaignSpend {
  const own = entries.filter((e) => e.campaignId === campaign.id);
  if (own.length) {
    const spend = own
      .filter((e) => !window || (e.date >= window.from && e.date <= window.to))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    return { spend: round2(spend), spendIsEstimated: false };
  }

  const start = dayOf(campaign.startDate);
  const end = dayOf(campaign.endDate);
  const from = [start, window?.from ?? start].sort().at(-1)!;
  const to = [end, window?.to ?? end, today].sort()[0];
  const estimate = (Number(campaign.dailyBudget) || 0) * inclusiveDays(from, to);
  const cap = Number(campaign.budget) || 0;
  return { spend: round2(cap > 0 ? Math.min(estimate, cap) : estimate), spendIsEstimated: true };
}

/** Sum over many campaigns; estimated if ANY contributing campaign was. */
export function totalSpend(
  campaigns: readonly SpendCampaign[],
  entries: readonly SpendEntryLike[],
  window: DateWindow | null,
  today: string = cairoToday(),
): CampaignSpend {
  return campaigns.reduce<CampaignSpend>(
    (acc, c) => {
      const s = campaignSpend(c, entries, window, today);
      return {
        spend: round2(acc.spend + s.spend),
        spendIsEstimated: acc.spendIsEstimated || (s.spendIsEstimated && s.spend > 0),
      };
    },
    { spend: 0, spendIsEstimated: false },
  );
}
