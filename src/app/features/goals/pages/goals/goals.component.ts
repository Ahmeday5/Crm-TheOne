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
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, takeUntil, timer } from 'rxjs';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { ApiError } from '../../../../core/models/api-response.model';
import { AuthService } from '../../../../core/services/auth.service';
import { DialogService } from '../../../../core/services/dialog.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ToastService } from '../../../../core/services/toast.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import {
  Goal,
  GoalListQuery,
  GoalPeriod,
  GoalProgressEntry,
  GoalStats,
  GoalStatusCounts,
  GoalStatusFilter,
  GoalType,
} from '../../../../shared/models';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { GoalCommissionComponent } from '../../components/goal-commission/goal-commission.component';
import { GoalCommissionSummaryComponent } from '../../components/goal-commission-summary/goal-commission-summary.component';
import { GoalEntryEditDialogComponent } from '../../components/goal-entry-edit-dialog/goal-entry-edit-dialog.component';
import { GoalFormDialogComponent } from '../../components/goal-form-dialog/goal-form-dialog.component';
import { GoalProgressDialogComponent } from '../../components/goal-progress-dialog/goal-progress-dialog.component';
import { GoalPeriodPickerComponent } from '../../components/goal-period-picker/goal-period-picker.component';
import { GoalProgressHistoryComponent } from '../../components/goal-progress-history/goal-progress-history.component';
import { GoalPeriodWindow, currentGoalPeriod, goalPeriodParams } from '../../utils/goal-period-window.util';
import { GoalsService } from '../../services/goals.service';
import {
  goalAchievementPercent,
  goalBarPercent,
  goalOverTargetPercent,
  hasCommissionRates,
} from '../../utils/goal-commission.util';

type GoalStatus = 'active' | 'upcoming' | 'expired';
/** Server-side tabs (`Status`); `current` = active + upcoming and is the default. */
type FilterStatus = 'current' | 'all' | GoalStatus;

const STATUS_PARAM: Record<FilterStatus, GoalStatusFilter> = {
  current: 'Current',
  active: 'Active',
  upcoming: 'Upcoming',
  expired: 'Expired',
  all: 'All',
};
type FilterType = 'all' | GoalType;
type FilterPeriod = 'all' | GoalPeriod;
type FilterAchieved = 'all' | 'achieved' | 'inProgress';

interface LeaderboardEntry {
  name: string;
  initials: string;
  totalPoints: number;
  totalReward: number;
  goalCount: number;
}

@Component({
  selector: 'app-goals',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    LoadErrorComponent,
    GoalFormDialogComponent,
    ModalComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    MoneyPipe,
    PercentLabelPipe,
    UserAvatarComponent,
    GoalCommissionComponent,
    GoalCommissionSummaryComponent,
    GoalProgressDialogComponent,
    GoalProgressHistoryComponent,
    GoalEntryEditDialogComponent,
    GoalPeriodPickerComponent,
    MockRibbonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './goals.component.html',
  styleUrl: './goals.component.scss',
})
export class GoalsComponent implements OnInit, OnDestroy {
  private readonly goalsService = inject(GoalsService);
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);
  private readonly destroy$ = new Subject<void>();
  private readonly searchSubject = new Subject<string>();

  /** Creating / editing goals themselves stays Admin-only. */
  readonly isAdmin = computed(() => this.auth.isAdmin());
  /** Admin or the sales manager: the whole team's goals, leaderboard and progress-entry edits. */
  readonly seesTeam = computed(() => this.auth.seesAllOf('Sales'));
  /** Voice + scope for commission figures: an employee sees "your commission" / their own share. */
  readonly commissionViewer = computed<'self' | 'manager'>(() => (this.seesTeam() ? 'manager' : 'self'));
  readonly currentUserId = computed(() => this.auth.currentUser()?.userId ?? null);

  /** The progress CTA: an employee on any goal they see, a manager on their own goals only. */
  canLogProgress(goal: Goal): boolean {
    if (this.isAdmin()) return false;
    return !this.seesTeam() || goal.assignedToId === this.currentUserId();
  }

  // ── list state ──
  readonly goals = signal<Goal[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);

  // ── stats ──
  readonly stats = signal<GoalStats | null>(null);
  readonly statsLoading = signal(false);
  readonly breakdownExpanded = signal(false);

  // ── server-side filters (trigger API reload) ──
  readonly search = signal('');
  readonly filterType = signal<FilterType>('all');
  readonly filterPeriod = signal<FilterPeriod>('all');
  readonly filterAchieved = signal<FilterAchieved>('all');

  /** Date-based status tab — expired goals are hidden until asked for. */
  readonly filterStatus = signal<FilterStatus>('current');
  /** Month / year window (goals overlapping it); `all` = no date filter. */
  readonly period = signal<GoalPeriodWindow>(currentGoalPeriod('all'));
  readonly statusTabs: readonly FilterStatus[] = ['current', 'active', 'upcoming', 'expired', 'all'];
  readonly statusCounts = signal<GoalStatusCounts | null>(null);

  /** Any filter beyond the defaults — picks the empty-state wording. */
  readonly hasExtraFilters = computed(
    () =>
      !!this.search().trim() ||
      this.filterType() !== 'all' ||
      this.filterPeriod() !== 'all' ||
      this.filterAchieved() !== 'all' ||
      this.period().mode !== 'all',
  );

  // ── form / delete dialogs ──
  readonly formDialog = signal<Goal | 'new' | null>(null);
  readonly deleteDialog = signal<Goal | null>(null);
  readonly deleting = signal(false);

  // ── log an amount (Sales) ──
  readonly progressGoal = signal<Goal | null>(null);

  // ── celebration ──
  readonly celebratingTitle = signal<string | null>(null);

  // ── goal detail (GET /Goals/{id} — includes the amounts log) ──
  readonly goalDetailDialog = signal<Goal | null>(null);
  readonly goalDetailLoading = signal(false);
  readonly goalDetailError = signal<string | null>(null);

  // ── edit / delete a logged amount (Admin) ──
  readonly editingEntry = signal<GoalProgressEntry | null>(null);
  readonly deletingEntryId = signal<number | null>(null);

  // ── computed ──
  readonly editGoal = computed<Goal | null>(() => {
    const d = this.formDialog();
    return d === null || d === 'new' ? null : d;
  });

  readonly leaderboard = computed((): LeaderboardEntry[] => {
    const s = this.stats();
    if (!s || s.pointsBreakdown.length === 0) return [];
    const map = new Map<string, LeaderboardEntry>();
    for (const row of s.pointsBreakdown) {
      const key = row.userName || '—';
      const e = map.get(key);
      if (e) {
        e.totalPoints += row.pointsEarned;
        e.totalReward += row.rewardEarned;
        e.goalCount++;
      } else {
        map.set(key, {
          name: key,
          initials: key.split(' ').map((w: string) => w[0]?.toUpperCase() ?? '').slice(0, 2).join(''),
          totalPoints: row.pointsEarned,
          totalReward: row.rewardEarned,
          goalCount: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalPoints - a.totalPoints);
  });

  /**
   * Which empty state to show: only expired goals exist → offer the Expired
   * tab; filters narrowed it to nothing → offer a reset; otherwise "no goals".
   */
  readonly emptyKind = computed<'onlyExpired' | 'noMatch' | 'none'>(() => {
    const status = this.filterStatus();
    if (status === 'current' && (this.statusCounts()?.expired ?? 0) > 0) return 'onlyExpired';
    if (this.hasExtraFilters() || (status !== 'current' && status !== 'all')) return 'noMatch';
    return 'none';
  });

  /** Status + period are applied server-side (`docs/backend-prompt-goals-v2.md`). */
  readonly filteredGoals = computed(() => this.goals());

  ngOnInit(): void {
    // Debounce search → server reload
    this.searchSubject
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe(() => this.load());

    this.loadStats();
    this.load();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ─────────── data ───────────

  load(force = false): void {
    this.loading.set(true);
    this.loadError.set(null);

    const query = this.baseQuery();
    this.loadCounts({ ...query }, force);
    query.Status = STATUS_PARAM[this.filterStatus()];

    const req$ = this.seesTeam()
      ? this.goalsService.getAll(query, force)
      : this.goalsService.getMy(query, force);

    req$.pipe(takeUntil(this.destroy$)).subscribe({
      next: (data) => {
        this.goals.set(data ?? []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.t('goals.messages.loadFailed'));
      },
    });
  }

  /** Every list filter except `Status` — shared by the list and the tab badges. */
  private baseQuery(): GoalListQuery {
    const query: GoalListQuery = {};
    const s = this.search().trim();
    if (s) query.Search = s;
    const t = this.filterType();
    if (t !== 'all') query.Type = t;
    const p = this.filterPeriod();
    if (p !== 'all') query.Period = p;
    const a = this.filterAchieved();
    if (a === 'achieved')  query.IsAchieved = true;
    if (a === 'inProgress') query.IsAchieved = false;
    return Object.assign(query, goalPeriodParams(this.period()));
  }

  /** Tab badges for the same filters (the server ignores `Status` here). */
  private loadCounts(query: GoalListQuery, force = false): void {
    this.goalsService.statusCounts(query, force).pipe(takeUntil(this.destroy$)).subscribe({
      next: (c) => this.statusCounts.set(c),
      error: () => this.statusCounts.set(null),
    });
  }

  /** Re-reads the badges after a create / edit / delete moved a goal between tabs. */
  private refreshCounts(): void {
    this.loadCounts(this.baseQuery(), true);
  }

  private loadStats(): void {
    this.statsLoading.set(true);
    this.goalsService.stats().pipe(takeUntil(this.destroy$)).subscribe({
      next: (s) => {
        this.stats.set(s);
        this.statsLoading.set(false);
      },
      error: () => {
        this.statsLoading.set(false);
      },
    });
  }

  // ─────────── filters ───────────

  onSearch(value: string): void {
    this.search.set(value);
    this.searchSubject.next(value);
  }

  setFilterStatus(s: string): void {
    if (this.filterStatus() === s) return;
    this.filterStatus.set(s as FilterStatus);
    this.load();
  }

  resetFilters(): void {
    this.search.set('');
    this.filterType.set('all');
    this.filterPeriod.set('all');
    this.filterAchieved.set('all');
    this.filterStatus.set('current');
    this.period.set(currentGoalPeriod('all'));
    this.load();
  }

  setPeriod(w: GoalPeriodWindow): void {
    this.period.set(w);
    this.load();
  }

  setFilterType(t: string): void {
    this.filterType.set(t as FilterType);
    this.load();
  }

  setFilterPeriod(p: string): void {
    this.filterPeriod.set(p as FilterPeriod);
    this.load();
  }

  setFilterAchieved(a: string): void {
    this.filterAchieved.set(a as FilterAchieved);
    this.load();
  }

  // ─────────── CRUD ───────────

  openCreate(): void { this.formDialog.set('new'); }
  openEdit(goal: Goal): void { this.formDialog.set(goal); }
  closeForm(): void { this.formDialog.set(null); }

  onSaved(saved: Goal): void {
    const exists = this.goals().some(g => g.id === saved.id);
    this.goals.update(list =>
      exists ? list.map(g => g.id === saved.id ? saved : g) : [saved, ...list],
    );
    this.closeForm();
    this.loadStats();
    this.refreshCounts();
  }

  openDelete(goal: Goal): void { this.deleteDialog.set(goal); }
  closeDelete(): void { this.deleteDialog.set(null); }

  confirmDelete(): void {
    const goal = this.deleteDialog();
    if (!goal) return;
    this.deleting.set(true);
    this.goalsService.delete(goal.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.goals.update(list => list.filter(g => g.id !== goal.id));
        this.deleting.set(false);
        this.closeDelete();
        this.loadStats();
        this.refreshCounts();
        this.toast.success(this.t('goals.messages.deleteSuccess'));
      },
      error: () => {
        this.deleting.set(false);
        this.toast.error(this.t('goals.messages.deleteFailed'));
      },
    });
  }

  // ─────────── log an amount (Sales) ───────────

  openProgress(goal: Goal): void { this.progressGoal.set(goal); }
  closeProgress(): void { this.progressGoal.set(null); }

  onProgressSaved(updated: Goal): void {
    const wasAchieved = this.progressGoal()?.isAchieved ?? false;
    this.applyUpdatedGoal(updated);
    this.closeProgress();
    this.loadStats();

    if (!wasAchieved && updated.isAchieved) {
      this.celebratingTitle.set(updated.title);
      timer(4500).pipe(takeUntil(this.destroy$)).subscribe(() => {
        this.celebratingTitle.set(null);
      });
    }
  }

  // ─────────── edit a logged amount (Admin) ───────────

  openEntryEdit(entry: GoalProgressEntry): void { this.editingEntry.set(entry); }
  closeEntryEdit(): void { this.editingEntry.set(null); }

  onEntrySaved(updated: Goal): void {
    this.applyUpdatedGoal(updated);
    this.closeEntryEdit();
    this.loadStats();
  }

  async deleteEntry(entry: GoalProgressEntry): Promise<void> {
    const goal = this.goalDetailDialog();
    if (!goal || this.deletingEntryId() !== null) return;

    const ok = await this.dialog.confirm({
      title: this.t('goals.history.confirmDeleteTitle'),
      message: this.t('goals.history.confirmDeleteMessage'),
      confirmText: this.t('goals.history.delete'),
      cancelText: this.t('common.cancel'),
      type: 'danger',
    });
    if (!ok) return;

    this.deletingEntryId.set(entry.id);
    this.goalsService.deleteProgressEntry(entry.id, goal.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (updated) => {
        this.deletingEntryId.set(null);
        // Drop the row even if the server omitted the log in its response.
        this.applyUpdatedGoal({
          ...updated,
          progressEntries: (updated.progressEntries ?? goal.progressEntries ?? [])
            .filter(e => e.id !== entry.id),
        });
        this.loadStats();
        this.toast.success(this.t('goals.messages.entryDeleted'));
      },
      error: (err: ApiError) => {
        this.deletingEntryId.set(null);
        this.toast.error(err?.message?.trim() || this.t('goals.messages.entryDeleteFailed'));
      },
    });
  }

  /**
   * Writes a server-returned goal into the grid and, if open, the detail
   * modal — no refetch. List rows don't carry `progressEntries`, so the log
   * already on screen is kept when a response omits it.
   */
  private applyUpdatedGoal(updated: Goal): void {
    this.goals.update(list => list.map(g => g.id === updated.id ? { ...g, ...updated } : g));
    const open = this.goalDetailDialog();
    if (open?.id === updated.id) {
      this.goalDetailDialog.set({
        ...open,
        ...updated,
        progressEntries: updated.progressEntries ?? open.progressEntries,
      });
    }
  }

  // ─────────── helpers ───────────

  goalStatus(goal: Goal): GoalStatus {
    const now = Date.now();
    const start = new Date(goal.startDate).getTime();
    const end = new Date(goal.endDate).getTime();
    if (now < start) return 'upcoming';
    if (now > end) return 'expired';
    return 'active';
  }

  /** Time-elapsed percentage (for date progress bar). */
  goalTimeProgress(goal: Goal): number {
    const now = Date.now();
    const start = new Date(goal.startDate).getTime();
    const end = new Date(goal.endDate).getTime();
    const total = end - start;
    if (total <= 0) return 100;
    return Math.min(100, Math.max(0, Math.round(((now - start) / total) * 100)));
  }

  /** Progress-bar width, capped at 100 (`progressPercent`). */
  barPercent(goal: Goal): number {
    return goalBarPercent(goal);
  }

  /** Real achievement, may exceed 100 (`achievementPercent`) — for display. */
  realPercent(goal: Goal): number {
    return goalAchievementPercent(goal);
  }

  /** % points past the target, 0 when not exceeded — drives the "+20%" chip. */
  overTargetPercent(goal: Goal): number {
    return goalOverTargetPercent(goal);
  }

  hasCommission(goal: Goal): boolean {
    return hasCommissionRates(goal);
  }

  /** Bar / figure colour: tiered by achievement, blue once past the target. */
  progressColor(goal: Goal): string {
    return this.overTargetPercent(goal) > 0 ? '#2563eb' : this.achievementColor(this.barPercent(goal));
  }

  goalDaysLabel(goal: Goal): string {
    const now = Date.now();
    const start = new Date(goal.startDate).getTime();
    const end = new Date(goal.endDate).getTime();
    const msPerDay = 86_400_000;
    const status = this.goalStatus(goal);
    if (status === 'active') {
      const left = Math.ceil((end - now) / msPerDay);
      return `${left} ${this.t(left === 1 ? 'goals.card.dayLeft' : 'goals.card.daysLeft')}`;
    }
    if (status === 'upcoming') {
      const diff = Math.ceil((start - now) / msPerDay);
      return `${this.t('goals.card.startsIn')} ${diff} ${this.t('goals.card.daysLeft')}`;
    }
    const diff = Math.ceil((now - end) / msPerDay);
    return `${this.t('goals.card.ended')} ${diff} ${this.t('goals.card.daysAgo')}`;
  }

  achievementColor(pct: number): string {
    if (pct >= 100) return '#16a34a';
    if (pct >= 70)  return '#22c55e';
    if (pct >= 40)  return '#f59e0b';
    return '#ef4444';
  }

  periodIcon(period: GoalPeriod): string {
    const map: Record<GoalPeriod, string> = {
      Daily: 'fa-solid fa-sun',
      Weekly: 'fa-solid fa-calendar-week',
      Monthly: 'fa-solid fa-calendar-days',
      Yearly: 'fa-solid fa-calendar',
    };
    return map[period];
  }

  formatDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString(
        this.language.lang() === 'ar' ? 'ar-EG' : 'en-US',
        { year: 'numeric', month: 'short', day: 'numeric' },
      );
    } catch { return iso ?? '—'; }
  }

  formatNumber(n: number | null | undefined): string {
    if (n == null) return '0';
    return n.toLocaleString(this.language.lang() === 'ar' ? 'ar-EG' : 'en-US');
  }

  // ─────────── goal detail (GET /Goals/{id}) ───────────

  openGoalDetail(goal: Goal): void {
    this.goalDetailDialog.set(goal);
    this.loadGoalDetail(goal.id);
  }

  loadGoalDetail(id: number): void {
    this.goalDetailLoading.set(true);
    this.goalDetailError.set(null);
    this.goalsService.getById(id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (fresh) => {
        if (this.goalDetailDialog()?.id !== id) return; // closed / switched meanwhile
        this.goalDetailDialog.set(fresh);
        this.goalDetailLoading.set(false);
      },
      error: () => {
        this.goalDetailLoading.set(false);
        this.goalDetailError.set(this.t('goals.messages.detailLoadFailed'));
      },
    });
  }

  closeGoalDetail(): void {
    this.goalDetailDialog.set(null);
    this.goalDetailError.set(null);
  }

  // ─────────── card helpers ───────────

  cardHeaderClass(goal: Goal): string {
    if (goal.isAchieved) return 'gch--achieved';
    const s = this.goalStatus(goal);
    if (s === 'upcoming') return 'gch--upcoming';
    if (s === 'expired')  return 'gch--expired';
    return goal.type === 'Team' ? 'gch--team' : 'gch--individual';
  }

  rankMeta(rank: number): { icon: string; color: string; label: string } {
    if (rank === 1) return { icon: 'fa-solid fa-crown',  color: '#f59e0b', label: 'gold' };
    if (rank === 2) return { icon: 'fa-solid fa-medal',  color: '#94a3b8', label: 'silver' };
    if (rank === 3) return { icon: 'fa-solid fa-award',  color: '#cd7c3b', label: 'bronze' };
    return          { icon: 'fa-solid fa-hashtag', color: '#6b7280', label: '' };
  }

  /** Badge for a status tab; `null` while the counts haven't loaded. */
  countByStatus(status: FilterStatus): number | null {
    return this.statusCounts()?.[status] ?? null;
  }

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.language.lang()], key);
  }
}
