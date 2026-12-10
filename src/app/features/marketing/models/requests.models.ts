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
  permissions: { canEdit: boolean; canCancel: boolean; canManage: boolean };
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
}

export interface AcceptRequestInput {
  assigneeId: string;
  dueDate: string | null;
  note: string | null;
}

export interface DeliverRequestInput {
  note: string | null;
  attachmentIds: number[];
}
