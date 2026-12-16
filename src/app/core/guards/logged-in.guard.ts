import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { LandingService } from '../services/landing.service';

/**
 * Inverse of `authGuard`: reject access for users that are already logged in.
 * Used on `/auth/*` routes — typing `/auth/login` while authenticated bounces
 * you back to your start page instead of forcing a re-login.
 */
export const loggedInRedirectGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const landing = inject(LandingService);

  if (!auth.isLoggedIn()) return true;
  return landing.home$().pipe(map((home) => router.parseUrl(home)));
};
