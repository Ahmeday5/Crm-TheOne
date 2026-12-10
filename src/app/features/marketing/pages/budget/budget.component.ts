import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, forkJoin, switchMap } from 'rxjs';
import { LanguageService } from '../../../../core/services/language.service';
import { firstDayOfMonth, formatMonthLabel, localeFor } from '../../../../core/utils/cairo-time.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PercentLabelPipe } from '../../../../shared/pipes/percent-label.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktBudgetMeterComponent } from '../../components/budget-meter/budget-meter.component';
import { MktExpenseFormDialogComponent } from '../../components/expense-form-dialog/expense-form-dialog.component';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktMonthPickerComponent } from '../../components/month-picker/month-picker.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MarketingBudgetService, saveBlob } from '../../data/budget.gateway';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES, Expense, ExpenseCategory, ExpenseStatus, MonthBudget, YearBudgetRow } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';
import { currentYearMonth } from '../../utils/marketing-ui.util';

type Tab = ExpenseStatus | 'all';

const CATEGORY_ICONS: Record<ExpenseCategory, string> = {
  Ads: 'fa-solid fa-rectangle-ad',
  Design: 'fa-solid fa-palette',
  Production: 'fa-solid fa-video',
  Tools: 'fa-solid fa-toolbox',
  Events: 'fa-solid fa-calendar-check',
  Other: 'fa-solid fa-ellipsis',
};

/**
 * `/marketing/budget` — §21: the month's budget vs approved spend (total and
 * per category), the year at a glance, and the expenses ledger with approval.
 */
@Component({
  selector: 'app-mkt-budget',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    PaginationComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalComponent,
    UserAvatarComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    MoneyPipe,
    PercentLabelPipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktMonthPickerComponent,
    MktBudgetMeterComponent,
    MktExpenseFormDialogComponent,
  ],
  templateUrl: './budget.component.html',
  styleUrl: './budget.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingBudgetComponent implements OnInit {
  private readonly budget = inject(MarketingBudgetService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly categories = EXPENSE_CATEGORIES;
  readonly categoryIcons = CATEGORY_ICONS;
  readonly tabs: Tab[] = ['all', ...EXPENSE_STATUSES];

  readonly canManage = computed(() => this.access.can('budget.manage'));
  readonly canApprove = computed(() => this.access.can('budget.approve'));
  readonly canExport = computed(() => this.access.can('reports.export'));

  readonly period = signal(currentYearMonth());
  readonly tab = signal<Tab>('all');
  readonly category = signal<ExpenseCategory | ''>('');
  readonly search = signal('');
  readonly pageIndex = signal(1);
  readonly pageSize = signal(20);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly month = signal<MonthBudget | null>(null);
  readonly yearRows = signal<YearBudgetRow[]>([]);
  readonly expenses = signal<Expense[]>([]);
  readonly count = signal(0);
  readonly busyId = signal<number | null>(null);
  readonly exporting = signal(false);

  // dialogs
  readonly expenseOpen = signal(false);
  readonly editingExpense = signal<Expense | null>(null);
  readonly rejecting = signal<Expense | null>(null);
  readonly rejectReason = signal('');
  readonly rejectError = signal<string | null>(null);

  readonly budgetOpen = signal(false);
  readonly bTotal = signal<number | null>(0);
  readonly bCategories = signal<Record<ExpenseCategory, number | null>>(this.emptyCategories());
  readonly budgetErrors = signal<Record<string, string[]>>({});
  readonly saving = signal(false);

  readonly monthLabel = computed(() => {
    const { year, month } = this.period();
    return formatMonthLabel(`${year}-${String(month).padStart(2, '0')}`, localeFor(this.language.lang()));
  });

  readonly categoriesSum = computed(() => Object.values(this.bCategories()).reduce<number>((a, b) => a + (Number(b) || 0), 0));
  readonly unallocated = computed(() => (Number(this.bTotal()) || 0) - this.categoriesSum());

  readonly yearMax = computed(() => Math.max(1, ...this.yearRows().map((r) => Math.max(r.totalBudget, r.approvedSpent))));
  readonly hasFilters = computed(() => !!(this.category() || this.search()));

  private readonly reload$ = new Subject<void>();
  private loadedYear: number | null = null;

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const y = Number(qp.get('year'));
    const m = Number(qp.get('month'));
    if (y > 2000 && m >= 1 && m <= 12) this.period.set({ year: y, month: m });
    const st = qp.get('status') as ExpenseStatus | null;
    if (st && EXPENSE_STATUSES.includes(st)) this.tab.set(st);

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() => {
          const { year, month } = this.period();
          return forkJoin({
            month: this.budget.gateway.month(year, month),
            year: this.budget.gateway.year(year),
            page: this.budget.gateway.expenses({
              year,
              month,
              status: this.tab() === 'all' ? null : (this.tab() as ExpenseStatus),
              category: this.category() || null,
              search: this.search().trim() || null,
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
      .subscribe(({ month, year, page }) => {
        this.error.set(null);
        this.month.set(month);
        this.yearRows.set(year);
        this.loadedYear = month.year;
        this.expenses.set(page.data);
        this.count.set(page.count);
        this.loading.set(false);
      });

    this.events.on('expenses', 'budget').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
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

  setPeriod(p: { year: number; month: number }): void {
    this.period.set(p);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { year: p.year, month: p.month }, queryParamsHandling: 'merge', replaceUrl: true });
    this.refilter();
  }

  pickMonth(row: YearBudgetRow): void {
    this.setPeriod({ year: this.loadedYear ?? this.period().year, month: row.month });
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    this.refilter();
  }

  clearFilters(): void {
    this.category.set('');
    this.search.set('');
    this.refilter();
  }

  onPage(i: number): void {
    this.pageIndex.set(i);
    this.reload();
  }

  onPageSize(n: number): void {
    this.pageSize.set(n);
    this.refilter();
  }

  shortMonth(m: number): string {
    return new Intl.DateTimeFormat(localeFor(this.language.lang()), { month: 'short', timeZone: 'UTC' }).format(
      new Date(`${firstDayOfMonth(`${this.period().year}-${String(m).padStart(2, '0')}`)}T00:00:00Z`),
    );
  }

  barHeight(value: number): number {
    return Math.round((value / this.yearMax()) * 100);
  }

  // ── expenses ──

  openExpense(e: Expense | null): void {
    this.editingExpense.set(e);
    this.expenseOpen.set(true);
  }

  onExpenseSaved(): void {
    this.expenseOpen.set(false);
    this.reload$.next();
  }

  approve(e: Expense): void {
    this.busyId.set(e.id);
    this.budget.gateway
      .approveExpense(e.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.feedback.success('marketing.budget.expense.approved');
          this.reload$.next();
        },
        error: (err) => {
          this.busyId.set(null);
          this.feedback.error(err);
        },
      });
  }

  openReject(e: Expense): void {
    this.rejectReason.set('');
    this.rejectError.set(null);
    this.rejecting.set(e);
  }

  confirmReject(): void {
    const e = this.rejecting();
    if (!e) return;
    const reason = this.rejectReason().trim();
    if (reason.length < 3) {
      this.rejectError.set(this.feedback.t('marketing.common.required'));
      return;
    }
    this.saving.set(true);
    this.budget.gateway
      .rejectExpense(e.id, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.rejecting.set(null);
          this.feedback.success('marketing.budget.expense.rejected');
          this.reload$.next();
        },
        error: (err) => {
          this.saving.set(false);
          this.rejectError.set(fieldErrorsOf(err)['reason']?.[0] ?? null);
          this.feedback.error(err);
        },
      });
  }

  async remove(e: Expense): Promise<void> {
    if (!(await this.feedback.confirmDelete(e.title))) return;
    this.budget.gateway
      .deleteExpense(e.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          this.reload$.next();
        },
        error: (err) => this.feedback.error(err),
      });
  }

  export(): void {
    const { year, month } = this.period();
    this.exporting.set(true);
    this.budget.gateway
      .exportExpenses({ year, month, status: this.tab() === 'all' ? null : (this.tab() as ExpenseStatus), category: this.category() || null, search: this.search().trim() || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ blob, fileName }) => {
          this.exporting.set(false);
          saveBlob(blob, fileName);
        },
        error: (err) => {
          this.exporting.set(false);
          this.feedback.error(err);
        },
      });
  }

  // ── month budget ──

  openBudget(): void {
    const m = this.month();
    this.bTotal.set(m?.totalBudget ?? 0);
    const cats = this.emptyCategories();
    for (const c of m?.categories ?? []) cats[c.category] = c.budget || null;
    this.bCategories.set(cats);
    this.budgetErrors.set({});
    this.budgetOpen.set(true);
  }

  setCategoryBudget(c: ExpenseCategory, v: number | null): void {
    this.bCategories.update((cats) => ({ ...cats, [c]: v }));
  }

  saveBudget(): void {
    const total = Number(this.bTotal());
    if (!Number.isFinite(total) || total < 0) {
      this.budgetErrors.set({ totalBudget: [this.feedback.t('marketing.budget.amountPositive')] });
      return;
    }
    if (this.unallocated() < 0) {
      this.budgetErrors.set({ categories: [this.feedback.t('marketing.budget.setup.exceeds')] });
      return;
    }
    const { year, month } = this.period();
    this.saving.set(true);
    this.budget.gateway
      .saveMonth(year, month, {
        totalBudget: total,
        categories: this.categories.map((category) => ({ category, budget: Number(this.bCategories()[category]) || 0 })).filter((c) => c.budget > 0),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (m) => {
          this.saving.set(false);
          this.budgetOpen.set(false);
          this.month.set(m);
          this.feedback.success('marketing.budget.setup.saved');
          this.reload$.next();
        },
        error: (err) => {
          this.saving.set(false);
          this.budgetErrors.set(fieldErrorsOf(err));
          this.feedback.error(err);
        },
      });
  }

  copyPrevious(): void {
    const { year, month } = this.period();
    this.saving.set(true);
    this.budget.gateway
      .copyPrevious(year, month)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (m) => {
          this.saving.set(false);
          this.month.set(m);
          this.feedback.success('marketing.budget.setup.copied');
          this.reload$.next();
        },
        error: (err) => {
          this.saving.set(false);
          this.feedback.error(err);
        },
      });
  }

  private emptyCategories(): Record<ExpenseCategory, number | null> {
    return { Ads: null, Design: null, Production: null, Tools: null, Events: null, Other: null };
  }
}
