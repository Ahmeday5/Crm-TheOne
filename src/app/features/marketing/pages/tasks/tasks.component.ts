import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, forkJoin, switchMap } from 'rxjs';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MktTaskFormDialogComponent } from '../../components/task-form-dialog/task-form-dialog.component';
import { MktTaskDetailDialogComponent } from '../../components/task-detail-dialog/task-detail-dialog.component';
import { MktUserPickerComponent } from '../../components/user-picker/user-picker.component';
import { MarketingWorkService } from '../../data/work.gateway';
import {
  MarketingProject,
  MarketingTask,
  MarketingTaskStatus,
  MarketingTaskType,
  PRIORITIES,
  Priority,
  TASK_STATUSES,
  TASK_TYPES,
  TaskSort,
  TasksBoard,
  TasksQuery,
  TasksSummary,
} from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';

type View = 'board' | 'list';

const EMPTY_SUMMARY: TasksSummary = { open: 0, inProgress: 0, overdue: 0, completedThisMonth: 0, dueToday: 0 };

/** `/marketing/tasks` — §18: board (drag between columns) + list, filters, summary. */
@Component({
  selector: 'app-mkt-tasks',
  standalone: true,
  imports: [
    FormsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    PaginationComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    UserAvatarComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktTaskFormDialogComponent,
    MktTaskDetailDialogComponent,
    MktUserPickerComponent,
  ],
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingTasksComponent implements OnInit {
  private readonly work = inject(MarketingWorkService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly statuses = TASK_STATUSES;
  readonly types = TASK_TYPES;
  readonly priorities = PRIORITIES;
  readonly sorts: TaskSort[] = ['DueAsc', 'Newest', 'PriorityDesc', 'UpdatedDesc'];

  readonly canViewAll = computed(() => this.access.can('tasks.viewAll'));

  // filters
  readonly view = signal<View>('board');
  readonly search = signal('');
  readonly type = signal<MarketingTaskType | ''>('');
  readonly priority = signal<Priority | ''>('');
  readonly assigneeId = signal<string | null>(null);
  readonly projectId = signal<number | null>(null);
  readonly overdueOnly = signal(false);
  readonly sort = signal<TaskSort>('DueAsc');
  readonly listStatus = signal<MarketingTaskStatus | ''>('');
  readonly pageIndex = signal(1);
  readonly pageSize = signal(20);

  // data
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly summary = signal<TasksSummary>(EMPTY_SUMMARY);
  readonly board = signal<TasksBoard>({ columns: [] });
  readonly rows = signal<MarketingTask[]>([]);
  readonly count = signal(0);
  readonly projects = signal<MarketingProject[]>([]);
  readonly busyId = signal<number | null>(null);

  // dialog
  readonly formOpen = signal(false);
  readonly editing = signal<MarketingTask | null>(null);
  readonly detailId = signal<number | null>(null);

  // drag & drop
  readonly dragId = signal<number | null>(null);
  readonly dropTarget = signal<MarketingTaskStatus | null>(null);

  readonly hasFilters = computed(
    () => !!(this.search() || this.type() || this.priority() || this.assigneeId() || this.projectId() || this.overdueOnly() || this.listStatus()),
  );

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('view') === 'list') this.view.set('list');
    if (qp.get('overdue') === 'true') this.overdueOnly.set(true);
    const pid = Number(qp.get('projectId'));
    if (pid) this.projectId.set(pid);

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() => {
          const base = this.baseQuery();
          return forkJoin({
            summary: this.work.gateway.tasksSummary(base),
            data:
              this.view() === 'board'
                ? this.work.gateway.board(base)
                : this.work.gateway.tasks({
                    ...base,
                    status: this.listStatus() ? [this.listStatus() as MarketingTaskStatus] : null,
                    pageIndex: this.pageIndex(),
                    pageSize: this.pageSize(),
                  }),
          }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ summary, data }) => {
        this.error.set(null);
        this.summary.set(summary);
        if ('columns' in data) this.board.set(data);
        else {
          this.rows.set(data.data);
          this.count.set(data.count);
        }
        this.loading.set(false);
      });

    this.events.on('tasks', 'projects').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.work.gateway.projects({ pageSize: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: (p) => this.projects.set(p.data), error: () => {} });
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  /** Filters changed → back to page 1. */
  refilter(): void {
    this.pageIndex.set(1);
    this.syncUrl();
    this.reload();
  }

  setView(view: View): void {
    if (this.view() === view) return;
    this.view.set(view);
    this.refilter();
  }

  toggleOverdue(): void {
    this.overdueOnly.update((v) => !v);
    this.refilter();
  }

  clearFilters(): void {
    this.search.set('');
    this.type.set('');
    this.priority.set('');
    this.assigneeId.set(null);
    this.projectId.set(null);
    this.overdueOnly.set(false);
    this.listStatus.set('');
    this.refilter();
  }

  onPage(index: number): void {
    this.pageIndex.set(index);
    this.reload();
  }

  onPageSize(size: number): void {
    this.pageSize.set(size);
    this.refilter();
  }

  openCreate(): void {
    this.editing.set(null);
    this.formOpen.set(true);
  }

  /** Open the detail + reply thread (§B.3). Editing is reached from inside it. */
  openTask(task: MarketingTask): void {
    this.detailId.set(task.id);
  }

  closeDetail(): void {
    this.detailId.set(null);
  }

  /** Edit requested from the detail dialog. */
  editTask(task: MarketingTask): void {
    this.detailId.set(null);
    this.editing.set(task);
    this.formOpen.set(true);
  }

  onSaved(): void {
    this.formOpen.set(false);
    this.reload();
  }

  changeStatus(task: MarketingTask, status: MarketingTaskStatus): void {
    if (task.status === status || !task.permissions.canChangeStatus) return;
    this.busyId.set(task.id);
    this.patchLocal(task.id, status);
    this.work.gateway
      .setTaskStatus(task.id, status)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.reload$.next();
        },
        error: (err) => {
          this.busyId.set(null);
          this.feedback.error(err);
          this.reload$.next();
        },
      });
  }

  async remove(task: MarketingTask): Promise<void> {
    if (!(await this.feedback.confirmDelete(task.title))) return;
    this.work.gateway
      .deleteTask(task.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          this.reload$.next();
        },
        error: (err) => this.feedback.error(err),
      });
  }

  // ── drag & drop (desktop; the per-tile status menu covers touch) ──

  onDragStart(event: DragEvent, task: MarketingTask): void {
    if (!task.permissions.canChangeStatus) {
      event.preventDefault();
      return;
    }
    this.dragId.set(task.id);
    event.dataTransfer?.setData('text/plain', String(task.id));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(event: DragEvent, status: MarketingTaskStatus): void {
    if (this.dragId() === null) return;
    event.preventDefault();
    this.dropTarget.set(status);
  }

  onDrop(event: DragEvent, status: MarketingTaskStatus): void {
    event.preventDefault();
    const id = this.dragId();
    this.dragId.set(null);
    this.dropTarget.set(null);
    const task = this.board().columns.flatMap((c) => c.items).find((t) => t.id === id);
    if (task) this.changeStatus(task, status);
  }

  onDragEnd(): void {
    this.dragId.set(null);
    this.dropTarget.set(null);
  }

  statusIcon(status: MarketingTaskStatus): string {
    return {
      New: 'fa-regular fa-circle',
      InProgress: 'fa-solid fa-spinner',
      InReview: 'fa-regular fa-eye',
      Completed: 'fa-solid fa-circle-check',
      Cancelled: 'fa-solid fa-ban',
    }[status];
  }

  // ── internals ──

  private baseQuery(): Omit<TasksQuery, 'status' | 'pageIndex' | 'pageSize'> {
    return {
      search: this.search().trim() || null,
      type: this.type() || null,
      priority: this.priority() || null,
      assigneeId: this.assigneeId(),
      projectId: this.projectId(),
      overdue: this.overdueOnly() ? true : null,
      sort: this.sort(),
    };
  }

  /** Optimistic move on the board so the drop feels instant. */
  private patchLocal(id: number, status: MarketingTaskStatus): void {
    const cols = this.board().columns;
    const task = cols.flatMap((c) => c.items).find((t) => t.id === id);
    if (!task) return;
    this.board.set({
      columns: cols.map((c) => {
        const items = c.items.filter((t) => t.id !== id);
        if (c.status === status) items.unshift({ ...task, status });
        return { ...c, items, count: c.status === status ? c.count + 1 : c.status === task.status ? c.count - 1 : c.count };
      }),
    });
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: {
        view: this.view() === 'list' ? 'list' : null,
        overdue: this.overdueOnly() ? 'true' : null,
        projectId: this.projectId() ?? null,
      },
    });
  }
}
