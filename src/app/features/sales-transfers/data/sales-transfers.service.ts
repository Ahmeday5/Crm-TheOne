import { Injectable, inject } from '@angular/core';
import { Observable, Subject, map, tap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { withCacheInvalidate, withInlineHandling, withSkipLoader } from '../../../core/http/http-context.tokens';
import { ApiService } from '../../../core/services/api.service';
import { PagedResult } from '../../../shared/models';
import {
  CandidatesQuery,
  CustomerTransferEvent,
  HistoryQuery,
  ReturnInput,
  TransferBatch,
  TransferBatchDetails,
  TransferCandidates,
  TransferInput,
  TransferResult,
  TransferSummaryRow,
} from '../models/sales-transfers.models';

/** A transfer / return moves customers between reps — every list holding them is stale. */
const INVALIDATES = ['Customers', 'Sales', 'SalesTransfers', 'Contracts', 'Goals'] as const;

const EP = API_ENDPOINTS.salesTransfers;

/**
 * HTTP boundary for `api/SalesTransfers/*`. Writes are inline-handled: the
 * pages read `reason` codes (`no_eligible_customers`, `same_user`, …) and the
 * `skipped` list themselves instead of a generic toast.
 */
@Injectable({ providedIn: 'root' })
export class SalesTransfersService {
  private readonly api = inject(ApiService);
  private readonly changedSubject = new Subject<TransferResult>();

  /** Fires after any successful transfer or return — open lists refresh. */
  readonly changed$ = this.changedSubject.asObservable();

  summary(): Observable<TransferSummaryRow[]> {
    return this.api
      .get<TransferSummaryRow[] | null>(EP.summary, { context: withSkipLoader() })
      .pipe(map((rows) => (Array.isArray(rows) ? rows.map(normalizeSummary) : [])));
  }

  candidates(query: CandidatesQuery): Observable<TransferCandidates> {
    return this.api
      .get<TransferCandidates>(EP.candidates, { params: { ...query }, context: withSkipLoader() })
      .pipe(map(normalizeCandidates));
  }

  transfer(input: TransferInput): Observable<TransferResult> {
    return this.api
      .post<TransferResult>(EP.transfer, input, { context: withInlineHandling(withCacheInvalidate([...INVALIDATES])) })
      .pipe(map(normalizeResult), tap((r) => this.changedSubject.next(r)));
  }

  returnCustomers(input: ReturnInput): Observable<TransferResult> {
    return this.api
      .post<TransferResult>(EP.return, input, { context: withInlineHandling(withCacheInvalidate([...INVALIDATES])) })
      .pipe(map(normalizeResult), tap((r) => this.changedSubject.next(r)));
  }

  history(query: HistoryQuery): Observable<PagedResult<TransferBatch>> {
    return this.api
      .get<PagedResult<TransferBatch>>(EP.history, { params: { ...query }, context: withSkipLoader() })
      .pipe(map((p) => ({ ...p, data: (p?.data ?? []).map(normalizeBatch) })));
  }

  batch(id: number): Observable<TransferBatchDetails> {
    return this.api
      .get<TransferBatchDetails>(EP.historyById(id), { context: withInlineHandling(withSkipLoader()) })
      .pipe(map((b) => ({ ...normalizeBatch(b), customers: b?.customers ?? [] })));
  }

  customerTimeline(customerId: number): Observable<CustomerTransferEvent[]> {
    return this.api
      .get<CustomerTransferEvent[] | null>(EP.customer(customerId), { context: withInlineHandling(withSkipLoader()) })
      .pipe(map((rows) => (Array.isArray(rows) ? rows : [])));
  }
}

function normalizeSummary(r: TransferSummaryRow): TransferSummaryRow {
  return {
    ...r,
    imageUrl: r.imageUrl ?? null,
    isManager: !!r.isManager,
    total: r.total ?? 0,
    potential: r.potential ?? 0,
    buyers: r.buyers ?? 0,
    own: r.own ?? 0,
    transferredIn: r.transferredIn ?? 0,
    transferredOut: r.transferredOut ?? 0,
    byStatus: r.byStatus ?? {},
  };
}

function normalizeCandidates(c: TransferCandidates): TransferCandidates {
  return {
    eligible: c?.eligible ?? 0,
    blockedForTarget: c?.blockedForTarget ?? 0,
    excludedBuyers: c?.excludedBuyers ?? 0,
    excludedTransferredIn: c?.excludedTransferredIn ?? 0,
    customers: {
      pageIndex: c?.customers?.pageIndex ?? 1,
      pageSize: c?.customers?.pageSize ?? 0,
      count: c?.customers?.count ?? 0,
      data: c?.customers?.data ?? [],
    },
  };
}

function normalizeBatch<T extends TransferBatch>(b: T): T {
  return { ...b, statuses: b?.statuses ?? [], note: b?.note ?? null };
}

function normalizeResult(r: TransferResult): TransferResult {
  return { moved: r?.moved ?? 0, batches: (r?.batches ?? []).map(normalizeBatch), skipped: r?.skipped ?? [] };
}
