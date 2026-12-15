import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../constants/api-endpoints.const';
import { isMocked } from '../constants/contract-mocks.const';
import { fail, mockReply } from '../mocks/mock-http.util';
import { ApiService } from '../services/api.service';
import { AppRole, AppRoleSummary, MyAccess, PermissionCatalog, RoleInput } from '../models/rbac.model';
import { RbacMockStore } from './rbac-mock.store';

/**
 * Dynamic roles & permissions (RBAC) data access — §A of
 * `docs/backend-prompt-rbac-and-marketing-routing.md`. Real HTTP adapter +
 * in-memory mock, selected by `CONTRACT_MOCKS.rbac`. The interface is the exact
 * contract, so flipping the flag swaps adapters with no other change.
 */
export interface RbacGateway {
  catalog(): Observable<PermissionCatalog>;
  myAccess(): Observable<MyAccess>;
  roles(): Observable<AppRoleSummary[]>;
  role(id: string): Observable<AppRole>;
  createRole(input: RoleInput): Observable<AppRole>;
  updateRole(id: string, input: RoleInput): Observable<AppRole>;
  deleteRole(id: string): Observable<unknown>;
  setUserRole(userId: string, roleId: string): Observable<{ id: string; roleId: string; roleName: string }>;
}

const EP = API_ENDPOINTS.rbac;

function arr<T>(v: T[] | null | undefined): T[] {
  return Array.isArray(v) ? v : [];
}

class HttpRbacGateway implements RbacGateway {
  constructor(private readonly api: ApiService) {}

  catalog(): Observable<PermissionCatalog> {
    return this.api.get<PermissionCatalog>(EP.permissionsCatalog).pipe(
      map((d) => ({ actions: arr(d.actions), actionLabels: arr(d.actionLabels), groups: arr(d.groups) })),
    );
  }

  myAccess(): Observable<MyAccess> {
    return this.api.get<MyAccess>(EP.permissionsMe).pipe(map((d) => ({ ...d, permissions: arr(d.permissions) })));
  }

  roles(): Observable<AppRoleSummary[]> {
    return this.api.get<AppRoleSummary[]>(EP.roles).pipe(map(arr));
  }

  role(id: string): Observable<AppRole> {
    return this.api.get<AppRole>(EP.role(id)).pipe(map((d) => ({ ...d, permissions: arr(d.permissions) })));
  }

  createRole(input: RoleInput): Observable<AppRole> {
    return this.api.post<AppRole>(EP.roles, input);
  }

  updateRole(id: string, input: RoleInput): Observable<AppRole> {
    return this.api.put<AppRole>(EP.role(id), input);
  }

  deleteRole(id: string): Observable<unknown> {
    return this.api.delete(EP.role(id));
  }

  setUserRole(userId: string, roleId: string): Observable<{ id: string; roleId: string; roleName: string }> {
    return this.api.put<{ id: string; roleId: string; roleName: string }>(API_ENDPOINTS.users.setRole(userId), { roleId });
  }
}

@Injectable({ providedIn: 'root' })
export class MockRbacGateway implements RbacGateway {
  private readonly store = inject(RbacMockStore);

  catalog(): Observable<PermissionCatalog> {
    return mockReply(() => this.store.catalog(), 120);
  }

  myAccess(): Observable<MyAccess> {
    return mockReply(() => this.store.myAccess(), 120);
  }

  roles(): Observable<AppRoleSummary[]> {
    return mockReply(() => this.store.roles());
  }

  role(id: string): Observable<AppRole> {
    return mockReply(() => {
      const r = this.store.role(id);
      if (!r) fail(404, 'not_found', 'الدور غير موجود');
      return r;
    });
  }

  createRole(input: RoleInput): Observable<AppRole> {
    return mockReply(() => this.store.createRole(input));
  }

  updateRole(id: string, input: RoleInput): Observable<AppRole> {
    return mockReply(() => this.store.updateRole(id, input));
  }

  deleteRole(id: string): Observable<unknown> {
    return mockReply(() => this.store.deleteRole(id));
  }

  setUserRole(userId: string, roleId: string): Observable<{ id: string; roleId: string; roleName: string }> {
    return mockReply(() => this.store.setUserRole(userId, roleId));
  }
}

/** Injectable selector — mirrors the marketing gateways' `.gateway` pattern. */
@Injectable({ providedIn: 'root' })
export class RbacService {
  private readonly api = inject(ApiService);
  private readonly mock = inject(MockRbacGateway);
  private readonly http = new HttpRbacGateway(this.api);

  get gateway(): RbacGateway {
    return isMocked('rbac') ? this.mock : this.http;
  }
}
