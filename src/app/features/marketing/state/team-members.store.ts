import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, of, shareReplay, tap } from 'rxjs';
import { MarketingCoreService } from '../data/core.gateway';
import { TeamMemberLite } from '../models/core.models';

/** `GET Marketing/team/members`, loaded once and shared by every picker. */
@Injectable({ providedIn: 'root' })
export class TeamMembersStore {
  private readonly core = inject(MarketingCoreService);
  private cache$: Observable<TeamMemberLite[]> | null = null;

  readonly members = signal<TeamMemberLite[]>([]);
  readonly loading = signal(false);

  load(force = false): Observable<TeamMemberLite[]> {
    if (!this.cache$ || force) {
      this.loading.set(true);
      this.cache$ = this.core.gateway.members().pipe(
        catchError(() => of<TeamMemberLite[]>([])),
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
