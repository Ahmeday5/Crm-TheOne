import { nowIso } from '../../../../core/mocks/mock-http.util';
import { MarketingMockState } from './marketing-mock.records';

/**
 * The mock's stand-in for the server's publishing background job (§15.3):
 * `Pending`/`Publishing` publications older than a few seconds go out, due
 * `Scheduled` ones are published, and a post whose publications all went
 * out becomes `Published` (publishedAt = the first one).
 *
 * Mutates `state`; returns true when anything changed so the caller persists
 * and emits `MarketingChanged { area: 'publications' }`.
 */
export function settlePublications(state: MarketingMockState, nextId: (table: string) => number): boolean {
  const now = Date.now();
  let changed = false;

  for (const p of state.publications) {
    if (p.isDeleted) continue;
    const due =
      ((p.status === 'Pending' || p.status === 'Publishing') && now - Date.parse(p.createdAt) > 2500) ||
      (p.status === 'Scheduled' && !!p.scheduledAt && Date.parse(p.scheduledAt) <= now);
    if (!due) continue;
    const account = state.socialAccounts.find((a) => a.id === p.socialAccountId);
    p.attempts += 1;
    if (!account?.isConnected) {
      p.status = 'Failed';
      p.errorCode = 'account_not_connected';
      p.errorMessage = 'الحساب اتفصل قبل النشر';
    } else {
      p.status = 'Published';
      p.publishedAt = nowIso();
      p.externalPostId = `${account.externalId ?? account.id}_${p.id}`;
      p.permalink = account.url ? `${account.url.replace(/\/$/, '')}/posts/${p.id}` : null;
      p.errorCode = null;
      p.errorMessage = null;
    }
    changed = true;
  }

  if (!changed) return false;

  for (const c of state.content) {
    if (c.isDeleted || c.status === 'Published') continue;
    const pubs = state.publications.filter((p) => !p.isDeleted && p.contentId === c.id && p.status !== 'Cancelled');
    if (!pubs.length || !pubs.every((p) => p.status === 'Published')) continue;
    const first = pubs.map((p) => p.publishedAt ?? '').sort()[0] || nowIso();
    c.history.push({ id: nextId('contentHistory'), fromStatus: c.status, toStatus: 'Published', byId: null, note: 'auto_published', at: nowIso() });
    c.status = 'Published';
    c.publishedAt = first;
    c.updatedAt = nowIso();
  }
  return true;
}
