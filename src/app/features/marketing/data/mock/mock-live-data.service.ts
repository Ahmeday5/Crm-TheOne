import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, shareReplay, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../../core/constants/api-endpoints.const';
import { withInlineHandling } from '../../../../core/http/http-context.tokens';
import { ApiService } from '../../../../core/services/api.service';
import { Campaign, CustomerListItem } from '../../../../shared/models';
import { CompetitorDto } from '../../../sales-playbook/data/sales-playbook.dto';
import { CampaignsService } from '../../../marketing-campaigns/services/campaigns.service';
import { CustomersService } from '../../../leads/services/customers.service';

/**
 * Mock-only bridge to the data that is ALREADY live — campaigns
 * (`Campaigns/GetAllCampaigns`) and marketing leads (`Customers/getLeadCustomer`).
 * Analytics mocks compute the contract numbers from these real rows, so the
 * screens show the company's real figures until the backend computes them.
 *
 * Bounded on purpose (≤ 1,000 leads, ≤ 500 campaigns) and cached ~60 s.
 * Never used by an HTTP adapter.
 */
@Injectable({ providedIn: 'root' })
export class MockLiveDataService {
  private readonly campaignsApi = inject(CampaignsService);
  private readonly customersApi = inject(CustomersService);
  private readonly api = inject(ApiService);

  private campaigns$: Observable<Campaign[]> | null = null;
  private leads$: Observable<CustomerListItem[]> | null = null;
  private competitors$: Observable<CompetitorDto[]> | null = null;
  private competitorsAt = 0;
  private campaignsAt = 0;
  private leadsAt = 0;

  private static readonly TTL_MS = 60_000;
  private static readonly MAX_LEADS = 1000;
  private static readonly MAX_CAMPAIGNS = 500;

  /** Every campaign (paged through, newest first). */
  campaigns(): Observable<Campaign[]> {
    if (!this.campaigns$ || Date.now() - this.campaignsAt > MockLiveDataService.TTL_MS) {
      this.campaignsAt = Date.now();
      this.campaigns$ = this.pageAll<Campaign>(
        (pageIndex) => this.campaignsApi.list({ pageIndex, pageSize: 100 }, true),
        100,
        MockLiveDataService.MAX_CAMPAIGNS,
      ).pipe(shareReplay({ bufferSize: 1, refCount: false }));
    }
    return this.campaigns$;
  }

  /** Marketing leads (Admin / Marketing scope of `getLeadCustomer`). */
  leads(): Observable<CustomerListItem[]> {
    if (!this.leads$ || Date.now() - this.leadsAt > MockLiveDataService.TTL_MS) {
      this.leadsAt = Date.now();
      this.leads$ = this.pageAll<CustomerListItem>(
        (PageIndex) => this.customersApi.list({ PageIndex, PageSize: 50 }, true),
        50,
        MockLiveDataService.MAX_LEADS,
      ).pipe(shareReplay({ bufferSize: 1, refCount: false }));
    }
    return this.leads$;
  }

  /** Sales-playbook competitors with their customer mentions (`SalesPlaybook/Competitors`). */
  competitors(): Observable<CompetitorDto[]> {
    if (!this.competitors$ || Date.now() - this.competitorsAt > MockLiveDataService.TTL_MS) {
      this.competitorsAt = Date.now();
      const EP = API_ENDPOINTS.salesPlaybook;
      this.competitors$ = this.api.get<CompetitorDto[] | null>(EP.competitors, { context: withInlineHandling() }).pipe(
        switchMap((rows) => {
          const list = rows ?? [];
          return list.length
            ? forkJoin(list.map((c) => (c.mentionsCount > 0 ? this.api.get<CompetitorDto>(EP.competitor(c.id), { context: withInlineHandling() }).pipe(catchError(() => of(c))) : of(c))))
            : of([] as CompetitorDto[]);
        }),
        map((rows) => rows.map((c) => ({ ...c, mentions: c.mentions ?? [] }))),
        catchError(() => of([] as CompetitorDto[])),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.competitors$;
  }

  invalidate(): void {
    this.campaigns$ = null;
    this.leads$ = null;
    this.competitors$ = null;
  }

  /** Pages sequentially until `count`, `max` or an empty page — errors degrade to `[]`. */
  private pageAll<T>(
    fetch: (pageIndex: number) => Observable<{ count: number; data: T[] }>,
    pageSize: number,
    max: number,
  ): Observable<T[]> {
    const step = (pageIndex: number, acc: T[]): Observable<T[]> =>
      fetch(pageIndex).pipe(
        switchMap((res) => {
          const rows = acc.concat(res.data ?? []);
          const done = !res.data?.length || pageIndex * pageSize >= (res.count ?? 0) || rows.length >= max;
          return done ? of(rows.slice(0, max)) : step(pageIndex + 1, rows);
        }),
      );
    return step(1, []).pipe(catchError(() => of([] as T[])));
  }
}
