import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, catchError, from, of, shareReplay, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { FollowUpAccess } from '../models/customer-follow-up.models';

const CLOSED: FollowUpAccess = { canAccess: false, scope: 'None', canCreate: false, canExport: false, canManageSettings: false };

/**
 * May the signed-in user open `/customer-follow-up`? Admin and the sales
 * manager always; a sales rep only while the Admin's switch is on, so the
 * answer comes from the server. The menu and the route guard both read it.
 *
 * The gateway is imported on demand: the sidebar needs this store on every
 * page, and must not pull the whole feature into the initial bundle.
 */
@Injectable({ providedIn: 'root' })
export class FollowUpAccessStore {
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);

  private readonly state = signal<{ userId: string | null; access: FollowUpAccess } | null>(null);
  private loadedFor: string | null = null;
  private pending$: Observable<FollowUpAccess> | null = null;

  private readonly alwaysAllowed = computed(() => this.auth.seesAllOf('Sales'));

  readonly access = computed<FollowUpAccess>(() => {
    const answer = this.state();
    // An answer belongs to the account that asked for it.
    return answer && answer.userId === (this.auth.currentUser()?.userId ?? null) ? answer.access : this.fallback();
  });
  readonly canAccess = computed(() => this.access().canAccess);

  constructor() {
    // Only a rep's menu depends on the server's answer.
    effect(() => {
      const isRep = !!this.auth.currentUser() && this.auth.currentRole() === 'Sales';
      if (isRep) untracked(() => this.load().subscribe());
    });
  }

  /** The current user's access; one request per user, failures are not cached. */
  load(): Observable<FollowUpAccess> {
    const userId = this.auth.currentUser()?.userId ?? null;
    if (userId !== this.loadedFor) {
      this.loadedFor = userId;
      this.pending$ = null;
    }
    return (this.pending$ ??= this.request(userId));
  }

  /** Asks again — the switch may have moved since the last answer. */
  refresh(): Observable<FollowUpAccess> {
    this.pending$ = null;
    return this.load();
  }

  private request(userId: string | null): Observable<FollowUpAccess> {
    return from(import('../data/customer-follow-up.gateway')).pipe(
      switchMap((m) => this.injector.get(m.CUSTOMER_FOLLOW_UP_GATEWAY).access()),
      tap((access) => {
        if (this.loadedFor === userId) this.state.set({ userId, access });
      }),
      catchError(() => {
        if (this.loadedFor === userId) this.pending$ = null;
        return of(this.fallback());
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
  }

  /** Until the server answers: open for the roles that always have it, closed for the rest. */
  private fallback(): FollowUpAccess {
    if (!this.alwaysAllowed()) return CLOSED;
    return { canAccess: true, scope: 'All', canCreate: true, canExport: true, canManageSettings: this.auth.isAdmin() };
  }
}
