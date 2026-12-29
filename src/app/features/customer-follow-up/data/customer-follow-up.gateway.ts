import { Injectable, InjectionToken, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import {
  withCacheBypass,
  withCacheInvalidate,
  withInlineHandling,
  withSilentErrors,
  withSkipLoader,
} from '../../../core/http/http-context.tokens';
import { ApiService } from '../../../core/services/api.service';
import { LocationLookupsService } from '../../../core/services/location-lookups.service';
import { TeamRosterService } from '../../../core/services/team-roster.service';
import { PagedResult } from '../../../shared/models';
import { ChannelSourcesService } from '../../marketing-campaigns/services/channel-sources.service';
import { ServicesService } from '../../services/services/services.service';
import {
  BulkScheduleInput,
  BulkScheduleResult,
  CreateFollowUpLogInput,
  CreateFollowUpLogResult,
  FollowUpAccess,
  FollowUpCustomer,
  FollowUpCustomerDetails,
  FollowUpFilterParams,
  FollowUpListQuery,
  FollowUpLog,
  FollowUpLookups,
  FollowUpSettings,
  FollowUpSummary,
} from '../models/customer-follow-up.models';
import { MockCustomerFollowUpGateway } from './mock/mock-customer-follow-up.gateway';

/**
 * `api/CustomerFollowUps/*`. Two adapters share this interface — HTTP and an
 * in-memory mock — selected by `CONTRACT_MOCKS.customerFollowUps`.
 */
export interface CustomerFollowUpGateway {
  /** Any signed-in staff user; answers `canAccess: false` instead of 403. */
  access(): Observable<FollowUpAccess>;
  settings(): Observable<FollowUpSettings>;
  /** Admin. */
  updateSettings(settings: FollowUpSettings): Observable<FollowUpSettings>;
  lookups(): Observable<FollowUpLookups>;
  list(query: FollowUpListQuery): Observable<PagedResult<FollowUpCustomer>>;
  /** Same filters as the list, without queue / sort / paging. */
  summary(filters: FollowUpFilterParams): Observable<FollowUpSummary>;
  customer(customerId: number): Observable<FollowUpCustomerDetails>;
  /** Newest first. */
  logs(customerId: number, pageIndex: number, pageSize: number): Observable<PagedResult<FollowUpLog>>;
  addLog(customerId: number, input: CreateFollowUpLogInput): Observable<CreateFollowUpLogResult>;
  updateLog(logId: number, note: string): Observable<FollowUpLog>;
  deleteLog(logId: number): Observable<{ customer: FollowUpCustomer }>;
  setDoNotContact(customerId: number, doNotContact: boolean, reason: string | null): Observable<FollowUpCustomer>;
  bulkSchedule(input: BulkScheduleInput): Observable<BulkScheduleResult>;
}

const EP = API_ENDPOINTS.customerFollowUps;
const LOOKUP_PAGE_SIZE = 100;

/** Follow-ups also move the customer's dates, call counts and tickets shown elsewhere. */
const INVALIDATES = ['Customers', 'Sales', 'Support', 'Notifications'] as const;

/** Always fresh (a colleague may have just called this customer), no global spinner. */
const live = () => withSkipLoader(withCacheBypass());
/** The dialogs show the server's message themselves. */
const write = () => withInlineHandling(withCacheInvalidate([...INVALIDATES]));

@Injectable({ providedIn: 'root' })
export class HttpCustomerFollowUpGateway implements CustomerFollowUpGateway {
  private readonly api = inject(ApiService);
  private readonly roster = inject(TeamRosterService);
  private readonly services = inject(ServicesService);
  private readonly sources = inject(ChannelSourcesService);
  private readonly locations = inject(LocationLookupsService);

  access(): Observable<FollowUpAccess> {
    return this.api.get<FollowUpAccess>(EP.access, { context: withSilentErrors(live()) });
  }

  settings(): Observable<FollowUpSettings> {
    return this.api.get<FollowUpSettings>(EP.settings, { context: live() });
  }

  updateSettings(settings: FollowUpSettings): Observable<FollowUpSettings> {
    return this.api.put<FollowUpSettings>(EP.settings, settings, { context: withInlineHandling() });
  }

  /** A failed lookup only empties its own picker. */
  lookups(): Observable<FollowUpLookups> {
    const optional = <T>(source: Observable<T[]>) => source.pipe(catchError(() => of([] as T[])));
    const people = (dept: 'Sales' | 'Support') =>
      this.roster.department(dept).pipe(map((team) => team.map((m) => ({ id: m.userId, name: m.fullName }))));
    return forkJoin({
      salesPeople: people('Sales'),
      supportPeople: people('Support'),
      services: optional(
        this.services
          .list({ pageIndex: 1, pageSize: LOOKUP_PAGE_SIZE })
          .pipe(map((p) => (p?.data ?? []).map((s) => ({ id: s.id, name: s.nameAr || s.nameEn })))),
      ),
      sources: optional(this.sources.list().pipe(map((rows) => rows ?? []))),
      countries: optional(this.locations.countries()),
      governorates: optional(this.locations.governorates()),
    });
  }

  list(query: FollowUpListQuery): Observable<PagedResult<FollowUpCustomer>> {
    return this.api.get<PagedResult<FollowUpCustomer>>(EP.list, { params: { ...query }, context: withSilentErrors(live()) });
  }

  summary(filters: FollowUpFilterParams): Observable<FollowUpSummary> {
    return this.api.get<FollowUpSummary>(EP.summary, { params: { ...filters }, context: withSilentErrors(live()) });
  }

  customer(customerId: number): Observable<FollowUpCustomerDetails> {
    return this.api.get<FollowUpCustomerDetails>(EP.customer(customerId), { context: withSilentErrors(live()) });
  }

  logs(customerId: number, pageIndex: number, pageSize: number): Observable<PagedResult<FollowUpLog>> {
    return this.api.get<PagedResult<FollowUpLog>>(EP.logs(customerId), {
      params: { PageIndex: pageIndex, PageSize: pageSize },
      context: withSilentErrors(live()),
    });
  }

  addLog(customerId: number, input: CreateFollowUpLogInput): Observable<CreateFollowUpLogResult> {
    return this.api.post<CreateFollowUpLogResult>(EP.logs(customerId), input, { context: write() });
  }

  updateLog(logId: number, note: string): Observable<FollowUpLog> {
    return this.api.put<FollowUpLog>(EP.log(logId), { note }, { context: write() });
  }

  deleteLog(logId: number): Observable<{ customer: FollowUpCustomer }> {
    return this.api.delete<{ customer: FollowUpCustomer }>(EP.log(logId), { context: write() });
  }

  setDoNotContact(customerId: number, doNotContact: boolean, reason: string | null): Observable<FollowUpCustomer> {
    return this.api.put<FollowUpCustomer>(EP.doNotContact(customerId), { doNotContact, reason }, { context: write() });
  }

  bulkSchedule(input: BulkScheduleInput): Observable<BulkScheduleResult> {
    return this.api.post<BulkScheduleResult>(EP.bulkSchedule, input, { context: write() });
  }
}

export const CUSTOMER_FOLLOW_UP_GATEWAY = new InjectionToken<CustomerFollowUpGateway>('CUSTOMER_FOLLOW_UP_GATEWAY', {
  providedIn: 'root',
  factory: () => (isMocked('customerFollowUps') ? inject(MockCustomerFollowUpGateway) : inject(HttpCustomerFollowUpGateway)),
});
