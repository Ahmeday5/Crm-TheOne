import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { AuthService } from '../../../../core/services/auth.service';
import { LanguageService } from '../../../../core/services/language.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import {
  GoalLeaderboardEntry,
  GoalLeaderboardQuery,
  GoalType,
  SalesPerson,
} from '../../../../shared/models';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { GoalPeriodPickerComponent } from '../../components/goal-period-picker/goal-period-picker.component';
import { GoalsService } from '../../services/goals.service';
import { GoalPeriodWindow, currentGoalPeriod, goalPeriodParams } from '../../utils/goal-period-window.util';

type FilterType = 'all' | GoalType;

@Component({
  selector: 'app-goals-leaderboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    MoneyPipe,
    EmptyStateComponent,
    LoadErrorComponent,
    UserAvatarComponent,
    ResponsiveTableDirective,
    GoalPeriodPickerComponent,
    MockRibbonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './leaderboard.component.html',
  styleUrl: './leaderboard.component.scss',
})
export class LeaderboardComponent implements OnInit, OnDestroy {
  private readonly goalsService = inject(GoalsService);
  private readonly auth = inject(AuthService);
  protected readonly language = inject(LanguageService);
  private readonly destroy$ = new Subject<void>();

  /** Admin or the sales manager — the employee filter. */
  readonly isAdmin = computed(() => this.auth.seesAllOf('Sales'));
  readonly currentUserId = computed(() => this.auth.currentUser()?.userId ?? null);

  readonly entries = signal<GoalLeaderboardEntry[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);

  readonly salesPersons = signal<SalesPerson[]>([]);

  // ── filters ──
  readonly filterType = signal<FilterType>('all');
  readonly filterUserId = signal<string>('');
  /** Leaderboards read best per month — that's the default window. */
  readonly period = signal<GoalPeriodWindow>(currentGoalPeriod('month'));

  readonly top3 = computed(() => this.entries().slice(0, 3));
  readonly rest = computed(() => this.entries().slice(3));
  /** "achieved / total" goals column once the server sends `goalsCount`. */
  readonly hasGoalsCount = computed(() => this.entries().some((e) => e.goalsCount != null));
  /** The caller's own row, when on the board — shown as a strip for employees. */
  readonly myEntry = computed(() => {
    const me = this.currentUserId();
    return me ? this.entries().find((e) => e.userId === me) ?? null : null;
  });

  ngOnInit(): void {
    this.load();
    if (this.isAdmin()) this.loadSalesPersons();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** `force` bypasses the HTTP cache — used by the refresh button. */
  load(force = false): void {
    this.loading.set(true);
    this.loadError.set(null);

    const query: GoalLeaderboardQuery = {};
    const t = this.filterType();
    if (t !== 'all') query.GoalType = t;
    if (this.isAdmin() && this.filterUserId()) query.UserId = this.filterUserId();
    Object.assign(query, goalPeriodParams(this.period()));

    this.goalsService.leaderboard(query, force).pipe(takeUntil(this.destroy$)).subscribe({
      next: (data) => {
        this.entries.set(data ?? []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.t('goals.leaderboard.loadFailed'));
      },
    });
  }

  private loadSalesPersons(): void {
    this.goalsService.getSalesPersons().pipe(takeUntil(this.destroy$)).subscribe({
      next: (list) => this.salesPersons.set(list ?? []),
      error: () => this.salesPersons.set([]),
    });
  }

  setFilterType(t: string): void {
    this.filterType.set(t as FilterType);
    this.load();
  }

  setFilterUserId(id: string): void {
    this.filterUserId.set(id);
    this.load();
  }

  setPeriod(w: GoalPeriodWindow): void {
    this.period.set(w);
    this.load();
  }

  showAllTime(): void {
    this.setPeriod(currentGoalPeriod('all'));
  }

  isMe(entry: GoalLeaderboardEntry): boolean {
    return !!entry.userId && entry.userId === this.currentUserId();
  }

  reset(): void {
    this.filterType.set('all');
    this.filterUserId.set('');
    this.period.set(currentGoalPeriod('month'));
    this.load();
  }

  rankMeta(rank: number): { icon: string; color: string } {
    if (rank === 1) return { icon: 'fa-solid fa-crown', color: '#f59e0b' };
    if (rank === 2) return { icon: 'fa-solid fa-medal', color: '#94a3b8' };
    if (rank === 3) return { icon: 'fa-solid fa-award', color: '#cd7c3b' };
    return { icon: 'fa-solid fa-hashtag', color: '#6b7280' };
  }

  formatNumber(n: number | null | undefined): string {
    if (n == null) return '0';
    return n.toLocaleString(this.language.lang() === 'ar' ? 'ar-EG' : 'en-US');
  }

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.language.lang()], key);
  }
}
