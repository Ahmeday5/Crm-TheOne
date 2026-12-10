import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, forkJoin, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktBudgetMeterComponent } from '../../components/budget-meter/budget-meter.component';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktProjectFormDialogComponent } from '../../components/project-form-dialog/project-form-dialog.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MktUserPickerComponent } from '../../components/user-picker/user-picker.component';
import { MarketingWorkService } from '../../data/work.gateway';
import { MarketingProject, MarketingProjectStatus, PROJECT_STATUSES, ProjectsSummary } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { budgetLevelOf } from '../../utils/marketing-ui.util';

/** `/marketing/projects` — §19 list as cards with progress + budget. */
@Component({
  selector: 'app-mkt-projects',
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
    CairoDatePipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktBudgetMeterComponent,
    MktUserPickerComponent,
    MktProjectFormDialogComponent,
  ],
  templateUrl: './projects.component.html',
  styleUrl: './projects.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingProjectsComponent implements OnInit {
  private readonly work = inject(MarketingWorkService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly statuses = PROJECT_STATUSES;
  readonly budgetLevelOf = budgetLevelOf;
  readonly canManage = computed(() => this.access.can('projects.manage'));

  readonly search = signal('');
  readonly status = signal<MarketingProjectStatus | ''>('');
  readonly managerId = signal<string | null>(null);
  readonly pageIndex = signal(1);
  readonly pageSize = signal(12);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly rows = signal<MarketingProject[]>([]);
  readonly count = signal(0);
  readonly summary = signal<ProjectsSummary | null>(null);
  readonly formOpen = signal(false);

  readonly hasFilters = computed(() => !!(this.search() || this.status() || this.managerId()));
  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() =>
          forkJoin({
            summary: this.work.gateway.projectsSummary(),
            page: this.work.gateway.projects({
              search: this.search().trim() || null,
              status: this.status() || null,
              managerId: this.managerId(),
              pageIndex: this.pageIndex(),
              pageSize: this.pageSize(),
            }),
          }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ summary, page }) => {
        this.error.set(null);
        this.summary.set(summary);
        this.rows.set(page.data);
        this.count.set(page.count);
        this.loading.set(false);
      });

    this.events.on('projects', 'tasks', 'expenses').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  refilter(): void {
    this.pageIndex.set(1);
    this.reload();
  }

  clearFilters(): void {
    this.search.set('');
    this.status.set('');
    this.managerId.set(null);
    this.refilter();
  }

  onPage(index: number): void {
    this.pageIndex.set(index);
    this.reload();
  }

  open(project: MarketingProject): void {
    void this.router.navigate(['/marketing/projects', project.id]);
  }

  onSaved(project: MarketingProject): void {
    this.formOpen.set(false);
    this.open(project);
  }
}
