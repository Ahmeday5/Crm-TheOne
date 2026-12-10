import { PagedResult } from '../../../shared/models';

/**
 * Sales customer transfers — `api/SalesTransfers/*`. Names mirror the
 * backend contract exactly; dates are UTC ISO strings ending in `Z`.
 */

/** Customer statuses a transfer may filter on — buyers never move. */
export const TRANSFER_STATUSES = ['New', 'Negotiating', 'NotBuyer'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** `byStatus` / `statusAtTransfer` may also carry `Buyer`. */
export type CustomerStatusName = TransferStatus | 'Buyer' | (string & {});

export const TRANSFER_MODES = ['Selected', 'Count', 'All'] as const;
export type TransferMode = (typeof TRANSFER_MODES)[number];

export type TransferKind = 'Transfer' | 'Return';

export interface PersonRef {
  id: string;
  fullName: string;
}

// ─────────────── summary ───────────────

/** `GET SalesTransfers/summary` — one row per sales rep (the manager has `isManager: true`). */
export interface TransferSummaryRow {
  userId: string;
  fullName: string;
  imageUrl: string | null;
  isManager: boolean;
  /** Everyone they hold. */
  total: number;
  /** Held and not buyers — the headline number. */
  potential: number;
  buyers: number;
  /** Their own non-buyers = what can be moved away from them. */
  own: number;
  /** Moved to them from other reps. */
  transferredIn: number;
  /** Their own customers currently with someone else. */
  transferredOut: number;
  byStatus: Partial<Record<CustomerStatusName, number>>;
}

// ─────────────── candidates ───────────────

export interface CandidatesQuery {
  fromUserId: string;
  toUserId?: string | null;
  statuses?: TransferStatus[];
  search?: string | null;
  pageIndex?: number;
  /** Server max 200. */
  pageSize?: number;
}

export interface TransferCandidate {
  id: number;
  fullName: string;
  phone: string;
  status: CustomerStatusName;
  createdAt: string;
  lastFollowUpDate: string | null;
  nextFollowUpDate: string | null;
  /** Already moved to the chosen recipient once — can't go to them again. */
  previouslyWithTarget: boolean;
}

export interface TransferCandidates {
  /** Movable to the chosen recipient. */
  eligible: number;
  /** Moved to the recipient before. */
  blockedForTarget: number;
  excludedBuyers: number;
  excludedTransferredIn: number;
  customers: PagedResult<TransferCandidate>;
}

// ─────────────── run / return ───────────────

export interface TransferInput {
  fromUserId: string;
  toUserId: string;
  mode: TransferMode;
  /** `Count` only. */
  count: number | null;
  /** `Selected` only (≤ 2000) — `statuses` is ignored then. */
  customerIds: number[] | null;
  statuses: TransferStatus[] | null;
  /** ≤ 1000 chars. */
  note: string | null;
}

/** Either `customerIds`, or a holder / owner filter (at least one of the three). */
export interface ReturnInput {
  customerIds: number[] | null;
  /** Who holds them now. */
  holderUserId: string | null;
  /** Their original rep. */
  ownerUserId: string | null;
  note: string | null;
}

export const SKIP_REASONS = [
  'buyer',
  'transferred_in',
  'previously_with_target',
  'not_with_source',
  'not_found',
  'not_transferred',
  'not_with_sales',
  'owner_inactive',
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number] | (string & {});

export interface SkippedCustomer {
  customerId: number;
  customerName: string | null;
  reason: SkipReason;
}

export interface TransferBatch {
  id: number;
  kind: TransferKind;
  mode: TransferMode | null;
  from: PersonRef | null;
  to: PersonRef | null;
  by: PersonRef | null;
  count: number;
  statuses: CustomerStatusName[] | null;
  note: string | null;
  createdAt: string;
}

/** Response of a transfer or a return. */
export interface TransferResult {
  moved: number;
  batches: TransferBatch[];
  skipped: SkippedCustomer[];
}

// ─────────────── history ───────────────

export interface HistoryQuery {
  userId?: string | null;
  kind?: TransferKind | null;
  /** `yyyy-MM-dd`. */
  from?: string | null;
  to?: string | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface BatchCustomer {
  customerId: number;
  customerName: string | null;
  phone: string | null;
  statusAtTransfer: CustomerStatusName | null;
  currentStatus: CustomerStatusName | null;
  currentHolder: PersonRef | null;
  owner: PersonRef | null;
  /** `false` → returned or moved on since — shown faded. */
  stillWithRecipient: boolean;
}

export interface TransferBatchDetails extends TransferBatch {
  customers: BatchCustomer[];
}

/** `GET SalesTransfers/customers/{id}` — newest first. */
export interface CustomerTransferEvent {
  batchId: number;
  kind: TransferKind;
  from: PersonRef | null;
  to: PersonRef | null;
  by: PersonRef | null;
  owner: PersonRef | null;
  statusAtTransfer: CustomerStatusName | null;
  note: string | null;
  createdAt: string;
}

export const TRANSFER_NOTE_MAX = 1000;
export const TRANSFER_SELECTED_MAX = 2000;
export const CANDIDATES_MAX_PAGE_SIZE = 200;
