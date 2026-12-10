import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { API_ENDPOINTS } from '../constants/api-endpoints.const';
import { CACHE_TTL } from '../constants/cache-policy.const';
import { withCache, withSilentErrors, withSkipLoader } from '../http/http-context.tokens';
import { Department, UserRole } from '../models/auth.model';
import { isManagerRole } from '../utils/role-access.util';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

/** One person on a department roster (`GET Auth/sales|support|developers|marketing`). */
export interface TeamMember {
  userId: string;
  fullName: string;
  email: string | null;
  role: UserRole;
  imageUrl: string | null;
  /** The department's manager — rosters include them since the managers release. */
  isManager: boolean;
}

interface RosterRow {
  userId: string;
  fullName?: string | null;
  email?: string | null;
  role?: string | null;
  imageUrl?: string | null;
}

const ROSTER_ENDPOINT: Readonly<Record<Department, string>> = {
  Sales: API_ENDPOINTS.auth.sales,
  Support: API_ENDPOINTS.auth.support,
  Developer: API_ENDPOINTS.auth.developers,
  Marketing: API_ENDPOINTS.auth.marketing,
};

/**
 * Department rosters for the "employee" pickers. Admin picks from everyone;
 * a manager picks from their own department (the server scopes the data
 * the same way, so a picker never offers someone who'd return nothing).
 */
@Injectable({ providedIn: 'root' })
export class TeamRosterService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  /** Everyone on `dept`'s roster, manager first, then by name. */
  department(dept: Department): Observable<TeamMember[]> {
    return this.api
      .get<RosterRow[] | null>(ROSTER_ENDPOINT[dept], {
        context: withSilentErrors(withSkipLoader(withCache({ ttlMs: CACHE_TTL.MEDIUM }))),
      })
      .pipe(
        map((rows) => (Array.isArray(rows) ? rows : []).map(toMember).sort(byManagerThenName)),
        catchError(() => of([] as TeamMember[])),
      );
  }

  /**
   * The people the signed-in user may filter by: every staff member for
   * Admin (`GetAllUsers`), their department for a manager, nobody otherwise.
   */
  myScope(): Observable<TeamMember[]> {
    const role = this.auth.currentRole();
    if (role === 'Admin') {
      return this.api
        .get<RosterRow[] | null>(API_ENDPOINTS.users.list, {
          context: withSilentErrors(withSkipLoader(withCache({ ttlMs: CACHE_TTL.MEDIUM }))),
        })
        .pipe(
          map((rows) => (Array.isArray(rows) ? rows : []).map(toMember).filter((m) => m.role !== 'Client').sort(byManagerThenName)),
          catchError(() => of([] as TeamMember[])),
        );
    }
    const dept = this.auth.department();
    if (isManagerRole(role) && dept && dept !== 'Admin' && dept !== 'Client') return this.department(dept);
    return of([]);
  }
}

function toMember(r: RosterRow): TeamMember {
  const role = (r.role ?? '') as UserRole;
  return {
    userId: r.userId,
    fullName: r.fullName?.trim() || r.email || '—',
    email: r.email ?? null,
    role,
    imageUrl: r.imageUrl ?? null,
    isManager: isManagerRole(role),
  };
}

function byManagerThenName(a: TeamMember, b: TeamMember): number {
  return Number(b.isManager) - Number(a.isManager) || a.fullName.localeCompare(b.fullName, 'ar');
}
