import { addDays, cairoDayOf, cairoToday, diffDays } from '../../../../core/utils/cairo-time.util';
import {
  ContractState,
  FollowUpContract,
  FollowUpCustomer,
  FollowUpFilterParams,
  FollowUpOutcome,
  FollowUpPriority,
  FollowUpPriorityReason,
  FollowUpQueue,
  FollowUpSettings,
  FollowUpSort,
  FollowUpStatus,
} from '../../models/customer-follow-up.models';

/**
 * The server's business rules, for the mock adapter only (the live backend
 * computes all of this itself). Pure; days are Cairo calendar days.
 * Delete with the rest of `data/mock` once the area is live for good.
 */

/** Filter fields that aren't shown on the row but are filterable. */
export interface MockRow extends FollowUpCustomer {
  sourceId: number;
  countryId: number;
  governorateId: number | null;
}

type StoredContract = { status: string; startDate: string; endDate: string | null };

/** Exactly one state per contract; the order of the checks is the contract's precedence. */
export function contractStateOf(c: StoredContract, rules: FollowUpSettings, today = cairoToday()): ContractState {
  if (c.status === 'Cancelled') return 'Cancelled';
  if (c.status === 'Expired' || (c.endDate !== null && c.endDate < today)) return 'Expired';
  if (c.startDate > today) return 'Upcoming';
  if (c.endDate !== null && diffDays(today, c.endDate) <= rules.expiringSoonDays) return 'ExpiringSoon';
  if (diffDays(c.startDate, today) <= rules.newContractDays) return 'New';
  return 'Active';
}

const RUNNING: ReadonlySet<ContractState> = new Set<ContractState>(['New', 'Active', 'ExpiringSoon']);

export function isRunning(state: ContractState): boolean {
  return RUNNING.has(state);
}

/** Running → nearest upcoming → latest expired → latest cancelled. */
export function currentContractOf(contracts: readonly FollowUpContract[]): FollowUpContract | null {
  const latestEnd = (a: FollowUpContract, b: FollowUpContract) => (b.endDate ?? '').localeCompare(a.endDate ?? '');
  const of = (state: ContractState) => contracts.filter((c) => c.state === state);
  return (
    contracts.find((c) => isRunning(c.state)) ??
    of('Upcoming').sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ??
    of('Expired').sort(latestEnd)[0] ??
    of('Cancelled').sort(latestEnd)[0] ??
    null
  );
}

export function currentOf(c: FollowUpCustomer): FollowUpContract | null {
  return c.contracts.find((x) => x.id === c.currentContractId) ?? null;
}

const STATUS_OF_OUTCOME: Readonly<Record<FollowUpOutcome, FollowUpStatus>> = {
  Satisfied: 'Satisfied',
  InterestedInRenewal: 'Interested',
  InterestedInUpsell: 'Interested',
  CallBackLater: 'CallBackLater',
  NoAnswer: 'Unreachable',
  WrongNumber: 'Unreachable',
  HasIssue: 'HasIssue',
  NotInterested: 'NotInterested',
};

const KEPT_ON_NO_ANSWER: ReadonlySet<FollowUpStatus> = new Set<FollowUpStatus>(['Interested', 'HasIssue', 'NotInterested']);

/** An unanswered call never erases what we already know about the customer. */
export function statusAfter(current: FollowUpStatus, outcome: FollowUpOutcome): FollowUpStatus {
  return outcome === 'NoAnswer' && KEPT_ON_NO_ANSWER.has(current) ? current : STATUS_OF_OUTCOME[outcome];
}

export function isWithinLastDays(iso: string | null, days: number, now = Date.now()): boolean {
  return iso !== null && now - Date.parse(iso) <= days * 86_400_000;
}

type PriorityInput = Pick<
  FollowUpCustomer,
  'status' | 'doNotContact' | 'isOverdue' | 'openTickets' | 'lastContactedAt' | 'contracts' | 'currentContractId'
>;

export function priorityOf(
  c: PriorityInput,
  rules: FollowUpSettings,
  now = Date.now(),
): { priority: FollowUpPriority; priorityScore: number; priorityReasons: FollowUpPriorityReason[] } {
  if (c.status === 'NotInterested' || c.doNotContact) return { priority: 'Low', priorityScore: 0, priorityReasons: [] };
  const reasons: FollowUpPriorityReason[] = [];
  let score = 0;
  const add = (points: number, reason: FollowUpPriorityReason) => {
    score += points;
    reasons.push(reason);
  };
  const contract = c.contracts.find((x) => x.id === c.currentContractId);

  if (c.isOverdue) add(40, 'FollowUpOverdue');
  if (contract?.state === 'Expired') add(30, 'ContractExpired');
  else if (contract?.state === 'ExpiringSoon') {
    if ((contract.daysRemaining ?? 0) <= 7) add(30, 'ContractEndsThisWeek');
    else add(20, 'ContractExpiringSoon');
  }
  if (c.status === 'HasIssue' || c.openTickets > 0) add(25, 'OpenIssue');
  if (!c.lastContactedAt) add(15, 'NeverContacted');
  else if (!isWithinLastDays(c.lastContactedAt, rules.staleAfterDays, now)) add(10, 'StaleContact');

  const priorityScore = Math.min(100, score);
  return { priority: priorityScore >= 50 ? 'High' : priorityScore >= 25 ? 'Medium' : 'Low', priorityScore, priorityReasons: reasons };
}

export function inQueue(c: FollowUpCustomer, queue: FollowUpQueue, now = new Date()): boolean {
  const today = cairoToday(now);
  const dueDay = c.nextFollowUpAt ? cairoDayOf(c.nextFollowUpAt) : null;
  switch (queue) {
    case 'All':
      return true;
    case 'ReadyToCall':
      if (c.doNotContact || c.status === 'NotInterested') return false;
      return dueDay ? dueDay <= today : !c.isRecentlyContacted;
    case 'DueToday':
      return !c.doNotContact && dueDay === today && !c.isOverdue;
    case 'Overdue':
      return !c.doNotContact && c.isOverdue;
    case 'NotContacted':
      return c.status === 'NotContacted';
    case 'NeedsRenewal': {
      const state = currentOf(c)?.state;
      return c.status !== 'NotInterested' && (state === 'ExpiringSoon' || state === 'Expired');
    }
    case 'HasIssues':
      return c.status === 'HasIssue' || c.openTickets > 0;
    case 'Interested':
      return c.status === 'Interested';
    case 'RecentlyContacted':
      return c.isRecentlyContacted;
    case 'NotInterested':
      return c.status === 'NotInterested' || c.doNotContact;
  }
}

/** Inclusive day range; a missing value never matches an active range. */
function inDays(day: string | null, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  return day !== null && (!from || day >= from) && (!to || day <= to);
}

function oneOf<T>(value: T | null, wanted: readonly T[] | undefined): boolean {
  return !wanted?.length || (value !== null && wanted.includes(value));
}

function equals<T>(value: T, wanted: T | undefined): boolean {
  return wanted === undefined || value === wanted;
}

function matchesContract(c: FollowUpContract, f: FollowUpFilterParams): boolean {
  return (
    oneOf(c.state, f.ContractState) &&
    inDays(c.startDate, f.ContractStartFrom, f.ContractStartTo) &&
    inDays(c.endDate, f.ContractEndFrom, f.ContractEndTo) &&
    (f.MinPrice === undefined || c.price >= f.MinPrice) &&
    (f.MaxPrice === undefined || c.price <= f.MaxPrice)
  );
}

function hasContractFilter(f: FollowUpFilterParams): boolean {
  return (
    !!f.ContractState?.length ||
    !!(f.ContractStartFrom || f.ContractStartTo || f.ContractEndFrom || f.ContractEndTo) ||
    f.MinPrice !== undefined ||
    f.MaxPrice !== undefined
  );
}

function matchesSearch(c: MockRow, term: string | undefined): boolean {
  const q = term?.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  return (
    [c.fullName, c.companyName, ...c.contracts.map((x) => x.title)].some((v) => v?.toLowerCase().includes(q)) ||
    (digits.length > 0 && ((c.phone ?? '').includes(digits) || c.contracts.some((x) => String(x.id) === digits)))
  );
}

export function matchesFilters(c: MockRow, f: FollowUpFilterParams, now = new Date()): boolean {
  if (!matchesSearch(c, f.Search)) return false;
  if (!oneOf(c.status, f.Status) || f.ExcludeStatus?.includes(c.status)) return false;
  if (!oneOf(c.lastOutcome, f.LastOutcome) || !oneOf(c.priority, f.Priority)) return false;
  if (!equals(c.doNotContact, f.DoNotContact) || !equals(c.openTickets > 0, f.HasOpenTickets)) return false;
  if (f.NotContactedForDays !== undefined && isWithinLastDays(c.lastContactedAt, f.NotContactedForDays, now.getTime())) return false;
  if (!inDays(c.lastContactedAt && cairoDayOf(c.lastContactedAt), f.ContactedFrom, f.ContactedTo)) return false;
  if (!equals(c.lastContactedById, f.LastContactedById)) return false;
  if (!inDays(c.nextFollowUpAt && cairoDayOf(c.nextFollowUpAt), f.NextFollowUpFrom, f.NextFollowUpTo)) return false;
  if (!equals(c.nextFollowUpAt !== null, f.HasNextFollowUp) || !equals(c.contractsCount > 0, f.HasContract)) return false;
  if (hasContractFilter(f)) {
    const current = currentOf(c);
    const pool = f.ContractScope === 'Any' ? c.contracts : current ? [current] : [];
    if (!pool.some((x) => matchesContract(x, f))) return false;
  }
  if (f.MinContracts !== undefined && c.contractsCount < f.MinContracts) return false;
  if (f.MaxContracts !== undefined && c.contractsCount > f.MaxContracts) return false;
  if (!equals(c.salesPersonId, f.SalesPersonId) || (f.Unassigned && c.salesPersonId !== null)) return false;
  if (!equals(c.supportPersonId, f.SupportPersonId)) return false;
  if (f.ServiceId?.length && !c.services.some((s) => f.ServiceId!.includes(s.id))) return false;
  if (!equals(c.sourceId, f.SourceId) || !equals(c.countryId, f.CountryId)) return false;
  if (f.GovernorateId !== undefined && (c.governorateId ?? 0) !== f.GovernorateId) return false;
  return inDays(cairoDayOf(c.createdAt), f.CreatedFrom, f.CreatedTo);
}

/** Nulls last. */
function ascending(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

export function compareBy(sort: FollowUpSort): (a: FollowUpCustomer, b: FollowUpCustomer) => number {
  const by: Record<FollowUpSort, (a: FollowUpCustomer, b: FollowUpCustomer) => number> = {
    Priority: (a, b) => b.priorityScore - a.priorityScore,
    NextFollowUp: (a, b) => ascending(a.nextFollowUpAt, b.nextFollowUpAt),
    ContractEnd: (a, b) => ascending(currentOf(a)?.endDate ?? null, currentOf(b)?.endDate ?? null),
    // Never contacted first, then the longest silence.
    OldestContact: (a, b) => (a.lastContactedAt ?? '').localeCompare(b.lastContactedAt ?? ''),
    ContractsValue: (a, b) => b.contractsValue - a.contractsValue,
    Newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
    Name: (a, b) => a.fullName.localeCompare(b.fullName, 'ar'),
  };
  return (a, b) => by[sort](a, b) || a.customerId - b.customerId;
}

/** `today` shifted by `days` — keeps the seed readable. */
export function dayFromToday(days: number, today = cairoToday()): string {
  return addDays(today, days);
}
