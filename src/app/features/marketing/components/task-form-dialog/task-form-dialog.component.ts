import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../../core/services/auth.service';
import { cairoDayOf } from '../../../../core/utils/cairo-time.util';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingWorkService } from '../../data/work.gateway';
import { Attachment, MarketingProject, MarketingTask, PRIORITIES, Priority, TASK_TYPES, TaskInput, MarketingTaskType } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';
import { MktAttachmentsComponent } from '../attachments/attachments.component';
import { MktUserPickerComponent } from '../user-picker/user-picker.component';

/**
 * Create / edit a marketing task (§18). Without `tasks.manage` the assignee is
 * locked to the caller, exactly like the server rule.
 */
@Component({
  selector: 'app-mkt-task-form-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe, MktUserPickerComponent, MktAttachmentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [open]="open()" size="lg" icon="fa-solid fa-list-check"
               [title]="(task() ? 'marketing.tasks.form.editTitle' : 'marketing.tasks.form.newTitle') | translate"
               (closed)="closed.emit()">
      <form class="mkt-form" [formGroup]="form" (ngSubmit)="submit()" id="mkt-task-form" novalidate>
        <div class="span-2">
          <label class="form-label" for="tf-title">{{ 'marketing.common.title' | translate }} *</label>
          <input id="tf-title" class="form-control" formControlName="title" maxlength="200" />
          @if (err('title'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div class="span-2">
          <label class="form-label" for="tf-desc">{{ 'marketing.common.description' | translate }}</label>
          <textarea id="tf-desc" class="form-control" rows="3" formControlName="description"></textarea>
        </div>
        <div>
          <label class="form-label" for="tf-type">{{ 'marketing.common.type' | translate }}</label>
          <select id="tf-type" class="form-select" formControlName="type">
            @for (t of types; track t) { <option [value]="t">{{ 'marketing.enums.MarketingTaskType.' + t | translate }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="tf-priority">{{ 'marketing.common.priority' | translate }}</label>
          <select id="tf-priority" class="form-select" formControlName="priority">
            @for (p of priorities; track p) { <option [value]="p">{{ 'marketing.enums.Priority.' + p | translate }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="tf-assignee">{{ 'marketing.common.assignee' | translate }}</label>
          <app-mkt-user-picker inputId="tf-assignee" formControlName="assigneeId" [allowEmpty]="canManage()" />
          @if (!canManage()) { <small class="mkt-muted">{{ 'marketing.tasks.form.selfOnly' | translate }}</small> }
          @if (err('assigneeId'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="tf-due">{{ 'marketing.common.dueDate' | translate }}</label>
          <input id="tf-due" type="date" class="form-control" formControlName="dueDate" />
        </div>
        <div class="span-2">
          <label class="form-label" for="tf-project">{{ 'marketing.common.project' | translate }}</label>
          <select id="tf-project" class="form-select" formControlName="projectId">
            <option [ngValue]="null">{{ 'marketing.common.none' | translate }}</option>
            @for (p of projects(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
          </select>
          @if (err('projectId'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div class="span-2">
          <span class="form-label d-block">{{ 'marketing.common.attachments' | translate }}</span>
          <app-mkt-attachments purpose="Task" [items]="attachments()" (itemsChange)="attachments.set($event)" [compact]="true" />
        </div>
      </form>

      <ng-container modal-footer>
        <div class="btn-row">
          <button type="button" class="btn btn-light" (click)="closed.emit()">{{ 'marketing.common.cancel' | translate }}</button>
          <button type="submit" form="mkt-task-form" class="btn btn-primary" [disabled]="saving()">
            @if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> }
            {{ (saving() ? 'marketing.common.saving' : 'marketing.common.save') | translate }}
          </button>
        </div>
      </ng-container>
    </app-modal>
  `,
})
export class MktTaskFormDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly work = inject(MarketingWorkService);
  private readonly access = inject(MarketingAccessStore);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  /** Task to edit; `null` = create. */
  readonly task = input<MarketingTask | null>(null);
  /** Pre-filled project for "add task" inside a project. */
  readonly projectId = input<number | null>(null);

  readonly saved = output<MarketingTask>();
  readonly closed = output<void>();

  readonly types = TASK_TYPES;
  readonly priorities = PRIORITIES;
  readonly canManage = computed(() => this.access.can('tasks.manage'));
  readonly projects = signal<MarketingProject[]>([]);
  readonly attachments = signal<Attachment[]>([]);
  readonly saving = signal(false);
  private readonly serverErrors = signal<Record<string, string[]>>({});

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    description: [''],
    type: ['GraphicDesign' as MarketingTaskType],
    priority: ['Medium' as Priority],
    assigneeId: [null as string | null],
    dueDate: [''],
    projectId: [null as number | null],
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const task = this.task();
      const projectId = this.projectId();
      untracked(() => this.reset(task, projectId));
    });
  }

  err(field: string): string | null {
    const server = this.serverErrors()[field]?.[0];
    if (server) return server;
    const c = this.form.get(field);
    if (c?.invalid && c.touched) return this.feedback.t('marketing.common.required');
    return null;
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const task = this.task();
    const input: TaskInput = {
      title: v.title.trim(),
      description: v.description.trim() || null,
      type: v.type,
      priority: v.priority,
      assigneeId: v.assigneeId || null,
      dueDate: v.dueDate || null,
      projectId: v.projectId,
      campaignId: task?.campaignId ?? null,
      contentId: task?.contentId ?? null,
      attachmentIds: this.attachments().map((a) => a.id),
    };
    this.saving.set(true);
    this.serverErrors.set({});
    const call = task ? this.work.gateway.updateTask(task.id, input) : this.work.gateway.createTask(input);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.feedback.success('marketing.common.saved');
        this.saved.emit(saved);
      },
      error: (err) => {
        this.saving.set(false);
        this.serverErrors.set(fieldErrorsOf(err));
        this.feedback.error(err);
      },
    });
  }

  private reset(task: MarketingTask | null, projectId: number | null): void {
    this.serverErrors.set({});
    const me = this.auth.currentUser()?.userId ?? null;
    this.form.reset({
      title: task?.title ?? '',
      description: task?.description ?? '',
      type: task?.type ?? 'GraphicDesign',
      priority: task?.priority ?? 'Medium',
      assigneeId: task ? task.assignee?.id ?? null : this.canManage() ? null : me,
      dueDate: task?.dueDate ? cairoDayOf(task.dueDate) : '',
      projectId: task?.projectId ?? projectId,
    });
    if (this.canManage()) this.form.controls.assigneeId.enable();
    else this.form.controls.assigneeId.disable();
    this.attachments.set(task?.attachments ?? []);
    if (!this.projects().length) {
      this.work.gateway
        .projects({ pageSize: 100 })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (p) => this.projects.set(p.data.filter((x) => x.status !== 'Cancelled')), error: () => this.projects.set([]) });
    }
  }
}
