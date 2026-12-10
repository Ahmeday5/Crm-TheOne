import { addDays, addMonths, cairoDayOf, cairoMinutesOf, cairoToday, firstDayOfMonth, lastDayOfMonth, monthOf, serverInstantToIso } from '../../../core/utils/cairo-time.util';
import { DateWindow, SocialPlatform } from '../models/common.models';

/** Visual tone of a status chip — maps to the app's status tokens. */
export type Tone = 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'muted';

/** Status → tone for every hub enum (one place, so chips agree everywhere). */
export const STATUS_TONES: Readonly<Record<string, Readonly<Record<string, Tone>>>> = {
  ContentStatus: { Idea: 'muted', Draft: 'muted', InProgress: 'info', InReview: 'warning', Approved: 'success', Scheduled: 'brand', Published: 'success' },
  PublicationStatus: { Pending: 'muted', Scheduled: 'brand', Publishing: 'info', Published: 'success', Failed: 'danger', Cancelled: 'muted' },
  MarketingTaskStatus: { New: 'muted', InProgress: 'info', InReview: 'warning', Completed: 'success', Cancelled: 'muted' },
  Priority: { Low: 'muted', Medium: 'info', High: 'warning', Urgent: 'danger' },
  MarketingProjectStatus: { Planning: 'muted', Active: 'brand', OnHold: 'warning', Completed: 'success', Cancelled: 'muted' },
  ExpenseStatus: { Pending: 'warning', Approved: 'success', Rejected: 'danger' },
  BudgetLevel: { Ok: 'success', Warning: 'warning', Exceeded: 'danger' },
  MarketingRequestStatus: { New: 'warning', Accepted: 'info', InProgress: 'brand', Delivered: 'success', Rejected: 'danger', Cancelled: 'muted' },
  IdeaStatus: { New: 'muted', UnderReview: 'warning', Approved: 'success', Rejected: 'danger', Converted: 'brand' },
  AdStatus: { Pending: 'muted', InReview: 'warning', Paused: 'muted', Active: 'success', Rejected: 'danger', Failed: 'danger', Completed: 'info' },
  AutomationRunStatus: { Running: 'info', Success: 'success', Failed: 'danger', Skipped: 'muted' },
  CampaignStatus: { Active: 'success', NotActive: 'muted', Completed: 'info', Cancelled: 'danger' },
  CustomerStatus: { New: 'info', Negotiating: 'warning', Buyer: 'success', NotBuyer: 'danger' },
  IntegrationStatus: { NotConnected: 'muted', Connected: 'success', Expired: 'warning', Error: 'danger' },
  SubmissionStatus: { Created: 'success', Duplicate: 'warning', Rejected: 'danger' },
};

export function toneOf(enumName: string, value: string | null | undefined): Tone {
  return (value && STATUS_TONES[enumName]?.[value]) || 'muted';
}

/** Brand icon + colour per platform (icons are Font Awesome 7 brands). */
export const PLATFORM_META: Readonly<Record<SocialPlatform, { icon: string; color: string }>> = {
  Facebook: { icon: 'fa-brands fa-facebook-f', color: '#1877F2' },
  Instagram: { icon: 'fa-brands fa-instagram', color: '#E1306C' },
  GoogleAds: { icon: 'fa-brands fa-google', color: '#4285F4' },
  TikTok: { icon: 'fa-brands fa-tiktok', color: '#111111' },
  LinkedIn: { icon: 'fa-brands fa-linkedin-in', color: '#0A66C2' },
  Snapchat: { icon: 'fa-brands fa-snapchat', color: '#E5B800' },
  X: { icon: 'fa-brands fa-x-twitter', color: '#111111' },
  YouTube: { icon: 'fa-brands fa-youtube', color: '#FF0000' },
  Website: { icon: 'fa-solid fa-globe', color: '#0F766E' },
  Other: { icon: 'fa-solid fa-share-nodes', color: '#64748B' },
};

export const PROVIDER_META: Readonly<Record<string, { icon: string; color: string }>> = {
  Meta: { icon: 'fa-brands fa-meta', color: '#0866FF' },
  TikTok: PLATFORM_META.TikTok,
  Google: PLATFORM_META.GoogleAds,
  Snapchat: PLATFORM_META.Snapchat,
  LinkedIn: PLATFORM_META.LinkedIn,
  X: PLATFORM_META.X,
};

// ─── periods (Cairo days, `to` inclusive — §1.5) ───

export const PERIOD_PRESETS = ['last7', 'last30', 'thisMonth', 'lastMonth', 'last90', 'thisYear'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export function presetWindow(preset: PeriodPreset, today: string = cairoToday()): DateWindow {
  switch (preset) {
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'last90':
      return { from: addDays(today, -89), to: today };
    case 'thisMonth':
      return { from: firstDayOfMonth(monthOf(today)), to: today };
    case 'lastMonth': {
      const m = addMonths(monthOf(today), -1);
      return { from: firstDayOfMonth(m), to: lastDayOfMonth(m) };
    }
    case 'thisYear':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

export function matchPreset(w: DateWindow | null): PeriodPreset | null {
  if (!w) return null;
  return PERIOD_PRESETS.find((p) => {
    const pw = presetWindow(p);
    return pw.from === w.from && pw.to === w.to;
  }) ?? null;
}

/** Current Cairo `{ year, month }`. */
export function currentYearMonth(today: string = cairoToday()): { year: number; month: number } {
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

export function shiftYearMonth(ym: { year: number; month: number }, delta: number): { year: number; month: number } {
  const m = addMonths(`${ym.year}-${String(ym.month).padStart(2, '0')}`, delta);
  return { year: Number(m.slice(0, 4)), month: Number(m.slice(5, 7)) };
}

/** `crypto.randomUUID` with a fallback (idempotency keys). */
export function uuid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Client-side spend level for a budget (projects, campaigns) — §21 thresholds. */
export function budgetLevelOf(spent: number, budget: number, warningPercent = 80): 'Ok' | 'Warning' | 'Exceeded' {
  if (!budget) return 'Ok';
  const used = (spent / budget) * 100;
  return used > 100 ? 'Exceeded' : used >= warningPercent ? 'Warning' : 'Ok';
}

/** UTC instant → `yyyy-MM-ddTHH:mm` Cairo wall clock for `<input type="datetime-local">`. */
export function isoToCairoInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const minutes = cairoMinutesOf(iso);
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${cairoDayOf(iso)}T${hh}:${mm}`;
}

/** `datetime-local` value (Cairo wall clock) → UTC ISO instant, or null. */
export function cairoInputToIso(value: string | null | undefined): string | null {
  return serverInstantToIso(value ?? null);
}
