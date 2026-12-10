import { Attachment, BudgetLevel, ExpenseCategory, ExpenseStatus, UserRef } from './common.models';

/** §21.1 */
export interface CategoryBudget {
  category: ExpenseCategory;
  budget: number;
  approvedSpent: number;
  pendingAmount: number;
  usagePercent: number;
  level: BudgetLevel;
}

export interface BudgetAlert {
  scope: 'Month' | 'Category';
  category: ExpenseCategory | null;
  level: BudgetLevel;
  usagePercent: number;
}

export interface MonthBudget {
  year: number;
  month: number;
  isSet: boolean;
  totalBudget: number;
  approvedSpent: number;
  pendingAmount: number;
  pendingCount: number;
  remaining: number;
  overBy: number;
  usagePercent: number;
  level: BudgetLevel;
  categories: CategoryBudget[];
  alerts: BudgetAlert[];
  byCampaign: { campaignId: number; campaignName: string; approvedSpent: number }[];
}

export interface MonthBudgetInput {
  totalBudget: number;
  categories: { category: ExpenseCategory; budget: number }[];
}

export interface YearBudgetRow {
  month: number;
  isSet: boolean;
  totalBudget: number;
  approvedSpent: number;
  remaining: number;
  usagePercent: number;
  level: BudgetLevel;
}

/** §21.2 */
export interface Expense {
  id: number;
  title: string;
  amount: number;
  category: ExpenseCategory;
  date: string;
  status: ExpenseStatus;
  campaignId: number | null;
  campaignName: string | null;
  projectId: number | null;
  projectName: string | null;
  vendor: string | null;
  notes: string | null;
  receipt: Attachment | null;
  createdBy: UserRef | null;
  createdAt: string;
  reviewedBy: UserRef | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  permissions: { canEdit: boolean; canDelete: boolean; canReview: boolean };
}

export type ExpenseSort = 'DateDesc' | 'AmountDesc' | 'Newest';

export interface ExpensesQuery {
  year?: number | null;
  month?: number | null;
  status?: ExpenseStatus | null;
  category?: ExpenseCategory | null;
  campaignId?: number | null;
  projectId?: number | null;
  search?: string | null;
  sort?: ExpenseSort | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface ExpenseInput {
  title: string;
  amount: number;
  category: ExpenseCategory;
  date: string;
  campaignId: number | null;
  projectId: number | null;
  vendor: string | null;
  notes: string | null;
  receiptAttachmentId: number | null;
}
