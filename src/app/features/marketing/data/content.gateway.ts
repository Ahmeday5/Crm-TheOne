import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { cairoDayOf, cairoToday } from '../../../core/utils/cairo-time.util';
import {
  CalendarItem,
  CalendarQuery,
  ContentCategory,
  ContentCategoryInput,
  ContentInput,
  ContentPost,
  ContentQuery,
  ContentStatus,
  ContentSummary,
  PagedResult,
  Publication,
} from '../models';
import { arr, cleanParams, mapPage, pageOf, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { ContentRecord, MarketingMockState } from './mock/marketing-mock.records';
import { settlePublications } from './mock/publishing-scheduler';

/** §12 content, categories, calendar — flag `marketingWork`. */
export interface MarketingContentGateway {
  list(query: ContentQuery): Observable<PagedResult<ContentPost>>;
  summary(): Observable<ContentSummary>;
  get(id: number): Observable<ContentPost>;
  create(input: ContentInput): Observable<ContentPost>;
  update(id: number, input: ContentInput): Observable<ContentPost>;
  remove(id: number): Observable<unknown>;
  setStatus(id: number, status: ContentStatus, note?: string | null): Observable<ContentPost>;
  approve(id: number, note?: string | null): Observable<ContentPost>;
  requestChanges(id: number, note: string): Observable<ContentPost>;
  schedule(id: number, scheduledAt: string | null): Observable<ContentPost>;
  markPublished(id: number, publishedAt?: string | null): Observable<ContentPost>;
  duplicate(id: number): Observable<ContentPost>;
  calendar(query: CalendarQuery): Observable<CalendarItem[]>;
  categories(): Observable<ContentCategory[]>;
  createCategory(input: ContentCategoryInput): Observable<ContentCategory>;
  updateCategory(id: number, input: ContentCategoryInput): Observable<ContentCategory>;
  deleteCategory(id: number): Observable<unknown>;
}

const EP = API_ENDPOINTS.marketingHub;

/** §12.2 status machine (approve / schedule / publish have their own endpoints). */
export const CONTENT_TRANSITIONS: Readonly<Record<ContentStatus, readonly ContentStatus[]>> = {
  Idea: ['Draft', 'InProgress'],
  Draft: ['Idea', 'InProgress', 'InReview'],
  InProgress: ['Draft', 'InReview'],
  InReview: ['InProgress', 'Approved'],
  Approved: ['Scheduled', 'Published', 'InProgress'],
  Scheduled: ['Published', 'Approved', 'InProgress'],
  Published: [],
};

/** Statuses `PATCH status` may move to by hand (Approved/Published go through their actions). */
export const MANUAL_CONTENT_TARGETS: readonly ContentStatus[] = ['Idea', 'Draft', 'InProgress', 'InReview', 'Scheduled', 'Approved'];

export function normalizeHashtags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.trim().replace(/^#+/, '').replace(/\s+/g, '_');
    if (!t) continue;
    const tag = `#${t}`;
    if (seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out;
}

// ───────────────────────── HTTP ─────────────────────────

class HttpContentGateway implements MarketingContentGateway {
  constructor(private readonly api: ApiService) {}

  list(query: ContentQuery): Observable<PagedResult<ContentPost>> {
    return this.api.get<PagedResult<ContentPost>>(EP.content, { params: cleanParams(query), context: readCtx() }).pipe(map((p) => mapPage(p, normalize)));
  }

  summary(): Observable<ContentSummary> {
    return this.api.get<ContentSummary>(EP.contentSummary, { context: readCtx() });
  }

  get(id: number): Observable<ContentPost> {
    return this.api.get<ContentPost>(EP.contentById(id), { context: readCtx() }).pipe(map(normalize));
  }

  create(input: ContentInput): Observable<ContentPost> {
    return this.api.post<ContentPost>(EP.content, input, { context: writeCtx() }).pipe(map(normalize));
  }

  update(id: number, input: ContentInput): Observable<ContentPost> {
    return this.api.put<ContentPost>(EP.contentById(id), input, { context: writeCtx() }).pipe(map(normalize));
  }

  remove(id: number): Observable<unknown> {
    return this.api.delete(EP.contentById(id), { context: writeCtx() });
  }

  setStatus(id: number, status: ContentStatus, note: string | null = null): Observable<ContentPost> {
    return this.api.patch<ContentPost>(EP.contentStatus(id), { status, note }, { context: writeCtx() }).pipe(map(normalize));
  }

  approve(id: number, note: string | null = null): Observable<ContentPost> {
    return this.api.post<ContentPost>(EP.contentApprove(id), { note }, { context: writeCtx() }).pipe(map(normalize));
  }

  requestChanges(id: number, note: string): Observable<ContentPost> {
    return this.api.post<ContentPost>(EP.contentRequestChanges(id), { note }, { context: writeCtx() }).pipe(map(normalize));
  }

  schedule(id: number, scheduledAt: string | null): Observable<ContentPost> {
    return this.api.patch<ContentPost>(EP.contentSchedule(id), { scheduledAt }, { context: writeCtx() }).pipe(map(normalize));
  }

  markPublished(id: number, publishedAt: string | null = null): Observable<ContentPost> {
    return this.api.post<ContentPost>(EP.contentMarkPublished(id), { publishedAt }, { context: writeCtx() }).pipe(map(normalize));
  }

  duplicate(id: number): Observable<ContentPost> {
    return this.api.post<ContentPost>(EP.contentDuplicate(id), {}, { context: writeCtx() }).pipe(map(normalize));
  }

  calendar(query: CalendarQuery): Observable<CalendarItem[]> {
    return this.api.get<CalendarItem[]>(EP.contentCalendar, { params: cleanParams(query), context: readCtx() }).pipe(map(arr));
  }

  categories(): Observable<ContentCategory[]> {
    return this.api.get<ContentCategory[]>(EP.contentCategories, { context: readCtx() }).pipe(map(arr));
  }

  createCategory(input: ContentCategoryInput): Observable<ContentCategory> {
    return this.api.post<ContentCategory>(EP.contentCategories, input, { context: writeCtx() });
  }

  updateCategory(id: number, input: ContentCategoryInput): Observable<ContentCategory> {
    return this.api.put<ContentCategory>(EP.contentCategory(id), input, { context: writeCtx() });
  }

  deleteCategory(id: number): Observable<unknown> {
    return this.api.delete(EP.contentCategory(id), { context: writeCtx() });
  }
}

function normalize(c: ContentPost): ContentPost {
  return {
    ...c,
    hashtags: arr(c.hashtags),
    platforms: arr(c.platforms),
    accounts: arr(c.accounts),
    media: arr(c.media),
    publicationsSummary: c.publicationsSummary ?? { total: 0, published: 0, failed: 0, scheduled: 0 },
    history: c.history ? arr(c.history) : undefined,
    publications: c.publications ? arr(c.publications) : undefined,
  };
}

// ───────────────────────── Mock ─────────────────────────

@Injectable({ providedIn: 'root' })
export class MockContentGateway implements MarketingContentGateway {
  private readonly db = inject(MarketingMockDb);

  list(query: ContentQuery): Observable<PagedResult<ContentPost>> {
    return mockReply(() => {
      const s = this.state();
      this.db.require('content.view', s);
      const term = query.search?.trim().toLowerCase();
      const far = '9999';
      const rows = s.content
        .filter((c) => !c.isDeleted)
        .filter((c) => !query.status || c.status === query.status)
        .filter((c) => !query.platform || c.platforms.includes(query.platform))
        .filter((c) => !query.ownerId || c.ownerId === query.ownerId)
        .filter((c) => !query.designerId || c.designerId === query.designerId)
        .filter((c) => !query.categoryId || c.categoryId === query.categoryId)
        .filter((c) => !query.campaignId || c.campaignId === query.campaignId)
        .filter((c) => !query.contentType || c.contentType === query.contentType)
        .filter((c) => !query.from || (!!c.scheduledAt && cairoDayOf(c.scheduledAt) >= query.from))
        .filter((c) => !query.to || (!!c.scheduledAt && cairoDayOf(c.scheduledAt) <= query.to))
        .filter((c) => query.overdue == null || isOverdue(c) === query.overdue)
        .filter((c) => !term || c.title.toLowerCase().includes(term) || (c.body ?? '').toLowerCase().includes(term) || c.hashtags.some((h) => h.toLowerCase().includes(term)))
        .sort((a, b) => {
          switch (query.sort) {
            case 'ScheduledAsc':
              return (a.scheduledAt ?? far).localeCompare(b.scheduledAt ?? far);
            case 'ScheduledDesc':
              return (b.scheduledAt ?? '').localeCompare(a.scheduledAt ?? '');
            case 'UpdatedDesc':
              return (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt);
            default:
              return b.createdAt.localeCompare(a.createdAt);
          }
        });
      return pageOf(rows.map((c) => this.toDto(s, c, false)), query.pageIndex, query.pageSize);
    });
  }

  summary(): Observable<ContentSummary> {
    return mockReply(() => {
      const s = this.state();
      this.db.require('content.view', s);
      const live = s.content.filter((c) => !c.isDeleted);
      const month = cairoToday().slice(0, 7);
      return {
        ideasAndDrafts: live.filter((c) => c.status === 'Idea' || c.status === 'Draft').length,
        inReview: live.filter((c) => c.status === 'InReview').length,
        approvedOrScheduled: live.filter((c) => c.status === 'Approved' || c.status === 'Scheduled').length,
        publishedThisMonth: live.filter((c) => c.status === 'Published' && !!c.publishedAt && cairoDayOf(c.publishedAt).startsWith(month)).length,
        overdue: live.filter(isOverdue).length,
      };
    }, 140);
  }

  get(id: number): Observable<ContentPost> {
    return mockReply(() => {
      const s = this.state();
      this.db.require('content.view', s);
      return this.toDto(s, this.find(s, id), true);
    });
  }

  create(input: ContentInput): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        this.validate(s, input);
        const me = this.db.me(s);
        const status: ContentStatus = input.status === 'Idea' ? 'Idea' : 'Draft';
        const row: ContentRecord = {
          id: this.db.nextId(s, 'content'),
          ...this.fields(s, input),
          status,
          publishedAt: null,
          reviewNote: null,
          approvedById: null,
          approvedAt: null,
          createdById: me.id,
          createdAt: nowIso(),
          updatedAt: null,
          history: [],
        };
        this.history(s, row, null, status, me.id, null);
        s.content.push(row);
        return this.toDto(s, row, true);
      }, { changeType: 'Created' }),
    );
  }

  update(id: number, input: ContentInput): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        const c = this.find(s, id);
        if (c.status === 'Published') fail(409, 'content_published', 'المنشور اتنشر خلاص ومينفعش يتعدل');
        this.validate(s, input);
        Object.assign(c, this.fields(s, input), { updatedAt: nowIso() });
        if (c.status === 'Approved' || c.status === 'Scheduled') {
          this.history(s, c, c.status, 'InReview', this.db.me(s).id, 'edited_after_approval');
          c.status = 'InReview';
          c.approvedById = null;
          c.approvedAt = null;
          this.cancelScheduled(s, c.id);
        }
        return this.toDto(s, c, true);
      }, { id }),
    );
  }

  remove(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        const c = this.find(s, id);
        if (c.status === 'Published') fail(409, 'content_published', 'المنشور اتنشر خلاص ومينفعش يتحذف');
        this.cancelScheduled(s, c.id);
        c.isDeleted = true;
        return null;
      }, { id, changeType: 'Deleted' }),
    );
  }

  setStatus(id: number, status: ContentStatus, note: string | null = null): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        const c = this.find(s, id);
        if (c.status === status) return this.toDto(s, c, true);
        if (!CONTENT_TRANSITIONS[c.status].includes(status) || (status === 'Approved' && c.status === 'InReview') || status === 'Published') {
          fail(409, 'invalid_status_transition', 'الانتقال ده مش مسموح من الحالة الحالية');
        }
        if (status === 'Scheduled' && (!c.scheduledAt || Date.parse(c.scheduledAt) <= Date.now())) {
          fail(400, 'schedule_required', 'حدد ميعاد نشر في المستقبل الأول');
        }
        if (c.status === 'Scheduled') this.cancelScheduled(s, c.id);
        if (status === 'InProgress' || status === 'Draft' || status === 'Idea') {
          c.approvedById = null;
          c.approvedAt = null;
        }
        this.history(s, c, c.status, status, this.db.me(s).id, note?.trim() || null);
        c.status = status;
        c.updatedAt = nowIso();
        return this.toDto(s, c, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  approve(id: number, note: string | null = null): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.approve', s);
        const c = this.find(s, id);
        if (c.status !== 'InReview') fail(409, 'invalid_status_transition', 'المنشور لازم يكون في المراجعة');
        const me = this.db.me(s).id;
        this.history(s, c, c.status, 'Approved', me, note?.trim() || null);
        Object.assign(c, { status: 'Approved', approvedById: me, approvedAt: nowIso(), reviewNote: note?.trim() || null, updatedAt: nowIso() });
        return this.toDto(s, c, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  requestChanges(id: number, note: string): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.approve', s);
        const c = this.find(s, id);
        if (!note?.trim()) throw { status: 400, message: 'اكتب المطلوب تعديله', fieldErrors: { note: ['الملاحظة مطلوبة'] }, reason: 'validation' };
        if (c.status !== 'InReview' && c.status !== 'Approved' && c.status !== 'Scheduled') {
          fail(409, 'invalid_status_transition', 'طلب التعديل متاح للمنشور اللي في المراجعة أو المعتمد');
        }
        this.cancelScheduled(s, c.id);
        this.history(s, c, c.status, 'InProgress', this.db.me(s).id, note.trim());
        Object.assign(c, { status: 'InProgress', reviewNote: note.trim(), approvedById: null, approvedAt: null, updatedAt: nowIso() });
        return this.toDto(s, c, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  schedule(id: number, scheduledAt: string | null): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        if (!this.db.can('calendar.manage', s) && !this.db.can('content.manage', s)) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        const c = this.find(s, id);
        if (c.status === 'Published') fail(409, 'content_published', 'المنشور اتنشر خلاص');
        c.scheduledAt = scheduledAt;
        c.updatedAt = nowIso();
        if (c.status === 'Scheduled') {
          if (!scheduledAt || Date.parse(scheduledAt) <= Date.now()) {
            this.cancelScheduled(s, c.id);
            this.history(s, c, 'Scheduled', 'Approved', this.db.me(s).id, 'schedule_cleared');
            c.status = 'Approved';
          } else {
            s.publications.filter((p) => p.contentId === c.id && p.status === 'Scheduled').forEach((p) => (p.scheduledAt = scheduledAt));
          }
        }
        return this.toDto(s, c, true);
      }, { id }),
    );
  }

  markPublished(id: number, publishedAt: string | null = null): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.publish', s);
        const c = this.find(s, id);
        if (c.status !== 'Approved' && c.status !== 'Scheduled') fail(409, 'content_not_approved', 'المنشور لازم يتعتمد الأول');
        this.cancelScheduled(s, c.id);
        this.history(s, c, c.status, 'Published', this.db.me(s).id, 'manual');
        Object.assign(c, { status: 'Published', publishedAt: publishedAt ?? nowIso(), updatedAt: nowIso() });
        return this.toDto(s, c, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  duplicate(id: number): Observable<ContentPost> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        const src = this.find(s, id);
        const me = this.db.me(s).id;
        const row: ContentRecord = {
          ...structuredClone(src),
          id: this.db.nextId(s, 'content'),
          title: `${src.title} (نسخة)`.slice(0, 200),
          status: 'Draft',
          scheduledAt: null,
          publishedAt: null,
          reviewNote: null,
          approvedById: null,
          approvedAt: null,
          createdById: me,
          createdAt: nowIso(),
          updatedAt: null,
          history: [],
        };
        this.history(s, row, null, 'Draft', me, `duplicate_of:${src.id}`);
        s.content.push(row);
        return this.toDto(s, row, true);
      }, { changeType: 'Created' }),
    );
  }

  calendar(query: CalendarQuery): Observable<CalendarItem[]> {
    return mockReply(() => {
      const s = this.state();
      this.db.require('content.view', s);
      const days = (Date.parse(query.to) - Date.parse(query.from)) / 86_400_000 + 1;
      if (!query.from || !query.to || days > 62 || days < 1) fail(400, 'range_too_long', 'الفترة لازم تكون 62 يوم بالكتير');
      const inRange = (iso: string | null) => !!iso && cairoDayOf(iso) >= query.from && cairoDayOf(iso) <= query.to;
      return s.content
        .filter((c) => !c.isDeleted && (inRange(c.scheduledAt) || inRange(c.publishedAt)))
        .filter((c) => !query.platform || c.platforms.includes(query.platform))
        .filter((c) => !query.accountId || c.accountIds.includes(query.accountId))
        .filter((c) => !query.status || c.status === query.status)
        .filter((c) => !query.ownerId || c.ownerId === query.ownerId)
        .map((c) => {
          const cat = s.categories.find((x) => x.id === c.categoryId && !x.isDeleted);
          const thumb = this.db.attachments(s, c.mediaIds).find((m) => m.thumbnailUrl)?.thumbnailUrl ?? null;
          return {
            id: c.id,
            title: c.title,
            status: c.status,
            platforms: [...c.platforms],
            contentType: c.contentType,
            scheduledAt: c.scheduledAt,
            publishedAt: c.publishedAt,
            owner: this.db.userRef(s, c.ownerId),
            categoryColor: cat?.color ?? null,
            isOverdue: isOverdue(c),
            thumbnailUrl: thumb,
          };
        })
        .sort((a, b) => (a.publishedAt ?? a.scheduledAt ?? '').localeCompare(b.publishedAt ?? b.scheduledAt ?? ''));
    });
  }

  categories(): Observable<ContentCategory[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('content.view', s);
      return s.categories
        .filter((c) => !c.isDeleted)
        .map((c) => ({ id: c.id, name: c.name, color: c.color, postsCount: s.content.filter((p) => !p.isDeleted && p.categoryId === c.id).length }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    }, 120);
  }

  createCategory(input: ContentCategoryInput): Observable<ContentCategory> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        this.validateCategory(s, input, null);
        const row = { id: this.db.nextId(s, 'categories'), name: input.name.trim(), color: input.color };
        s.categories.push(row);
        return { ...row, postsCount: 0 };
      }),
    );
  }

  updateCategory(id: number, input: ContentCategoryInput): Observable<ContentCategory> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        const c = s.categories.find((x) => x.id === id && !x.isDeleted);
        if (!c) fail(404, 'not_found', 'التصنيف مش موجود');
        this.validateCategory(s, input, id);
        c.name = input.name.trim();
        c.color = input.color;
        return { id: c.id, name: c.name, color: c.color, postsCount: s.content.filter((p) => !p.isDeleted && p.categoryId === id).length };
      }),
    );
  }

  deleteCategory(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write('content', (s) => {
        this.db.require('content.manage', s);
        const c = s.categories.find((x) => x.id === id && !x.isDeleted);
        if (!c) fail(404, 'not_found', 'التصنيف مش موجود');
        const postsCount = s.content.filter((p) => !p.isDeleted && p.categoryId === id).length;
        if (postsCount) throw { status: 409, message: 'التصنيف مستخدم', reason: 'category_in_use', raw: { data: { reason: 'category_in_use', postsCount } } };
        c.isDeleted = true;
        return null;
      }),
    );
  }

  // ── internals ──

  /** Reads state after letting the mock publishing "job" run (§15.3). */
  private state(): MarketingMockState {
    const peek = this.db.read();
    if (settlePublications(structuredClone(peek), () => 0)) {
      this.db.write('publications', (s) => settlePublications(s, (t) => this.db.nextId(s, t)));
      this.db.emit({ area: 'content', id: null, changeType: 'StatusChanged', at: nowIso() });
      return this.db.read();
    }
    return peek;
  }

  private find(s: MarketingMockState, id: number): ContentRecord {
    const c = s.content.find((x) => x.id === id && !x.isDeleted);
    if (!c) fail(404, 'not_found', 'المنشور مش موجود');
    return c;
  }

  private fields(s: MarketingMockState, input: ContentInput) {
    return {
      title: input.title.trim(),
      idea: input.idea?.trim() || null,
      body: input.body?.trim() || null,
      hashtags: normalizeHashtags(input.hashtags),
      platforms: [...new Set(input.platforms)],
      accountIds: [...new Set(input.accountIds)],
      categoryId: input.categoryId,
      contentType: input.contentType,
      ownerId: input.ownerId,
      designerId: input.designerId,
      campaignId: input.campaignId,
      campaignName: input.campaignId ? s.content.find((c) => c.campaignId === input.campaignId)?.campaignName ?? null : null,
      scheduledAt: input.scheduledAt,
      mediaIds: [...input.mediaIds],
    };
  }

  private validate(s: MarketingMockState, input: ContentInput): void {
    const errors: Record<string, string[]> = {};
    if (!input.title?.trim()) errors['title'] = ['العنوان مطلوب'];
    else if (input.title.trim().length > 200) errors['title'] = ['العنوان أطول من 200 حرف'];
    if (input.categoryId && !s.categories.some((c) => c.id === input.categoryId && !c.isDeleted)) errors['categoryId'] = ['التصنيف مش موجود'];
    if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };
    for (const id of input.accountIds) {
      const a = s.socialAccounts.find((x) => x.id === id && !x.isDeleted);
      if (!a || !input.platforms.includes(a.platform)) fail(400, 'account_platform_mismatch', 'الحساب المختار مش من المنصات المحددة');
    }
  }

  private validateCategory(s: MarketingMockState, input: ContentCategoryInput, id: number | null): void {
    if (!input.name?.trim()) throw { status: 400, message: 'الاسم مطلوب', fieldErrors: { name: ['الاسم مطلوب'] }, reason: 'validation' };
    if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) throw { status: 400, message: 'اللون غلط', fieldErrors: { color: ['اللون لازم يكون #RRGGBB'] }, reason: 'validation' };
    const dup = s.categories.some((c) => !c.isDeleted && c.id !== id && c.name.trim().toLowerCase() === input.name.trim().toLowerCase());
    if (dup) fail(409, 'duplicate_name', 'الاسم ده موجود قبل كده');
  }

  private cancelScheduled(s: MarketingMockState, contentId: number): void {
    s.publications
      .filter((p) => p.contentId === contentId && (p.status === 'Scheduled' || p.status === 'Pending'))
      .forEach((p) => (p.status = 'Cancelled'));
  }

  private history(s: MarketingMockState, c: ContentRecord, from: ContentStatus | null, to: ContentStatus, byId: string | null, note: string | null): void {
    c.history.push({ id: this.db.nextId(s, 'contentHistory'), fromStatus: from, toStatus: to, byId, note, at: nowIso() });
  }

  private toDto(s: MarketingMockState, c: ContentRecord, detail: boolean): ContentPost {
    const cat = s.categories.find((x) => x.id === c.categoryId && !x.isDeleted);
    const pubs = s.publications.filter((p) => !p.isDeleted && p.contentId === c.id);
    return {
      id: c.id,
      title: c.title,
      idea: c.idea,
      body: c.body,
      hashtags: [...c.hashtags],
      platforms: [...c.platforms],
      accounts: c.accountIds
        .map((id) => s.socialAccounts.find((a) => a.id === id && !a.isDeleted))
        .filter((a): a is NonNullable<typeof a> => !!a)
        .map((a) => ({ id: a.id, name: a.name, platform: a.platform, isConnected: a.isConnected })),
      categoryId: cat ? cat.id : null,
      categoryName: cat?.name ?? null,
      categoryColor: cat?.color ?? null,
      contentType: c.contentType,
      status: c.status,
      owner: this.db.userRef(s, c.ownerId),
      designer: this.db.userRef(s, c.designerId),
      campaignId: c.campaignId,
      campaignName: c.campaignName,
      scheduledAt: c.scheduledAt,
      publishedAt: c.publishedAt,
      media: this.db.attachments(s, c.mediaIds),
      isOverdue: isOverdue(c),
      reviewNote: c.reviewNote,
      approvedBy: this.db.userRef(s, c.approvedById),
      approvedAt: c.approvedAt,
      publicationsSummary: {
        total: pubs.filter((p) => p.status !== 'Cancelled').length,
        published: pubs.filter((p) => p.status === 'Published').length,
        failed: pubs.filter((p) => p.status === 'Failed').length,
        scheduled: pubs.filter((p) => p.status === 'Scheduled').length,
      },
      createdBy: this.db.userRef(s, c.createdById),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      history: detail
        ? c.history.map((h) => ({ id: h.id, fromStatus: h.fromStatus, toStatus: h.toStatus, by: this.db.userRef(s, h.byId), note: h.note, at: h.at }))
        : undefined,
      publications: detail ? pubs.map((p) => toPublication(s, p, this.db)) : undefined,
    };
  }
}

function isOverdue(c: Pick<ContentRecord, 'scheduledAt' | 'status'>): boolean {
  return !!c.scheduledAt && Date.parse(c.scheduledAt) < Date.now() && c.status !== 'Published';
}

export function toPublication(s: MarketingMockState, p: MarketingMockState['publications'][number], db: MarketingMockDb): Publication {
  const a = s.socialAccounts.find((x) => x.id === p.socialAccountId);
  return {
    id: p.id,
    contentId: p.contentId,
    socialAccountId: p.socialAccountId,
    accountName: a?.name ?? '—',
    platform: a?.platform ?? 'Other',
    status: p.status,
    scheduledAt: p.scheduledAt,
    publishedAt: p.publishedAt,
    externalPostId: p.externalPostId,
    permalink: p.permalink,
    errorCode: p.errorCode,
    errorMessage: p.errorMessage,
    attempts: p.attempts,
    createdBy: db.userRef(s, p.createdById),
    createdAt: p.createdAt,
  };
}

/** Picks the live adapter, or the mock while `CONTRACT_MOCKS.marketingWork` is on. */
@Injectable({ providedIn: 'root' })
export class MarketingContentService {
  private readonly http = new HttpContentGateway(inject(ApiService));
  private readonly mock = inject(MockContentGateway);

  get gateway(): MarketingContentGateway {
    return isMocked('marketingWork') ? this.mock : this.http;
  }
}
