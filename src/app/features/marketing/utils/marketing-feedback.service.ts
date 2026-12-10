import { Injectable, inject } from '@angular/core';
import { TRANSLATIONS, TranslationParams, interpolate, resolveKey } from '../../../core/i18n';
import { DialogService } from '../../../core/services/dialog.service';
import { LanguageService } from '../../../core/services/language.service';
import { ToastService } from '../../../core/services/toast.service';
import { marketingErrorMessage } from './marketing-error.util';

/**
 * One place for the hub's user feedback: translated toasts, API errors
 * (mock + live read the same — see `marketingErrorMessage`) and confirms.
 */
@Injectable({ providedIn: 'root' })
export class MarketingFeedback {
  private readonly language = inject(LanguageService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);

  t(key: string, params?: TranslationParams | null): string {
    return interpolate(resolveKey(TRANSLATIONS[this.language.lang()], key), params);
  }

  success(key: string, params?: TranslationParams): void {
    this.toast.success(this.t(key, params));
  }

  warn(key: string, params?: TranslationParams): void {
    this.toast.warning(this.t(key, params));
  }

  error(err: unknown, fallbackKey?: string): void {
    this.toast.error(this.message(err, fallbackKey));
  }

  message(err: unknown, fallbackKey?: string): string {
    return marketingErrorMessage(err, this.language.lang(), fallbackKey ? this.t(fallbackKey) : undefined);
  }

  confirmDelete(name: string): Promise<boolean> {
    return this.dialog.confirm({
      title: this.t('marketing.common.confirmDeleteTitle'),
      message: this.t('marketing.common.confirmDeleteMessage', { name }),
      confirmText: this.t('marketing.common.delete'),
      cancelText: this.t('marketing.common.cancel'),
      type: 'danger',
    });
  }

  confirm(titleKey: string, messageKey: string, params?: TranslationParams, type: 'danger' | 'warning' | 'info' = 'warning'): Promise<boolean> {
    return this.dialog.confirm({
      title: this.t(titleKey, params),
      message: this.t(messageKey, params),
      confirmText: this.t('marketing.common.confirm'),
      cancelText: this.t('marketing.common.cancel'),
      type,
    });
  }
}
