import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { cairoDayOf, cairoTimeToIso, cairoToday } from '../../../core/utils/cairo-time.util';
import {
  MarketingProject,
  MarketingProjectStatus,
  MarketingTask,
  MarketingTaskStatus,
  MarketingTitle,
  PagedResult,
  PRIORITIES,
  ProjectInput,
  ProjectsQuery,
  ProjectsSummary,
  ProjectTimelineItem,
  ProjectTimelineKind,
  RatingHistoryItem,
  RatingInput,
  TASK_STATUSES,
  TaskComment,
  TaskCommentInput,
  TaskInput,
  TasksBoard,
  TasksQuery,
  TasksSummary,
  TeamMemberPerformance,
  TeamPerformance,
  TeamSort,
} from '../models';
import { arr, cleanParams, mapPage, pageOf, pct, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { MarketingMockState, ProjectRecord, TaskRecord } from './mock/marketing-mock.records';

/** §18 tasks · §19 projects · §20 team — flag `marketingWork`. */
export interface MarketingWorkGateway {
  tasks(query: TasksQuery): Observable<PagedResult<MarketingTask>>;
  board(query: Omit<TasksQuery, 'status' | 'pageIndex' | 'pageSize'>): Observable<TasksBoard>;
  tasksSummary(query?: Omit<TasksQuery, 'status' | 'pageIndex' | 'pageSize'>): Observable<TasksSummary>;
  task(id: number): Observable<MarketingTask>;
  createTask(input: TaskInput): Observable<MarketingTask>;
  updateTask(id: number, input: TaskInput): Observable<MarketingTask>;
  deleteTask(id: number): Observable<unknown>;
  /**
   * Moving to InReview/Completed may carry a delivery note + files (saved as a
   * comment with `isDelivery:true`). The server ignores them for other statuses.
   */
  setTaskStatus(id: number, status: MarketingTaskStatus, delivery?: { note?: string | null; attachmentIds?: number[] }): Observable<MarketingTask>;
  setTaskAssignee(id: number, assigneeId: string | null): Observable<MarketingTask>;
  /** The worker's reply thread on a task. */
  taskComments(id: number): Observable<TaskComment[]>;
  addTaskComment(id: number, input: TaskCommentInput): Observable<TaskComment>;

  projects(query: ProjectsQuery): Observable<PagedResult<MarketingProject>>;
  projectsSummary(): Observable<ProjectsSummary>;
  project(id: number): Observable<MarketingProject>;
  createProject(input: ProjectInput): Observable<MarketingProject>;
  updateProject(id: number, input: ProjectInput): Observable<MarketingProject>;
  setProjectStatus(id: number, status: MarketingProjectStatus): Observable<MarketingProject>;
  deleteProject(id: number): Observable<unknown>;
  projectTimeline(id: number, take?: number): Observable<ProjectTimelineItem[]>;

  team(year: number, month: number, sort?: TeamSort): Observable<TeamPerformance>;
  rate(userId: string, year: number, month: number, input: RatingInput): Observable<unknown>;
  ratings(userId: string, year: number): Observable<RatingHistoryItem[]>;
}

const EP = API_ENDPOINTS.marketingHub;

/** `yyyy-MM-dd` → end of that Cairo day (§18.1); timestamps pass through. */
export function normalizeDueDate(value: string | null | undefined): string | null {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? cairoTimeToIso(value, 23 * 60 + 59, 59) : value;
}

const CLOSED: readonly MarketingTaskStatus[] = ['Completed', 'Cancelled'];

export function isTaskOverdue(t: Pick<MarketingTask, 'dueDate' | 'status'>, now = Date.now()): boolean {
  return !!t.dueDate && Date.parse(t.dueDate) < now && !CLOSED.includes(t.status);
}

// ───────────────────────── HTTP ─────────────────────────

class HttpWorkGateway implements MarketingWorkGateway {
  constructor(private readonly api: ApiService) {}

  tasks(query: TasksQuery): Observable<PagedResult<MarketingTask>> {
    return this.api
      .get<PagedResult<MarketingTask>>(EP.tasks, { params: cleanParams(query), context: readCtx() })
      .pipe(map((p) => mapPage(p, normalizeTask)));
  }

  board(query: Omit<TasksQuery, 'status' | 'pageIndex' | 'pageSize'>): Observable<TasksBoard> {
    return this.api.get<TasksBoard>(EP.tasksBoard, { params: cleanParams(query), context: readCtx() }).pipe(
      map((b) => ({ columns: arr(b?.columns).map((c) => ({ status: c.status, count: c.count ?? 0, items: arr(c.items).map(normalizeTask) })) })),
    );
  }

  tasksSummary(query: Omit<TasksQuery, 'status' | 'pageIndex' | 'pageSize'> = {}): Observable<TasksSummary> {
    return this.api.get<TasksSummary>(EP.tasksSummary, { params: cleanParams(query), context: readCtx() });
  }

  task(id: number): Observable<MarketingTask> {
    return this.api.get<MarketingTask>(EP.task(id), { context: readCtx() }).pipe(map(normalizeTask));
  }

  createTask(input: TaskInput): Observable<MarketingTask> {
    return this.api.post<MarketingTask>(EP.tasks, input, { context: writeCtx() }).pipe(map(normalizeTask));
  }

  updateTask(id: number, input: TaskInput): Observable<MarketingTask> {
    return this.api.put<MarketingTask>(EP.task(id), input, { context: writeCtx() }).pipe(map(normalizeTask));
  }

  deleteTask(id: number): Observable<unknown> {
    return this.api.delete(EP.task(id), { context: writeCtx() });
  }

  setTaskStatus(id: number, status: MarketingTaskStatus, delivery?: { note?: string | null; attachmentIds?: number[] }): Observable<MarketingTask> {
    const body = { status, note: delivery?.note ?? undefined, attachmentIds: delivery?.attachmentIds ?? undefined };
    return this.api.patch<MarketingTask>(EP.taskStatus(id), body, { context: writeCtx() }).pipe(map(normalizeTask));
  }

  setTaskAssignee(id: number, assigneeId: string | null): Observable<MarketingTask> {
    return this.api.patch<MarketingTask>(EP.taskAssignee(id), { assigneeId }, { context: writeCtx() }).pipe(map(normalizeTask));
  }

  taskComments(id: number): Observable<TaskComment[]> {
    return this.api.get<TaskComment[]>(EP.taskComments(id), { context: readCtx() })
      .pipe(map((list) => arr(list).map(normalizeComment)));
  }

  addTaskComment(id: number, input: TaskCommentInput): Observable<TaskComment> {
    return this.api.post<TaskComment>(EP.taskComments(id), input, { context: writeCtx() }).pipe(map(normalizeComment));
  }

  projects(query: ProjectsQuery): Observable<PagedResult<MarketingProject>> {
    return this.api
      .get<PagedResult<MarketingProject>>(EP.projects, { params: cleanParams(query), context: readCtx() })
      .pipe(map((p) => mapPage(p, normalizeProject)));
  }

  projectsSummary(): Observable<ProjectsSummary> {
    return this.api.get<ProjectsSummary>(EP.projectsSummary, { context: readCtx() });
  }

  project(id: number): Observable<MarketingProject> {
    return this.api.get<MarketingProject>(EP.project(id), { context: readCtx() }).pipe(map(normalizeProject));
  }

  createProject(input: ProjectInput): Observable<MarketingProject> {
    return this.api.post<MarketingProject>(EP.projects, input, { context: writeCtx() }).pipe(map(normalizeProject));
  }

  updateProject(id: number, input: ProjectInput): Observable<MarketingProject> {
    return this.api.put<MarketingProject>(EP.project(id), input, { context: writeCtx() }).pipe(map(normalizeProject));
  }

  setProjectStatus(id: number, status: MarketingProjectStatus): Observable<MarketingProject> {
    return this.api.patch<MarketingProject>(EP.projectStatus(id), { status }, { context: writeCtx() }).pipe(map(normalizeProject));
  }

  deleteProject(id: number): Observable<unknown> {
    return this.api.delete(EP.project(id), { context: writeCtx() });
  }

  projectTimeline(id: number, take = 100): Observable<ProjectTimelineItem[]> {
    return this.api.get<ProjectTimelineItem[]>(EP.projectTimeline(id), { params: { take }, context: readCtx() }).pipe(map(arr));
  }

  team(year: number, month: number, sort: TeamSort = 'completion'): Observable<TeamPerformance> {
    return this.api.get<TeamPerformance>(EP.team, { params: { year, month, sort }, context: readCtx() }).pipe(
      map((t) => ({ ...t, members: arr(t?.members) })),
    );
  }

  rate(userId: string, year: number, month: number, input: RatingInput): Observable<unknown> {
    return this.api.put(EP.teamRating(userId, year, month), input, { context: writeCtx() });
  }

  ratings(userId: string, year: number): Observable<RatingHistoryItem[]> {
    return this.api.get<RatingHistoryItem[]>(EP.teamRatings(userId), { params: { year }, context: readCtx() }).pipe(map(arr));
  }
}

function normalizeComment(c: TaskComment): TaskComment {
  return { ...c, isDelivery: !!c.isDelivery, attachments: arr(c.attachments) };
}

function normalizeTask(t: MarketingTask): MarketingTask {
  return {
    ...t,
    attachments: arr(t.attachments),
    comments: t.comments ? arr(t.comments).map(normalizeComment) : undefined,
    permissions: t.permissions ?? { canEdit: false, canDelete: false, canChangeStatus: false, canComment: false },
  };
}

function normalizeProject(p: MarketingProject): MarketingProject {
  return { ...p, goals: arr(p.goals), members: arr(p.members) };
}

// ───────────────────────── Mock ─────────────────────────

const PRIORITY_RANK: Record<string, number> = Object.fromEntries(PRIORITIES.map((p, i) => [p, i]));

@Injectable({ providedIn: 'root' })
export class MockWorkGateway implements MarketingWorkGateway {
  private readonly db = inject(MarketingMockDb);

  // ── tasks ──

  tasks(query: TasksQuery): Observable<PagedResult<MarketingTask>> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const rows = this.sortTasks(this.scopedTasks(s, query).filter((t) => !query.status?.length || query.status.includes(t.status)), query.sort ?? 'DueAsc');
      return pageOf(rows.map((t) => this.toTask(s, t)), query.pageIndex, query.pageSize);
    });
  }

  board(query: Omit<TasksQuery, 'status' | 'pageIndex' | 'pageSize'>): Observable<TasksBoard> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const rows = this.sortTasks(this.scopedTasks(s, query), query.sort ?? 'DueAsc');
      return {
        columns: TASK_STATUSES.map((status) => {
          const items = rows.filter((t) => t.status === status);
          return { status, count: items.length, items: items.slice(0, 50).map((t) => this.toTask(s, t)) };
        }),
      };
    });
  }

  tasksSummary(query: Omit<TasksQuery, 'status' | 'pageIndex' | 'pageSize'> = {}): Observable<TasksSummary> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const rows = this.scopedTasks(s, query);
      const today = cairoToday();
      const month = today.slice(0, 7);
      return {
        open: rows.filter((t) => ['New', 'InProgress', 'InReview'].includes(t.status)).length,
        inProgress: rows.filter((t) => t.status === 'InProgress').length,
        overdue: rows.filter((t) => isTaskOverdue(t)).length,
        completedThisMonth: rows.filter((t) => t.status === 'Completed' && t.completedAt && cairoDayOf(t.completedAt).startsWith(month)).length,
        dueToday: rows.filter((t) => t.dueDate && !CLOSED.includes(t.status) && cairoDayOf(t.dueDate) === today).length,
      };
    }, 160);
  }

  task(id: number): Observable<MarketingTask> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const t = this.findTask(s, id);
      if (!this.inScope(s, t)) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
      return this.toTask(s, t, true);
    });
  }

  createTask(input: TaskInput): Observable<MarketingTask> {
    return mockReply(() =>
      this.db.write('tasks', (s) => {
        const me = this.db.me(s);
        if (me.role !== 'Marketing' && me.role !== 'Admin') fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        const manage = this.db.can('tasks.manage', s);
        if (!manage && input.assigneeId !== me.id) fail(403, 'forbidden', 'تقدر تعمل مهام لنفسك بس');
        this.validateTask(s, input);
        const id = this.db.nextId(s, 'tasks');
        const row: TaskRecord = {
          id,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          type: input.type,
          status: 'New',
          priority: input.priority,
          assigneeId: input.assigneeId,
          createdById: me.id,
          dueDate: normalizeDueDate(input.dueDate),
          startedAt: null,
          completedAt: null,
          projectId: input.projectId,
          campaignId: input.campaignId,
          contentId: input.contentId,
          requestId: null,
          ideaId: null,
          attachmentIds: [...input.attachmentIds],
          createdAt: nowIso(),
          updatedAt: null,
        };
        s.tasks.push(row);
        if (row.projectId) this.projectEvent(s, row.projectId, 'TaskCreated', row.title, me.id, id);
        return this.toTask(s, row);
      }, { changeType: 'Created' }),
    );
  }

  updateTask(id: number, input: TaskInput): Observable<MarketingTask> {
    return mockReply(() =>
      this.db.write('tasks', (s) => {
        const t = this.findTask(s, id);
        if (!this.taskPerms(s, t).canEdit) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        if (input.assigneeId !== t.assigneeId && !this.db.can('tasks.manage', s)) fail(403, 'forbidden', 'تغيير المسؤول للمدير بس');
        this.validateTask(s, input);
        Object.assign(t, {
          title: input.title.trim(),
          description: input.description?.trim() || null,
          type: input.type,
          priority: input.priority,
          assigneeId: input.assigneeId,
          dueDate: normalizeDueDate(input.dueDate),
          projectId: input.projectId,
          campaignId: input.campaignId,
          contentId: input.contentId,
          attachmentIds: [...input.attachmentIds],
          updatedAt: nowIso(),
        });
        return this.toTask(s, t);
      }, { id }),
    );
  }

  deleteTask(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write('tasks', (s) => {
        const t = this.findTask(s, id);
        if (!this.taskPerms(s, t).canDelete) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        t.isDeleted = true;
        return null;
      }, { id, changeType: 'Deleted' }),
    );
  }

  setTaskStatus(id: number, status: MarketingTaskStatus, delivery?: { note?: string | null; attachmentIds?: number[] }): Observable<MarketingTask> {
    return mockReply(() =>
      this.db.write('tasks', (s) => {
        const t = this.findTask(s, id);
        if (!this.taskPerms(s, t).canChangeStatus) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        if (t.status === status) return this.toTask(s, t);
        if (CLOSED.includes(t.status) && !this.db.can('tasks.manage', s)) {
          fail(400, 'invalid_transition', 'المهمة اتقفلت — المدير بس يقدر يفتحها تاني');
        }
        const me = this.db.me(s);
        if (status === 'InProgress' && !t.startedAt) t.startedAt = nowIso();
        t.completedAt = status === 'Completed' ? nowIso() : null;
        t.status = status;
        t.updatedAt = nowIso();
        // A delivery note/files on InReview/Completed are saved as a delivery comment.
        const deliveryText = (delivery?.note ?? '').trim();
        const deliveryFiles = [...(delivery?.attachmentIds ?? [])];
        if ((status === 'InReview' || status === 'Completed') && (deliveryText || deliveryFiles.length)) {
          t.comments = [...(t.comments ?? []), {
            id: this.db.nextId(s, 'taskComments'), byId: me.id, text: deliveryText || null,
            isDelivery: true, attachmentIds: deliveryFiles, at: nowIso(),
          }];
          if (deliveryFiles.length) t.attachmentIds = [...t.attachmentIds, ...deliveryFiles];
        }
        if (status === 'Completed' && t.projectId) this.projectEvent(s, t.projectId, 'TaskCompleted', t.title, me.id, t.id);
        // §11.2 status link: task InProgress → its request InProgress (from Accepted).
        const request = t.requestId ? s.requests.find((r) => r.id === t.requestId && !r.isDeleted) : undefined;
        if (request && status === 'InProgress' && request.status === 'Accepted') {
          request.status = 'InProgress';
          request.updatedAt = nowIso();
          request.timeline.push({ id: this.db.nextId(s, 'requestTimeline'), action: 'Started', byId: me.id, note: null, at: nowIso() });
          this.db.emit({ area: 'requests', id: request.id, changeType: 'StatusChanged', at: nowIso() });
        }
        return this.toTask(s, t);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  setTaskAssignee(id: number, assigneeId: string | null): Observable<MarketingTask> {
    return mockReply(() =>
      this.db.write('tasks', (s) => {
        this.db.require('tasks.manage', s);
        const t = this.findTask(s, id);
        if (assigneeId) this.requireAssignee(s, assigneeId);
        t.assigneeId = assigneeId;
        t.updatedAt = nowIso();
        return this.toTask(s, t);
      }, { id }),
    );
  }

  taskComments(id: number): Observable<TaskComment[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const t = this.findTask(s, id);
      if (!this.inScope(s, t)) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
      return this.toComments(s, t);
    });
  }

  addTaskComment(id: number, input: TaskCommentInput): Observable<TaskComment> {
    return mockReply(() =>
      this.db.write('tasks', (s) => {
        const t = this.findTask(s, id);
        if (!this.taskPerms(s, t).canComment) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        const text = (input.text ?? '').trim();
        const attachmentIds = [...(input.attachmentIds ?? [])];
        if (!text && attachmentIds.length === 0) fail(400, 'empty_comment', 'اكتب ملاحظة أو أرفق ملف');
        const comment = {
          id: this.db.nextId(s, 'taskComments'),
          byId: this.db.me(s).id,
          text: text || null,
          isDelivery: false,
          attachmentIds,
          at: nowIso(),
        };
        t.comments = [...(t.comments ?? []), comment];
        // the reply's files also land on the task, like a request delivery
        if (attachmentIds.length) t.attachmentIds = [...t.attachmentIds, ...attachmentIds];
        t.updatedAt = nowIso();
        return {
          id: comment.id,
          by: this.db.userRef(s, comment.byId),
          text: comment.text,
          isDelivery: comment.isDelivery,
          attachments: this.db.attachments(s, comment.attachmentIds),
          at: comment.at,
        };
      }, { id }),
    );
  }

  // ── projects ──

  projects(query: ProjectsQuery): Observable<PagedResult<MarketingProject>> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const term = query.search?.trim().toLowerCase();
      const rows = s.projects
        .filter((p) => !p.isDeleted)
        .filter((p) => !query.status || p.status === query.status)
        .filter((p) => !query.managerId || p.managerId === query.managerId)
        .filter((p) => !term || p.name.toLowerCase().includes(term) || (p.description ?? '').toLowerCase().includes(term))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return pageOf(rows.map((p) => this.toProject(s, p)), query.pageIndex, query.pageSize);
    });
  }

  projectsSummary(): Observable<ProjectsSummary> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const live = s.projects.filter((p) => !p.isDeleted);
      return {
        total: live.length,
        active: live.filter((p) => p.status === 'Active').length,
        totalBudget: live.reduce((sum, p) => sum + p.budget, 0),
        totalSpent: live.reduce((sum, p) => sum + this.projectSpent(s, p.id), 0),
      };
    }, 140);
  }

  project(id: number): Observable<MarketingProject> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      return this.toProject(s, this.findProject(s, id));
    });
  }

  createProject(input: ProjectInput): Observable<MarketingProject> {
    return mockReply(() =>
      this.db.write('projects', (s) => {
        this.db.require('projects.manage', s);
        this.validateProject(s, input);
        const me = this.db.me(s);
        const id = this.db.nextId(s, 'projects');
        let goalId = 0;
        const row: ProjectRecord = {
          id,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          status: input.status,
          goals: input.goals.map((g) => ({ id: ++goalId, title: g.title.trim(), isAchieved: g.isAchieved })),
          budget: input.budget,
          startDate: input.startDate,
          endDate: input.endDate,
          managerId: input.managerId,
          members: input.members.map((m) => ({ userId: m.userId, role: m.role.trim() })),
          createdById: me.id,
          createdAt: nowIso(),
          updatedAt: null,
          timeline: [],
        };
        s.projects.push(row);
        this.projectEvent(s, id, 'Created', row.name, me.id, null);
        return this.toProject(s, row);
      }, { changeType: 'Created' }),
    );
  }

  updateProject(id: number, input: ProjectInput): Observable<MarketingProject> {
    return mockReply(() =>
      this.db.write('projects', (s) => {
        const p = this.findProject(s, id);
        const me = this.db.me(s);
        if (!this.db.can('projects.manage', s) && p.managerId !== me.id) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        this.validateProject(s, input);

        const before = new Set(p.members.map((m) => m.userId));
        const after = new Set(input.members.map((m) => m.userId));
        let nextGoal = Math.max(0, ...p.goals.map((g) => g.id));
        const goals = input.goals.map((g) => {
          const old = g.id ? p.goals.find((x) => x.id === g.id) : undefined;
          if (g.isAchieved && !old?.isAchieved) this.projectEvent(s, id, 'GoalAchieved', g.title, me.id, null);
          return { id: old ? old.id : ++nextGoal, title: g.title.trim(), isAchieved: g.isAchieved };
        });
        if (p.status !== input.status) this.projectEvent(s, id, 'StatusChanged', input.status, me.id, null);
        for (const uid of after) if (!before.has(uid)) this.projectEvent(s, id, 'MemberAdded', this.db.userRef(s, uid)?.fullName ?? '', me.id, null);
        for (const uid of before) if (!after.has(uid)) this.projectEvent(s, id, 'MemberRemoved', this.db.userRef(s, uid)?.fullName ?? '', me.id, null);

        Object.assign(p, {
          name: input.name.trim(),
          description: input.description?.trim() || null,
          status: input.status,
          goals,
          budget: input.budget,
          startDate: input.startDate,
          endDate: input.endDate,
          managerId: input.managerId,
          members: input.members.map((m) => ({ userId: m.userId, role: m.role.trim() })),
          updatedAt: nowIso(),
        });
        this.projectEvent(s, id, 'Updated', p.name, me.id, null);
        return this.toProject(s, p);
      }, { id }),
    );
  }

  setProjectStatus(id: number, status: MarketingProjectStatus): Observable<MarketingProject> {
    return mockReply(() =>
      this.db.write('projects', (s) => {
        const p = this.findProject(s, id);
        const me = this.db.me(s);
        if (!this.db.can('projects.manage', s) && p.managerId !== me.id) fail(403, 'forbidden', 'ليس لديك صلاحية لتنفيذ هذا الإجراء');
        if (p.status !== status) {
          p.status = status;
          p.updatedAt = nowIso();
          this.projectEvent(s, id, 'StatusChanged', status, me.id, null);
        }
        return this.toProject(s, p);
      }, { id, changeType: 'StatusChanged' }),
    );
  }

  deleteProject(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write('projects', (s) => {
        this.db.require('projects.manage', s);
        const p = this.findProject(s, id);
        p.isDeleted = true;
        s.tasks.filter((t) => t.projectId === id).forEach((t) => (t.projectId = null));
        return null;
      }, { id, changeType: 'Deleted' }),
    );
  }

  projectTimeline(id: number, take = 100): Observable<ProjectTimelineItem[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const p = this.findProject(s, id);
      return [...p.timeline]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, Math.min(Math.max(take, 1), 500))
        .map((e) => ({ id: e.id, kind: e.kind, title: e.title, by: this.db.userRef(s, e.byId), at: e.at, entityId: e.entityId }));
    });
  }

  // ── team ──

  team(year: number, month: number, sort: TeamSort = 'completion'): Observable<TeamPerformance> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.require('team.view', s);
      const ym = `${year}-${String(month).padStart(2, '0')}`;
      const inMonth = (iso: string | null) => !!iso && cairoDayOf(iso).startsWith(ym);
      const counted = new Set<number>();

      const members: TeamMemberPerformance[] = this.db.team(s).map((u) => {
        const mine = s.tasks.filter((t) => !t.isDeleted && t.assigneeId === u.id);
        const scoped = mine.filter((t) => t.status !== 'Cancelled' && (inMonth(t.dueDate) || inMonth(t.completedAt)));
        scoped.forEach((t) => counted.add(t.id));
        const completed = scoped.filter((t) => t.status === 'Completed');
        const onTime = completed.filter((t) => inMonth(t.completedAt) && (!t.dueDate || (t.completedAt ?? '') <= t.dueDate));
        const rating = s.ratings.find((r) => r.userId === u.id && r.year === year && r.month === month);
        return {
          user: { id: u.id, fullName: u.fullName, imageUrl: u.imageUrl },
          title: (u.title ?? 'MarketingStaff') as MarketingTitle,
          tasksTotal: scoped.length,
          tasksCompleted: completed.length,
          completionRate: pct(completed.length, scoped.length),
          overdue: mine.filter((t) => isTaskOverdue(t)).length,
          onTimeDelivered: onTime.length,
          onTimeRate: pct(onTime.length, completed.length),
          postsPublished: s.content.filter((c) => !c.isDeleted && c.ownerId === u.id && c.status === 'Published' && inMonth(c.publishedAt)).length,
          rating: rating
            ? { stars: rating.stars, notes: rating.notes, ratedBy: this.db.userRef(s, rating.ratedById), ratedAt: rating.ratedAt }
            : null,
        };
      });

      members.sort((a, b) =>
        sort === 'name'
          ? a.user.fullName.localeCompare(b.user.fullName, 'ar')
          : sort === 'overdue'
            ? b.overdue - a.overdue || a.user.fullName.localeCompare(b.user.fullName, 'ar')
            : b.completionRate - a.completionRate || b.tasksCompleted - a.tasksCompleted,
      );

      const completedTasks = members.reduce((n, m) => n + m.tasksCompleted, 0);
      return {
        year,
        month,
        summary: {
          monthTasks: counted.size,
          completedTasks,
          teamCompletionRate: pct(completedTasks, counted.size),
          overdueTasks: members.reduce((n, m) => n + m.overdue, 0),
          postsPublished: members.reduce((n, m) => n + m.postsPublished, 0),
        },
        members,
      };
    });
  }

  rate(userId: string, year: number, month: number, input: RatingInput): Observable<unknown> {
    return mockReply(() =>
      this.db.write('tasks', (s) => {
        this.db.require('team.rate', s);
        const me = this.db.me(s);
        if (userId === me.id) fail(400, 'cannot_rate_self', 'مينفعش تقيّم نفسك');
        const today = cairoToday();
        if (`${year}-${String(month).padStart(2, '0')}` > today.slice(0, 7)) fail(400, 'future_period', 'مينفعش تقيّم شهر لسه مجاش');
        if (!Number.isInteger(input.stars) || input.stars < 1 || input.stars > 5) {
          throw { status: 400, message: 'راجع البيانات', fieldErrors: { stars: ['من 1 لـ 5'] }, reason: 'validation' };
        }
        const existing = s.ratings.find((r) => r.userId === userId && r.year === year && r.month === month);
        const row = { userId, year, month, stars: input.stars, notes: input.notes?.trim() || null, ratedById: me.id, ratedAt: nowIso() };
        if (existing) Object.assign(existing, row);
        else s.ratings.push(row);
        return null;
      }, { id: userId }),
    );
  }

  ratings(userId: string, year: number): Observable<RatingHistoryItem[]> {
    return mockReply(() => {
      const s = this.db.read();
      if (this.db.me(s).id !== userId) this.db.require('team.view', s);
      return s.ratings
        .filter((r) => r.userId === userId && r.year === year)
        .sort((a, b) => b.month - a.month)
        .map((r) => ({ year: r.year, month: r.month, stars: r.stars, notes: r.notes, ratedBy: this.db.userRef(s, r.ratedById), ratedAt: r.ratedAt }));
    });
  }

  // ── internals ──

  private findTask(s: MarketingMockState, id: number): TaskRecord {
    const t = s.tasks.find((x) => x.id === id && !x.isDeleted);
    if (!t) fail(404, 'not_found', 'المهمة مش موجودة');
    return t;
  }

  private findProject(s: MarketingMockState, id: number): ProjectRecord {
    const p = s.projects.find((x) => x.id === id && !x.isDeleted);
    if (!p) fail(404, 'not_found', 'المشروع مش موجود');
    return p;
  }

  private inScope(s: MarketingMockState, t: TaskRecord): boolean {
    if (this.db.can('tasks.viewAll', s)) return true;
    const me = this.db.me(s).id;
    return t.assigneeId === me || t.createdById === me;
  }

  private scopedTasks(s: MarketingMockState, q: Omit<TasksQuery, 'pageIndex' | 'pageSize'>): TaskRecord[] {
    const term = q.search?.trim().toLowerCase();
    return s.tasks.filter(
      (t) =>
        !t.isDeleted &&
        this.inScope(s, t) &&
        (!q.type || t.type === q.type) &&
        (!q.priority || t.priority === q.priority) &&
        (!q.assigneeId || t.assigneeId === q.assigneeId) &&
        (!q.projectId || t.projectId === q.projectId) &&
        (!q.campaignId || t.campaignId === q.campaignId) &&
        (!q.requestId || t.requestId === q.requestId) &&
        (q.overdue == null || isTaskOverdue(t) === q.overdue) &&
        (!q.from || (!!t.dueDate && cairoDayOf(t.dueDate) >= q.from)) &&
        (!q.to || (!!t.dueDate && cairoDayOf(t.dueDate) <= q.to)) &&
        (!term || t.title.toLowerCase().includes(term) || (t.description ?? '').toLowerCase().includes(term)),
    );
  }

  private sortTasks(rows: TaskRecord[], sort: NonNullable<TasksQuery['sort']>): TaskRecord[] {
    const far = '9999';
    return [...rows].sort((a, b) => {
      switch (sort) {
        case 'Newest':
          return b.createdAt.localeCompare(a.createdAt);
        case 'PriorityDesc':
          return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (a.dueDate ?? far).localeCompare(b.dueDate ?? far);
        case 'UpdatedDesc':
          return (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt);
        default:
          return (a.dueDate ?? far).localeCompare(b.dueDate ?? far) || b.id - a.id;
      }
    });
  }

  private taskPerms(s: MarketingMockState, t: TaskRecord): MarketingTask['permissions'] {
    const manage = this.db.can('tasks.manage', s);
    const me = this.db.me(s).id;
    const mine = t.createdById === me;
    const assigned = t.assigneeId === me;
    return {
      canEdit: manage || mine,
      canDelete: (manage || mine) && t.status === 'New',
      canChangeStatus: manage || assigned,
      // §B.3 — the assignee, creator, or a manager can reply with a note/file.
      canComment: manage || mine || assigned,
    };
  }

  private toTask(s: MarketingMockState, t: TaskRecord, detail = false): MarketingTask {
    const project = t.projectId ? s.projects.find((p) => p.id === t.projectId && !p.isDeleted) : undefined;
    const content = t.contentId ? s.content.find((c) => c.id === t.contentId && !c.isDeleted) : undefined;
    const request = t.requestId ? s.requests.find((r) => r.id === t.requestId) : undefined;
    return {
      id: t.id,
      title: t.title,
      description: t.description,
      type: t.type,
      status: t.status,
      priority: t.priority,
      assignee: this.db.userRef(s, t.assigneeId),
      createdBy: this.db.userRef(s, t.createdById),
      dueDate: t.dueDate,
      startedAt: t.startedAt,
      completedAt: t.completedAt,
      isOverdue: isTaskOverdue(t),
      deliveredOnTime: t.status !== 'Completed' ? null : !t.dueDate || (t.completedAt ?? '') <= t.dueDate,
      projectId: project ? project.id : null,
      projectName: project?.name ?? null,
      campaignId: t.campaignId,
      campaignName: t.campaignName ?? null,
      contentId: content ? content.id : null,
      contentTitle: content?.title ?? null,
      requestId: request ? request.id : null,
      requestCode: request?.code ?? null,
      ideaId: t.ideaId,
      attachments: this.db.attachments(s, t.attachmentIds),
      permissions: this.taskPerms(s, t),
      comments: detail ? this.toComments(s, t) : undefined,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  }

  private toComments(s: MarketingMockState, t: TaskRecord): TaskComment[] {
    return (t.comments ?? []).map((c) => ({
      id: c.id,
      by: this.db.userRef(s, c.byId),
      text: c.text,
      isDelivery: !!c.isDelivery,
      attachments: this.db.attachments(s, c.attachmentIds),
      at: c.at,
    }));
  }

  private validateTask(s: MarketingMockState, input: TaskInput): void {
    const errors: Record<string, string[]> = {};
    if (!input.title?.trim()) errors['title'] = ['العنوان مطلوب'];
    else if (input.title.trim().length > 200) errors['title'] = ['العنوان أطول من 200 حرف'];
    if (input.projectId && !s.projects.some((p) => p.id === input.projectId && !p.isDeleted)) errors['projectId'] = ['المشروع مش موجود'];
    if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };
    if (input.assigneeId) this.requireAssignee(s, input.assigneeId);
  }

  private requireAssignee(s: MarketingMockState, userId: string): void {
    const u = s.users.find((x) => x.id === userId);
    if (!u || (u.role !== 'Marketing' && u.role !== 'Admin')) fail(400, 'invalid_assignee', 'المسؤول لازم يكون من فريق التسويق');
  }

  private validateProject(s: MarketingMockState, input: ProjectInput): void {
    const errors: Record<string, string[]> = {};
    if (!input.name?.trim()) errors['name'] = ['الاسم مطلوب'];
    if (!input.startDate) errors['startDate'] = ['تاريخ البداية مطلوب'];
    if (!input.endDate) errors['endDate'] = ['تاريخ النهاية مطلوب'];
    else if (input.startDate && input.endDate < input.startDate) errors['endDate'] = ['تاريخ النهاية لازم يكون بعد البداية'];
    if (!(input.budget >= 0)) errors['budget'] = ['الميزانية لازم تكون صفر أو أكتر'];
    if (!input.managerId) errors['managerId'] = ['مدير المشروع مطلوب'];
    if (input.goals.some((g) => !g.title?.trim())) errors['goals'] = ['كل هدف لازم يكون له عنوان'];
    if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };
    if (!s.users.some((u) => u.id === input.managerId)) fail(400, 'invalid_assignee', 'مدير المشروع مش موجود');
  }

  private projectSpent(s: MarketingMockState, projectId: number): number {
    return s.expenses.filter((e) => !e.isDeleted && e.projectId === projectId && e.status === 'Approved').reduce((n, e) => n + e.amount, 0);
  }

  private toProject(s: MarketingMockState, p: ProjectRecord): MarketingProject {
    const tasks = s.tasks.filter((t) => !t.isDeleted && t.projectId === p.id);
    const countable = tasks.filter((t) => t.status !== 'Cancelled');
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      status: p.status,
      goals: p.goals.map((g) => ({ ...g })),
      budget: p.budget,
      spent: this.projectSpent(s, p.id),
      startDate: p.startDate,
      endDate: p.endDate,
      manager: this.db.userRef(s, p.managerId),
      members: p.members.map((m) => ({ user: this.db.userRef(s, m.userId)!, role: m.role })),
      progressPercent: Math.round(pct(countable.filter((t) => t.status === 'Completed').length, countable.length)),
      tasksCount: tasks.length,
      openTasksCount: tasks.filter((t) => !CLOSED.includes(t.status)).length,
      overdueTasksCount: tasks.filter((t) => isTaskOverdue(t)).length,
      createdBy: this.db.userRef(s, p.createdById),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }

  private projectEvent(s: MarketingMockState, projectId: number, kind: ProjectTimelineKind, title: string, byId: string | null, entityId: number | null): void {
    const p = s.projects.find((x) => x.id === projectId);
    if (!p) return;
    p.timeline.push({ id: this.db.nextId(s, 'projectTimeline'), kind, title, byId, at: nowIso(), entityId });
  }
}

/** Picks the live adapter, or the mock while `CONTRACT_MOCKS.marketingWork` is on. */
@Injectable({ providedIn: 'root' })
export class MarketingWorkService {
  private readonly http = new HttpWorkGateway(inject(ApiService));
  private readonly mock = inject(MockWorkGateway);

  get gateway(): MarketingWorkGateway {
    return isMocked('marketingWork') ? this.mock : this.http;
  }
}
