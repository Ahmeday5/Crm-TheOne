import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { Attachment, ContentPost, PlatformRule, PlatformViolation, Publication, PublishInput, SocialPlatform } from '../models';
import { toPublication } from './content.gateway';
import { arr, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';

/** §15 publishing — flag `marketingPublishing`. */
export interface MarketingPublishingGateway {
  rules(): Observable<PlatformRule[]>;
  publish(contentId: number, input: PublishInput): Observable<Publication[]>;
  publications(contentId: number): Observable<Publication[]>;
  retry(publicationId: number): Observable<Publication>;
  cancel(publicationId: number): Observable<Publication>;
}

const EP = API_ENDPOINTS.marketingHub;

/** §15.1 — the server's rules, mirrored for the mock and as a fallback. */
export const DEFAULT_PLATFORM_RULES: readonly PlatformRule[] = [
  { platform: 'Instagram', maxTextLength: 2200, maxHashtags: 30, requiresMedia: true, videoOnly: false, maxImages: 10, maxVideoSeconds: 900, allowedMediaKinds: ['Image', 'Video'], supportsPublishing: true, supportsScheduling: true },
  { platform: 'Facebook', maxTextLength: 63206, maxHashtags: null, requiresMedia: false, videoOnly: false, maxImages: 10, maxVideoSeconds: 14400, allowedMediaKinds: ['Image', 'Video'], supportsPublishing: true, supportsScheduling: true },
  { platform: 'TikTok', maxTextLength: 2200, maxHashtags: null, requiresMedia: true, videoOnly: true, maxImages: 0, maxVideoSeconds: 600, allowedMediaKinds: ['Video'], supportsPublishing: true, supportsScheduling: false },
  { platform: 'X', maxTextLength: 280, maxHashtags: null, requiresMedia: false, videoOnly: false, maxImages: 4, maxVideoSeconds: 140, allowedMediaKinds: ['Image', 'Video'], supportsPublishing: true, supportsScheduling: false },
  { platform: 'LinkedIn', maxTextLength: 3000, maxHashtags: null, requiresMedia: false, videoOnly: false, maxImages: 9, maxVideoSeconds: 600, allowedMediaKinds: ['Image', 'Video'], supportsPublishing: true, supportsScheduling: false },
  { platform: 'YouTube', maxTextLength: 5000, maxHashtags: 15, requiresMedia: true, videoOnly: true, maxImages: 0, maxVideoSeconds: 43200, allowedMediaKinds: ['Video'], supportsPublishing: true, supportsScheduling: true },
];

/** The text that goes out: body + blank line + hashtags (§15.3). */
export function publishText(post: Pick<ContentPost, 'body' | 'hashtags'>): string {
  const tags = post.hashtags.join(' ');
  return [post.body ?? '', tags].filter(Boolean).join('\n\n');
}

/**
 * Client-side pre-check of §15.3 platform rules. The server re-checks and
 * answers `platform_rule_violation` with the same `rule` keys.
 */
export function checkPlatformRules(
  post: Pick<ContentPost, 'body' | 'hashtags'> & { media: Attachment[] },
  targets: { socialAccountId: number; platform: SocialPlatform }[],
  rules: readonly PlatformRule[],
  ar = true,
): PlatformViolation[] {
  const text = publishText(post);
  const images = post.media.filter((m) => m.kind === 'Image');
  const videos = post.media.filter((m) => m.kind === 'Video');
  const out: PlatformViolation[] = [];
  for (const t of targets) {
    const r = rules.find((x) => x.platform === t.platform);
    if (!r) continue;
    const add = (rule: PlatformViolation['rule'], msgAr: string, msgEn: string) =>
      out.push({ socialAccountId: t.socialAccountId, platform: t.platform, rule, message: ar ? msgAr : msgEn });
    if (r.maxTextLength !== null && text.length > r.maxTextLength) add('maxTextLength', `النص أطول من ${r.maxTextLength} حرف`, `Text is longer than ${r.maxTextLength} characters`);
    if (r.maxHashtags !== null && post.hashtags.length > r.maxHashtags) add('maxHashtags', `الهاشتاجات أكتر من ${r.maxHashtags}`, `More than ${r.maxHashtags} hashtags`);
    if (r.requiresMedia && !post.media.length) add('requiresMedia', 'المنصة دي محتاجة صورة أو فيديو', 'This platform needs an image or a video');
    if (r.videoOnly && post.media.length && !videos.length) add('videoOnly', 'المنصة دي بتقبل فيديو بس', 'This platform accepts video only');
    if (r.maxImages !== null && images.length > r.maxImages && !r.videoOnly) add('maxImages', `الصور أكتر من ${r.maxImages}`, `More than ${r.maxImages} images`);
    const longest = Math.max(0, ...videos.map((v) => v.durationSeconds ?? 0));
    if (r.maxVideoSeconds !== null && longest > r.maxVideoSeconds) add('maxVideoSeconds', `الفيديو أطول من ${Math.round(r.maxVideoSeconds / 60)} دقيقة`, `Video longer than ${Math.round(r.maxVideoSeconds / 60)} min`);
    if (post.media.some((m) => !r.allowedMediaKinds.includes(m.kind)) && !r.videoOnly) add('mediaKind', 'نوع ملف مش مدعوم على المنصة دي', 'A media type this platform doesn’t support');
  }
  return out;
}

class HttpPublishingGateway implements MarketingPublishingGateway {
  constructor(private readonly api: ApiService) {}

  rules(): Observable<PlatformRule[]> {
    return this.api.get<PlatformRule[]>(EP.platformRules, { context: readCtx() }).pipe(map(arr));
  }

  publish(contentId: number, input: PublishInput): Observable<Publication[]> {
    return this.api.post<Publication[]>(EP.contentPublish(contentId), input, { context: writeCtx() }).pipe(map(arr));
  }

  publications(contentId: number): Observable<Publication[]> {
    return this.api.get<Publication[]>(EP.contentPublications(contentId), { context: readCtx() }).pipe(map(arr));
  }

  retry(publicationId: number): Observable<Publication> {
    return this.api.post<Publication>(EP.publicationRetry(publicationId), {}, { context: writeCtx() });
  }

  cancel(publicationId: number): Observable<Publication> {
    return this.api.post<Publication>(EP.publicationCancel(publicationId), {}, { context: writeCtx() });
  }
}

@Injectable({ providedIn: 'root' })
export class MockPublishingGateway implements MarketingPublishingGateway {
  private readonly db = inject(MarketingMockDb);

  rules(): Observable<PlatformRule[]> {
    return mockReply(() => {
      this.db.requireHub();
      return DEFAULT_PLATFORM_RULES.map((r) => ({ ...r, allowedMediaKinds: [...r.allowedMediaKinds] }));
    }, 100);
  }

  publish(contentId: number, input: PublishInput): Observable<Publication[]> {
    return mockReply(() =>
      this.db.write('publications', (s) => {
        this.db.require('content.publish', s);
        const c = s.content.find((x) => x.id === contentId && !x.isDeleted);
        if (!c) fail(404, 'not_found', 'المنشور مش موجود');
        if (c.status !== 'Approved' && c.status !== 'Scheduled') fail(409, 'content_not_approved', 'المنشور لازم يتعتمد الأول');
        if (!input.socialAccountIds.length) throw { status: 400, message: 'اختار حساب', fieldErrors: { socialAccountIds: ['اختار حساب واحد على الأقل'] }, reason: 'validation' };
        if (input.mode === 'Scheduled' && (!input.scheduledAt || Date.parse(input.scheduledAt) < Date.now() + 10 * 60_000)) {
          fail(400, 'schedule_required', 'ميعاد الجدولة لازم يكون بعد 10 دقايق على الأقل');
        }
        const targets = input.socialAccountIds.map((id) => {
          const a = s.socialAccounts.find((x) => x.id === id && !x.isDeleted);
          if (!a || !a.isConnected) fail(400, 'account_not_connected', 'الحساب مش مربوط');
          if (!c.platforms.includes(a.platform)) fail(400, 'account_platform_mismatch', 'الحساب مش من منصات المنشور');
          return { socialAccountId: a.id, platform: a.platform };
        });
        const violations = checkPlatformRules(
          { body: c.body, hashtags: c.hashtags, media: this.db.attachments(s, c.mediaIds) },
          targets,
          DEFAULT_PLATFORM_RULES,
        );
        if (violations.length) {
          throw { status: 400, message: 'المنشور مش مطابق لقواعد المنصة', reason: 'platform_rule_violation', raw: { data: { reason: 'platform_rule_violation', violations } } };
        }
        const me = this.db.me(s).id;
        const now = nowIso();
        const created = targets.map((t) => {
          // re-publishing to the same account replaces its open publication
          s.publications
            .filter((p) => p.contentId === c.id && p.socialAccountId === t.socialAccountId && (p.status === 'Scheduled' || p.status === 'Pending' || p.status === 'Failed'))
            .forEach((p) => (p.status = 'Cancelled'));
          const row = {
            id: this.db.nextId(s, 'publications'),
            contentId: c.id,
            socialAccountId: t.socialAccountId,
            status: input.mode === 'Now' ? ('Pending' as const) : ('Scheduled' as const),
            scheduledAt: input.mode === 'Scheduled' ? input.scheduledAt : null,
            publishedAt: null,
            externalPostId: null,
            permalink: null,
            errorCode: null,
            errorMessage: null,
            attempts: 0,
            createdById: me,
            createdAt: now,
          };
          s.publications.push(row);
          return row;
        });
        if (input.mode === 'Scheduled' && c.status !== 'Scheduled') {
          c.history.push({ id: this.db.nextId(s, 'contentHistory'), fromStatus: c.status, toStatus: 'Scheduled', byId: me, note: null, at: now });
          c.status = 'Scheduled';
          c.scheduledAt = input.scheduledAt;
          c.updatedAt = now;
        }
        this.db.emit({ area: 'content', id: c.id, changeType: 'StatusChanged', at: now });
        return created.map((p) => toPublication(s, p, this.db));
      }, { id: contentId, changeType: 'Created' }),
    );
  }

  publications(contentId: number): Observable<Publication[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('content.view', s);
      return s.publications.filter((p) => !p.isDeleted && p.contentId === contentId).map((p) => toPublication(s, p, this.db));
    });
  }

  retry(publicationId: number): Observable<Publication> {
    return mockReply(() =>
      this.db.write('publications', (s) => {
        this.db.require('content.publish', s);
        const p = s.publications.find((x) => x.id === publicationId);
        if (!p) fail(404, 'not_found', 'النشر مش موجود');
        if (p.status !== 'Failed') fail(409, 'invalid_status_transition', 'إعادة المحاولة للنشر الفاشل بس');
        Object.assign(p, { status: 'Pending', createdAt: nowIso(), errorCode: null, errorMessage: null });
        return toPublication(s, p, this.db);
      }, { id: publicationId, changeType: 'StatusChanged' }),
    );
  }

  cancel(publicationId: number): Observable<Publication> {
    return mockReply(() =>
      this.db.write('publications', (s) => {
        this.db.require('content.publish', s);
        const p = s.publications.find((x) => x.id === publicationId);
        if (!p) fail(404, 'not_found', 'النشر مش موجود');
        if (p.status !== 'Scheduled' && p.status !== 'Pending') fail(409, 'invalid_status_transition', 'الإلغاء للنشر المجدول أو المستني بس');
        p.status = 'Cancelled';
        const c = s.content.find((x) => x.id === p.contentId);
        const stillScheduled = s.publications.some((x) => x.contentId === p.contentId && x.status === 'Scheduled');
        if (c && c.status === 'Scheduled' && !stillScheduled) {
          c.history.push({ id: this.db.nextId(s, 'contentHistory'), fromStatus: 'Scheduled', toStatus: 'Approved', byId: this.db.me(s).id, note: 'schedule_cancelled', at: nowIso() });
          c.status = 'Approved';
        }
        return toPublication(s, p, this.db);
      }, { id: publicationId, changeType: 'StatusChanged' }),
    );
  }
}

/** Picks the live adapter, or the mock while `CONTRACT_MOCKS.marketingPublishing` is on. */
@Injectable({ providedIn: 'root' })
export class MarketingPublishingService {
  private readonly http = new HttpPublishingGateway(inject(ApiService));
  private readonly mock = inject(MockPublishingGateway);

  get gateway(): MarketingPublishingGateway {
    return isMocked('marketingPublishing') ? this.mock : this.http;
  }
}
