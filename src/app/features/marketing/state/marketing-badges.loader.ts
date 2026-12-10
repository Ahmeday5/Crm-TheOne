import { Injectable, inject } from '@angular/core';
import { Observable, Subscription, catchError, debounceTime, filter, map, merge, of, switchMap, take } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { MarketingBudgetService } from '../data/budget.gateway';
import { MarketingContentService } from '../data/content.gateway';
import { MarketingRequestsService } from '../data/requests.gateway';
import { MarketingWorkService } from '../data/work.gateway';
import { HubBadge } from '../layout/marketing-nav.const';
import { MarketingArea } from '../models';
import { MarketingAccessStore } from './marketing-access.store';
import { MarketingBadgesStore } from './marketing-badges.store';
import { MarketingEventsService } from './marketing-events.service';

interface BadgeSource {
  badge: HubBadge;
  /** Realtime areas that can change this count. */
  areas: readonly MarketingArea[];
  /** `null` = the caller doesn't see this badge. */
  load: () => Observable<number> | null;
}

/**
 * Fills `MarketingBadgesStore` once per signed-in user and keeps each count
 * fresh on its area's `MarketingChanged`. A failed count reads as 0 — a
 * badge is a hint, never a blocker.
 */
@Injectable({ providedIn: 'root' })
export class MarketingBadgesLoader {
  private readonly auth = inject(AuthService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly store = inject(MarketingBadgesStore);
  private readonly requests = inject(MarketingRequestsService);
  private readonly content = inject(MarketingContentService);
  private readonly budget = inject(MarketingBudgetService);
  private readonly work = inject(MarketingWorkService);

  private startedFor: string | null = null;
  private sub: Subscription | null = null;

  start(): void {
    const userId = this.auth.currentUser()?.userId ?? null;
    if (!userId || userId === this.startedFor) return;
    this.startedFor = userId;
    this.sub?.unsubscribe();
    this.sub = new Subscription();

    const sources = this.sources(userId);
    this.sub.add(
      this.access
        .load()
        .pipe(take(1))
        .subscribe(() => {
          for (const s of sources) {
            const first = s.load();
            if (!first) {
              this.store.set(s.badge, 0);
              continue;
            }
            this.sub?.add(
              merge(of(null), this.events.on(...s.areas).pipe(debounceTime(800)))
                .pipe(
                  filter(() => this.auth.currentUser()?.userId === userId),
                  switchMap(() => s.load() ?? of(0)),
                )
                .subscribe((n) => this.store.set(s.badge, n)),
            );
          }
        }),
    );
  }

  private sources(userId: string): BadgeSource[] {
    const dept = this.auth.department();
    const isHub = dept === 'Admin' || dept === 'Marketing';
    const safe = (o: Observable<number>) => o.pipe(catchError(() => of(0)));
    return [
      {
        badge: 'requests',
        areas: ['requests'],
        load: () => (this.access.can('requests.manage') ? safe(this.requests.gateway.summary().pipe(map((s) => s.new))) : null),
      },
      {
        badge: 'content',
        areas: ['content'],
        load: () => (this.access.can('content.approve') ? safe(this.content.gateway.summary().pipe(map((s) => s.inReview))) : null),
      },
      {
        badge: 'expenses',
        areas: ['expenses'],
        load: () =>
          this.access.can('budget.approve') ? safe(this.budget.gateway.expenses({ status: 'Pending', pageIndex: 1, pageSize: 1 }).pipe(map((p) => p.count))) : null,
      },
      {
        badge: 'tasks',
        areas: ['tasks'],
        load: () => (isHub ? safe(this.work.gateway.tasksSummary({ assigneeId: userId }).pipe(map((s) => s.overdue))) : null),
      },
    ];
  }
}
