import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { cairoToday } from '../../../core/utils/cairo-time.util';
import { Campaign } from '../../../shared/models';
import {
  BudgetAlert,
  CategoryBudget,
  EXPENSE_CATEGORIES,
  Expense,
  ExpenseCategory,
  ExpenseInput,
  ExpensesQuery,
  MonthBudget,
  MonthBudgetInput,
  PagedResult,
  SpendEntry,
  SpendEntryInput,
  YearBudgetRow,
} from '../models';
import { budgetLevelOf } from '../utils/marketing-ui.util';
import { dayOf } from '../utils/spend.util';
import { arr, cleanParams, mapPage, num, pageOf, pct, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { ExpenseRecord, MarketingMockState, SpendRecord } from './mock/marketing-mock.records';
import { MockLiveDataService } from './mock/mock-live-data.service';

/** §21 budget + expenses, §7.1/7.6 campaign spend entries — flag `marketingBudget`. */
export interface MarketingBudgetGateway {
  month(year: number, month: number): Observable<MonthBudget>;
  saveMonth(year: number, month: number, input: MonthBudgetInput): Observable<MonthBudget>;
  copyPrevious(year: number, month: number): Observable<MonthBudget>;
  year(year: number): Observable<YearBudgetRow[]>;

  expenses(query: ExpensesQuery): Observable<PagedResult<Expense>>;
  expense(id: number): Observable<Expense>;
  createExpense(input: ExpenseInput): Observable<Expense>;
  updateExpense(id: number, input: ExpenseInput): Observable<Expense>;
  deleteExpense(id: number): Observable<unknown>;
  approveExpense(id: number): Observable<Expense>;
  rejectExpense(id: number, reason: string): Observable<Expense>;
  exportExpenses(query: ExpensesQuery): Observable<{ blob: Blob; fileName: string }>;

  spend(campaignId: number, from?: string | null, to?: string | null): Observable<SpendEntry[]>;
  upsertSpend(campaignId: number, input: SpendEntryInput): Observable<SpendEntry>;
  deleteSpend(campaignId: number, entryId: number): Observable<unknown>;
}

const EP = API_ENDPOINTS.marketingHub;
const CEP = API_ENDPOINTS.campaigns;

function exportName(query: ExpensesQuery, ext: string): string {
  const y = query.year ?? new Date().getFullYear();
  return query.month ? `expenses-${y}-${String(query.month).padStart(2, '0')}.${ext}` : `expenses-${y}.${ext}`;
}

function normalizeMonth(raw: MonthBudget): MonthBudget {
  const byCat = new Map(arr(raw.categories).map((c) => [c.category, c]));
  return {
    ...raw,
    totalBudget: num(raw.totalBudget),
    approvedSpent: num(raw.approvedSpent),
    pendingAmount: num(raw.pendingAmount),
    remaining: num(raw.remaining),
    overBy: num(raw.overBy),
    usagePercent: num(raw.usagePercent),
    // always the 6 categories, in order (§21.1)
    categories: EXPENSE_CATEGORIES.map(
      (category) => byCat.get(category) ?? { category, budget: 0, approvedSpent: 0, pendingAmount: 0, usagePercent: 0, level: 'Ok' as const },
    ),
    alerts: arr(raw.alerts),
    byCampaign: arr(raw.byCampaign),
  };
}

class HttpBudgetGateway implements MarketingBudgetGateway {
  constructor(private readonly api: ApiService) {}

  month(year: number, month: number): Observable<MonthBudget> {
    return this.api.get<MonthBudget>(EP.budget(year, month), { context: readCtx() }).pipe(map(normalizeMonth));
  }

  saveMonth(year: number, month: number, input: MonthBudgetInput): Observable<MonthBudget> {
    return this.api.put<MonthBudget>(EP.budget(year, month), input, { context: writeCtx() }).pipe(map(normalizeMonth));
  }

  copyPrevious(year: number, month: number): Observable<MonthBudget> {
    return this.api.post<MonthBudget>(EP.budgetCopyPrevious(year, month), {}, { context: writeCtx() }).pipe(map(normalizeMonth));
  }

  year(year: number): Observable<YearBudgetRow[]> {
    return this.api.get<YearBudgetRow[]>(EP.budgets, { params: { year }, context: readCtx() }).pipe(map(arr));
  }

  expenses(query: ExpensesQuery): Observable<PagedResult<Expense>> {
    return this.api.get<PagedResult<Expense>>(EP.expenses, { params: cleanParams(query), context: readCtx() }).pipe(map((p) => mapPage(p, (e) => e)));
  }

  expense(id: number): Observable<Expense> {
    return this.api.get<Expense>(EP.expense(id), { context: readCtx() });
  }

  createExpense(input: ExpenseInput): Observable<Expense> {
    return this.api.post<Expense>(EP.expenses, input, { context: writeCtx() });
  }

  updateExpense(id: number, input: ExpenseInput): Observable<Expense> {
    return this.api.put<Expense>(EP.expense(id), input, { context: writeCtx() });
  }

  deleteExpense(id: number): Observable<unknown> {
    return this.api.delete(EP.expense(id), { context: writeCtx() });
  }

  approveExpense(id: number): Observable<Expense> {
    return this.api.post<Expense>(EP.expenseApprove(id), {}, { context: writeCtx() });
  }

  rejectExpense(id: number, reason: string): Observable<Expense> {
    return this.api.post<Expense>(EP.expenseReject(id), { reason }, { context: writeCtx() });
  }

  exportExpenses(query: ExpensesQuery): Observable<{ blob: Blob; fileName: string }> {
    const { pageIndex: _p, pageSize: _s, ...filters } = query;
    return this.api
      .get<Blob>(EP.expensesExport, { params: cleanParams(filters), responseType: 'blob', skipUnwrap: true, context: readCtx() })
      .pipe(map((blob) => ({ blob, fileName: exportName(query, 'xlsx') })));
  }

  spend(campaignId: number, from: string | null = null, to: string | null = null): Observable<SpendEntry[]> {
    return this.api.get<SpendEntry[]>(CEP.spend(campaignId), { params: cleanParams({ from, to }), context: readCtx() }).pipe(map(arr));
  }

  upsertSpend(campaignId: number, input: SpendEntryInput): Observable<SpendEntry> {
    return this.api.post<SpendEntry>(CEP.spend(campaignId), input, { context: writeCtx() });
  }

  deleteSpend(campaignId: number, entryId: number): Observable<unknown> {
    return this.api.delete(CEP.spendEntry(campaignId, entryId), { context: writeCtx() });
  }
}

// ─── mock ───

const validation = (fieldErrors: Record<string, string[]>, message = 'راجع البيانات'): never => {
  throw { status: 400, message, fieldErrors, reason: 'validation' };
};

@Injectable({ providedIn: 'root' })
export class MockBudgetGateway implements MarketingBudgetGateway {
  private readonly db = inject(MarketingMockDb);
  private readonly live = inject(MockLiveDataService);

  month(year: number, month: number): Observable<MonthBudget> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('budget.view', s);
      return this.monthOf(s, year, month);
    });
  }

  saveMonth(year: number, month: number, input: MonthBudgetInput): Observable<MonthBudget> {
    return mockReply(() =>
      this.db.write('budget', (s) => {
        this.db.require('budget.manage', s);
        const total = Number(input.totalBudget);
        if (!Number.isFinite(total) || total < 0) validation({ totalBudget: ['لازم رقم موجب'] });
        const categories: Partial<Record<ExpenseCategory, number>> = {};
        for (const c of input.categories ?? []) {
          const v = Number(c.budget) || 0;
          if (v < 0) validation({ [`categories.${c.category}`]: ['لازم رقم موجب'] });
          if (v > 0) categories[c.category] = v;
        }
        const sum = Object.values(categories).reduce((a, b) => a + (b ?? 0), 0);
        if (sum > total) fail(400, 'category_budgets_exceed_total', 'مجموع ميزانيات الفئات أكبر من الإجمالي');
        const row = s.budgets.find((b) => b.year === year && b.month === month);
        if (row) Object.assign(row, { totalBudget: total, categories });
        else s.budgets.push({ year, month, totalBudget: total, categories });
        return this.monthOf(s, year, month);
      }),
    );
  }

  copyPrevious(year: number, month: number): Observable<MonthBudget> {
    return mockReply(() =>
      this.db.write('budget', (s) => {
        this.db.require('budget.manage', s);
        if (s.budgets.some((b) => b.year === year && b.month === month)) fail(409, 'budget_already_set', 'ميزانية الشهر ده متحددة خلاص');
        const py = month === 1 ? year - 1 : year;
        const pm = month === 1 ? 12 : month - 1;
        const prev = s.budgets.find((b) => b.year === py && b.month === pm);
        if (!prev) fail(409, 'previous_budget_not_set', 'الشهر اللي قبله مالوش ميزانية');
        s.budgets.push({ year, month, totalBudget: prev!.totalBudget, categories: { ...prev!.categories } });
        return this.monthOf(s, year, month);
      }),
    );
  }

  year(year: number): Observable<YearBudgetRow[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('budget.view', s);
      return Array.from({ length: 12 }, (_, i) => {
        const m = this.monthOf(s, year, i + 1);
        return { month: i + 1, isSet: m.isSet, totalBudget: m.totalBudget, approvedSpent: m.approvedSpent, remaining: m.remaining, usagePercent: m.usagePercent, level: m.level };
      });
    });
  }

  expenses(query: ExpensesQuery): Observable<PagedResult<Expense>> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('budget.view', s);
      const q = query.search?.trim().toLowerCase();
      const rows = s.expenses
        .filter((e) => !e.isDeleted)
        .filter((e) => !query.year || Number(e.date.slice(0, 4)) === query.year)
        .filter((e) => !query.month || Number(e.date.slice(5, 7)) === query.month)
        .filter((e) => !query.status || e.status === query.status)
        .filter((e) => !query.category || e.category === query.category)
        .filter((e) => !query.campaignId || e.campaignId === query.campaignId)
        .filter((e) => !query.projectId || e.projectId === query.projectId)
        .filter((e) => !q || e.title.toLowerCase().includes(q) || (e.vendor ?? '').toLowerCase().includes(q))
        .sort((a, b) =>
          query.sort === 'AmountDesc' ? b.amount - a.amount : query.sort === 'Newest' ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date) || b.id - a.id,
        );
      const page = pageOf(rows, query.pageIndex, query.pageSize);
      return { ...page, data: page.data.map((e) => this.toDto(s, e)) };
    });
  }

  expense(id: number): Observable<Expense> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('budget.view', s);
      return this.toDto(s, this.find(s, id));
    });
  }

  createExpense(input: ExpenseInput): Observable<Expense> {
    return this.live.campaigns().pipe(
      switchMap((campaigns) =>
        mockReply(() =>
          this.db.write(
            'expenses',
            (s) => {
              this.db.require('budget.manage', s);
              this.validate(input);
              const row: ExpenseRecord = {
                id: this.db.nextId(s, 'expenses'),
                ...this.fields(s, input, campaigns),
                status: 'Pending',
                createdById: this.db.me(s).id,
                createdAt: nowIso(),
                reviewedById: null,
                reviewedAt: null,
                rejectionReason: null,
              };
              s.expenses.push(row);
              return this.toDto(s, row);
            },
            { changeType: 'Created' },
          ),
        ),
      ),
    );
  }

  updateExpense(id: number, input: ExpenseInput): Observable<Expense> {
    return this.live.campaigns().pipe(
      switchMap((campaigns) =>
        mockReply(() =>
          this.db.write(
            'expenses',
            (s) => {
              const e = this.find(s, id);
              if (!this.perms(s, e).canEdit) fail(403, 'forbidden', 'مينفعش تعدّل المصروف ده');
              this.validate(input);
              Object.assign(e, this.fields(s, input, campaigns));
              return this.toDto(s, e);
            },
            { id },
          ),
        ),
      ),
    );
  }

  deleteExpense(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write(
        'expenses',
        (s) => {
          const e = this.find(s, id);
          if (!this.perms(s, e).canDelete) fail(403, 'forbidden', 'مينفعش تحذف المصروف ده');
          e.isDeleted = true;
          return null;
        },
        { id, changeType: 'Deleted' },
      ),
    );
  }

  approveExpense(id: number): Observable<Expense> {
    return mockReply(() =>
      this.db.write(
        'expenses',
        (s) => {
          this.db.require('budget.approve', s);
          const e = this.find(s, id);
          if (e.status !== 'Pending') fail(409, 'invalid_status_transition', 'المصروف ده اتراجع خلاص');
          Object.assign(e, { status: 'Approved', reviewedById: this.db.me(s).id, reviewedAt: nowIso(), rejectionReason: null });
          // §21.3: an approved Ads expense on a campaign becomes campaign spend
          if (e.category === 'Ads' && e.campaignId) {
            s.spend.push({
              id: this.db.nextId(s, 'spend'),
              campaignId: e.campaignId,
              date: e.date,
              amount: e.amount,
              source: 'Expense',
              note: e.title,
              adId: null,
              expenseId: e.id,
              createdById: this.db.me(s).id,
              createdAt: nowIso(),
            });
          }
          this.db.emit({ area: 'budget', id: null, changeType: 'Updated', at: nowIso() });
          return this.toDto(s, e);
        },
        { id, changeType: 'StatusChanged' },
      ),
    );
  }

  rejectExpense(id: number, reason: string): Observable<Expense> {
    return mockReply(() =>
      this.db.write(
        'expenses',
        (s) => {
          this.db.require('budget.approve', s);
          const e = this.find(s, id);
          if (!reason?.trim() || reason.trim().length < 3) validation({ reason: ['اكتب سبب الرفض'] });
          if (e.status !== 'Pending') fail(409, 'invalid_status_transition', 'المصروف ده اتراجع خلاص');
          Object.assign(e, { status: 'Rejected', reviewedById: this.db.me(s).id, reviewedAt: nowIso(), rejectionReason: reason.trim() });
          return this.toDto(s, e);
        },
        { id, changeType: 'StatusChanged' },
      ),
    );
  }

  /** Mock export: CSV (Excel opens it) — the real endpoint returns xlsx. */
  exportExpenses(query: ExpensesQuery): Observable<{ blob: Blob; fileName: string }> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('reports.export', s);
      const all = s.expenses
        .filter((e) => !e.isDeleted)
        .filter((e) => !query.year || Number(e.date.slice(0, 4)) === query.year)
        .filter((e) => !query.month || Number(e.date.slice(5, 7)) === query.month)
        .filter((e) => !query.status || e.status === query.status)
        .filter((e) => !query.category || e.category === query.category)
        .sort((a, b) => b.date.localeCompare(a.date));
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [
        ['Date', 'Title', 'Category', 'Amount', 'Status', 'Campaign', 'Vendor', 'Created by'].join(','),
        ...all.map((e) => [e.date, e.title, e.category, e.amount, e.status, e.campaignName, e.vendor, this.db.userRef(s, e.createdById)?.fullName].map(esc).join(',')),
      ];
      return { blob: new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileName: exportName(query, 'csv') };
    });
  }

  spend(campaignId: number, from: string | null = null, to: string | null = null): Observable<SpendEntry[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('campaigns.view', s);
      return s.spend
        .filter((e) => !e.isDeleted && e.campaignId === campaignId)
        .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
        .map((e) => this.spendDto(s, e));
    }, 150);
  }

  upsertSpend(campaignId: number, input: SpendEntryInput): Observable<SpendEntry> {
    return this.live.campaigns().pipe(
      switchMap((campaigns) =>
        mockReply(() =>
          this.db.write(
            'budget',
            (s) => {
              this.db.require('campaigns.manage', s);
              const amount = Number(input.amount);
              if (!Number.isFinite(amount) || amount <= 0) validation({ amount: ['المبلغ لازم يكون أكبر من صفر'] });
              const c = campaigns.find((x) => x.id === campaignId);
              if (!c) fail(404, 'not_found', 'الحملة مش موجودة');
              const date = input.date;
              if (!date || date > cairoToday() || date < dayOf(c!.startDate) || date > dayOf(c!.endDate)) {
                fail(400, 'spend_date_out_of_range', 'التاريخ لازم يكون جوه مدة الحملة ومش في المستقبل');
              }
              let row = s.spend.find((e) => !e.isDeleted && e.campaignId === campaignId && e.source === 'Manual' && e.date === date);
              if (row) Object.assign(row, { amount, note: input.note?.trim() || null });
              else {
                row = {
                  id: this.db.nextId(s, 'spend'),
                  campaignId,
                  date,
                  amount,
                  source: 'Manual',
                  note: input.note?.trim() || null,
                  adId: null,
                  expenseId: null,
                  createdById: this.db.me(s).id,
                  createdAt: nowIso(),
                };
                s.spend.push(row);
              }
              return this.spendDto(s, row);
            },
            { id: campaignId },
          ),
        ),
      ),
    );
  }

  deleteSpend(campaignId: number, entryId: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write(
        'budget',
        (s) => {
          this.db.require('campaigns.manage', s);
          const e = s.spend.find((x) => !x.isDeleted && x.id === entryId && x.campaignId === campaignId);
          if (!e) fail(404, 'not_found', 'السطر مش موجود');
          if (e!.source !== 'Manual') fail(409, 'spend_entry_not_manual', 'السطر ده متسجل تلقائي ومينفعش يتحذف');
          e!.isDeleted = true;
          return null;
        },
        { id: campaignId },
      ),
    );
  }

  // ── internals ──

  private monthOf(s: MarketingMockState, year: number, month: number): MonthBudget {
    const warn = s.settings.budgetWarningPercent;
    const row = s.budgets.find((b) => b.year === year && b.month === month);
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    const inMonth = s.expenses.filter((e) => !e.isDeleted && e.date.startsWith(prefix));
    const approved = inMonth.filter((e) => e.status === 'Approved');
    const pending = inMonth.filter((e) => e.status === 'Pending');
    const sum = (list: ExpenseRecord[]) => Math.round(list.reduce((a, e) => a + e.amount, 0) * 100) / 100;

    const total = row?.totalBudget ?? 0;
    const approvedSpent = sum(approved);
    const categories: CategoryBudget[] = EXPENSE_CATEGORIES.map((category) => {
      const budget = row?.categories[category] ?? 0;
      const spent = sum(approved.filter((e) => e.category === category));
      return {
        category,
        budget,
        approvedSpent: spent,
        pendingAmount: sum(pending.filter((e) => e.category === category)),
        usagePercent: pct(spent, budget),
        level: budgetLevelOf(spent, budget, warn),
      };
    });
    const level = budgetLevelOf(approvedSpent, total, warn);
    const usagePercent = pct(approvedSpent, total);
    const alerts: BudgetAlert[] = [
      ...(level !== 'Ok' ? [{ scope: 'Month' as const, category: null, level, usagePercent }] : []),
      ...categories.filter((c) => c.level !== 'Ok').map((c) => ({ scope: 'Category' as const, category: c.category, level: c.level, usagePercent: c.usagePercent })),
    ];
    const byCampaign = new Map<number, { campaignId: number; campaignName: string; approvedSpent: number }>();
    for (const e of approved.filter((x) => x.campaignId)) {
      const cur = byCampaign.get(e.campaignId!) ?? { campaignId: e.campaignId!, campaignName: e.campaignName ?? `#${e.campaignId}`, approvedSpent: 0 };
      cur.approvedSpent += e.amount;
      byCampaign.set(e.campaignId!, cur);
    }
    return {
      year,
      month,
      isSet: !!row,
      totalBudget: total,
      approvedSpent,
      pendingAmount: sum(pending),
      pendingCount: pending.length,
      remaining: Math.max(total - approvedSpent, 0),
      overBy: Math.max(approvedSpent - total, 0),
      usagePercent,
      level,
      categories,
      alerts,
      byCampaign: [...byCampaign.values()].sort((a, b) => b.approvedSpent - a.approvedSpent),
    };
  }

  private validate(input: ExpenseInput): void {
    const errors: Record<string, string[]> = {};
    if (!input.title?.trim()) errors['title'] = ['العنوان مطلوب'];
    if (!(Number(input.amount) > 0)) errors['amount'] = ['المبلغ لازم يكون أكبر من صفر'];
    if (!EXPENSE_CATEGORIES.includes(input.category)) errors['category'] = ['اختار الفئة'];
    if (!input.date) errors['date'] = ['التاريخ مطلوب'];
    else if (input.date > cairoToday()) errors['date'] = ['مينفعش تاريخ في المستقبل'];
    if (Object.keys(errors).length) validation(errors);
  }

  private fields(s: MarketingMockState, input: ExpenseInput, campaigns: Campaign[]) {
    const campaign = input.campaignId ? campaigns.find((c) => c.id === input.campaignId) : null;
    if (input.campaignId && !campaign) validation({ campaignId: ['الحملة مش موجودة'] });
    if (input.projectId && !s.projects.some((p) => !p.isDeleted && p.id === input.projectId)) validation({ projectId: ['المشروع مش موجود'] });
    return {
      title: input.title.trim(),
      amount: Math.round(Number(input.amount) * 100) / 100,
      category: input.category,
      date: input.date,
      campaignId: campaign?.id ?? null,
      campaignName: campaign?.name ?? null,
      projectId: input.projectId ?? null,
      vendor: input.vendor?.trim() || null,
      notes: input.notes?.trim() || null,
      receiptId: input.receiptAttachmentId ?? null,
    };
  }

  private perms(s: MarketingMockState, e: ExpenseRecord): Expense['permissions'] {
    const approver = this.db.can('budget.approve', s);
    const owner = e.createdById === this.db.me(s).id;
    const editable = e.status === 'Pending' && this.db.can('budget.manage', s) && (owner || approver);
    return { canEdit: editable, canDelete: editable, canReview: approver && e.status === 'Pending' };
  }

  private find(s: MarketingMockState, id: number): ExpenseRecord {
    const e = s.expenses.find((x) => x.id === id && !x.isDeleted);
    if (!e) fail(404, 'not_found', 'المصروف مش موجود');
    return e!;
  }

  private toDto(s: MarketingMockState, e: ExpenseRecord): Expense {
    return {
      id: e.id,
      title: e.title,
      amount: e.amount,
      category: e.category,
      date: e.date,
      status: e.status,
      campaignId: e.campaignId,
      campaignName: e.campaignName,
      projectId: e.projectId,
      projectName: e.projectId ? (s.projects.find((p) => p.id === e.projectId)?.name ?? null) : null,
      vendor: e.vendor,
      notes: e.notes,
      receipt: e.receiptId ? (this.db.attachments(s, [e.receiptId])[0] ?? null) : null,
      createdBy: this.db.userRef(s, e.createdById),
      createdAt: e.createdAt,
      reviewedBy: this.db.userRef(s, e.reviewedById),
      reviewedAt: e.reviewedAt,
      rejectionReason: e.rejectionReason,
      permissions: this.perms(s, e),
    };
  }

  private spendDto(s: MarketingMockState, e: SpendRecord): SpendEntry {
    return {
      id: e.id,
      campaignId: e.campaignId,
      date: e.date,
      amount: e.amount,
      source: e.source,
      note: e.note,
      adId: e.adId,
      expenseId: e.expenseId,
      createdBy: this.db.userRef(s, e.createdById),
      createdAt: e.createdAt,
    };
  }
}

@Injectable({ providedIn: 'root' })
export class MarketingBudgetService {
  private readonly http = new HttpBudgetGateway(inject(ApiService));
  private readonly mock = inject(MockBudgetGateway);

  get gateway(): MarketingBudgetGateway {
    return isMocked('marketingBudget') ? this.mock : this.http;
  }
}

/** Saves a downloaded file (export endpoints). */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
