import { FollowUpFilterParams, FollowUpLookups, LookupOption } from '../models/customer-follow-up.models';

/** Pure helpers around the filter object — it is sent to the API as is. */

export type FilterKey = keyof FollowUpFilterParams;

/** `ContractScope` only qualifies the contract filters; alone it filters nothing. */
const CONTRACT_KEYS: readonly FilterKey[] = [
  'ContractState',
  'ContractStartFrom',
  'ContractStartTo',
  'ContractEndFrom',
  'ContractEndTo',
  'MinPrice',
  'MaxPrice',
];

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

/** Drops empty values, and rules the server would reject or ignore. */
export function cleanFilters(filters: FollowUpFilterParams): FollowUpFilterParams {
  const out = Object.fromEntries(Object.entries(filters).filter(([, v]) => !isEmpty(v))) as FollowUpFilterParams;
  if (out.Unassigned) delete out.SalesPersonId;
  else delete out.Unassigned;
  if (out.ContractScope !== 'Any' || !CONTRACT_KEYS.some((k) => k in out)) delete out.ContractScope;
  return out;
}

export function withoutFilter(filters: FollowUpFilterParams, keys: readonly FilterKey[]): FollowUpFilterParams {
  const next = { ...filters };
  for (const key of keys) delete next[key];
  return cleanFilters(next);
}

/** First range typed the wrong way round, if any. */
export function hasInvertedRange(f: FollowUpFilterParams): boolean {
  const ranges: [string | number | undefined, string | number | undefined][] = [
    [f.ContactedFrom, f.ContactedTo],
    [f.NextFollowUpFrom, f.NextFollowUpTo],
    [f.ContractStartFrom, f.ContractStartTo],
    [f.ContractEndFrom, f.ContractEndTo],
    [f.CreatedFrom, f.CreatedTo],
    [f.MinPrice, f.MaxPrice],
    [f.MinContracts, f.MaxContracts],
  ];
  return ranges.some(([from, to]) => from !== undefined && to !== undefined && from !== '' && to !== '' && from > to);
}

export interface FilterChip {
  /** Filters removed together with the chip. */
  keys: FilterKey[];
  label: string;
  value: string;
}

type Translate = (key: string) => string;

const T = 'customerFollowUp';

/** One removable chip per active filter (`Search` has its own box). */
export function filterChips(f: FollowUpFilterParams, lookups: FollowUpLookups | null, t: Translate): FilterChip[] {
  const chips: FilterChip[] = [];
  const add = (labelKey: string, keys: FilterKey[], value: string) =>
    chips.push({ keys, label: t(`${T}.filters.${labelKey}`), value });
  const nameIn = (options: readonly LookupOption[] | undefined, id: string | number) =>
    options?.find((o) => o.id === id)?.name ?? '…';

  const enums = (labelKey: string, key: FilterKey, group: string, values: readonly string[] | undefined) => {
    if (values?.length) add(labelKey, [key], values.map((v) => t(`${T}.${group}.${v}`)).join('، '));
  };
  const flag = (labelKey: string, key: FilterKey, value: boolean | undefined) => {
    if (value !== undefined) add(labelKey, [key], t(value ? 'common.yes' : 'common.no'));
  };
  const lookup = (labelKey: string, key: FilterKey, options: readonly LookupOption[] | undefined, id: string | number | undefined) => {
    if (id !== undefined) add(labelKey, [key], nameIn(options, id));
  };
  const range = (labelKey: string, fromKey: FilterKey, toKey: FilterKey) => {
    const from = f[fromKey];
    const to = f[toKey];
    if (from === undefined && to === undefined) return;
    add(labelKey, [fromKey, toKey], `${from ?? '…'} ← ${to ?? '…'}`);
  };

  enums('status', 'Status', 'status', f.Status);
  enums('excludeStatus', 'ExcludeStatus', 'status', f.ExcludeStatus);
  enums('lastOutcome', 'LastOutcome', 'outcome', f.LastOutcome);
  enums('priority', 'Priority', 'priority', f.Priority);
  enums('contractState', 'ContractState', 'contractState', f.ContractState);
  if (f.ContractScope === 'Any') add('contractScope', ['ContractScope'], t(`${T}.filters.scopeAny`));
  flag('hasContract', 'HasContract', f.HasContract);
  flag('doNotContact', 'DoNotContact', f.DoNotContact);
  flag('hasOpenTickets', 'HasOpenTickets', f.HasOpenTickets);
  flag('hasNextFollowUp', 'HasNextFollowUp', f.HasNextFollowUp);
  if (f.NotContactedForDays !== undefined) add('notContactedForDays', ['NotContactedForDays'], String(f.NotContactedForDays));
  range('contacted', 'ContactedFrom', 'ContactedTo');
  range('nextFollowUp', 'NextFollowUpFrom', 'NextFollowUpTo');
  range('contractStart', 'ContractStartFrom', 'ContractStartTo');
  range('contractEnd', 'ContractEndFrom', 'ContractEndTo');
  range('price', 'MinPrice', 'MaxPrice');
  range('contractsCount', 'MinContracts', 'MaxContracts');
  range('created', 'CreatedFrom', 'CreatedTo');
  lookup('salesPerson', 'SalesPersonId', lookups?.salesPeople, f.SalesPersonId);
  if (f.Unassigned) add('salesPerson', ['Unassigned'], t(`${T}.unassigned`));
  lookup('supportPerson', 'SupportPersonId', lookups?.supportPeople, f.SupportPersonId);
  lookup('lastContactedBy', 'LastContactedById', lookups?.salesPeople, f.LastContactedById);
  if (f.ServiceId?.length) add('service', ['ServiceId'], f.ServiceId.map((id) => nameIn(lookups?.services, id)).join('، '));
  lookup('source', 'SourceId', lookups?.sources, f.SourceId);
  lookup('country', 'CountryId', lookups?.countries, f.CountryId);
  lookup('governorate', 'GovernorateId', lookups?.governorates, f.GovernorateId);
  return chips;
}
