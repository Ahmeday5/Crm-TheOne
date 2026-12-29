import { SupportTicketStatusName } from '../../../shared/models';
import {
  ContractState,
  FollowUpChannel,
  FollowUpOutcome,
  FollowUpPriority,
  FollowUpQueue,
  FollowUpStatus,
} from '../models/customer-follow-up.models';

/** Icon + tone of every enum value. Labels live in `customerFollowUp.*` translations. */
export type Tone = 'brand' | 'success' | 'info' | 'warning' | 'danger' | 'muted';

export interface Meta {
  icon: string;
  tone: Tone;
}

export const STATUS_META: Readonly<Record<FollowUpStatus, Meta>> = {
  NotContacted: { icon: 'fa-solid fa-phone-slash', tone: 'muted' },
  Satisfied: { icon: 'fa-solid fa-face-smile', tone: 'success' },
  Interested: { icon: 'fa-solid fa-star', tone: 'brand' },
  CallBackLater: { icon: 'fa-solid fa-clock-rotate-left', tone: 'info' },
  Unreachable: { icon: 'fa-solid fa-phone-slash', tone: 'warning' },
  HasIssue: { icon: 'fa-solid fa-triangle-exclamation', tone: 'danger' },
  NotInterested: { icon: 'fa-solid fa-thumbs-down', tone: 'muted' },
};

export const OUTCOME_META: Readonly<Record<FollowUpOutcome, Meta>> = {
  Satisfied: { icon: 'fa-solid fa-face-smile', tone: 'success' },
  InterestedInRenewal: { icon: 'fa-solid fa-arrows-rotate', tone: 'brand' },
  InterestedInUpsell: { icon: 'fa-solid fa-star', tone: 'brand' },
  CallBackLater: { icon: 'fa-solid fa-clock-rotate-left', tone: 'info' },
  NoAnswer: { icon: 'fa-solid fa-phone-slash', tone: 'warning' },
  WrongNumber: { icon: 'fa-solid fa-hashtag', tone: 'warning' },
  HasIssue: { icon: 'fa-solid fa-triangle-exclamation', tone: 'danger' },
  NotInterested: { icon: 'fa-solid fa-thumbs-down', tone: 'muted' },
};

export const CHANNEL_ICONS: Readonly<Record<FollowUpChannel, string>> = {
  Call: 'fa-solid fa-phone',
  WhatsApp: 'fa-brands fa-whatsapp',
  Meeting: 'fa-solid fa-handshake',
  Email: 'fa-solid fa-envelope',
  Other: 'fa-solid fa-ellipsis',
};

export const CONTRACT_STATE_META: Readonly<Record<ContractState, Meta>> = {
  New: { icon: 'fa-solid fa-certificate', tone: 'info' },
  Active: { icon: 'fa-solid fa-circle-check', tone: 'success' },
  ExpiringSoon: { icon: 'fa-solid fa-hourglass-half', tone: 'warning' },
  Expired: { icon: 'fa-solid fa-circle-xmark', tone: 'danger' },
  Upcoming: { icon: 'fa-solid fa-calendar-plus', tone: 'brand' },
  Cancelled: { icon: 'fa-solid fa-ban', tone: 'muted' },
};

export const PRIORITY_TONES: Readonly<Record<FollowUpPriority, Tone>> = {
  High: 'danger',
  Medium: 'warning',
  Low: 'muted',
};

export const QUEUE_ICONS: Readonly<Record<FollowUpQueue, string>> = {
  All: 'fa-solid fa-users',
  ReadyToCall: 'fa-solid fa-phone-volume',
  DueToday: 'fa-solid fa-calendar-day',
  Overdue: 'fa-solid fa-calendar-xmark',
  NotContacted: 'fa-solid fa-user-clock',
  NeedsRenewal: 'fa-solid fa-arrows-rotate',
  HasIssues: 'fa-solid fa-triangle-exclamation',
  Interested: 'fa-solid fa-star',
  RecentlyContacted: 'fa-solid fa-user-check',
  NotInterested: 'fa-solid fa-thumbs-down',
};

export const TICKET_STATUS_TONES: Readonly<Record<SupportTicketStatusName, Tone>> = {
  Open: 'danger',
  InProgress: 'info',
  WaitingCustomer: 'warning',
  Resolved: 'success',
  Closed: 'muted',
};

export function isOpenTicket(ticket: { statusName: SupportTicketStatusName }): boolean {
  return ticket.statusName !== 'Resolved' && ticket.statusName !== 'Closed';
}
