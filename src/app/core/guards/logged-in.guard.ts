import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ROLE_HOME } from '../constants/role-home.const';
import { UserRole } from '../models/auth.model';
import { departmentOf } from '../utils/role-access.util';
import { AuthService } from '../services/auth.service';

/**
 * Inverse of `authGuard`: reject access for users that are already logged in.
 * Used on `/auth/*` routes — typing `/auth/login` while authenticated bounces
 * you back to your role's home instead of forcing a re-login.
 */
export const loggedInRedirectGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) return true;

  router.navigateByUrl(homeForRole(auth.currentRole()));
  return false;
};

function homeForRole(role: UserRole | null): string {
  const dept = departmentOf(role);
  return dept ? ROLE_HOME[dept] : '/';
}
