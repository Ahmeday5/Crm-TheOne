import { Injectable, inject } from '@angular/core';
import { Observable, from, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { CACHE_TTL } from '../../../core/constants/cache-policy.const';
import {
  withCache,
  withCacheBypass,
  withCacheInvalidate,
  withInlineHandling,
  withSilentErrors,
  withSkipLoader,
} from '../../../core/http/http-context.tokens';
import { ApiService } from '../../../core/services/api.service';
import { CustomersService } from '../../leads/services/customers.service';
import { fetchAllPages } from '../../leads/utils/fetch-all-pages.util';
import {
  AppService,
  CreateSupportTicketRequest,
  CustomerDropdownItem,
  PagedResult,
  SupportDashboard,
  SupportTicket,
  SupportTicketListQuery,
  SupportTicketStatistics,
  UpdateSupportTicketRequest,
} from '../../../shared/models';

/**
 * HTTP boundary for the `SupportTickets/*` endpoints, plus the customer and
 * service pickers the create/edit dialog needs.
 *
 * The list endpoint returns the generic `{ pageIndex, pageSize, count, data }`
 * envelope and supports server-side search (`Search`) + filtering by status /
 * priority *enum name* (`Status=InProgress`, `Priority=High`).
 *
 * Mutations carry `withInlineHandling` (the dialog shows errors inline) and
 * invalidate every cached `SupportTickets` URL so the list + statistics
 * refetch on the next read.
 */
@Injectable({ providedIn: 'root' })
export class SupportTicketsService {
  private readonly api = inject(ApiService);
  private readonly customers = inject(CustomersService);

  // ─────────── reads ───────────

  list(query: SupportTicketListQuery = {}, force = false): Observable<PagedResult<SupportTicket>> {
    const ctx = force
      ? withCacheBypass(withCache({ ttlMs: CACHE_TTL.SHORT }))
      : withCache({ ttlMs: CACHE_TTL.SHORT });
    return this.api.get<PagedResult<SupportTicket>>(
      API_ENDPOINTS.supportTickets.list,
      { params: query as Record<string, unknown>, context: ctx },
    );
  }

  /** `silent`: the caller handles a failure (e.g. a role the API refuses) without a toast. */
  getById(id: number, silent = false): Observable<SupportTicket> {
    const context = withSkipLoader(withCache({ ttlMs: CACHE_TTL.SHORT }));
    return this.api.get<SupportTicket>(API_ENDPOINTS.supportTickets.byId(id), {
      context: silent ? withSilentErrors(context) : context,
    });
  }

  statistics(force = false): Observable<SupportTicketStatistics> {
    const cache = withCache({ ttlMs: CACHE_TTL.SHORT });
    return this.api.get<SupportTicketStatistics>(
      API_ENDPOINTS.supportTickets.statistics,
      { context: force ? withCacheBypass(cache) : cache },
    );
  }

  /**
   * KPI strip + status breakdown + trailing-7-days "resolved" trend for the
   * support dashboard (`GET /Support/Dashboard`). SHORT cache — the page is
   * revisited often and the numbers don't need to be second-fresh.
   */
  dashboard(): Observable<SupportDashboard> {
    return this.api.get<SupportDashboard>(API_ENDPOINTS.support.dashboard, {
      context: withCache({ ttlMs: CACHE_TTL.SHORT }),
    });
  }

  // ─────────── mutations ───────────

  create(payload: CreateSupportTicketRequest): Observable<SupportTicket> {
    return this.api.post<SupportTicket>(
      API_ENDPOINTS.supportTickets.create,
      payload,
      { context: withInlineHandling(withCacheInvalidate(['SupportTickets', 'Support', 'AdminDashboard'])) },
    );
  }

  update(
    id: number,
    payload: UpdateSupportTicketRequest,
  ): Observable<SupportTicket> {
    return this.api.put<SupportTicket>(
      API_ENDPOINTS.supportTickets.update(id),
      payload,
      { context: withInlineHandling(withCacheInvalidate(['SupportTickets', 'Support', 'AdminDashboard'])) },
    );
  }

  delete(id: number): Observable<unknown> {
    return this.api.delete<unknown>(API_ENDPOINTS.supportTickets.delete(id), {
      context: withSkipLoader(withCacheInvalidate(['SupportTickets', 'Support', 'AdminDashboard'])),
    });
  }

  // ─────────── pickers ───────────

  /**
   * Customer picker for tickets: **buyers only** (`GET Customers/buyers`,
   * every page — the server caps a page at 50). Admin gets every buyer;
   * Support gets the buyers assigned to them. Rows are mapped to the
   * dropdown shape the picker already uses.
   */
  customersDropdown(): Observable<CustomerDropdownItem[]> {
    return from(
      fetchAllPages((pageIndex, pageSize) =>
        this.customers.buyers({ PageIndex: pageIndex, PageSize: pageSize }),
      ),
    ).pipe(
      map((rows) =>
        rows.map((c) => ({
          id: c.id,
          fullName: c.fullName,
          campanyName: c.campanyName ?? null,
          createdAt: c.createdAt,
          services: c.services ?? [],
        })),
      ),
    );
  }

  /** Bilingual service list (id + nameAr/nameEn) for the service picker. */
  servicesDropdown(): Observable<AppService[]> {
    return this.api
      .get<PagedResult<AppService>>(API_ENDPOINTS.services.list, {
        params: { PageIndex: 1, PageSize: 1000 },
        context: withCache({ ttlMs: CACHE_TTL.LONG }),
      })
      .pipe(map((page) => page.data ?? []));
  }

  /** Services subscribed by a specific customer — drives the ticket form's service picker. */
  customerServices(customerId: number): Observable<{ id: number; name: string }[]> {
    return this.api.get<{ id: number; name: string }[]>(
      API_ENDPOINTS.supportTickets.customerServices(customerId),
      { context: withSkipLoader(withCache({ ttlMs: CACHE_TTL.SHORT })) },
    );
  }
}
