import { ContractStatus, SupportTicketPriorityName, SupportTicketStatusName } from '../../../shared/models';

/**
 * Customer follow-ups (`/customer-follow-up`) — buyers merged with their
 * contracts plus the follow-up log. Mirrors `api/CustomerFollowUps/*` 1:1.
 */

// ─────────────────────────── enums ───────────────────────────

/** Where the customer stands, derived by the server from the last contact. */
export const FOLLOW_UP_STATUSES = [
  'NotContacted',
  'Satisfied',
  'Interested',
  'CallBackLater',
  'Unreachable',
  'HasIssue',
  'NotInterested',
] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

/** Result of one contact. */
export const FOLLOW_UP_OUTCOMES = [
  'Satisfied',
  'InterestedInRenewal',
  'InterestedInUpsell',
  'CallBackLater',
  'NoAnswer',
  'WrongNumber',
  'HasIssue',
  'NotInterested',
] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];

export const FOLLOW_UP_CHANNELS = ['Call', 'WhatsApp', 'Meeting', 'Email', 'Other'] as const;
export type FollowUpChannel = (typeof FOLLOW_UP_CHANNELS)[number];

/** `Contact` moves the customer's status; `Note` never does; `System` is server-written. */
export type FollowUpLogKind = 'Contact' | 'Note' | 'System';

export const NOT_INTERESTED_REASONS = [
  'PriceTooHigh',
  'ChoseCompetitor',
  'NoLongerNeeded',
  'PoorService',
  'BusinessClosed',
  'Other',
] as const;
export type NotInterestedReason = (typeof NOT_INTERESTED_REASONS)[number];

/** Computed contract state — a contract is in exactly one. */
export const CONTRACT_STATES = ['New', 'Active', 'ExpiringSoon', 'Expired', 'Upcoming', 'Cancelled'] as const;
export type ContractState = (typeof CONTRACT_STATES)[number];

export const FOLLOW_UP_PRIORITIES = ['High', 'Medium', 'Low'] as const;
export type FollowUpPriority = (typeof FOLLOW_UP_PRIORITIES)[number];

export type FollowUpPriorityReason =
  | 'FollowUpOverdue'
  | 'ContractExpired'
  | 'ContractEndsThisWeek'
  | 'ContractExpiringSoon'
  | 'OpenIssue'
  | 'NeverContacted'
  | 'StaleContact';

/** Ready-made work lists — the page tabs, in display order. */
export const FOLLOW_UP_QUEUES = [
  'All',
  'ReadyToCall',
  'DueToday',
  'Overdue',
  'NotContacted',
  'NeedsRenewal',
  'HasIssues',
  'Interested',
  'RecentlyContacted',
  'NotInterested',
] as const;
export type FollowUpQueue = (typeof FOLLOW_UP_QUEUES)[number];

export const FOLLOW_UP_SORTS = [
  'Priority',
  'NextFollowUp',
  'ContractEnd',
  'OldestContact',
  'ContractsValue',
  'Newest',
  'Name',
] as const;
export type FollowUpSort = (typeof FOLLOW_UP_SORTS)[number];

/** `Current` = the customer's current contract; `Any` = any of their contracts. */
export type ContractScope = 'Current' | 'Any';

// ─────────────────────────── reads ───────────────────────────

export interface FollowUpContract {
  id: number;
  title: string;
  /** Stored status — show `state` instead. */
  status: ContractStatus;
  state: ContractState;
  price: number;
  /** `yyyy-MM-dd`. */
  startDate: string;
  /** `yyyy-MM-dd`; `null` = open-ended. */
  endDate: string | null;
  /** Negative once ended; `null` for open-ended contracts. */
  daysRemaining: number | null;
  renewalsCount: number;
  createdByName: string | null;
}

export interface FollowUpCustomer {
  customerId: number;
  fullName: string;
  companyName: string | null;
  phone: string | null;
  source: string | null;
  countryName: string | null;
  governorateName: string | null;
  createdAt: string;
  services: { id: number; name: string }[];
  salesPersonId: string | null;
  salesPersonName: string | null;
  supportPersonId: string | null;
  supportPersonName: string | null;

  status: FollowUpStatus;
  lastOutcome: FollowUpOutcome | null;
  notInterestedReason: NotInterestedReason | null;
  doNotContact: boolean;
  doNotContactReason: string | null;
  lastContactedAt: string | null;
  lastContactedById: string | null;
  lastContactedByName: string | null;
  lastNote: string | null;
  isRecentlyContacted: boolean;
  contactsCount: number;
  nextFollowUpAt: string | null;
  isOverdue: boolean;

  priority: FollowUpPriority;
  priorityScore: number;
  priorityReasons: FollowUpPriorityReason[];

  openTickets: number;
  totalTickets: number;

  contractsCount: number;
  contractsValue: number;
  currentContractId: number | null;
  contracts: FollowUpContract[];
}

export interface FollowUpTicket {
  id: number;
  ticketNumber: number;
  title: string;
  statusName: SupportTicketStatusName;
  priorityName: SupportTicketPriorityName;
  createdAt: string;
  resolvedAt: string | null;
}

export interface FollowUpCustomerDetails extends FollowUpCustomer {
  email: string | null;
  address: string | null;
  noteMarketing: string | null;
  noteSales: string | null;
  noteSupport: string | null;
  doNotContactAt: string | null;
  doNotContactByName: string | null;
  tickets: FollowUpTicket[];
}

export interface FollowUpLog {
  id: number;
  customerId: number;
  kind: FollowUpLogKind;
  channel: FollowUpChannel | null;
  outcome: FollowUpOutcome | null;
  notInterestedReason: NotInterestedReason | null;
  note: string | null;
  nextFollowUpAt: string | null;
  contractId: number | null;
  contractTitle: string | null;
  ticketId: number | null;
  ticketNumber: number | null;
  ticketStatusName: SupportTicketStatusName | null;
  createdById: string;
  createdByName: string;
  createdByImageUrl: string | null;
  createdAt: string;
  updatedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface FollowUpSummary {
  totalCustomers: number;
  totalContracts: number;
  activeContractsValue: number;
  contactedToday: number;
  contactedLast7Days: number;
  queues: Record<FollowUpQueue, number>;
  byContractState: Record<ContractState | 'None', number>;
}

export interface FollowUpAccess {
  canAccess: boolean;
  scope: 'All' | 'Own' | 'None';
  canCreate: boolean;
  canExport: boolean;
  canManageSettings: boolean;
}

export interface FollowUpSettings {
  /** The switch that opens the page to sales reps (their own customers only). */
  openToSalesReps: boolean;
  recentContactDays: number;
  expiringSoonDays: number;
  newContractDays: number;
  staleAfterDays: number;
}

export const DEFAULT_FOLLOW_UP_SETTINGS: Readonly<FollowUpSettings> = {
  openToSalesReps: false,
  recentContactDays: 7,
  expiringSoonDays: 30,
  newContractDays: 30,
  staleAfterDays: 60,
};

// ─────────────────────────── query ───────────────────────────

/** Every filter of the list and the summary. Empty values are never sent. */
export interface FollowUpFilterParams {
  Search?: string;
  Status?: FollowUpStatus[];
  ExcludeStatus?: FollowUpStatus[];
  LastOutcome?: FollowUpOutcome[];
  Priority?: FollowUpPriority[];
  DoNotContact?: boolean;
  HasOpenTickets?: boolean;
  /** Last contact older than N days, or never contacted. */
  NotContactedForDays?: number;
  ContactedFrom?: string;
  ContactedTo?: string;
  LastContactedById?: string;
  NextFollowUpFrom?: string;
  NextFollowUpTo?: string;
  HasNextFollowUp?: boolean;
  HasContract?: boolean;
  ContractScope?: ContractScope;
  ContractState?: ContractState[];
  ContractStartFrom?: string;
  ContractStartTo?: string;
  ContractEndFrom?: string;
  ContractEndTo?: string;
  MinPrice?: number;
  MaxPrice?: number;
  MinContracts?: number;
  MaxContracts?: number;
  SalesPersonId?: string;
  /** Never together with `SalesPersonId` (400). */
  Unassigned?: boolean;
  SupportPersonId?: string;
  ServiceId?: number[];
  SourceId?: number;
  CountryId?: number;
  GovernorateId?: number;
  CreatedFrom?: string;
  CreatedTo?: string;
}

export interface FollowUpListQuery extends FollowUpFilterParams {
  PageIndex: number;
  PageSize: number;
  Queue?: FollowUpQueue;
  Sort?: FollowUpSort;
}

/** Server cap on `PageSize`. */
export const FOLLOW_UP_MAX_PAGE_SIZE = 100;

// ─────────────────────────── writes ───────────────────────────

export const FOLLOW_UP_NOTE_MAX = 2000;
export const DO_NOT_CONTACT_REASON_MAX = 500;

export interface NewTicketInput {
  title: string;
  description: string;
  serviceId: number;
  priority: SupportTicketPriorityName;
}

export interface CreateFollowUpLogInput {
  /** Idempotency key — one per opened form, reused on retry. */
  clientRequestId: string;
  kind: Exclude<FollowUpLogKind, 'System'>;
  channel: FollowUpChannel | null;
  outcome: FollowUpOutcome | null;
  notInterestedReason: NotInterestedReason | null;
  note: string | null;
  /** UTC ISO; `null` clears the customer's next follow-up. */
  nextFollowUpAt: string | null;
  contractId: number | null;
  ticketId: number | null;
  newTicket: NewTicketInput | null;
}

export interface CreateFollowUpLogResult {
  log: FollowUpLog;
  customer: FollowUpCustomer;
}

export interface BulkScheduleInput {
  customerIds: number[];
  nextFollowUpAt: string;
}

export type BulkSkipReason = 'do_not_contact' | 'not_interested' | 'not_your_customer' | 'customer_not_buyer';

export interface BulkScheduleResult {
  updated: number;
  skipped: { customerId: number; reason: BulkSkipReason }[];
}

// ─────────────────────────── lookups ───────────────────────────

export interface LookupOption<T extends string | number = string | number> {
  id: T;
  name: string;
}

/** Options of the filter panel. */
export interface FollowUpLookups {
  salesPeople: LookupOption<string>[];
  supportPeople: LookupOption<string>[];
  services: LookupOption<number>[];
  sources: LookupOption<number>[];
  countries: LookupOption<number>[];
  governorates: LookupOption<number>[];
}
