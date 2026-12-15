import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { cairoToday } from '../../../core/utils/cairo-time.util';
import {
  AcceptRequestInput,
  DeliverRequestInput,
  MarketingRequest,
  MarketingRequestStatus,
  MarketingRequestType,
  MarketingTaskType,
  PagedResult,
  RequestInput,
  RequestsQuery,
  RequestsSummary,
  RequestTimelineAction,
} from '../models';
import { arr, cleanParams, mapPage, pageOf, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { MarketingMockState, RequestRecord } from './mock/marketing-mock.records';
import { normalizeDueDate } from './work.gateway';

/** §11 marketing requests — flag `marketingWork`. */
export interface MarketingRequestsGateway {
  list(query: RequestsQuery): Observable<PagedResult<MarketingRequest>>;
  summary(query?: Pick<RequestsQuery, 'mine'>): Observable<RequestsSummary>;
  get(id: number): Observable<MarketingRequest>;
  create(input: RequestInput): Observable<MarketingRequest>;
  update(id: number, input: RequestInput): Observable<MarketingRequest>;
  accept(id: number, input: AcceptRequestInput): Observable<MarketingRequest>;
  start(id: number): Observable<MarketingRequest>;
  deliver(id: number, input: DeliverRequestInput): Observable<MarketingRequest>;
  reject(id: number, reason: string): Observable<MarketingRequest>;
  cancel(id: number, reason: string | null): Observable<MarketingRequest>;
  comment(id: number, text: string): Observable<MarketingRequest>;
}

const EP = API_ENDPOINTS.marketingHub;

/** §11.2 request type → the task type `accept` creates. */
export const REQUEST_TASK_TYPE: Readonly<Record<MarketingRequestType, MarketingTaskType>> = {
  Design: 'GraphicDesign',
  Brochure: 'GraphicDesign',
  AdCampaign: 'CampaignManagement',
  Video: 'VideoEditing',
  Content: 'ContentWriting',
  NewServiceAnnouncement: 'ContentWriting',
  Other: 'Other',
};

/** §11.2 allowed transitions (anything else → 409 `invalid_status_transition`). */
export const REQUEST_TRANSITIONS: Readonly<Record<MarketingRequestStatus, readonly MarketingRequestStatus[]>> = {
  New: ['Accepted', 'Rejected', 'Cancelled'],
  Accepted: ['InProgress', 'Delivered', 'Cancelled'],
  InProgress: ['Delivered'],
  Delivered: [],
  Rejected: [],
  Cancelled: [],
};

// ───────────────────────── HTTP ─────────────────────────

class HttpRequestsGateway implements MarketingRequestsGateway {
  constructor(private readonly api: ApiService) {}

  list(query: RequestsQuery): Observable<PagedResult<MarketingRequest>> {
    return this.api
      .get<PagedResult<MarketingRequest>>(EP.requests, { params: cleanParams(query), context: readCtx() })
      .pipe(map((p) => mapPage(p, normalize)));
  }

  summary(query: Pick<RequestsQuery, 'mine'> = {}): Observable<RequestsSummary> {
    return this.api.get<RequestsSummary>(EP.requestsSummary, { params: cleanParams(query), context: readCtx() });
  }

  get(id: number): Observable<MarketingRequest> {
    return this.api.get<MarketingRequest>(EP.request(id), { context: readCtx() }).pipe(map(normalize));
  }

  create(input: RequestInput): Observable<MarketingRequest> {
    return this.api.post<MarketingRequest>(EP.requests, input, { context: writeCtx() }).pipe(map(normalize));
  }

  update(id: number, input: RequestInput): Observable<MarketingRequest> {
    return this.api.put<MarketingRequest>(EP.request(id), input, { context: writeCtx() }).pipe(map(normalize));
  }

  accept(id: number, input: AcceptRequestInput): Observable<MarketingRequest> {
    // Only send keys that are set — the chosen employee omits assigneeId entirely.
    const body: Record<string, unknown> = {};
    if (input.assigneeId) body['assigneeId'] = input.assigneeId;
    if (input.dueDate) body['dueDate'] = input.dueDate;
    if (input.note) body['note'] = input.note;
    return this.action(id, 'accept', body);
  }

  start(id: number): Observable<MarketingRequest> {
    return this.action(id, 'start', {});
  }

  deliver(id: number, input: DeliverRequestInput): Observable<MarketingRequest> {
    return this.action(id, 'deliver', input);
  }

  reject(id: number, reason: string): Observable<MarketingRequest> {
    return this.action(id, 'reject', { reason });
  }

  cancel(id: number, reason: string | null): Observable<MarketingRequest> {
    return this.action(id, 'cancel', { reason });
  }

  comment(id: number, text: string): Observable<MarketingRequest> {
    return this.action(id, 'comments', { text });
  }

  private action(id: number, action: Parameters<typeof EP.requestAction>[1], body: unknown): Observable<MarketingRequest> {
    return this.api.post<MarketingRequest>(EP.requestAction(id, action), body, { context: writeCtx() }).pipe(map(normalize));
  }
}

function normalize(r: MarketingRequest): MarketingRequest {
  return {
    ...r,
    attachments: arr(r.attachments),
    deliverables: arr(r.deliverables),
    permissions: r.permissions ?? { canEdit: false, canCancel: false, canManage: false },
    timeline: r.timeline ? arr(r.timeline) : undefined,
  };
}

// ───────────────────────── Mock ─────────────────────────

@Injectable({ providedIn: 'root' })
export class MockRequestsGateway implements MarketingRequestsGateway {
  private readonly db = inject(MarketingMockDb);

  list(query: RequestsQuery): Observable<PagedResult<MarketingRequest>> {
    return mockReply(() => {
      const s = this.db.read();
      const term = query.search?.trim().toLowerCase();
      const rows = this.scoped(s, query.mine)
        .filter((r) => !query.status || r.status === query.status)
        .filter((r) => !query.type || r.type === query.type)
        .filter((r) => !query.priority || r.priority === query.priority)
        .filter((r) => !query.assigneeId || r.assigneeId === query.assigneeId)
        .filter((r) => !term || r.code.toLowerCase().includes(term) || r.title.toLowerCase().includes(term))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return pageOf(rows.map((r) => this.toDto(s, r, false)), query.pageIndex, query.pageSize);
    });
  }

  summary(query: Pick<RequestsQuery, 'mine'> = {}): Observable<RequestsSummary> {
    return mockReply(() => {
      const rows = this.scoped(this.db.read(), query.mine);
      const n = (st: MarketingRequestStatus) => rows.filter((r) => r.status === st).length;
      return {
        new: n('New'),
        accepted: n('Accepted'),
        inProgress: n('InProgress'),
        delivered: n('Delivered'),
        rejected: n('Rejected'),
        cancelled: n('Cancelled'),
        open: n('New') + n('Accepted') + n('InProgress'),
        total: rows.length,
      };
    }, 140);
  }

  get(id: number): Observable<MarketingRequest> {
    return mockReply(() => {
      const s = this.db.read();
      return this.toDto(s, this.findVisible(s, id), true);
    });
  }

  create(input: RequestInput): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        this.db.require('requests.create', s);
        this.validate(input);
        // §B.1 — the requester may target a marketing staff member directly.
        let assigneeId: string | null = null;
        if (input.assigneeId) {
          const a = s.users.find((u) => u.id === input.assigneeId);
          if (!a || (a.role !== 'Marketing' && a.role !== 'Admin')) {
            fail(400, 'invalid_assignee', 'المسؤول لازم يكون من فريق التسويق');
          }
          assigneeId = input.assigneeId;
        }
        const me = this.db.me(s);
        const id = this.db.nextId(s, 'requests');
        const year = cairoToday().slice(0, 4);
        const seq = s.requests.filter((r) => r.code.startsWith(`MR-${year}-`)).length + 1;
        const now = nowIso();
        const row: RequestRecord = {
          id,
          code: `MR-${year}-${String(seq).padStart(4, '0')}`,
          title: input.title.trim(),
          type: input.type,
          description: input.description.trim(),
          priority: input.priority,
          dueDate: input.dueDate || null,
          status: 'New',
          requesterId: me.id,
          requesterRole: me.role,
          assigneeId,
          taskId: null,
          rejectionReason: null,
          cancellationReason: null,
          deliveryNote: null,
          attachmentIds: [...input.attachmentIds],
          deliverableIds: [],
          createdAt: now,
          acceptedAt: null,
          deliveredAt: null,
          updatedAt: null,
          timeline: [],
        };
        this.event(s, row, 'Created', me.id, null);
        s.requests.push(row);
        return this.toDto(s, row, true);
      }, { changeType: 'Created' }),
    );
  }

  update(id: number, input: RequestInput): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        const r = this.findVisible(s, id);
        if (!this.perms(s, r).canEdit) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        this.validate(input);
        Object.assign(r, {
          title: input.title.trim(),
          type: input.type,
          description: input.description.trim(),
          priority: input.priority,
          dueDate: input.dueDate || null,
          attachmentIds: [...input.attachmentIds],
          updatedAt: nowIso(),
        });
        this.event(s, r, 'Updated', this.db.me(s).id, null);
        return this.toDto(s, r, true);
      }, { id }),
    );
  }

  accept(id: number, input: AcceptRequestInput): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        const r = this.findVisible(s, id);
        const me = this.db.me(s);
        const canManage = this.db.can('requests.manage', s);
        // The manager, or the chosen employee accepting for themselves.
        const isChosenEmployee = r.assigneeId === me.id;
        if (!canManage && !isChosenEmployee) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        this.transition(r, 'Accepted');
        // A non-manager can only accept their own assignment; they don't pass an assigneeId.
        const assigneeId = canManage ? input.assigneeId || r.assigneeId : r.assigneeId;
        if (!canManage && input.assigneeId && input.assigneeId !== me.id) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        const assignee = s.users.find((u) => u.id === assigneeId);
        if (!assignee || (assignee.role !== 'Marketing' && assignee.role !== 'Admin')) fail(400, 'invalid_assignee', 'المسؤول لازم يكون من فريق التسويق');
        const now = nowIso();
        const dueDate = input.dueDate || r.dueDate;
        const taskId = this.db.nextId(s, 'tasks');
        s.tasks.push({
          id: taskId,
          title: r.title,
          description: `${r.description}\n\nطلب ${r.code}`,
          type: REQUEST_TASK_TYPE[r.type],
          status: 'New',
          priority: r.priority,
          assigneeId,
          createdById: me.id,
          dueDate: normalizeDueDate(dueDate),
          startedAt: null,
          completedAt: null,
          projectId: null,
          campaignId: null,
          contentId: null,
          requestId: r.id,
          ideaId: null,
          attachmentIds: [...r.attachmentIds],
          createdAt: now,
          updatedAt: null,
        });
        Object.assign(r, { status: 'Accepted', assigneeId, taskId, acceptedAt: now, dueDate, updatedAt: now });
        this.event(s, r, 'Accepted', me.id, input.note?.trim() || null);
        this.db.emit({ area: 'tasks', id: taskId, changeType: 'Created', at: now });
        return this.toDto(s, r, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  start(id: number): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        const r = this.findVisible(s, id);
        this.requireWorker(s, r);
        this.transition(r, 'InProgress');
        const now = nowIso();
        r.status = 'InProgress';
        r.updatedAt = now;
        const task = s.tasks.find((t) => t.id === r.taskId && !t.isDeleted);
        if (task && task.status === 'New') {
          task.status = 'InProgress';
          task.startedAt ??= now;
          task.updatedAt = now;
          this.db.emit({ area: 'tasks', id: task.id, changeType: 'StatusChanged', at: now });
        }
        this.event(s, r, 'Started', this.db.me(s).id, null);
        return this.toDto(s, r, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  deliver(id: number, input: DeliverRequestInput): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        const r = this.findVisible(s, id);
        this.requireWorker(s, r);
        this.transition(r, 'Delivered');
        const now = nowIso();
        Object.assign(r, {
          status: 'Delivered',
          deliveryNote: input.note?.trim() || null,
          deliverableIds: [...input.attachmentIds],
          deliveredAt: now,
          updatedAt: now,
        });
        const task = s.tasks.find((t) => t.id === r.taskId && !t.isDeleted);
        if (task && task.status !== 'Completed') {
          task.status = 'Completed';
          task.completedAt = now;
          task.updatedAt = now;
          this.db.emit({ area: 'tasks', id: task.id, changeType: 'StatusChanged', at: now });
        }
        this.event(s, r, 'Delivered', this.db.me(s).id, r.deliveryNote);
        return this.toDto(s, r, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  reject(id: number, reason: string): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        this.db.require('requests.manage', s);
        const r = this.findVisible(s, id);
        if ((reason ?? '').trim().length < 3) {
          throw { status: 400, message: 'اكتب سبب الرفض', fieldErrors: { reason: ['السبب لازم 3 حروف على الأقل'] }, reason: 'validation' };
        }
        this.transition(r, 'Rejected');
        Object.assign(r, { status: 'Rejected', rejectionReason: reason.trim(), updatedAt: nowIso() });
        this.event(s, r, 'Rejected', this.db.me(s).id, r.rejectionReason);
        return this.toDto(s, r, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  cancel(id: number, reason: string | null): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        const r = this.findVisible(s, id);
        if (!this.perms(s, r).canCancel) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        this.transition(r, 'Cancelled');
        const now = nowIso();
        Object.assign(r, { status: 'Cancelled', cancellationReason: reason?.trim() || null, updatedAt: now });
        const task = s.tasks.find((t) => t.id === r.taskId && !t.isDeleted);
        if (task && task.status !== 'Completed' && task.status !== 'Cancelled') {
          task.status = 'Cancelled';
          task.updatedAt = now;
          this.db.emit({ area: 'tasks', id: task.id, changeType: 'StatusChanged', at: now });
        }
        this.event(s, r, 'Cancelled', this.db.me(s).id, r.cancellationReason);
        return this.toDto(s, r, true);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  comment(id: number, text: string): Observable<MarketingRequest> {
    return mockReply(() =>
      this.db.write('requests', (s) => {
        const r = this.findVisible(s, id);
        const body = (text ?? '').trim();
        if (!body) throw { status: 400, message: 'اكتب التعليق', fieldErrors: { text: ['التعليق فاضي'] }, reason: 'validation' };
        r.updatedAt = nowIso();
        this.event(s, r, 'Commented', this.db.me(s).id, body.slice(0, 2000));
        return this.toDto(s, r, true);
      }, { id }),
    );
  }

  // ── internals ──

  private scoped(s: MarketingMockState, mine?: boolean | null): RequestRecord[] {
    const me = this.db.me(s).id;
    const all = s.requests.filter((r) => !r.isDeleted);
    if (!this.db.can('requests.manage', s)) return all.filter((r) => r.requesterId === me);
    return mine ? all.filter((r) => r.requesterId === me || r.assigneeId === me) : all;
  }

  private findVisible(s: MarketingMockState, id: number): RequestRecord {
    const r = s.requests.find((x) => x.id === id && !x.isDeleted);
    if (!r) fail(404, 'not_found', 'الطلب مش موجود');
    if (!this.db.can('requests.manage', s) && r.requesterId !== this.db.me(s).id && r.assigneeId !== this.db.me(s).id) {
      fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
    }
    return r;
  }

  private requireWorker(s: MarketingMockState, r: RequestRecord): void {
    if (!this.db.can('requests.manage', s) && r.assigneeId !== this.db.me(s).id) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
  }

  private transition(r: RequestRecord, to: MarketingRequestStatus): void {
    if (!REQUEST_TRANSITIONS[r.status].includes(to)) fail(409, 'invalid_status_transition', 'الإجراء ده مش متاح في حالة الطلب الحالية');
  }

  private validate(input: RequestInput): void {
    const errors: Record<string, string[]> = {};
    if (!input.title?.trim()) errors['title'] = ['العنوان مطلوب'];
    else if (input.title.trim().length > 200) errors['title'] = ['العنوان أطول من 200 حرف'];
    if (!input.description?.trim()) errors['description'] = ['اكتب تفاصيل الطلب'];
    if (input.dueDate && input.dueDate < cairoToday()) errors['dueDate'] = ['الميعاد لازم يكون النهارده أو بعده'];
    if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };
  }

  private perms(s: MarketingMockState, r: RequestRecord): MarketingRequest['permissions'] {
    const meId = this.db.me(s).id;
    const mine = r.requesterId === meId;
    const canManage = this.db.can('requests.manage', s);
    return {
      canEdit: mine && r.status === 'New',
      canCancel: mine && (r.status === 'New' || r.status === 'Accepted'),
      canManage,
      // The manager, or the chosen employee accepting for themselves, on a New request.
      canAccept: r.status === 'New' && (canManage || r.assigneeId === meId),
    };
  }

  private event(s: MarketingMockState, r: RequestRecord, action: RequestTimelineAction, byId: string | null, note: string | null): void {
    r.timeline.push({ id: this.db.nextId(s, 'requestTimeline'), action, byId, note, at: nowIso() });
  }

  private toDto(s: MarketingMockState, r: RequestRecord, withTimeline: boolean): MarketingRequest {
    return {
      id: r.id,
      code: r.code,
      title: r.title,
      type: r.type,
      description: r.description,
      priority: r.priority,
      dueDate: r.dueDate,
      status: r.status,
      requester: this.db.userRef(s, r.requesterId)!,
      requesterRole: r.requesterRole,
      assignee: this.db.userRef(s, r.assigneeId),
      taskId: r.taskId,
      rejectionReason: r.rejectionReason,
      cancellationReason: r.cancellationReason,
      deliveryNote: r.deliveryNote,
      attachments: this.db.attachments(s, r.attachmentIds),
      deliverables: this.db.attachments(s, r.deliverableIds),
      createdAt: r.createdAt,
      acceptedAt: r.acceptedAt,
      deliveredAt: r.deliveredAt,
      updatedAt: r.updatedAt,
      permissions: this.perms(s, r),
      timeline: withTimeline
        ? r.timeline.map((e) => ({ id: e.id, action: e.action, by: this.db.userRef(s, e.byId), note: e.note, at: e.at }))
        : undefined,
    };
  }
}

/** Picks the live adapter, or the mock while `CONTRACT_MOCKS.marketingWork` is on. */
@Injectable({ providedIn: 'root' })
export class MarketingRequestsService {
  private readonly http = new HttpRequestsGateway(inject(ApiService));
  private readonly mock = inject(MockRequestsGateway);

  get gateway(): MarketingRequestsGateway {
    return isMocked('marketingWork') ? this.mock : this.http;
  }
}
