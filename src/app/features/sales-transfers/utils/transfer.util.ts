import { ApiError } from '../../../core/models/api-response.model';
import { SKIP_REASONS, SkipReason, SkippedCustomer } from '../models/sales-transfers.models';

/** What a failed transfer / return tells the page. */
export interface TransferFailure {
  /** `validation_failed`, `same_user`, `user_not_sales`, `no_eligible_customers`, … */
  reason: string | null;
  message: string;
  fieldErrors: Record<string, string[]>;
  /** `no_eligible_customers` → why nothing moved. */
  skipped: SkippedCustomer[];
  /** `user_not_sales` → which side (`fromUserId` / `toUserId`). */
  field: string | null;
}

interface ErrorBody {
  code?: string;
  reason?: string;
  data?: { reason?: string; skipped?: SkippedCustomer[]; field?: string } | null;
}

export function transferFailureOf(err: unknown): TransferFailure {
  const e = (err ?? {}) as Partial<ApiError>;
  const body = (e.raw ?? {}) as ErrorBody;
  const reason = e.reason ?? body.data?.reason ?? body.reason ?? body.code ?? e.code ?? null;
  return {
    reason,
    message: e.message ?? '',
    fieldErrors: (e.fieldErrors ?? {}) as Record<string, string[]>,
    skipped: Array.isArray(body.data?.skipped) ? body.data!.skipped! : [],
    field: body.data?.field ?? null,
  };
}

/** i18n key for a skip reason; unknown codes fall back to a generic line. */
export function skipReasonKey(reason: SkipReason): string {
  return (SKIP_REASONS as readonly string[]).includes(reason)
    ? `salesTransfers.skip.${reason}`
    : 'salesTransfers.skip.unknown';
}

/** Skipped customers grouped by reason, largest group first. */
export function groupSkipped(rows: readonly SkippedCustomer[]): { reason: SkipReason; rows: SkippedCustomer[] }[] {
  const map = new Map<string, SkippedCustomer[]>();
  for (const r of rows) {
    const list = map.get(r.reason) ?? [];
    list.push(r);
    map.set(r.reason, list);
  }
  return [...map.entries()].map(([reason, list]) => ({ reason, rows: list })).sort((a, b) => b.rows.length - a.rows.length);
}

/** First letters for a compact avatar fallback. */
export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '');
}
