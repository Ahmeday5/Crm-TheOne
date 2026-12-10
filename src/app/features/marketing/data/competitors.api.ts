import { Injectable, inject } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { ApiService } from '../../../core/services/api.service';
import { CompetitorDto, CompetitorRequest } from '../../sales-playbook/data/sales-playbook.dto';
import { readCtx, writeCtx } from './marketing-http.util';
import { MockLiveDataService } from './mock/mock-live-data.service';

const EP = API_ENDPOINTS.salesPlaybook;

/**
 * §24 — the competitor list is the sales playbook's (`SalesPlaybook/Competitors`,
 * already live). Marketing users with `competitors.manage` may add / edit /
 * delete. Not behind a flag: these endpoints exist today.
 */
@Injectable({ providedIn: 'root' })
export class MarketingCompetitorsApi {
  private readonly api = inject(ApiService);
  private readonly live = inject(MockLiveDataService);

  list(): Observable<CompetitorDto[]> {
    return this.api.get<CompetitorDto[] | null>(EP.competitors, { context: readCtx() }).pipe(map((rows) => rows ?? []));
  }

  create(body: CompetitorRequest): Observable<CompetitorDto> {
    return this.api.post<CompetitorDto>(EP.competitors, body, { context: writeCtx() }).pipe(tap(() => this.live.invalidate()));
  }

  update(id: number, body: CompetitorRequest): Observable<CompetitorDto> {
    return this.api.put<CompetitorDto>(EP.competitor(id), body, { context: writeCtx() }).pipe(tap(() => this.live.invalidate()));
  }

  delete(id: number): Observable<unknown> {
    return this.api.delete<unknown>(EP.competitor(id), { context: writeCtx() }).pipe(tap(() => this.live.invalidate()));
  }
}
