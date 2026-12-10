import { Pipe, PipeTransform, inject } from '@angular/core';
import { LanguageService } from '../../../core/services/language.service';
import { customerStatusBadgeClass, resolveCustomerStatus } from '../../leads/utils/customer-status.util';

/** `{{ 'Negotiating' | customerStatus }}` → "تفاوض" (follows the language toggle). */
@Pipe({ name: 'customerStatus', standalone: true, pure: false })
export class CustomerStatusPipe implements PipeTransform {
  private readonly lang = inject(LanguageService);

  transform(raw: string | null | undefined, fallback = '—'): string {
    return resolveCustomerStatus(raw, this.lang.lang(), fallback) || fallback;
  }
}

/** `[class]="status | customerStatusClass"` — the shared status pill colours. */
@Pipe({ name: 'customerStatusClass', standalone: true })
export class CustomerStatusClassPipe implements PipeTransform {
  transform(raw: string | null | undefined): string {
    return customerStatusBadgeClass(raw);
  }
}
