import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import {
  Idea,
  IdeaConvertInput,
  IdeaConvertResult,
  IdeaInput,
  IdeaReviewInput,
  IdeasQuery,
  IdeasSummary,
  PagedResult,
} from '../models';
import { arr, cleanParams, mapPage, pageOf, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { IdeaRecord, MarketingMockState } from './mock/marketing-mock.records';
import { normalizeDueDate } from './work.gateway';

/** §25 ideas bank — flag `marketingWork`. */
export interface MarketingIdeasGateway {
  list(query: IdeasQuery): Observable<PagedResult<Idea>>;
  summary(): Observable<IdeasSummary>;
  get(id: number): Observable<Idea>;
  create(input: IdeaInput): Observable<Idea>;
  update(id: number, input: IdeaInput): Observable<Idea>;
  remove(id: number): Observable<unknown>;
  vote(id: number): Observable<{ votesCount: number; hasVoted: boolean }>;
  unvote(id: number): Observable<{ votesCount: number; hasVoted: boolean }>;
  review(id: number, input: IdeaReviewInput): Observable<Idea>;
  convert(id: number, input: IdeaConvertInput): Observable<IdeaConvertResult>;
}

const EP = API_ENDPOINTS.marketingHub;

class HttpIdeasGateway implements MarketingIdeasGateway {
  constructor(private readonly api: ApiService) {}

  list(query: IdeasQuery): Observable<PagedResult<Idea>> {
    return this.api.get<PagedResult<Idea>>(EP.ideas, { params: cleanParams(query), context: readCtx() }).pipe(map((p) => mapPage(p, normalize)));
  }

  summary(): Observable<IdeasSummary> {
    return this.api.get<IdeasSummary>(EP.ideasSummary, { context: readCtx() });
  }

  get(id: number): Observable<Idea> {
    return this.api.get<Idea>(EP.idea(id), { context: readCtx() }).pipe(map(normalize));
  }

  create(input: IdeaInput): Observable<Idea> {
    return this.api.post<Idea>(EP.ideas, input, { context: writeCtx() }).pipe(map(normalize));
  }

  update(id: number, input: IdeaInput): Observable<Idea> {
    return this.api.put<Idea>(EP.idea(id), input, { context: writeCtx() }).pipe(map(normalize));
  }

  remove(id: number): Observable<unknown> {
    return this.api.delete(EP.idea(id), { context: writeCtx() });
  }

  vote(id: number): Observable<{ votesCount: number; hasVoted: boolean }> {
    return this.api.post(EP.ideaVote(id), {}, { context: writeCtx() });
  }

  unvote(id: number): Observable<{ votesCount: number; hasVoted: boolean }> {
    return this.api.delete(EP.ideaVote(id), { context: writeCtx() });
  }

  review(id: number, input: IdeaReviewInput): Observable<Idea> {
    return this.api.post<Idea>(EP.ideaReview(id), input, { context: writeCtx() }).pipe(map(normalize));
  }

  convert(id: number, input: IdeaConvertInput): Observable<IdeaConvertResult> {
    return this.api
      .post<IdeaConvertResult>(EP.ideaConvert(id), input, { context: writeCtx() })
      .pipe(map((r) => ({ ...r, idea: normalize(r.idea) })));
  }
}

function normalize(i: Idea): Idea {
  return {
    ...i,
    attachments: arr(i.attachments),
    permissions: i.permissions ?? { canEdit: false, canDelete: false, canReview: false, canConvert: false },
  };
}

@Injectable({ providedIn: 'root' })
export class MockIdeasGateway implements MarketingIdeasGateway {
  private readonly db = inject(MarketingMockDb);

  list(query: IdeasQuery): Observable<PagedResult<Idea>> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('ideas.create', s);
      const me = this.db.me(s).id;
      const term = query.search?.trim().toLowerCase();
      const rows = s.ideas
        .filter((i) => !i.isDeleted)
        .filter((i) => !query.status || i.status === query.status)
        .filter((i) => !query.category || i.category === query.category)
        .filter((i) => !query.mine || i.authorId === me)
        .filter((i) => !term || i.title.toLowerCase().includes(term) || (i.description ?? '').toLowerCase().includes(term))
        .sort((a, b) =>
          query.sort === 'Newest' ? b.createdAt.localeCompare(a.createdAt) : b.voterIds.length - a.voterIds.length || b.createdAt.localeCompare(a.createdAt),
        );
      return pageOf(rows.map((i) => this.toDto(s, i)), query.pageIndex, query.pageSize);
    });
  }

  summary(): Observable<IdeasSummary> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('ideas.create', s);
      const live = s.ideas.filter((i) => !i.isDeleted);
      const n = (st: Idea['status']) => live.filter((i) => i.status === st).length;
      return { new: n('New'), underReview: n('UnderReview'), approved: n('Approved'), rejected: n('Rejected'), converted: n('Converted'), total: live.length };
    }, 140);
  }

  get(id: number): Observable<Idea> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('ideas.create', s);
      return this.toDto(s, this.find(s, id));
    });
  }

  create(input: IdeaInput): Observable<Idea> {
    return mockReply(() =>
      this.db.write('ideas', (s) => {
        this.db.require('ideas.create', s);
        this.validate(input);
        const row: IdeaRecord = {
          id: this.db.nextId(s, 'ideas'),
          title: input.title.trim(),
          description: input.description?.trim() || null,
          category: input.category,
          status: 'New',
          authorId: this.db.me(s).id,
          voterIds: [],
          reviewNote: null,
          reviewedById: null,
          reviewedAt: null,
          convertedTo: null,
          attachmentIds: [...input.attachmentIds],
          createdAt: nowIso(),
          updatedAt: null,
        };
        s.ideas.push(row);
        return this.toDto(s, row);
      }, { changeType: 'Created' }),
    );
  }

  update(id: number, input: IdeaInput): Observable<Idea> {
    return mockReply(() =>
      this.db.write('ideas', (s) => {
        const i = this.find(s, id);
        if (!this.perms(s, i).canEdit) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        this.validate(input);
        Object.assign(i, {
          title: input.title.trim(),
          description: input.description?.trim() || null,
          category: input.category,
          attachmentIds: [...input.attachmentIds],
          updatedAt: nowIso(),
        });
        return this.toDto(s, i);
      }, { id }),
    );
  }

  remove(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write('ideas', (s) => {
        const i = this.find(s, id);
        if (!this.perms(s, i).canDelete) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        i.isDeleted = true;
        return null;
      }, { id, changeType: 'Deleted' }),
    );
  }

  vote(id: number): Observable<{ votesCount: number; hasVoted: boolean }> {
    return this.setVote(id, true);
  }

  unvote(id: number): Observable<{ votesCount: number; hasVoted: boolean }> {
    return this.setVote(id, false);
  }

  review(id: number, input: IdeaReviewInput): Observable<Idea> {
    return mockReply(() =>
      this.db.write('ideas', (s) => {
        this.db.require('ideas.approve', s);
        const i = this.find(s, id);
        if (i.status === 'Converted') fail(409, 'idea_closed', 'الفكرة اتحولت خلاص');
        if (input.decision === 'Rejected' && !input.note?.trim()) {
          throw { status: 400, message: 'اكتب سبب الرفض', fieldErrors: { note: ['السبب مطلوب مع الرفض'] }, reason: 'validation' };
        }
        Object.assign(i, {
          status: input.decision,
          reviewNote: input.note?.trim() || null,
          reviewedById: this.db.me(s).id,
          reviewedAt: nowIso(),
          updatedAt: nowIso(),
        });
        return this.toDto(s, i);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  convert(id: number, input: IdeaConvertInput): Observable<IdeaConvertResult> {
    return mockReply(() =>
      this.db.write('ideas', (s) => {
        this.db.require('ideas.approve', s);
        const i = this.find(s, id);
        if (i.status !== 'Approved') fail(409, 'idea_not_approved', 'لازم الفكرة تتعتمد الأول');
        if (input.target !== 'Task') fail(400, 'validation', 'التحويل لحملة متاح لما الباك اند يجهز (Campaigns API)');
        const t = input.task;
        if (!t.title?.trim()) throw { status: 400, message: 'راجع البيانات', fieldErrors: { title: ['العنوان مطلوب'] }, reason: 'validation' };
        const me = this.db.me(s);
        const taskId = this.db.nextId(s, 'tasks');
        s.tasks.push({
          id: taskId,
          title: t.title.trim(),
          description: t.description?.trim() || null,
          type: t.type,
          status: 'New',
          priority: t.priority,
          assigneeId: t.assigneeId,
          createdById: me.id,
          dueDate: normalizeDueDate(t.dueDate),
          startedAt: null,
          completedAt: null,
          projectId: t.projectId,
          campaignId: t.campaignId,
          contentId: t.contentId,
          requestId: null,
          ideaId: i.id,
          attachmentIds: [...t.attachmentIds],
          createdAt: nowIso(),
          updatedAt: null,
        });
        Object.assign(i, { status: 'Converted', convertedTo: { type: 'Task', id: taskId, title: t.title.trim() }, updatedAt: nowIso() });
        this.db.emit({ area: 'tasks', id: taskId, changeType: 'Created', at: nowIso() });
        return { idea: this.toDto(s, i), taskId, campaignId: null };
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  // ── internals ──

  private setVote(id: number, on: boolean): Observable<{ votesCount: number; hasVoted: boolean }> {
    return mockReply(
      () =>
        this.db.write('ideas', (s) => {
          this.db.require('ideas.create', s);
          const i = this.find(s, id);
          if (i.status === 'Rejected' || i.status === 'Converted') fail(409, 'idea_closed', 'الفكرة اتقفلت ومينفعش التصويت عليها');
          const me = this.db.me(s).id;
          const has = i.voterIds.includes(me);
          if (on && !has) i.voterIds.push(me);
          if (!on && has) i.voterIds = i.voterIds.filter((v) => v !== me);
          return { votesCount: i.voterIds.length, hasVoted: on };
        }, { id }),
      120,
    );
  }

  private find(s: MarketingMockState, id: number): IdeaRecord {
    const i = s.ideas.find((x) => x.id === id && !x.isDeleted);
    if (!i) fail(404, 'not_found', 'الفكرة مش موجودة');
    return i;
  }

  private validate(input: IdeaInput): void {
    const errors: Record<string, string[]> = {};
    if (!input.title?.trim()) errors['title'] = ['العنوان مطلوب'];
    else if (input.title.trim().length > 200) errors['title'] = ['العنوان أطول من 200 حرف'];
    if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };
  }

  private perms(s: MarketingMockState, i: IdeaRecord): Idea['permissions'] {
    const approve = this.db.can('ideas.approve', s);
    const mine = i.authorId === this.db.me(s).id;
    return {
      canEdit: mine && i.status === 'New',
      canDelete: (mine && i.status === 'New') || (approve && i.status !== 'Converted'),
      canReview: approve && i.status !== 'Converted',
      canConvert: approve && i.status === 'Approved',
    };
  }

  private toDto(s: MarketingMockState, i: IdeaRecord): Idea {
    return {
      id: i.id,
      title: i.title,
      description: i.description,
      category: i.category,
      status: i.status,
      author: this.db.userRef(s, i.authorId)!,
      votesCount: i.voterIds.length,
      hasVoted: i.voterIds.includes(this.db.me(s).id),
      reviewNote: i.reviewNote,
      reviewedBy: this.db.userRef(s, i.reviewedById),
      reviewedAt: i.reviewedAt,
      convertedTo: i.convertedTo,
      attachments: this.db.attachments(s, i.attachmentIds),
      permissions: this.perms(s, i),
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
    };
  }
}

/** Picks the live adapter, or the mock while `CONTRACT_MOCKS.marketingWork` is on. */
@Injectable({ providedIn: 'root' })
export class MarketingIdeasService {
  private readonly http = new HttpIdeasGateway(inject(ApiService));
  private readonly mock = inject(MockIdeasGateway);

  get gateway(): MarketingIdeasGateway {
    return isMocked('marketingWork') ? this.mock : this.http;
  }
}
