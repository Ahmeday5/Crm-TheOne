/** Department-level roles — every staff page, nav entry and guard is written against these. */
export type BaseRole =
  | 'Admin'
  | 'Developer'
  | 'Sales'
  | 'Marketing'
  | 'Support'
  /** External: the customer who owns a project — sees only the client portal. */
  | 'Client';

/** The four staff departments that have a manager role. */
export type Department = 'Sales' | 'Support' | 'Developer' | 'Marketing';

/**
 * Department managers: work every page of their department like its staff,
 * but see and edit the whole department's data (Admin-like, scoped).
 * Map them with `departmentOf()` — see `core/utils/role-access.util.ts`.
 */
export type ManagerRole = 'SalesManager' | 'SupportManager' | 'DeveloperManager' | 'MarketingManager';

/** Backend roles — keep in sync with `roles.const.ts`. */
export type UserRole = BaseRole | ManagerRole;

/** Body of POST /Auth/login */
export interface LoginRequest {
  email: string;
  password: string;
}

/** Body of POST /Auth/refresh-token */
export interface RefreshTokenRequest {
  refreshToken: string;
}

/**
 * Inner `data` payload for both login and refresh-token endpoints.
 * The outer `{ statusCode, message, data }` envelope is unwrapped by `ApiService`.
 */
export interface AuthResponseData {
  isSuccess: boolean;
  message: string;
  accessToken: string;
  refreshToken: string;
  role: UserRole;
  userId: string;
  email: string;
  /** Server-relative profile image path, `null` when the user has none. */
  imageUrl?: string | null;
}

/** What the rest of the app reads from `AuthService.currentUser()`. */
export interface User {
  userId: string;
  email: string;
  role: UserRole;
  /**
   * Admin-created RBAC role this user holds (e.g. `GraphicDesigner`), when it
   * isn't one of the built-in roles. `role` then carries the role's department
   * (what guards/menus understand) and this name marks the user as permission-
   * driven: menus and guards follow `Rbac/permissions/me`, not the role name.
   */
  customRole?: string | null;
  fullName?: string | null;
  phone?: string | null;
  /** Server-relative profile image path — resolve with `resolveAssetUrl`. */
  imageUrl?: string | null;
}

/** Tokens returned by login / refresh — consumed by the auth interceptor. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
