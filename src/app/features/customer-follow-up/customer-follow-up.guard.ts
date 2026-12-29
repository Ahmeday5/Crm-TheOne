import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { TRANSLATIONS, resolveKey } from '../../core/i18n';
import { LandingService } from '../../core/services/landing.service';
import { LanguageService } from '../../core/services/language.service';
import { ToastService } from '../../core/services/toast.service';
import { FollowUpAccessStore } from './state/follow-up-access.store';

/** Runs after the role guard: is the page currently open to this user? */
export const customerFollowUpGuard: CanActivateFn = (_route, state) => {
  const router = inject(Router);
  const toast = inject(ToastService);
  const landing = inject(LandingService);
  const language = inject(LanguageService);

  return inject(FollowUpAccessStore)
    .refresh()
    .pipe(
      map((access) => {
        if (access.canAccess) return true;
        toast.warning(resolveKey(TRANSLATIONS[language.lang()], 'customerFollowUp.closed'));
        return router.parseUrl(landing.homeExcept(state.url));
      }),
    );
};
