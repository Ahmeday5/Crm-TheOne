import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, forkJoin, switchMap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktBudgetMeterComponent } from '../../components/budget-meter/budget-meter.component';
import { MktProjectFormDialogComponent } from '../../components/project-form-dialog/project-form-dialog.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MktTaskFormDialogComponent } from '../../components/task-form-dialog/task-form-dialog.component';
import { MarketingWorkService } from '../../data/work.gateway';
import {
  MarketingProject,
  MarketingProjectStatus,
  MarketingTask,
  PROJECT_STATUSES,
  ProjectGoal,
  ProjectInput,
  ProjectTimelineItem,
  ProjectTimelineKind,
} from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { budgetLevelOf } from '../../utils/marketing-ui.util';

const TIMELINE_ICONS: Record<ProjectTimelineKind, string> = {
  Created: 'fa-solid fa-flag',
  StatusChanged: 'fa-solid fa-arrows-rotate',
  TaskCreated: 'fa-solid fa-plus',
  TaskCompleted: 'fa-solid fa-check',
  ExpenseApproved: 'fa-solid fa-receipt',
  MemberAdded: 'fa-solid fa-user-plus',
  MemberRemoved: 'fa-solid fa-user-minus',
  GoalAchieved: 'fa-solid fa-trophy',
  Updated: 'fa-solid fa-pen',
};

/** `/marketing/projects/:id` — §19: overview, goals, tasks, timeline. */
@Component({
  selector: 'app-mkt-project-details',
  standalone: true,
  imports: [
    RouterLink,
    PageHeaderComponent,
    MockRibbonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    UserAvatarComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    MoneyPipe,
    TimeAgoPipe,
    TranslatePipe,
    MktStatusChipComponent,
    MktBudgetMeterComponent,
    MktProjectFormDialogComponent,
    MktTaskFormDialogComponent,
  ],
  templateUrl: './project-details.component.html',
  styleUrl: './project-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingProjectDetailsComponent implements OnInit {
  private readonly work = inject(MarketingWorkService);
  private readonly access = inject(MarketingAccessStore);
  private readonly auth = inject(AuthService);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly id = Number(this.route.snapshot.paramMap.get('id'));
  readonly statuses = PROJECT_STATUSES;
  readonly icons = TIMELINE_ICONS;
  readonly budgetLevelOf = budgetLevelOf;

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly notFound = signal(false);
  readonly project = signal<MarketingProject | null>(null);
  readonly tasks = signal<MarketingTask[]>([]);
  readonly timeline = signal<ProjectTimelineItem[]>([]);
  readonly busy = signal(false);

  readonly editOpen = signal(false);
  readonly taskOpen = signal(false);
  readonly editingTask = signal<MarketingTask | null>(null);

  readonly canEdit = computed(() => {
    const p = this.project();
    return !!p && (this.access.can('projects.manage') || p.manager?.id === this.auth.currentUser()?.userId);
  });
  readonly canDelete = computed(() => this.access.can('projects.manage'));
  readonly remaining = computed(() => {
    const p = this.project();
    return p ? p.budget - p.spent : 0;
  });
  readonly goalsDone = computed(() => this.project()?.goals.filter((g) => g.isAchieved).length ?? 0);

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    if (!this.id) {
      this.notFound.set(true);
      this.loading.set(false);
      return;
    }
    this.reload$
      .pipe(
        debounceTime(100),
        switchMap(() =>
          forkJoin({
            project: this.work.gateway.project(this.id),
            tasks: this.work.gateway.tasks({ projectId: this.id, pageSize: 100, sort: 'DueAsc' }),
            timeline: this.work.gateway.projectTimeline(this.id, 100),
          }).pipe(
            catchError((err) => {
              this.loading.set(false);
              if ((err as { status?: number })?.status === 404) this.notFound.set(true);
              else this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ project, tasks, timeline }) => {
        this.error.set(null);
        this.project.set(project);
        this.tasks.set(tasks.data);
        this.timeline.set(timeline);
        this.loading.set(false);
      });

    this.events
      .on('projects', 'tasks', 'expenses')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => {
        if (e.area === 'projects' && e.changeType === 'Deleted' && Number(e.id) === this.id) {
          void this.router.navigate(['/marketing/projects']);
          return;
        }
        this.reload$.next();
      });
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setStatus(status: MarketingProjectStatus): void {
    const p = this.project();
    if (!p || p.status === status) return;
    this.busy.set(true);
    this.work.gateway
      .setProjectStatus(p.id, status)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.busy.set(false);
          this.project.set(saved);
          this.reload$.next();
        },
        error: (err) => {
          this.busy.set(false);
          this.feedback.error(err);
        },
      });
  }

  toggleGoal(goal: ProjectGoal): void {
    const p = this.project();
    if (!p || !this.canEdit() || this.busy()) return;
    const goals = p.goals.map((g) => (g.id === goal.id ? { ...g, isAchieved: !g.isAchieved } : g));
    this.project.set({ ...p, goals });
    this.busy.set(true);
    this.work.gateway
      .updateProject(p.id, this.toInput({ ...p, goals }))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.reload$.next();
        },
        error: (err) => {
          this.busy.set(false);
          this.project.set(p);
          this.feedback.error(err);
        },
      });
  }

  async remove(): Promise<void> {
    const p = this.project();
    if (!p || !(await this.feedback.confirmDelete(p.name))) return;
    this.work.gateway
      .deleteProject(p.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          void this.router.navigate(['/marketing/projects']);
        },
        error: (err) => this.feedback.error(err),
      });
  }

  addTask(): void {
    this.editingTask.set(null);
    this.taskOpen.set(true);
  }

  openTask(task: MarketingTask): void {
    this.editingTask.set(task);
    this.taskOpen.set(true);
  }

  onTaskSaved(): void {
    this.taskOpen.set(false);
    this.reload$.next();
  }

  onProjectSaved(saved: MarketingProject): void {
    this.editOpen.set(false);
    this.project.set(saved);
    this.reload$.next();
  }

  private toInput(p: MarketingProject): ProjectInput {
    return {
      name: p.name,
      description: p.description,
      status: p.status,
      goals: p.goals,
      budget: p.budget,
      startDate: p.startDate,
      endDate: p.endDate,
      managerId: p.manager?.id ?? '',
      members: p.members.map((m) => ({ userId: m.user.id, role: m.role })),
    };
  }
}
