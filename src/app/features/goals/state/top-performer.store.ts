import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, catchError, map, of, startWith, switchMap } from 'rxjs';
import { UserRole } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import { pollWhileVisible } from '../../../core/utils/poll-while-visible.util';
import { GoalLeaderboardEntry } from '../../../shared/models';
import { GoalsService } from '../services/goals.service';
import { currentGoalPeriod, monthKey } from '../utils/goal-period-window.util';
import { roleAllowed } from '../../../core/utils/role-access.util';

/** Who sees the "top performer" strip — every staff role except developers. */
export const TOP_PERFORMER_AUDIENCE: readonly UserRole[] = ['Admin', 'Sales', 'Marketing', 'Support'];

/** Who can open `/goals/leaderboard` (route `data.roles`). */
export const LEADERBOARD_ROLES: readonly UserRole[] = ['Admin', 'Sales'];

const REFRESH_MS = 5 * 60_000;

/**
 * The current Cairo month's leader(s), refreshed in the background.
 *
 * - Ties at the top are all kept (`leaders`), the banner shows the first.
 * - Polls every 5 min only while the tab is visible; each poll re-reads
 *   "now", so the month rolls over on its own.
 * - Failures keep the last good value — a flaky request never blanks the
 *   strip — and are silent (no loader, no toast).
 */
@Injectable({ providedIn: 'root' })
export class TopPerformerStore {
  private readonly goals = inject(GoalsService);
  private readonly auth = inject(AuthService);

  private readonly leadersSig = signal<GoalLeaderboardEntry[]>([]);
  private readonly monthSig = signal<string>(this.nowMonthKey());
  private sub: Subscription | null = null;

  /** Everyone tied at rank 1 with points > 0; empty = nobody to crown yet. */
  readonly leaders = this.leadersSig.asReadonly();
  /** `YYYY-MM` the leaders belong to. */
  readonly month = this.monthSig.asReadonly();
  readonly leader = computed(() => this.leadersSig()[0] ?? null);

  readonly inAudience = computed(() => {
    const role = this.auth.currentRole();
    return roleAllowed(role, TOP_PERFORMER_AUDIENCE);
  });

  readonly canOpenBoard = computed(() => {
    const role = this.auth.currentRole();
    return roleAllowed(role, LEADERBOARD_ROLES);
  });

  readonly isMeLeading = computed(() => {
    const me = this.auth.currentUser()?.userId;
    return !!me && this.leadersSig().some((l) => l.userId === me);
  });

  /** Start (or restart) background loading for the host's lifetime. Idempotent. */
  connect(destroyRef: DestroyRef): void {
    this.sub?.unsubscribe();
    if (!this.inAudience()) {
      this.leadersSig.set([]);
      return;
    }

    this.sub = pollWhileVisible(REFRESH_MS)
      .pipe(
        startWith(undefined),
        switchMap((_, i) => {
          const { year, month } = currentGoalPeriod('month');
          return this.goals.monthLeaders(year, month, i > 0).pipe(
            catchError(() => of(null)),
            // Tag the result with the month it was asked for.
            map((rows) => ({ rows, key: monthKey(year, month) })),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(({ rows, key }) => {
        if (rows === null) return; // keep the last good board
        this.monthSig.set(key);
        this.leadersSig.set(rows);
      });
  }

  private nowMonthKey(): string {
    const { year, month } = currentGoalPeriod('month');
    return monthKey(year, month);
  }
}
