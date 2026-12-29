import { cleanFilters, filterChips, hasInvertedRange, withoutFilter } from './follow-up-filters.util';

describe('follow-up filters', () => {
  it('drops empty values but keeps an explicit "no" and zero', () => {
    expect(cleanFilters({ Search: '', Status: [], HasContract: false, GovernorateId: 0 })).toEqual({ HasContract: false, GovernorateId: 0 });
  });

  it('never sends a rep together with "unassigned"', () => {
    expect(cleanFilters({ SalesPersonId: 'x', Unassigned: true })).toEqual({ Unassigned: true });
  });

  it('sends the contract scope only when it qualifies a contract filter', () => {
    expect(cleanFilters({ ContractScope: 'Any' })).toEqual({});
    expect(cleanFilters({ ContractScope: 'Any', MinPrice: 5 })).toEqual({ ContractScope: 'Any', MinPrice: 5 });
  });

  it('spots a range typed the wrong way round', () => {
    expect(hasInvertedRange({ MinPrice: 10, MaxPrice: 5 })).toBeTrue();
    expect(hasInvertedRange({ ContractEndFrom: '2026-01-01', ContractEndTo: '2026-01-01' })).toBeFalse();
  });

  it('shows one chip per filter and removes a whole range at once', () => {
    const filters = { ContractEndFrom: '2026-01-01', ContractEndTo: '2026-02-01', Search: 'x' };
    const chips = filterChips(filters, null, (k) => k);
    expect(chips.length).toBe(1);
    expect(withoutFilter(filters, chips[0].keys)).toEqual({ Search: 'x' });
  });
});
