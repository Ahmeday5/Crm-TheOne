import {
  Attachment,
  MarketingProjectStatus,
  MarketingTaskStatus,
  MarketingTaskType,
  MarketingTitle,
  Priority,
  UserRef,
} from './common.models';

// ─── §18 tasks ───

/** A worker's reply on a task — note and/or files. `isDelivery` marks a
 * delivery reply (status moved to InReview/Completed), shown with a badge. */
export interface TaskComment {
  id: number;
  by: UserRef | null;
  text: string | null;
  isDelivery: boolean;
  attachments: Attachment[];
  at: string;
}

export interface MarketingTask {
  id: number;
  title: string;
  description: string | null;
  type: MarketingTaskType;
  status: MarketingTaskStatus;
  priority: Priority;
  assignee: UserRef | null;
  createdBy: UserRef | null;
  dueDate: string | null;
  startedAt: string | null;
  completedAt: string | null;
  isOverdue: boolean;
  deliveredOnTime: boolean | null;
  projectId: number | null;
  projectName: string | null;
  campaignId: number | null;
  campaignName: string | null;
  contentId: number | null;
  contentTitle: string | null;
  requestId: number | null;
  requestCode: string | null;
  ideaId: number | null;
  attachments: Attachment[];
  permissions: { canEdit: boolean; canDelete: boolean; canChangeStatus: boolean; canComment: boolean };
  /** Detail only — the reply thread (§B.3). */
  comments?: TaskComment[];
  createdAt: string;
  updatedAt: string | null;
}

/** Body of `POST Marketing/tasks/{id}/comments` — text and/or files, one required. */
export interface TaskCommentInput {
  text: string | null;
  attachmentIds: number[];
}

export type TaskSort = 'DueAsc' | 'Newest' | 'PriorityDesc' | 'UpdatedDesc';

export interface TasksQuery {
  status?: MarketingTaskStatus[] | null;
  type?: MarketingTaskType | null;
  priority?: Priority | null;
  assigneeId?: string | null;
  projectId?: number | null;
  campaignId?: number | null;
  requestId?: number | null;
  overdue?: boolean | null;
  search?: string | null;
  from?: string | null;
  to?: string | null;
  sort?: TaskSort | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface TasksBoard {
  columns: { status: MarketingTaskStatus; count: number; items: MarketingTask[] }[];
}

export interface TasksSummary {
  open: number;
  inProgress: number;
  overdue: number;
  completedThisMonth: number;
  dueToday: number;
}

export interface TaskInput {
  title: string;
  description: string | null;
  type: MarketingTaskType;
  priority: Priority;
  assigneeId: string | null;
  /** `yyyy-MM-dd` (stored end of the Cairo day) or a full timestamp. */
  dueDate: string | null;
  projectId: number | null;
  campaignId: number | null;
  contentId: number | null;
  attachmentIds: number[];
}

// ─── §19 projects ───

export interface ProjectGoal {
  id: number | null;
  title: string;
  isAchieved: boolean;
}

export interface MarketingProject {
  id: number;
  name: string;
  description: string | null;
  status: MarketingProjectStatus;
  goals: ProjectGoal[];
  budget: number;
  spent: number;
  startDate: string;
  endDate: string;
  manager: UserRef | null;
  members: { user: UserRef; role: string }[];
  progressPercent: number;
  tasksCount: number;
  openTasksCount: number;
  overdueTasksCount: number;
  createdBy: UserRef | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface ProjectsQuery {
  status?: MarketingProjectStatus | null;
  search?: string | null;
  managerId?: string | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface ProjectsSummary {
  total: number;
  active: number;
  totalBudget: number;
  totalSpent: number;
}

export interface ProjectInput {
  name: string;
  description: string | null;
  status: MarketingProjectStatus;
  goals: ProjectGoal[];
  budget: number;
  startDate: string;
  endDate: string;
  managerId: string;
  members: { userId: string; role: string }[];
}

export type ProjectTimelineKind =
  | 'Created'
  | 'StatusChanged'
  | 'TaskCreated'
  | 'TaskCompleted'
  | 'ExpenseApproved'
  | 'MemberAdded'
  | 'MemberRemoved'
  | 'GoalAchieved'
  | 'Updated';

export interface ProjectTimelineItem {
  id: number;
  kind: ProjectTimelineKind;
  title: string;
  by: UserRef | null;
  at: string;
  entityId: number | null;
}

// ─── §20 team ───

export interface MemberRating {
  stars: number;
  notes: string | null;
  ratedBy: UserRef | null;
  ratedAt: string;
}

export interface TeamMemberPerformance {
  user: UserRef;
  title: MarketingTitle;
  tasksTotal: number;
  tasksCompleted: number;
  completionRate: number;
  overdue: number;
  onTimeDelivered: number;
  onTimeRate: number;
  postsPublished: number;
  rating: MemberRating | null;
}

export type TeamSort = 'completion' | 'overdue' | 'name';

export interface TeamPerformance {
  year: number;
  month: number;
  summary: { monthTasks: number; completedTasks: number; teamCompletionRate: number; overdueTasks: number; postsPublished: number };
  members: TeamMemberPerformance[];
}

export interface RatingInput {
  stars: number;
  notes: string | null;
}

export interface RatingHistoryItem extends MemberRating {
  year: number;
  month: number;
}
