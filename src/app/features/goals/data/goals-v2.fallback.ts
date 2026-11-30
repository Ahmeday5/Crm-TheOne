/**
 * TEMPORARY — runs the Goals v2 contract (`docs/backend-prompt-goals-v2.md`)
 * client-side on the real goal lists while `CONTRACT_MOCKS.goalsV2` is `true`.
 *
 * Same rules the backend was asked to implement, so the screens behave the
 * same before and after the flip. Delete this file once the flag is `false`.
 */
import {
  Goal,
  GoalLeaderboardEntry,
  GoalLeaderboardQuery,
  GoalListQuery,
  GoalStatusCounts,
  GoalStatusFilter,
} from '../../../shared/models';
import { goalWindowBounds } from '../utils/goal-period-window.util';

type DateStatus = 'Active' | 'Upcoming' | 'Expired';

function ts(iso: string): number {
  return new Date(iso).getTime();
}

function dateStatus(goal: Goal, now: number): DateStatus {
  if (ts(goal.startDate) > now) return 'Upcoming';
  if (ts(goal.endDate) < now) return 'Expired';
  return 'Active';
}

function matchesStatus(goal: Goal, status: GoalStatusFilter, now: number): boolean {
  if (status === 'All') return true;
  const s = dateStatus(goal, now);
  return status === 'Current' ? s !== 'Expired' : s === status;
}

/** Overlap with the Cairo year / month window: `start < windowEnd && end >= windowStart`. */
function inWindow(goal: Goal, year?: number, month?: number): boolean {
  const w = goalWindowBounds(year, month);
  if (!w) return true;
  return ts(goal.startDate) < w.to && ts(goal.endDate) >= w.from;
}

function sortForStatus(list: Goal[], status: GoalStatusFilter, now: number): Goal[] {
  const byEndAsc = (a: Goal, b: Goal) => ts(a.endDate) - ts(b.endDate) || b.id - a.id;
  const byEndDesc = (a: Goal, b: Goal) => ts(b.endDate) - ts(a.endDate) || b.id - a.id;
  if (status === 'Expired') return [...list].sort(byEndDesc);
  if (status !== 'All') return [...list].sort(byEndAsc);
  const open = list.filter((g) => dateStatus(g, now) !== 'Expired').sort(byEndAsc);
  const closed = list.filter((g) => dateStatus(g, now) === 'Expired').sort(byEndDesc);
  return [...open, ...closed];
}

/** The params the current (v1) backend already understands. */
export function v1ListQuery(query?: GoalListQuery): GoalListQuery | undefined {
  if (!query) return undefined;
  const { Status: _s, Year: _y, Month: _m, ...rest } = query;
  return rest;
}

/** `Status` (default `Current`) + `Year`/`Month` + ordering, as the backend will do it. */
export function applyV2ListFilters(goals: Goal[], query?: GoalListQuery): Goal[] {
  const now = Date.now();
  const status = query?.Status ?? 'Current';
  const list = (goals ?? []).filter(
    (g) => inWindow(g, query?.Year, query?.Month) && matchesStatus(g, status, now),
  );
  return sortForStatus(list, status, now);
}

/** `GET /Goals/status-counts` from a v1 list (window applied, `Status` ignored). */
export function countV2Statuses(goals: Goal[], query?: GoalListQuery): GoalStatusCounts {
  const now = Date.now();
  const counts: GoalStatusCounts = { current: 0, active: 0, upcoming: 0, expired: 0, all: 0 };
  for (const g of goals ?? []) {
    if (!inWindow(g, query?.Year, query?.Month)) continue;
    const s = dateStatus(g, now);
    counts.all++;
    if (s === 'Active') counts.active++;
    else if (s === 'Upcoming') counts.upcoming++;
    else counts.expired++;
  }
  counts.current = counts.active + counts.upcoming;
  return counts;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * `GET /Goals/Leaderboard` built from goal rows: individual goals credit the
 * assignee, team goals credit each contributor with their own share.
 */
export function buildV2Leaderboard(
  goals: Goal[],
  query: GoalLeaderboardQuery | undefined,
  isAdmin: boolean,
): GoalLeaderboardEntry[] {
  const rows = new Map<string, GoalLeaderboardEntry>();
  const credit = (
    userId: string | null,
    fullName: string | null,
    points: number,
    reward: number,
    collected: number,
    achieved: boolean,
  ) => {
    if (!userId) return;
    const row =
      rows.get(userId) ??
      ({ rank: 0, userId, fullName: fullName || '—', imageUrl: null,
         totalPoints: 0, totalReward: 0, goalsAchieved: 0, goalsCount: 0, totalCollected: 0 } as GoalLeaderboardEntry);
    row.totalPoints += Number(points) || 0;
    row.totalReward += Number(reward) || 0;
    row.totalCollected = (row.totalCollected ?? 0) + (Number(collected) || 0);
    row.goalsCount = (row.goalsCount ?? 0) + 1;
    if (achieved) row.goalsAchieved++;
    rows.set(userId, row);
  };

  for (const g of goals ?? []) {
    if (query?.GoalType && g.type !== query.GoalType) continue;
    if (!inWindow(g, query?.Year, query?.Month)) continue;
    if (g.type === 'Team') {
      for (const c of g.contributors ?? []) {
        credit(c.userId, c.fullName, c.earnedPoints, c.earnedReward, c.contributionValue, g.isAchieved);
      }
    } else {
      credit(g.assignedToId, g.assignedToName, g.earnedPoints, g.earnedReward, g.currentProgress, g.isAchieved);
    }
  }

  const ranked = [...rows.values()]
    .map((r) => ({
      ...r,
      totalPoints: round2(r.totalPoints),
      totalReward: round2(r.totalReward),
      totalCollected: round2(r.totalCollected ?? 0),
    }))
    .sort(
      (a, b) =>
        b.totalPoints - a.totalPoints ||
        b.totalReward - a.totalReward ||
        b.goalsAchieved - a.goalsAchieved ||
        a.fullName.localeCompare(b.fullName),
    );

  // Competition ranking on points: 1, 1, 3.
  ranked.forEach((r, i) => {
    r.rank = i > 0 && r.totalPoints === ranked[i - 1].totalPoints ? ranked[i - 1].rank : i + 1;
  });

  // Rank first, then narrow — the person keeps their real rank.
  return isAdmin && query?.UserId ? ranked.filter((r) => r.userId === query.UserId) : ranked;
}
