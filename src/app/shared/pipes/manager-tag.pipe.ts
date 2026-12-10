import { Pipe, PipeTransform, inject } from '@angular/core';
import { TRANSLATIONS, resolveKey } from '../../core/i18n';
import { LanguageService } from '../../core/services/language.service';
import { isManagerRole } from '../../core/utils/role-access.util';

/**
 * Text form of `app-manager-badge` for places that can't hold markup
 * (`<option>`): `" · مدير"` for a department manager, `""` otherwise.
 *
 *   <option>{{ p.fullName }}{{ p.role | managerTag }}</option>
 */
@Pipe({ name: 'managerTag', standalone: true, pure: false })
export class ManagerTagPipe implements PipeTransform {
  private readonly lang = inject(LanguageService);

  transform(role: string | null | undefined): string {
    return isManagerRole(role) ? ` · ${resolveKey(TRANSLATIONS[this.lang.lang()], 'roles.managerBadge')}` : '';
  }
}
