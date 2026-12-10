import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktMonthPickerComponent } from '../../components/month-picker/month-picker.component';
import { MarketingCoreService } from '../../data/core.gateway';
import { MarketingWorkService } from '../../data/work.gateway';
import { MARKETING_TITLES, MarketingTitle, RatingHistoryItem, TeamMemberPerformance, TeamPerformance, TeamSort } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { TeamMembersStore } from '../../state/team-members.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { currentYearMonth } from '../../utils/marketing-ui.util';

type YearMonth = { year: number; month: number };

/** `/marketing/team` — §20: monthly performance per member, ratings, titles (Admin). */
@Component({
  selector: 'app-mkt-team',
  standalone: true,
  imports: [
    FormsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalComponent,
    SlidePanelComponent,
    UserAvatarComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    PercentLabelPipe,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
    MktMonthPickerComponent,
  ],
  templateUrl: './team.component.html',
  styleUrl: './team.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingTeamComponent implements OnInit {
  private readonly work = inject(MarketingWorkService);
  private readonly core = inject(MarketingCoreService);
  private readonly access = inject(MarketingAccessStore);
  private readonly members = inject(TeamMembersStore);
  private readonly auth = inject(AuthService);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly titles = MARKETING_TITLES.filter((t) => t !== 'MarketingManager');
  readonly sorts: TeamSort[] = ['completion', 'overdue', 'name'];
  readonly stars = [1, 2, 3, 4, 5];

  readonly period = signal<YearMonth>(currentYearMonth());
  readonly sort = signal<TeamSort>('completion');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly data = signal<TeamPerformance | null>(null);

  readonly meId = computed(() => this.auth.currentUser()?.userId ?? null);
  readonly canRate = computed(() => this.access.can('team.rate'));
  /**
   * Titles are Admin-managed. The marketing manager's title comes from their
   * role (`MarketingManager`) and is never offered for change.
   */
  readonly isAdmin = computed(() => this.auth.isAdmin());

  // rating dialog
  readonly rateFor = signal<TeamMemberPerformance | null>(null);
  readonly rateStars = signal(0);
  readonly rateNotes = signal('');
  readonly rating = signal(false);

  // history panel
  readonly historyFor = signal<TeamMemberPerformance | null>(null);
  readonly history = signal<RatingHistoryItem[]>([]);
  readonly historyLoading = signal(false);

  readonly titleBusy = signal<string | null>(null);

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        debounceTime(80),
        switchMap(() => {
          const { year, month } = this.period();
          return this.work.gateway.team(year, month, this.sort()).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((d) => {
        this.error.set(null);
        this.data.set(d);
        this.loading.set(false);
      });
    this.events.on('tasks', 'content').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setPeriod(p: YearMonth): void {
    this.period.set(p);
    this.reload();
  }

  setSort(s: TeamSort): void {
    this.sort.set(s);
    this.reload();
  }

  tone(rate: number): 'success' | 'warning' | 'danger' {
    return rate >= 75 ? 'success' : rate >= 50 ? 'warning' : 'danger';
  }

  // ── rating ──

  openRate(m: TeamMemberPerformance): void {
    this.rateFor.set(m);
    this.rateStars.set(m.rating?.stars ?? 0);
    this.rateNotes.set(m.rating?.notes ?? '');
  }

  submitRate(): void {
    const m = this.rateFor();
    if (!m || !this.rateStars() || this.rating()) return;
    const { year, month } = this.period();
    this.rating.set(true);
    this.work.gateway
      .rate(m.user.id, year, month, { stars: this.rateStars(), notes: this.rateNotes().trim() || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.rating.set(false);
          this.rateFor.set(null);
          this.feedback.success('marketing.team.rated');
          this.reload$.next();
        },
        error: (err) => {
          this.rating.set(false);
          this.feedback.error(err);
        },
      });
  }

  // ── history ──

  openHistory(m: TeamMemberPerformance): void {
    this.historyFor.set(m);
    this.history.set([]);
    this.historyLoading.set(true);
    this.work.gateway
      .ratings(m.user.id, this.period().year)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (h) => {
          this.history.set(h);
          this.historyLoading.set(false);
        },
        error: (err) => {
          this.historyLoading.set(false);
          this.feedback.error(err);
        },
      });
  }

  // ── title (Admin) ──

  setTitle(m: TeamMemberPerformance, title: MarketingTitle): void {
    if (m.title === title) return;
    this.titleBusy.set(m.user.id);
    this.core.gateway
      .setTitle(m.user.id, title)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.titleBusy.set(null);
          this.feedback.success('marketing.common.saved');
          this.members.load(true).subscribe();
          if (m.user.id === this.meId()) this.access.reload();
          this.reload$.next();
        },
        error: (err) => {
          this.titleBusy.set(null);
          this.feedback.error(err);
          this.reload$.next();
        },
      });
  }
}
