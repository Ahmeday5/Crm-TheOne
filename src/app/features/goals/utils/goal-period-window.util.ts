import { addMonths, cairoTimeToIso, cairoToday } from '../../../core/utils/cairo-time.util';

/** Month / year window shown by the goals + leaderboard pickers — no daily filter. */
export type GoalPeriodMode = 'all' | 'month' | 'year';

export interface GoalPeriodWindow {
  mode: GoalPeriodMode;
  year: number;
  /** 1–12; ignored unless `mode === 'month'`. */
  month: number;
}

/** The current Cairo month / year in the given mode. */
export function currentGoalPeriod(mode: GoalPeriodMode = 'all'): GoalPeriodWindow {
  const [y, m] = cairoToday().split('-').map(Number);
  return { mode, year: y, month: m };
}

/** One step back (`-1`) or forward (`+1`) in the window's own unit. */
export function shiftGoalPeriod(w: GoalPeriodWindow, delta: number): GoalPeriodWindow {
  if (w.mode === 'year') return { ...w, year: w.year + delta };
  if (w.mode === 'month') {
    const [y, m] = addMonths(monthKey(w.year, w.month), delta).split('-').map(Number);
    return { ...w, year: y, month: m };
  }
  return w;
}

/** Is the window at (or past) the current Cairo month / year? Used to disable "next". */
export function isCurrentOrFutureGoalPeriod(w: GoalPeriodWindow): boolean {
  const now = currentGoalPeriod(w.mode);
  if (w.mode === 'year') return w.year >= now.year;
  if (w.mode === 'month') return monthKey(w.year, w.month) >= monthKey(now.year, now.month);
  return true;
}

/** `Year` / `Month` query params of the contract (`docs/backend-prompt-goals-v2.md`). */
export function goalPeriodParams(w: GoalPeriodWindow): { Year?: number; Month?: number } {
  if (w.mode === 'year') return { Year: w.year };
  if (w.mode === 'month') return { Year: w.year, Month: w.month };
  return {};
}

/**
 * `[from, to)` UTC instants of a Cairo year (or month) — the same window the
 * backend uses. `null` when no `Year` is given (all time).
 */
export function goalWindowBounds(year?: number, month?: number): { from: number; to: number } | null {
  if (!year) return null;
  const startMonth = month ? monthKey(year, month) : monthKey(year, 1);
  const endMonth = addMonths(startMonth, month ? 1 : 12);
  return {
    from: Date.parse(cairoTimeToIso(`${startMonth}-01`, 0)),
    to: Date.parse(cairoTimeToIso(`${endMonth}-01`, 0)),
  };
}

export function sameGoalPeriod(a: GoalPeriodWindow, b: GoalPeriodWindow): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode === 'all') return true;
  if (a.mode === 'year') return a.year === b.year;
  return a.year === b.year && a.month === b.month;
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}
