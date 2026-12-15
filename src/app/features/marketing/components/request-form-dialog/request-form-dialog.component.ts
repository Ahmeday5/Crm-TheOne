import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingRequestsService } from '../../data/requests.gateway';
import { Attachment, MarketingRequest, MarketingRequestType, PRIORITIES, Priority, REQUEST_TYPES, RequestInput } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';
import { MktAttachmentsComponent } from '../attachments/attachments.component';
import { MktUserPickerComponent } from '../user-picker/user-picker.component';

/** Send / edit a request to marketing (§11) — open to every role with `requests.create`. */
@Component({
  selector: 'app-mkt-request-form-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe, MktAttachmentsComponent, MktUserPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [open]="open()" size="lg" icon="fa-solid fa-paper-plane"
               [title]="(request() ? 'marketing.requests.form.editTitle' : 'marketing.requests.form.newTitle') | translate"
               (closed)="closed.emit()">
      <form class="mkt-form" [formGroup]="form" (ngSubmit)="submit()" id="mkt-request-form" novalidate>
        <div class="span-2">
          <label class="form-label" for="rf-title">{{ 'marketing.common.title' | translate }} *</label>
          <input id="rf-title" class="form-control" formControlName="title" maxlength="200" [placeholder]="'marketing.requests.form.titlePlaceholder' | translate" />
          @if (err('title'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="rf-type">{{ 'marketing.common.type' | translate }}</label>
          <select id="rf-type" class="form-select" formControlName="type">
            @for (t of types; track t) { <option [value]="t">{{ 'marketing.enums.MarketingRequestType.' + t | translate }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="rf-priority">{{ 'marketing.common.priority' | translate }}</label>
          <select id="rf-priority" class="form-select" formControlName="priority">
            @for (p of priorities; track p) { <option [value]="p">{{ 'marketing.enums.Priority.' + p | translate }}</option> }
          </select>
        </div>
        <div class="span-2">
          <label class="form-label" for="rf-desc">{{ 'marketing.requests.form.description' | translate }} *</label>
          <textarea id="rf-desc" class="form-control" rows="5" formControlName="description" [placeholder]="'marketing.requests.form.descriptionPlaceholder' | translate"></textarea>
          @if (err('description'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="rf-due">{{ 'marketing.requests.form.dueDate' | translate }}</label>
          <input id="rf-due" type="date" class="form-control" formControlName="dueDate" [min]="today" />
          @if (err('dueDate'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        @if (!request()) {
          <div>
            <label class="form-label" for="rf-assignee">{{ 'marketing.requests.form.assignee' | translate }}</label>
            <app-mkt-user-picker inputId="rf-assignee" formControlName="assigneeId"
                                 [placeholder]="'marketing.requests.form.assigneeHint'" />
            <small class="mkt-muted d-block mt-1">{{ 'marketing.requests.form.assigneeNote' | translate }}</small>
          </div>
        }
        <div class="span-2">
          <span class="form-label d-block">{{ 'marketing.requests.form.attachments' | translate }}</span>
          <app-mkt-attachments purpose="Request" [items]="attachments()" (itemsChange)="attachments.set($event)" [compact]="true" />
        </div>
      </form>
      <ng-container modal-footer>
        <div class="btn-row">
          <button type="button" class="btn btn-light" (click)="closed.emit()">{{ 'marketing.common.cancel' | translate }}</button>
          <button type="submit" form="mkt-request-form" class="btn btn-primary" [disabled]="saving()">
            @if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> }
            {{ (request() ? 'marketing.common.save' : 'marketing.requests.form.send') | translate }}
          </button>
        </div>
      </ng-container>
    </app-modal>
  `,
})
export class MktRequestFormDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly requests = inject(MarketingRequestsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  readonly request = input<MarketingRequest | null>(null);
  readonly saved = output<MarketingRequest>();
  readonly closed = output<void>();

  readonly types = REQUEST_TYPES;
  readonly priorities = PRIORITIES;
  readonly today = cairoToday();
  readonly attachments = signal<Attachment[]>([]);
  readonly saving = signal(false);
  private readonly serverErrors = signal<Record<string, string[]>>({});

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    type: ['Design' as MarketingRequestType],
    priority: ['Medium' as Priority],
    description: ['', Validators.required],
    dueDate: [''],
    assigneeId: [null as string | null],
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const r = this.request();
      untracked(() => {
        this.serverErrors.set({});
        this.form.reset({
          title: r?.title ?? '',
          type: r?.type ?? 'Design',
          priority: r?.priority ?? 'Medium',
          description: r?.description ?? '',
          dueDate: r?.dueDate ?? '',
          assigneeId: null,
        });
        this.attachments.set(r?.attachments ?? []);
      });
    });
  }

  err(field: string): string | null {
    const server = this.serverErrors()[field]?.[0];
    if (server) return server;
    const c = this.form.get(field);
    return c?.invalid && c.touched ? this.feedback.t('marketing.common.required') : null;
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const input: RequestInput = {
      title: v.title.trim(),
      type: v.type,
      priority: v.priority,
      description: v.description.trim(),
      dueDate: v.dueDate || null,
      attachmentIds: this.attachments().map((a) => a.id),
      assigneeId: this.request() ? undefined : v.assigneeId || null,
    };
    const r = this.request();
    this.saving.set(true);
    this.serverErrors.set({});
    (r ? this.requests.gateway.update(r.id, input) : this.requests.gateway.create(input))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.feedback.success(r ? 'marketing.common.saved' : 'marketing.requests.sent', { code: saved.code });
          this.saved.emit(saved);
        },
        error: (err) => {
          this.saving.set(false);
          this.serverErrors.set(fieldErrorsOf(err));
          this.feedback.error(err);
        },
      });
  }
}
