import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, forkJoin, of, shareReplay, switchMap, tap } from 'rxjs';
import { AccessStore } from '../../../core/services/access.store';
import { MarketingCoreService } from '../data/core.gateway';
import { TeamMemberLite } from '../models/core.models';
import { MarketingAccessStore } from './marketing-access.store';

/**
 * `GET Marketing/team/members`, loaded once and shared by every picker.
 *
 * The server opens this list to built-in hub roles and to anyone who may file
 * a request (`requests.create` — the "send it to…" picker). A custom role
 * without that code would only collect a 403 on every page, so the store
 * doesn't ask; `available` turns false and the pickers hide.
 */
@Injectable({ providedIn: 'root' })
export class TeamMembersStore {
  private readonly core = inject(MarketingCoreService);
  private readonly hubAccess = inject(MarketingAccessStore);
  private readonly rbac = inject(AccessStore);
  private cache$: Observable<TeamMemberLite[]> | null = null;

  readonly members = signal<TeamMemberLite[]>([]);
  readonly loading = signal(false);
  /** False when this user may not list the team (pickers hide themselves). */
  readonly available = signal(true);

  load(force = false): Observable<TeamMemberLite[]> {
    if (!this.cache$ || force) {
      this.loading.set(true);
      this.cache$ = forkJoin([this.hubAccess.load(), this.rbac.load()]).pipe(
        switchMap(([mine]) => {
          const allowed = !this.rbac.isCustomRole() || mine.permissions.includes('requests.create');
          this.available.set(allowed);
          return allowed ? this.core.gateway.members().pipe(catchError(() => of<TeamMemberLite[]>([]))) : of<TeamMemberLite[]>([]);
        }),
        tap((list) => {
          this.members.set(list);
          this.loading.set(false);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.cache$;
  }

  ensure(): void {
    this.load().subscribe();
  }

  byId(id: string | null | undefined): TeamMemberLite | null {
    return id ? this.members().find((m) => m.id === id) ?? null : null;
  }
}
