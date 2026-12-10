import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../../core/services/auth.service';
import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingWorkService } from '../../data/work.gateway';
import { MarketingProject, MarketingProjectStatus, PROJECT_STATUSES, ProjectInput } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';
import { MktUserPickerComponent } from '../user-picker/user-picker.component';

/** Create / edit a marketing project (§19) — goals and members are inline rows. */
@Component({
  selector: 'app-mkt-project-form-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe, MktUserPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [open]="open()" size="lg" icon="fa-solid fa-diagram-project"
               [title]="(project() ? 'marketing.projects.form.editTitle' : 'marketing.projects.form.newTitle') | translate"
               (closed)="closed.emit()">
      <form class="mkt-form" [formGroup]="form" (ngSubmit)="submit()" id="mkt-project-form" novalidate>
        <div class="span-2">
          <label class="form-label" for="pf-name">{{ 'marketing.common.name' | translate }} *</label>
          <input id="pf-name" class="form-control" formControlName="name" maxlength="200" />
          @if (err('name'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div class="span-2">
          <label class="form-label" for="pf-desc">{{ 'marketing.common.description' | translate }}</label>
          <textarea id="pf-desc" class="form-control" rows="2" formControlName="description"></textarea>
        </div>
        <div>
          <label class="form-label" for="pf-status">{{ 'marketing.common.status' | translate }}</label>
          <select id="pf-status" class="form-select" formControlName="status">
            @for (s of statuses; track s) { <option [value]="s">{{ 'marketing.enums.MarketingProjectStatus.' + s | translate }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="pf-budget">{{ 'marketing.common.budget' | translate }}</label>
          <input id="pf-budget" type="number" min="0" step="100" class="form-control" formControlName="budget" />
          @if (err('budget'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="pf-start">{{ 'marketing.projects.form.startDate' | translate }} *</label>
          <input id="pf-start" type="date" class="form-control" formControlName="startDate" />
          @if (err('startDate'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="pf-end">{{ 'marketing.projects.form.endDate' | translate }} *</label>
          <input id="pf-end" type="date" class="form-control" formControlName="endDate" [min]="form.controls.startDate.value" />
          @if (err('endDate'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div class="span-2">
          <label class="form-label" for="pf-manager">{{ 'marketing.projects.manager' | translate }} *</label>
          <app-mkt-user-picker inputId="pf-manager" formControlName="managerId" [allowEmpty]="false" />
          @if (err('managerId'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>

        <fieldset class="span-2 pf-rows" formArrayName="goals">
          <legend class="form-label">{{ 'marketing.projects.goals' | translate }}</legend>
          @for (g of goals.controls; track g; let i = $index) {
            <div class="pf-row" [formGroupName]="i">
              <input type="checkbox" class="form-check-input" formControlName="isAchieved" [attr.aria-label]="'marketing.projects.goalAchieved' | translate" />
              <input class="form-control form-control-sm" formControlName="title" [placeholder]="'marketing.projects.form.goalPlaceholder' | translate" />
              <button type="button" class="btn btn-sm btn-light" (click)="goals.removeAt(i)" [attr.aria-label]="'marketing.common.remove' | translate">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            </div>
          }
          @if (err('goals'); as e) { <div class="mkt-field-error">{{ e }}</div> }
          <button type="button" class="btn btn-sm btn-link px-0" (click)="addGoal()"><i class="fa-solid fa-plus" aria-hidden="true"></i> {{ 'marketing.projects.form.addGoal' | translate }}</button>
        </fieldset>

        <fieldset class="span-2 pf-rows" formArrayName="members">
          <legend class="form-label">{{ 'marketing.projects.members' | translate }}</legend>
          @for (m of members.controls; track m; let i = $index) {
            <div class="pf-row pf-row--member" [formGroupName]="i">
              <app-mkt-user-picker formControlName="userId" [small]="true" [allowEmpty]="false" />
              <input class="form-control form-control-sm" formControlName="role" [placeholder]="'marketing.projects.form.rolePlaceholder' | translate" />
              <button type="button" class="btn btn-sm btn-light" (click)="members.removeAt(i)" [attr.aria-label]="'marketing.common.remove' | translate">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            </div>
          }
          <button type="button" class="btn btn-sm btn-link px-0" (click)="addMember()"><i class="fa-solid fa-plus" aria-hidden="true"></i> {{ 'marketing.projects.form.addMember' | translate }}</button>
        </fieldset>
      </form>

      <ng-container modal-footer>
        <div class="btn-row">
          <button type="button" class="btn btn-light" (click)="closed.emit()">{{ 'marketing.common.cancel' | translate }}</button>
          <button type="submit" form="mkt-project-form" class="btn btn-primary" [disabled]="saving()">
            @if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> }
            {{ (saving() ? 'marketing.common.saving' : 'marketing.common.save') | translate }}
          </button>
        </div>
      </ng-container>
    </app-modal>
  `,
  styles: `
    .pf-rows { display: flex; flex-direction: column; gap: 0.4rem; border: 0; padding: 0; margin: 0; min-width: 0; }
    .pf-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.5rem; }
    .pf-row--member { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) auto; }
  `,
})
export class MktProjectFormDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly work = inject(MarketingWorkService);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  readonly project = input<MarketingProject | null>(null);
  readonly saved = output<MarketingProject>();
  readonly closed = output<void>();

  readonly statuses = PROJECT_STATUSES;
  readonly saving = signal(false);
  private readonly serverErrors = signal<Record<string, string[]>>({});

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    description: [''],
    status: ['Planning' as MarketingProjectStatus],
    budget: [0, [Validators.min(0)]],
    startDate: ['', Validators.required],
    endDate: ['', Validators.required],
    managerId: ['', Validators.required],
    goals: this.fb.array<ReturnType<MktProjectFormDialogComponent['goalGroup']>>([]),
    members: this.fb.array<ReturnType<MktProjectFormDialogComponent['memberGroup']>>([]),
  });

  get goals(): FormArray<ReturnType<MktProjectFormDialogComponent['goalGroup']>> {
    return this.form.controls.goals;
  }

  get members(): FormArray<ReturnType<MktProjectFormDialogComponent['memberGroup']>> {
    return this.form.controls.members;
  }

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const project = this.project();
      untracked(() => this.reset(project));
    });
  }

  addGoal(): void {
    this.goals.push(this.goalGroup(null, '', false));
  }

  addMember(): void {
    this.members.push(this.memberGroup('', ''));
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
    const input: ProjectInput = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      status: v.status,
      budget: Number(v.budget) || 0,
      startDate: v.startDate,
      endDate: v.endDate,
      managerId: v.managerId,
      goals: v.goals.filter((g) => g.title.trim()).map((g) => ({ id: g.id, title: g.title.trim(), isAchieved: g.isAchieved })),
      // one row per person — the last role typed wins
      members: [...new Map(v.members.filter((m) => m.userId).map((m) => [m.userId, { userId: m.userId, role: m.role.trim() }])).values()],
    };
    const project = this.project();
    this.saving.set(true);
    this.serverErrors.set({});
    (project ? this.work.gateway.updateProject(project.id, input) : this.work.gateway.createProject(input))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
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

  private goalGroup(id: number | null, title: string, isAchieved: boolean) {
    return this.fb.nonNullable.group({ id: [id as number | null], title: [title], isAchieved: [isAchieved] });
  }

  private memberGroup(userId: string, role: string) {
    return this.fb.nonNullable.group({ userId: [userId], role: [role] });
  }

  private reset(p: MarketingProject | null): void {
    this.serverErrors.set({});
    const today = cairoToday();
    this.form.reset({
      name: p?.name ?? '',
      description: p?.description ?? '',
      status: p?.status ?? 'Planning',
      budget: p?.budget ?? 0,
      startDate: p?.startDate ?? today,
      endDate: p?.endDate ?? '',
      managerId: p?.manager?.id ?? this.auth.currentUser()?.userId ?? '',
    });
    this.goals.clear();
    (p?.goals ?? []).forEach((g) => this.goals.push(this.goalGroup(g.id, g.title, g.isAchieved)));
    this.members.clear();
    (p?.members ?? []).forEach((m) => this.members.push(this.memberGroup(m.user.id, m.role)));
  }
}
