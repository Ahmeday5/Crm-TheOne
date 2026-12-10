import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { CACHE_TTL } from '../../../core/constants/cache-policy.const';
import {
  withCache,
  withCacheBypass,
  withCacheInvalidate,
  withInlineHandling,
  withSkipLoader,
} from '../../../core/http/http-context.tokens';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  AddGoalProgressRequest,
  CreateGoalRequest,
  Goal,
  GoalLeaderboardEntry,
  GoalLeaderboardQuery,
  GoalListQuery,
  GoalStats,
  GoalStatusCounts,
  SalesPerson,
  UpdateGoalProgressEntryRequest,
  UpdateGoalRequest,
} from '../../../shared/models';
import {
  applyV2ListFilters,
  buildV2Leaderboard,
  countV2Statuses,
  v1ListQuery,
} from '../data/goals-v2.fallback';
import { goalWindowBounds } from '../utils/goal-period-window.util';

const GOALS_CACHE_KEYS = ['Goals'] as const;

type LeaderboardPayload =
  | GoalLeaderboardEntry[]
  | { items?: GoalLeaderboardEntry[]; data?: GoalLeaderboardEntry[] }
  | null;

function toLeaderboardRows(payload: LeaderboardPayload): GoalLeaderboardEntry[] {
  const rows = Array.isArray(payload) ? payload : payload?.items ?? payload?.data;
  if (!Array.isArray(rows)) return [];
  // The list is already ranked server-side; fill in `rank` if it is omitted.
  return rows.map((row, i) => ({
    ...row,
    rank: Number(row.rank) || i + 1,
    totalPoints: Number(row.totalPoints) || 0,
    totalReward: Number(row.totalReward) || 0,
    goalsAchieved: Number(row.goalsAchieved) || 0,
    goalsCount: row.goalsCount == null ? undefined : Number(row.goalsCount) || 0,
    totalCollected: row.totalCollected == null ? undefined : Number(row.totalCollected) || 0,
  }));
}

/** Rows sharing the top score — empty while nobody has earned a point. */
function topRankedRows(rows: GoalLeaderboardEntry[]): GoalLeaderboardEntry[] {
  const best = Math.max(0, ...rows.map((r) => r.totalPoints));
  return best > 0 ? rows.filter((r) => r.totalPoints === best) : [];
}

function isGoal(value: unknown): value is Goal {
  return !!value && typeof value === 'object' && 'id' in value && 'targetValue' in value;
}

@Injectable({ providedIn: 'root' })
export class GoalsService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  /**
   * GET /Goals (Admin). `Status` defaults to `Current` server-side, so expired
   * goals stay hidden unless asked for (`docs/backend-prompt-goals-v2.md`).
   */
  getAll(query?: GoalListQuery, force = false): Observable<Goal[]> {
    return this.list(API_ENDPOINTS.goals.list, query, force);
  }

  /** GET /Goals/my — the caller's own + team goals; same filters as `getAll`. */
  getMy(query?: GoalListQuery, force = false): Observable<Goal[]> {
    return this.list(API_ENDPOINTS.goals.my, query, force);
  }

  /**
   * GET /Goals/status-counts — tab badges for the same filters (minus `Status`),
   * scoped by role on the server: Admin = all goals, others = their own.
   */
  statusCounts(query?: GoalListQuery, force = false): Observable<GoalStatusCounts> {
    const { Status: _ignored, ...rest } = query ?? {};
    if (isMocked('goalsV2')) {
      const url = this.seesTeam() ? API_ENDPOINTS.goals.list : API_ENDPOINTS.goals.my;
      return this.rawList(url, v1ListQuery(rest), force).pipe(map((goals) => countV2Statuses(goals, rest)));
    }
    return this.api.get<GoalStatusCounts>(API_ENDPOINTS.goals.statusCounts, {
      params: rest as Record<string, unknown>,
      context: this.cacheCtx(force),
    });
  }

  private list(url: string, query: GoalListQuery | undefined, force: boolean): Observable<Goal[]> {
    if (isMocked('goalsV2')) {
      return this.rawList(url, v1ListQuery(query), force).pipe(map((goals) => applyV2ListFilters(goals, query)));
    }
    return this.rawList(url, query, force);
  }

  private rawList(url: string, query: GoalListQuery | undefined, force: boolean, silent = false): Observable<Goal[]> {
    return this.api
      .get<Goal[]>(url, { params: query as Record<string, unknown> | undefined, context: this.cacheCtx(force, silent) })
      .pipe(map((rows) => rows ?? []));
  }

  /** `silent`: background reads (banner polling) — no global loader, no error toast. */
  private cacheCtx(force: boolean, silent = false) {
    const ctx = force
      ? withCacheBypass(withCache({ ttlMs: CACHE_TTL.SHORT }))
      : withCache({ ttlMs: CACHE_TTL.SHORT });
    return silent ? withInlineHandling(ctx) : ctx;
  }

  /** Admin or the sales manager — read the team-wide endpoints. */
  private seesTeam(): boolean {
    return this.auth.seesAllOf('Sales');
  }

  /** GET /Goals/{id} — full goal including `progressEntries` (never cached: it's an audit trail). */
  getById(id: number): Observable<Goal> {
    return this.api.get<Goal>(API_ENDPOINTS.goals.byId(id), {
      context: withSkipLoader(),
    });
  }

  stats(): Observable<GoalStats> {
    return this.api.get<GoalStats>(API_ENDPOINTS.goals.stats, {
      context: withCache({ ttlMs: CACHE_TTL.SHORT }),
    });
  }

  create(payload: CreateGoalRequest): Observable<Goal> {
    return this.api.post<Goal>(API_ENDPOINTS.goals.create, payload, {
      context: withInlineHandling(withCacheInvalidate([...GOALS_CACHE_KEYS])),
    });
  }

  update(id: number, payload: UpdateGoalRequest): Observable<Goal> {
    return this.api.put<Goal>(API_ENDPOINTS.goals.update(id), payload, {
      context: withInlineHandling(withCacheInvalidate([...GOALS_CACHE_KEYS])),
    });
  }

  delete(id: number): Observable<void> {
    return this.api.delete<void>(API_ENDPOINTS.goals.delete(id), {
      context: withInlineHandling(withCacheInvalidate([...GOALS_CACHE_KEYS])),
    });
  }

  /** GET /Goals/{id}/stats — full goal stats for a single goal. */
  getGoalStats(id: number): Observable<Goal> {
    return this.api.get<Goal>(API_ENDPOINTS.goals.goalStats(id));
  }

  /**
   * PATCH /Goals/{id}/progress (Sales) — logs an amount against the goal.
   * Multipart; `UserId` / `AttachmentUrl` are filled server-side and never sent.
   * Resolves to the full, updated goal.
   */
  addProgress(id: number, req: AddGoalProgressRequest): Observable<Goal> {
    const form = new FormData();
    form.append('Value', String(req.value));
    form.append('Details', req.details);
    if (req.attachment) form.append('attachment', req.attachment, req.attachment.name);

    return this.api.patch<Goal>(API_ENDPOINTS.goals.progress(id), form, {
      context: withInlineHandling(withCacheInvalidate([...GOALS_CACHE_KEYS])),
    });
  }

  /**
   * PUT /Goals/progress-entries/{entryId} (Admin) — edits one logged amount.
   * Only the fields present on `req` are sent. Resolves to the updated goal.
   */
  updateProgressEntry(entryId: number, req: UpdateGoalProgressEntryRequest): Observable<Goal> {
    const form = new FormData();
    if (req.value !== undefined) form.append('Value', String(req.value));
    if (req.details !== undefined) form.append('Details', req.details);
    if (req.attachment) form.append('attachment', req.attachment, req.attachment.name);
    if (req.removeAttachment) form.append('RemoveAttachment', 'true');

    return this.api.put<Goal>(API_ENDPOINTS.goals.progressEntry(entryId), form, {
      context: withInlineHandling(withCacheInvalidate([...GOALS_CACHE_KEYS])),
    });
  }

  /**
   * DELETE /Goals/progress-entries/{entryId} (Admin) — removes one logged
   * amount; the goal's progress is recalculated server-side.
   *
   * Resolves to the updated goal. When the server answers without a goal
   * body, it is re-read so callers always get the recalculated totals.
   */
  deleteProgressEntry(entryId: number, goalId: number): Observable<Goal> {
    return this.api
      .delete<Goal | null>(API_ENDPOINTS.goals.progressEntry(entryId), {
        context: withInlineHandling(withCacheInvalidate([...GOALS_CACHE_KEYS])),
      })
      .pipe(switchMap((res) => (isGoal(res) ? of(res) : this.getById(goalId))));
  }

  /**
   * GET /Goals/Leaderboard — ranked by points earned (`Year`/`Month` window,
   * omitted = all time). Always resolves to an array; a paged envelope
   * (`{ items }` / `{ data }`) is unwrapped too. Pass `force` for
   * user-initiated refreshes — the cache is mirrored to localStorage.
   *
   * While `goalsV2` is mocked the board is built from the goal lists
   * (Admin: every goal; others: only the goals they can see).
   */
  leaderboard(query?: GoalLeaderboardQuery, force = false, silent = false): Observable<GoalLeaderboardEntry[]> {
    if (isMocked('goalsV2')) {
      const admin = this.seesTeam();
      const url = admin ? API_ENDPOINTS.goals.list : API_ENDPOINTS.goals.my;
      return this.rawList(url, undefined, force, silent).pipe(map((goals) => buildV2Leaderboard(goals, query, admin)));
    }
    return this.api
      .get<LeaderboardPayload>(API_ENDPOINTS.goals.leaderboard, {
        params: query as Record<string, unknown> | undefined,
        context: this.cacheCtx(force, silent),
      })
      .pipe(map(toLeaderboardRows));
  }

  /**
   * The month's leader(s) — every row tied at rank 1 with points > 0, for the
   * site-wide banner. Silent: no global loader, no error toast.
   *
   * While `goalsV2` is mocked, non-Admins can only see their own goals, so a
   * board built from them would crown the wrong person: they read the server
   * board (v1 `From`/`To`) instead, and get nothing if it fails.
   */
  monthLeaders(year: number, month: number, force = false): Observable<GoalLeaderboardEntry[]> {
    let rows$: Observable<GoalLeaderboardEntry[]>;
    if (isMocked('goalsV2') && !this.seesTeam()) {
      const window = goalWindowBounds(year, month)!;
      rows$ = this.api
        .get<LeaderboardPayload>(API_ENDPOINTS.goals.leaderboard, {
          params: { From: new Date(window.from).toISOString(), To: new Date(window.to - 1).toISOString() },
          context: this.cacheCtx(force, true),
        })
        .pipe(map(toLeaderboardRows));
    } else {
      rows$ = this.leaderboard({ Year: year, Month: month }, force, true);
    }
    return rows$.pipe(map(topRankedRows));
  }

  /** GET /Goals/active — the caller's own active goal(s); disappears once the end date passes. */
  getActive(force = false): Observable<Goal[]> {
    const ctx = force
      ? withCacheBypass(withCache({ ttlMs: CACHE_TTL.SHORT }))
      : withCache({ ttlMs: CACHE_TTL.SHORT });
    return this.api.get<Goal[]>(API_ENDPOINTS.goals.active, { context: ctx });
  }

  getSalesPersons(): Observable<SalesPerson[]> {
    return this.api.get<SalesPerson[]>(API_ENDPOINTS.auth.sales, {
      context: withCache({ ttlMs: CACHE_TTL.LONG }),
    });
  }
}
