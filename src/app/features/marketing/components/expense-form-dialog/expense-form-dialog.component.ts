import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, forkJoin, of } from 'rxjs';
import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { CampaignDropdownItem } from '../../../../shared/models';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CampaignsService } from '../../../marketing-campaigns/services/campaigns.service';
import { MarketingBudgetService } from '../../data/budget.gateway';
import { MarketingWorkService } from '../../data/work.gateway';
import { Attachment, EXPENSE_CATEGORIES, Expense, ExpenseCategory, ExpenseInput } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';
import { MktAttachmentsComponent } from '../attachments/attachments.component';

/** Create / edit a marketing expense (§21.3). New expenses start `Pending`. */
@Component({
  selector: 'app-mkt-expense-form-dialog',
  standalone: true,
  imports: [FormsModule, ModalComponent, TranslatePipe, MktAttachmentsComponent],
  template: `
    <app-modal [open]="open()" size="md" icon="fa-solid fa-receipt" [title]="(expense() ? 'marketing.budget.expense.editTitle' : 'marketing.budget.expense.newTitle') | translate" (closed)="closed.emit()">
      <form class="mkt-form" (ngSubmit)="save()">
        <div class="span-2">
          <label class="form-label" for="ex-title">{{ 'marketing.common.title' | translate }} <span class="text-danger">*</span></label>
          <input id="ex-title" class="form-control" name="title" maxlength="200" [class.is-invalid]="err('title')" [ngModel]="title()" (ngModelChange)="title.set($event)" />
          @if (err('title'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="ex-amount">{{ 'marketing.budget.amount' | translate }} <span class="text-danger">*</span></label>
          <input id="ex-amount" class="form-control" name="amount" type="number" min="0" step="0.01" [class.is-invalid]="err('amount')" [ngModel]="amount()" (ngModelChange)="amount.set($event)" />
          @if (err('amount'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="ex-date">{{ 'marketing.budget.date' | translate }} <span class="text-danger">*</span></label>
          <input id="ex-date" class="form-control" name="date" type="date" [max]="today" [class.is-invalid]="err('date')" [ngModel]="date()" (ngModelChange)="date.set($event)" />
          @if (err('date'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="ex-cat">{{ 'marketing.common.category' | translate }}</label>
          <select id="ex-cat" class="form-select" name="category" [ngModel]="category()" (ngModelChange)="category.set($event)">
            @for (c of categories; track c) { <option [value]="c">{{ 'marketing.enums.ExpenseCategory.' + c | translate }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="ex-vendor">{{ 'marketing.budget.vendor' | translate }}</label>
          <input id="ex-vendor" class="form-control" name="vendor" maxlength="120" [ngModel]="vendor()" (ngModelChange)="vendor.set($event)" />
        </div>
        <div>
          <label class="form-label" for="ex-campaign">{{ 'marketing.budget.campaign' | translate }}</label>
          <select id="ex-campaign" class="form-select" name="campaignId" [class.is-invalid]="err('campaignId')" [ngModel]="campaignId()" (ngModelChange)="campaignId.set($event)">
            <option [ngValue]="null">{{ 'marketing.common.none' | translate }}</option>
            @for (c of campaigns(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
          </select>
          @if (category() === 'Ads' && campaignId()) { <small class="mkt-muted">{{ 'marketing.budget.expense.adsHint' | translate }}</small> }
          @if (err('campaignId'); as e) { <div class="mkt-field-error">{{ e }}</div> }
        </div>
        <div>
          <label class="form-label" for="ex-project">{{ 'marketing.common.project' | translate }}</label>
          <select id="ex-project" class="form-select" name="projectId" [ngModel]="projectId()" (ngModelChange)="projectId.set($event)">
            <option [ngValue]="null">{{ 'marketing.common.none' | translate }}</option>
            @for (p of projects(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
          </select>
        </div>
        <div class="span-2">
          <label class="form-label" for="ex-notes">{{ 'marketing.common.notes' | translate }}</label>
          <textarea id="ex-notes" class="form-control" name="notes" rows="2" maxlength="1000" [ngModel]="notes()" (ngModelChange)="notes.set($event)"></textarea>
        </div>
        <div class="span-2">
          <span class="form-label d-block">{{ 'marketing.budget.receipt' | translate }}</span>
          <app-mkt-attachments [items]="receipt()" (itemsChange)="receipt.set($event)" purpose="Expense" [max]="1" accept="image/*,.pdf" [compact]="true" />
        </div>
      </form>
      <ng-container modal-footer>
        <div class="btn-row">
          <button type="button" class="btn btn-light" (click)="closed.emit()">{{ 'marketing.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="save()">{{ (saving() ? 'marketing.common.saving' : 'marketing.common.save') | translate }}</button>
        </div>
      </ng-container>
    </app-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MktExpenseFormDialogComponent {
  private readonly budget = inject(MarketingBudgetService);
  private readonly work = inject(MarketingWorkService);
  private readonly campaignsApi = inject(CampaignsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  readonly expense = input<Expense | null>(null);
  /** Preselects a campaign for a new expense (campaign details page). */
  readonly campaign = input<number | null>(null);
  readonly saved = output<Expense>();
  readonly closed = output<void>();

  readonly categories = EXPENSE_CATEGORIES;
  readonly today = cairoToday();

  readonly title = signal('');
  readonly amount = signal<number | null>(null);
  readonly date = signal(cairoToday());
  readonly category = signal<ExpenseCategory>('Ads');
  readonly vendor = signal('');
  readonly campaignId = signal<number | null>(null);
  readonly projectId = signal<number | null>(null);
  readonly notes = signal('');
  readonly receipt = signal<Attachment[]>([]);
  readonly saving = signal(false);
  readonly errors = signal<Record<string, string[]>>({});

  readonly campaigns = signal<CampaignDropdownItem[]>([]);
  readonly projects = signal<{ id: number; name: string }[]>([]);
  private optionsLoaded = false;

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const e = this.expense();
      const campaign = this.campaign();
      untracked(() => {
        this.reset(e, campaign);
        this.loadOptions();
      });
    });
  }

  err(key: string): string | null {
    return this.errors()[key]?.[0] ?? null;
  }

  save(): void {
    const required = this.feedback.t('marketing.common.required');
    const errors: Record<string, string[]> = {};
    if (!this.title().trim()) errors['title'] = [required];
    if (!(Number(this.amount()) > 0)) errors['amount'] = [this.feedback.t('marketing.budget.amountPositive')];
    if (!this.date()) errors['date'] = [required];
    else if (this.date() > cairoToday()) errors['date'] = [this.feedback.t('marketing.social.noFuture')];
    if (Object.keys(errors).length) {
      this.errors.set(errors);
      return;
    }
    const input: ExpenseInput = {
      title: this.title().trim(),
      amount: Number(this.amount()),
      category: this.category(),
      date: this.date(),
      campaignId: this.campaignId(),
      projectId: this.projectId(),
      vendor: this.vendor().trim() || null,
      notes: this.notes().trim() || null,
      receiptAttachmentId: this.receipt()[0]?.id ?? null,
    };
    const e = this.expense();
    this.saving.set(true);
    (e ? this.budget.gateway.updateExpense(e.id, input) : this.budget.gateway.createExpense(input)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.feedback.success(e ? 'marketing.common.saved' : 'marketing.budget.expense.created');
        this.saved.emit(saved);
      },
      error: (err) => {
        this.saving.set(false);
        this.errors.set(fieldErrorsOf(err));
        this.feedback.error(err);
      },
    });
  }

  private reset(e: Expense | null, campaign: number | null): void {
    this.title.set(e?.title ?? '');
    this.amount.set(e?.amount ?? null);
    this.date.set(e?.date ?? cairoToday());
    this.category.set(e?.category ?? 'Ads');
    this.vendor.set(e?.vendor ?? '');
    this.campaignId.set(e ? e.campaignId : campaign);
    this.projectId.set(e?.projectId ?? null);
    this.notes.set(e?.notes ?? '');
    this.receipt.set(e?.receipt ? [e.receipt] : []);
    this.errors.set({});
  }

  private loadOptions(): void {
    if (this.optionsLoaded) return;
    this.optionsLoaded = true;
    forkJoin({
      campaigns: this.campaignsApi.dropdown().pipe(catchError(() => of([] as CampaignDropdownItem[]))),
      projects: this.work.gateway.projects({ pageIndex: 1, pageSize: 100 }).pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ campaigns, projects }) => {
        this.campaigns.set(campaigns);
        this.projects.set((projects?.data ?? []).map((p) => ({ id: p.id, name: p.name })));
      });
  }
}
