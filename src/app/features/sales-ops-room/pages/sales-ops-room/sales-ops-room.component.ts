import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, exhaustMap, finalize, merge, startWith } from 'rxjs';
import { pollWhileVisible } from '../../../../core/utils/poll-while-visible.util';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { TipDirective } from '../../../../shared/directives/tip.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SalesOpsRoomService } from '../../data/sales-ops-room.service';
import { OpsMember, SalesOpsRoom } from '../../models/sales-ops-room.models';

/** Live floor refresh (contract: 30–60 s). */
const REFRESH_MS = 30_000;

type MemberFilter = 'all' | 'working' | 'talking' | 'belowCalls' | 'overdue';
type Presence = 'talking' | 'working' | 'away' | 'off';

/**
 * `/sales-ops-room` — the sales floor at a glance for the Admin and the sales
 * manager: who is working / on a call right now, today's numbers, pipeline,
 * and who needs a nudge. Polls every 30 s while the tab is visible.
 */
@Component({
  selector: 'app-sales-ops-room',
  standalone: true,
  imports: [
    TranslatePipe,
    PageHeaderComponent,
    RefreshButtonComponent,
    UserAvatarComponent,
    LoadErrorComponent,
    TipDirective,
    CairoDatePipe,
    MoneyPipe,
    TimeAgoPipe,
  ],
  templateUrl: './sales-ops-room.component.html',
  styleUrl: './sales-ops-room.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SalesOpsRoomComponent implements OnInit {
  private readonly api = inject(SalesOpsRoomService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh$ = new Subject<void>();

  protected readonly data = signal<SalesOpsRoom | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly filter = signal<MemberFilter>('all');

  protected readonly filters: ReadonlyArray<{ key: MemberFilter; icon: string }> = [
    { key: 'all', icon: 'fa-solid fa-users' },
    { key: 'working', icon: 'fa-solid fa-circle' },
    { key: 'talking', icon: 'fa-solid fa-phone-volume' },
    { key: 'belowCalls', icon: 'fa-solid fa-phone-slash' },
    { key: 'overdue', icon: 'fa-solid fa-calendar-xmark' },
  ];

  /** Live first (talking → working), then by today's sales. */
  protected readonly team = computed(() => {
    const d = this.data();
    if (!d) return [];
    const f = this.filter();
    const rank = (m: OpsMember) => (m.isTalkingNow ? 0 : m.isWorking ? 1 : 2);
    return d.team
      .filter((m) =>
        f === 'working' ? m.isWorking : f === 'talking' ? m.isTalkingNow : f === 'belowCalls' ? m.belowMinimumCalls : f === 'overdue' ? m.overdueFollowUps > 0 : true,
      )
      .sort((a, b) => rank(a) - rank(b) || b.salesToday - a.salesToday || b.callsToday - a.callsToday);
  });

  protected readonly filterCounts = computed<Record<MemberFilter, number>>(() => {
    const t = this.data()?.team ?? [];
    return {
      all: t.length,
      working: t.filter((m) => m.isWorking).length,
      talking: t.filter((m) => m.isTalkingNow).length,
      belowCalls: t.filter((m) => m.belowMinimumCalls).length,
      overdue: t.filter((m) => m.overdueFollowUps > 0).length,
    };
  });

  protected readonly answerRate = computed(() => {
    const s = this.data()?.summary;
    return s && s.callsToday ? Math.round((s.answeredCallsToday / s.callsToday) * 100) : 0;
  });

  ngOnInit(): void {
    merge(this.refresh$, pollWhileVisible(REFRESH_MS))
      .pipe(
        startWith(undefined),
        exhaustMap(() => {
          this.loading.set(true);
          return this.api.load().pipe(
            catchError(() => {
              this.failed.set(true);
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((d) => {
        this.data.set(d);
        this.failed.set(false);
      });
  }

  protected reload(): void {
    this.refresh$.next();
  }

  protected setFilter(f: MemberFilter): void {
    this.filter.set(f);
  }

  protected presence(m: OpsMember): Presence {
    if (m.isTalkingNow) return 'talking';
    if (m.isWorking) return 'working';
    return m.checkOutAt ? 'off' : 'away';
  }

  protected callsPercent(m: OpsMember, min: number): number {
    return min > 0 ? Math.min(100, Math.round((m.callsToday / min) * 100)) : 0;
  }

  protected clamp(n: number): number {
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  protected targetKey(status: string): string {
    return ['NoTarget', 'Achieved', 'OnTrack', 'Behind'].includes(status) ? `salesOpsRoom.target.${status}` : 'salesOpsRoom.target.other';
  }

  protected channelIcon(channel: string | null): string {
    const c = (channel ?? '').toLowerCase();
    if (c.includes('whats')) return 'fa-brands fa-whatsapp';
    if (c.includes('messenger') || c.includes('facebook')) return 'fa-brands fa-facebook-messenger';
    return 'fa-solid fa-phone-volume';
  }
}
