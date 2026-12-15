import { UserRole } from '../../../core/models/auth.model';
import { Attachment, MarketingRequestStatus, MarketingRequestType, Priority, UserRef } from './common.models';

export type RequestTimelineAction = 'Created' | 'Updated' | 'Accepted' | 'Started' | 'Delivered' | 'Rejected' | 'Cancelled' | 'Commented';

export interface RequestTimelineItem {
  id: number;
  action: RequestTimelineAction;
  by: UserRef | null;
  note: string | null;
  at: string;
}

/** §11.1 */
export interface MarketingRequest {
  id: number;
  code: string;
  title: string;
  type: MarketingRequestType;
  description: string;
  priority: Priority;
  dueDate: string | null;
  status: MarketingRequestStatus;
  requester: UserRef;
  requesterRole: UserRole;
  assignee: UserRef | null;
  taskId: number | null;
  rejectionReason: string | null;
  cancellationReason: string | null;
  deliveryNote: string | null;
  attachments: Attachment[];
  deliverables: Attachment[];
  createdAt: string;
  acceptedAt: string | null;
  deliveredAt: string | null;
  updatedAt: string | null;
  permissions: { canEdit: boolean; canCancel: boolean; canManage: boolean; canAccept: boolean };
  /** Detail only. */
  timeline?: RequestTimelineItem[];
}

export interface RequestsQuery {
  status?: MarketingRequestStatus | null;
  type?: MarketingRequestType | null;
  priority?: Priority | null;
  search?: string | null;
  mine?: boolean | null;
  assigneeId?: string | null;
  pageIndex?: number;
  pageSize?: number;
}

export interface RequestsSummary {
  new: number;
  accepted: number;
  inProgress: number;
  delivered: number;
  rejected: number;
  cancelled: number;
  open: number;
  total: number;
}

export interface RequestInput {
  title: string;
  type: MarketingRequestType;
  description: string;
  priority: Priority;
  dueDate: string | null;
  attachmentIds: number[];
  /**
   * Optional target marketing staff chosen by the requester (§B.1). `null` =
   * leave it to the marketing manager to assign on accept. Must be a marketing
   * staff / Admin or the server answers 400 `invalid_assignee`.
   */
  assigneeId?: string | null;
}

export interface AcceptRequestInput {
  /** Manager only; the chosen employee accepts for themselves and omits it. */
  assigneeId?: string | null;
  dueDate?: string | null;
  note?: string | null;
}

export interface DeliverRequestInput {
  note: string | null;
  attachmentIds: number[];
}
