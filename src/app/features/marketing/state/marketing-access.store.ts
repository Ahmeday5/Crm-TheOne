import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { MarketingCoreService } from '../data/core.gateway';
import { MarketingPermission, permissionsFor } from '../marketing.permissions';
import { MarketingTitle } from '../models/common.models';
import { MyMarketingAccess } from '../models/core.models';

/**
 * The caller's Marketing Hub permissions (`GET Marketing/permissions/me`).
 * Loaded once per signed-in user; until it answers, the role's defaults
 * apply so the shell never flashes empty. The server still enforces every
 * code — this only hides what the user can't do.
 */
@Injectable({ providedIn: 'root' })
export class MarketingAccessStore {
  private readonly auth = inject(AuthService);
  private readonly core = inject(MarketingCoreService);

  private readonly access = signal<MyMarketingAccess | null>(null);
  private loaded$: Observable<MyMarketingAccess> | null = null;
  private loadedFor: string | null = null;

  readonly title = computed<MarketingTitle | null>(() => this.access()?.title ?? null);
  readonly permissions = computed<ReadonlySet<MarketingPermission>>(() => {
    const a = this.access();
    return new Set(a ? a.permissions : this.defaults());
  });
  readonly ready = computed(() => this.access() !== null);

  constructor() {
    // Another account signed in → forget the previous user's codes.
    effect(
      () => {
        const id = this.auth.currentUser()?.userId ?? null;
        if (id !== this.loadedFor) {
          this.loadedFor = id;
          this.loaded$ = null;
          this.access.set(null);
          if (id) this.load().subscribe();
        }
      },
      { allowSignalWrites: true },
    );
  }

  can(permission: MarketingPermission): boolean {
    return this.permissions().has(permission);
  }

  canAny(...codes: MarketingPermission[]): boolean {
    const set = this.permissions();
    return codes.some((c) => set.has(c));
  }

  /** Resolves once the codes are known (guards wait on it). */
  load(): Observable<MyMarketingAccess> {
    if (!this.loaded$) {
      this.loaded$ = this.core.gateway.myAccess().pipe(
        catchError(() =>
          of<MyMarketingAccess>({
            role: this.auth.currentRole() ?? 'Marketing',
            title: null,
            permissions: this.defaults(),
          }),
        ),
        tap((a) => this.access.set(a)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.loaded$;
  }

  /** After an Admin changes titles. */
  reload(): void {
    this.loaded$ = null;
    this.load().subscribe();
  }

  /** The role's default codes until/unless the server answers — none for a custom (admin-made) role. */
  private defaults(): MarketingPermission[] {
    if (this.auth.currentUser()?.customRole) return [];
    return permissionsFor(this.auth.currentRole(), null);
  }

  has$(permission: MarketingPermission): Observable<boolean> {
    return this.load().pipe(map((a) => a.permissions.includes(permission)));
  }
}
