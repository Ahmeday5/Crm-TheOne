import { HttpContext } from '@angular/common/http';
import {
  withCacheBypass,
  withCacheInvalidate,
  withInlineHandling,
  withSkipLoader,
} from '../../../core/http/http-context.tokens';
import { PagedResult } from '../../../shared/models/paged-result.model';

/**
 * Shared HTTP plumbing for every Marketing Hub adapter.
 *
 * - Reads never hit the HTTP cache (several people edit the same data and the
 *   hub refreshes on `MarketingChanged`) and own their spinners.
 * - Mutations keep errors inline (forms show them) and drop any cached GET of
 *   the hub + the dashboards that aggregate it.
 */
export const MARKETING_CACHE_KEYS = ['Marketing', 'Campaigns', 'Customers', 'AdminDashboard'] as const;

export function readCtx(): HttpContext {
  return withSkipLoader(withCacheBypass());
}

export function writeCtx(): HttpContext {
  return withInlineHandling(withSkipLoader(withCacheInvalidate(MARKETING_CACHE_KEYS)));
}

/** Drops null / undefined / '' and joins nothing — `ApiService` already repeats arrays. */
export function cleanParams<T extends object>(query: T | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!query) return out;
  for (const [k, v] of Object.entries(query)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v) && !v.length) continue;
    out[k] = v;
  }
  return out;
}

/** Normalizes a paged body and maps each row. */
export function mapPage<D, T>(raw: PagedResult<D> | null | undefined, map: (row: D) => T): PagedResult<T> {
  return {
    pageIndex: raw?.pageIndex ?? 1,
    pageSize: raw?.pageSize ?? 20,
    count: raw?.count ?? 0,
    data: (raw?.data ?? []).map(map),
  };
}

export function arr<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

export function num(value: unknown, fallback = 0): number {
  const n = typeof value === 'string' ? Number(value) : (value as number);
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

export function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** A 1-based paged slice (mock side) — same shape as the server. */
export function pageOf<T>(all: T[], pageIndex = 1, pageSize = 20): PagedResult<T> {
  const size = Math.min(Math.max(pageSize || 20, 1), 100);
  const index = Math.max(pageIndex || 1, 1);
  return { pageIndex: index, pageSize: size, count: all.length, data: all.slice((index - 1) * size, index * size) };
}

/** Percent 0–100 with 2 decimals; 0 when the divisor is 0 (§1.6). */
export function pct(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 10_000) / 100 : 0;
}

/** Ratio with 2 decimals; `null` when the divisor is 0 (cost per lead / buyer). */
export function ratio(value: number, divisor: number): number | null {
  return divisor ? Math.round((value / divisor) * 100) / 100 : null;
}
