import { Injectable, inject } from '@angular/core';
import { Observable, filter, merge, share } from 'rxjs';
import { AppHubService } from '../../../core/realtime/app-hub.service';
import { MarketingMockDb } from '../data/mock/marketing-mock.db';
import { MarketingArea, MarketingChangedEvent } from '../models/core.models';

/**
 * One stream of `MarketingChanged` (§28.2): the live `/hubs/app` event plus
 * the mock DB's own writes (this tab and other tabs). Stores and pages
 * subscribe to their `area` and refresh quietly.
 */
@Injectable({ providedIn: 'root' })
export class MarketingEventsService {
  private readonly hub = inject(AppHubService);
  private readonly mock = inject(MarketingMockDb);

  readonly changes$: Observable<MarketingChangedEvent> = merge(
    this.hub.on<MarketingChangedEvent>('MarketingChanged'),
    this.mock.changes$,
  ).pipe(share());

  on(...areas: MarketingArea[]): Observable<MarketingChangedEvent> {
    return this.changes$.pipe(filter((e) => areas.includes(e.area)));
  }
}
