import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { DEFAULT_FOLLOW_UP_SETTINGS as RULES, FollowUpContract } from '../../models/customer-follow-up.models';
import { MockRow, contractStateOf, currentContractOf, dayFromToday, inQueue, matchesFilters, priorityOf, statusAfter } from './follow-up-rules';

const DAY = 86_400_000;
const today = cairoToday();

function contract(id: number, start: number, end: number | null, status: FollowUpContract['status'] = 'Active'): FollowUpContract {
  const startDate = dayFromToday(start);
  const endDate = end === null ? null : dayFromToday(end);
  return {
    id, title: `C${id}`, status, startDate, endDate, price: 1000, daysRemaining: end, renewalsCount: 0, createdByName: null,
    state: contractStateOf({ status, startDate, endDate }, RULES, today),
  };
}

function row(patch: Partial<MockRow> = {}): MockRow {
  const contracts = patch.contracts ?? [];
  return {
    customerId: 1, fullName: 'Test', companyName: null, phone: null, source: null, countryName: null, governorateName: null,
    createdAt: new Date().toISOString(), services: [], salesPersonId: null, salesPersonName: null, supportPersonId: null, supportPersonName: null,
    status: 'NotContacted', lastOutcome: null, notInterestedReason: null, doNotContact: false, doNotContactReason: null, lastContactedAt: null,
    lastContactedById: null, lastContactedByName: null, lastNote: null, isRecentlyContacted: false, contactsCount: 0, nextFollowUpAt: null,
    isOverdue: false, priority: 'Low', priorityScore: 0, priorityReasons: [], openTickets: 0, totalTickets: 0, contractsValue: 0,
    sourceId: 1, countryId: 20, governorateId: null, contractsCount: contracts.length,
    currentContractId: currentContractOf(contracts)?.id ?? null, ...patch, contracts,
  };
}

describe('follow-up rules', () => {
  it('gives each contract exactly one state', () => {
    const state = (start: number, end: number | null, status?: FollowUpContract['status']) => contract(1, start, end, status).state;
    expect(state(-100, 100, 'Cancelled')).toBe('Cancelled');
    expect(state(-100, -1)).toBe('Expired');
    expect(state(-100, 0)).toBe('ExpiringSoon');
    expect(state(-100, 30)).toBe('ExpiringSoon');
    expect(state(-100, 31)).toBe('Active');
    expect(state(-30, 300)).toBe('New');
    expect(state(1, 300)).toBe('Upcoming');
    expect(state(-500, null)).toBe('Active');
  });

  it('picks the running contract over an ended one', () => {
    expect(currentContractOf([contract(1, -800, -400), contract(2, -100, 200)])?.id).toBe(2);
    expect(currentContractOf([contract(1, -800, -400), contract(2, -390, -20)])?.id).toBe(2);
    expect(currentContractOf([])).toBeNull();
  });

  it('keeps what we know when nobody answers', () => {
    expect(statusAfter('Interested', 'NoAnswer')).toBe('Interested');
    expect(statusAfter('Satisfied', 'NoAnswer')).toBe('Unreachable');
    expect(statusAfter('NotInterested', 'InterestedInRenewal')).toBe('Interested');
  });

  it('leaves recently contacted, uninterested and blocked customers out of the call list', () => {
    const recent = { lastContactedAt: new Date(Date.now() - DAY).toISOString(), isRecentlyContacted: true };
    expect(inQueue(row(), 'ReadyToCall')).toBeTrue();
    expect(inQueue(row(recent), 'ReadyToCall')).toBeFalse();
    expect(inQueue(row({ ...recent, nextFollowUpAt: new Date().toISOString() }), 'ReadyToCall')).toBeTrue();
    expect(inQueue(row({ nextFollowUpAt: new Date(Date.now() + 5 * DAY).toISOString() }), 'ReadyToCall')).toBeFalse();
    expect(inQueue(row({ status: 'NotInterested' }), 'ReadyToCall')).toBeFalse();
    expect(inQueue(row({ doNotContact: true }), 'ReadyToCall')).toBeFalse();
  });

  it('filters by the current contract unless asked for any', () => {
    const customer = row({ contracts: [contract(1, -800, -400), contract(2, -100, 200)] });
    expect(matchesFilters(customer, { ContractState: ['Expired'] })).toBeFalse();
    expect(matchesFilters(customer, { ContractState: ['Expired'], ContractScope: 'Any' })).toBeTrue();
  });

  it('requires one contract to meet every contract filter', () => {
    const customer = row({ contracts: [contract(1, -800, -400), contract(2, -100, 200)] });
    expect(matchesFilters(customer, { ContractScope: 'Any', ContractState: ['Expired'], ContractEndFrom: today })).toBeFalse();
  });

  it('scores urgency and explains it', () => {
    const urgent = row({ contracts: [contract(1, -360, 5)], isOverdue: true, lastContactedAt: new Date().toISOString() });
    expect(priorityOf(urgent, RULES)).toEqual({ priority: 'High', priorityScore: 70, priorityReasons: ['FollowUpOverdue', 'ContractEndsThisWeek'] });
    expect(priorityOf({ ...urgent, doNotContact: true }, RULES).priorityScore).toBe(0);
  });
});
