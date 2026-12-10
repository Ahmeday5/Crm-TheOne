import { reasonMessage } from '../../../core/constants/api-reasons.const';
import { ApiError } from '../../../core/models/api-response.model';

/**
 * The message to show for a failed hub call. Live errors already went through
 * `errorInterceptor`; mock errors didn't — so map the `reason` here too, and
 * both paths read the same.
 */
export function marketingErrorMessage(err: unknown, lang: 'ar' | 'en', fallback?: string): string {
  const e = (err ?? {}) as Partial<ApiError> & { error?: Partial<ApiError> };
  const apiErr: Partial<ApiError> = e.status !== undefined || e.reason ? e : (e.error ?? e);
  const mapped = reasonMessage(apiErr.reason, (apiErr.raw as { data?: Record<string, unknown> })?.data ?? (apiErr as Record<string, unknown>), lang === 'ar', apiErr.retryAfterSec);
  return mapped ?? apiErr.message ?? fallback ?? (lang === 'ar' ? 'حصلت مشكلة — جرّب تاني' : 'Something went wrong — try again');
}

/** Field errors from a 400 (`errors` map, camelCase keys). */
export function fieldErrorsOf(err: unknown): Record<string, string[]> {
  return ((err as ApiError | null)?.fieldErrors ?? {}) as Record<string, string[]>;
}

export function reasonOf(err: unknown): string | null {
  return (err as ApiError | null)?.reason ?? null;
}
