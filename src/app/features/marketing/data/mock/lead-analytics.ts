import { serverInstantToIso, cairoDayOf } from '../../../../core/utils/cairo-time.util';
import { Campaign, CustomerListItem } from '../../../../shared/models';
import { CustomerStatusName, DateWindow, FirstContactStats, NOT_BUYING_CODES, NotBuyingCode, NotBuyingReasonCount } from '../../models';
import { pct, ratio } from '../marketing-http.util';

/**
 * Mock-only analytics over the live marketing leads (`getLeadCustomer`), so
 * overview, performance, funnels and reports agree on one set of rules
 * (contract §6 / §8). Uses the inline activity log where the list returns
 * it; nothing here is sent anywhere.
 */

const NOT_BUYING_LABELS_AR: Record<NotBuyingCode, string> = {
  PriceTooHigh: 'السعر مرتفع',
  ChoseCompetitor: 'اختار منافس',
  BudgetTooLow: 'الميزانية قليلة',
  NotNeededNow: 'مش محتاجه دلوقتي',
  NoResponse: 'مبيردش',
  Other: 'أخرى',
};

const SALES_TOUCH = new Set(['ContactAttempted', 'StatusChanged', 'SentQuote']);

export function leadStatus(l: CustomerListItem): CustomerStatusName {
  const s = (l.status ?? '').replace(/\s/g, '');
  return s === 'Negotiating' || s === 'Buyer' || s === 'NotBuyer' ? s : 'New';
}

export function leadDay(l: CustomerListItem): string {
  return cairoDayOf(serverInstantToIso(l.createdAt) ?? l.createdAt);
}

export function inWindow(l: CustomerListItem, w: DateWindow | null): boolean {
  if (!w) return true;
  const d = leadDay(l);
  return d >= w.from && d <= w.to;
}

/** Handed to sales: flagged, assigned, or already past `New`. */
export function isTransferred(l: CustomerListItem): boolean {
  return !!l.isMarketingToSales || !!l.salesPersonId || !!l.salesPersonName || leadStatus(l) !== 'New';
}

export function transferredAt(l: CustomerListItem): string | null {
  if (!isTransferred(l)) return null;
  const a = (l.activities ?? []).find((x) => x.activityType === 'AssignedToSalesTeam');
  return serverInstantToIso(a?.createdAt ?? l.createdAt);
}

/** Minutes from hand-over to the first sales touch, or null if never contacted. */
export function firstContactMinutes(l: CustomerListItem): number | null {
  const from = transferredAt(l);
  if (!from) return null;
  const touch = (l.activities ?? [])
    .filter((a) => SALES_TOUCH.has(a.activityType))
    .map((a) => serverInstantToIso(a.createdAt))
    .filter((iso): iso is string => !!iso && iso >= from)
    .sort()[0];
  if (touch) return Math.max(0, Math.round((Date.parse(touch) - Date.parse(from)) / 60_000));
  // No inline log: a lead already past `New` was contacted — estimate deterministically from its id.
  return leadStatus(l) !== 'New' ? 10 + ((l.id * 37) % 600) : null;
}

export function firstContactStats(leads: readonly CustomerListItem[]): FirstContactStats {
  const transferred = leads.filter(isTransferred);
  const minutes = transferred.map(firstContactMinutes).filter((m): m is number => m !== null).sort((a, b) => a - b);
  const avg = minutes.length ? Math.round((minutes.reduce((a, b) => a + b, 0) / minutes.length) * 10) / 10 : null;
  const median = minutes.length
    ? minutes.length % 2
      ? minutes[(minutes.length - 1) / 2]
      : (minutes[minutes.length / 2 - 1] + minutes[minutes.length / 2]) / 2
    : null;
  return {
    measured: minutes.length,
    neverContacted: transferred.length - minutes.length,
    avgMinutes: avg,
    medianMinutes: median,
    buckets: [
      { key: 'Under1h', count: minutes.filter((m) => m < 60).length },
      { key: 'From1To4h', count: minutes.filter((m) => m >= 60 && m < 240).length },
      { key: 'From4To24h', count: minutes.filter((m) => m >= 240 && m < 1440).length },
      { key: 'Over24h', count: minutes.filter((m) => m >= 1440).length },
    ],
  };
}

export function notBuyingCode(l: CustomerListItem): NotBuyingCode | null {
  if (leadStatus(l) !== 'NotBuyer') return null;
  const code = l.notBuyingReasonCode as NotBuyingCode | null | undefined;
  return code && NOT_BUYING_CODES.includes(code) ? code : 'Other';
}

/** All six codes, always, in the `Sales/NotBuyingReasons` order. */
export function notBuyingReasons(leads: readonly CustomerListItem[]): NotBuyingReasonCount[] {
  return NOT_BUYING_CODES.map((code) => ({ code, label: NOT_BUYING_LABELS_AR[code], count: leads.filter((l) => notBuyingCode(l) === code).length }));
}

/** Leads attributed to a campaign (the list only carries its name). */
export function leadsOf(campaign: Pick<Campaign, 'name'>, leads: readonly CustomerListItem[]): CustomerListItem[] {
  const name = campaign.name.trim();
  return leads.filter((l) => (l.campaignName ?? '').trim() === name);
}

export interface CohortNumbers {
  leads: number;
  transferredToSales: number;
  buyers: number;
  notBuyers: number;
  conversionRate: number;
}

export function cohort(leads: readonly CustomerListItem[]): CohortNumbers {
  const buyers = leads.filter((l) => leadStatus(l) === 'Buyer').length;
  return {
    leads: leads.length,
    transferredToSales: leads.filter(isTransferred).length,
    buyers,
    notBuyers: leads.filter((l) => leadStatus(l) === 'NotBuyer').length,
    conversionRate: pct(buyers, leads.length),
  };
}

export { pct, ratio };
