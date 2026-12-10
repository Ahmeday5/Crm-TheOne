import { Injectable, NgZone, inject } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { fail } from '../../../../core/mocks/mock-http.util';
import { MarketingPermission, permissionsFor } from '../../marketing.permissions';
import { Attachment, MarketingTitle, UserRef } from '../../models/common.models';
import { MarketingArea, MarketingChangedEvent } from '../../models/core.models';
import { MarketingMockState, MockUser } from './marketing-mock.records';
import { MOCK_STATE_VERSION, seedMarketingMock } from './marketing-mock.seed';

const STORAGE_KEY = 'mock.marketing.v1';
const EVENT_KEY = 'mock.marketing.v1.event';

/**
 * The Marketing Hub mock "server": one state object persisted in
 * localStorage. Every read re-parses storage (another tab may have written),
 * every write persists and emits `MarketingChanged` — locally and to other
 * tabs through the `storage` event — exactly like the real `/hubs/app` event.
 *
 * Gateways must enforce the same rules as the backend contract (scope,
 * transitions, `reason` codes) through `can()` / `require()` / `fail()`.
 */
@Injectable({ providedIn: 'root' })
export class MarketingMockDb {
  private readonly auth = inject(AuthService);
  private readonly zone = inject(NgZone);
  private readonly changesSubject = new Subject<MarketingChangedEvent>();

  /** Same payload as the hub's `MarketingChanged`. */
  readonly changes$: Observable<MarketingChangedEvent> = this.changesSubject.asObservable();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key !== EVENT_KEY || !e.newValue) return;
        try {
          const evt = JSON.parse(e.newValue) as MarketingChangedEvent & { nonce?: string };
          this.zone.run(() => this.changesSubject.next({ area: evt.area, id: evt.id, changeType: evt.changeType, at: evt.at }));
        } catch {
          /* ignore malformed */
        }
      });
    }
  }

  // ─── state ───

  /** A fresh copy of the whole state (never mutate it — use `write`). */
  read(): MarketingMockState {
    const state = this.load();
    this.ensureCurrentUser(state);
    return state;
  }

  /**
   * Re-reads, lets `mutate` change the state, persists it, then emits the
   * change. Throwing inside `mutate` (e.g. `fail(...)`) aborts the write.
   */
  write<T>(
    area: MarketingArea | null,
    mutate: (state: MarketingMockState) => T,
    change?: { id?: number | string | null; changeType?: MarketingChangedEvent['changeType'] },
  ): T {
    const state = this.read();
    const result = mutate(state);
    this.persist(state);
    if (area) this.emit({ area, id: change?.id ?? null, changeType: change?.changeType ?? 'Updated', at: new Date().toISOString() });
    return result;
  }

  /** Emits an extra change (e.g. a side effect in another area). */
  emit(event: MarketingChangedEvent): void {
    this.changesSubject.next(event);
    try {
      localStorage.setItem(EVENT_KEY, JSON.stringify({ ...event, nonce: Math.random().toString(36).slice(2) }));
    } catch {
      /* quota / private mode */
    }
  }

  nextId(state: MarketingMockState, table: string): number {
    const next = (state.seq[table] ?? 1000) + 1;
    state.seq[table] = next;
    return next;
  }

  /** Wipes the mock and re-seeds (debug helper — not wired to the UI). */
  reset(): void {
    localStorage.removeItem(STORAGE_KEY);
  }

  // ─── who is calling ───

  /** The signed-in user as a mock row (added to `users` on first sight). */
  me(state: MarketingMockState = this.read()): MockUser {
    const u = this.auth.currentUser();
    const id = u?.userId ?? 'anonymous';
    return state.users.find((x) => x.id === id) ?? this.toMockUser(u);
  }

  permissions(state: MarketingMockState = this.read()): MarketingPermission[] {
    const me = this.me(state);
    return permissionsFor(me.role, me.title);
  }

  can(permission: MarketingPermission, state: MarketingMockState = this.read()): boolean {
    return this.permissions(state).includes(permission);
  }

  /** 403 unless the caller holds `permission` (§1.7). */
  require(permission: MarketingPermission, state: MarketingMockState = this.read()): void {
    if (!this.can(permission, state)) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
  }

  /** 403 unless the caller is Admin or Marketing (hub read access). */
  requireHub(state: MarketingMockState = this.read()): void {
    const role = this.me(state).role;
    if (role !== 'Admin' && role !== 'Marketing') fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
  }

  // ─── projections shared by every gateway ───

  userRef(state: MarketingMockState, id: string | null | undefined): UserRef | null {
    if (!id) return null;
    const u = state.users.find((x) => x.id === id);
    return u ? { id: u.id, fullName: u.fullName, imageUrl: u.imageUrl } : { id, fullName: '—', imageUrl: null };
  }

  attachments(state: MarketingMockState, ids: readonly number[] | null | undefined): Attachment[] {
    if (!ids?.length) return [];
    return ids.map((id) => state.media.find((m) => m.id === id)).filter((m): m is Attachment => !!m);
  }

  /** Marketing team = active Marketing users (incl. the caller when Marketing). */
  team(state: MarketingMockState): MockUser[] {
    return state.users.filter((u) => u.role === 'Marketing');
  }

  // ─── internals ───

  private load(): MarketingMockState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MarketingMockState;
        if (parsed?.version === MOCK_STATE_VERSION) return parsed;
      }
    } catch {
      /* fall through to seed */
    }
    const seeded = seedMarketingMock(this.toMockUser(this.auth.currentUser()));
    this.persist(seeded);
    return seeded;
  }

  private persist(state: MarketingMockState): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* quota — the change lives until reload */
    }
  }

  private ensureCurrentUser(state: MarketingMockState): void {
    const u = this.auth.currentUser();
    if (!u || state.users.some((x) => x.id === u.userId)) return;
    state.users.push(this.toMockUser(u));
    this.persist(state);
  }

  private toMockUser(u: ReturnType<AuthService['currentUser']>): MockUser {
    const role = u?.role ?? 'Marketing';
    return {
      id: u?.userId ?? 'anonymous',
      fullName: u?.fullName?.trim() || u?.email || 'أنا',
      imageUrl: u?.imageUrl ?? null,
      role,
      // Mock only: the signed-in marketer reviews the hub as a manager. Live,
      // an untitled marketer is `MarketingStaff` (§3.1).
      title: role === 'Marketing' ? ('MarketingManager' as MarketingTitle) : null,
    };
  }
}
