import { Injectable, signal } from '@angular/core';
import { HubBadge } from '../layout/marketing-nav.const';

/**
 * Counters on the hub sidebar (new requests, posts awaiting approval,
 * pending expenses, unread social messages, my overdue tasks). Each value
 * comes from its area's `summary` endpoint — `MarketingBadgesLoader` fills
 * them and refreshes on `MarketingChanged`.
 */
@Injectable({ providedIn: 'root' })
export class MarketingBadgesStore {
  private readonly counts = signal<Readonly<Record<HubBadge, number>>>({
    requests: 0,
    content: 0,
    expenses: 0,
    tasks: 0,
  });

  readonly all = this.counts.asReadonly();

  set(badge: HubBadge, value: number): void {
    this.counts.update((c) => (c[badge] === value ? c : { ...c, [badge]: Math.max(0, value || 0) }));
  }
}
