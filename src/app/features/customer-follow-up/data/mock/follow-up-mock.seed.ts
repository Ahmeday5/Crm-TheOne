import { cairoTimeToIso } from '../../../../core/utils/cairo-time.util';
import { SupportTicketPriorityName, SupportTicketStatusName } from '../../../../shared/models';
import {
  DEFAULT_FOLLOW_UP_SETTINGS,
  FollowUpChannel,
  FollowUpLogKind,
  FollowUpLookups,
  FollowUpOutcome,
  FollowUpSettings,
  LookupOption,
  NotInterestedReason,
} from '../../models/customer-follow-up.models';
import { dayFromToday } from './follow-up-rules';

/** Demo data for the mock adapter — every name, number and amount is made up. */

export interface StoredContract {
  id: number;
  title: string;
  status: 'Active' | 'Expired' | 'Cancelled';
  price: number;
  startDate: string;
  endDate: string | null;
  renewalsCount: number;
}

export interface StoredTicket {
  id: number;
  title: string;
  statusName: SupportTicketStatusName;
  priorityName: SupportTicketPriorityName;
  createdAt: string;
  resolvedAt: string | null;
}

export interface StoredLog {
  id: number;
  customerId: number;
  kind: FollowUpLogKind;
  channel: FollowUpChannel | null;
  outcome: FollowUpOutcome | null;
  notInterestedReason: NotInterestedReason | null;
  note: string | null;
  nextFollowUpAt: string | null;
  contractId: number | null;
  ticketId: number | null;
  clientRequestId: string | null;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string | null;
}

export interface StoredCustomer {
  id: number;
  fullName: string;
  companyName: string | null;
  phone: string;
  email: string | null;
  sourceId: number;
  countryId: number;
  governorateId: number | null;
  createdAt: string;
  serviceIds: number[];
  salesPersonId: string | null;
  supportPersonId: string | null;
  noteSales: string | null;
  doNotContact: { reason: string; at: string; byName: string } | null;
  contracts: StoredContract[];
  tickets: StoredTicket[];
}

export interface FollowUpMockState {
  settings: FollowUpSettings;
  customers: StoredCustomer[];
  logs: StoredLog[];
  nextId: number;
}

function options<T extends string | number>(entries: readonly (readonly [T, string])[]): LookupOption<T>[] {
  return entries.map(([id, name]) => ({ id, name }));
}

export const MOCK_LOOKUPS: FollowUpLookups = {
  salesPeople: options([['demo-rep-1', 'منى علي'], ['demo-rep-2', 'كريم حسن'], ['demo-rep-3', 'سارة محمود']]),
  supportPeople: options([['demo-sup-1', 'يوسف عادل'], ['demo-sup-2', 'هبة سامي']]),
  services: options([[1, 'نظام محاسبة'], [2, 'نظام مخازن'], [3, 'تطبيق موبايل'], [4, 'متجر إلكتروني'], [5, 'نظام موارد بشرية']]),
  sources: options([[1, 'Facebook'], [2, 'Google'], [3, 'ترشيح عميل'], [4, 'WhatsApp']]),
  countries: options([[20, 'مصر'], [966, 'السعودية']]),
  governorates: options([[1, 'القاهرة'], [2, 'الجيزة'], [3, 'الإسكندرية'], [4, 'الدقهلية']]),
};

/** Sales users have no demo customers of their own, so they act as this rep in the mock. */
export const MOCK_OWN_REP_ID = MOCK_LOOKUPS.salesPeople[0].id;

type ContractSeed = [startOffset: number, endOffset: number | null, price: number, status?: StoredContract['status']];
type ContactSeed = {
  daysAgo: number;
  outcome: FollowUpOutcome;
  note: string;
  channel?: FollowUpChannel;
  reason?: NotInterestedReason;
};

interface Scenario {
  contracts: ContractSeed[];
  contacts?: ContactSeed[];
  /** Offset of the next follow-up (set by the last contact). */
  next?: { day: number; hour: number };
  tickets?: [title: string, status: SupportTicketStatusName, priority: SupportTicketPriorityName, daysAgo: number][];
  doNotContact?: string;
}

/** One entry per situation the page has to handle; customers cycle through them. */
const SCENARIOS: Scenario[] = [
  { contracts: [[-360, 5, 25000], [-730, -365, 20000, 'Expired']], contacts: [{ daysAgo: 12, outcome: 'InterestedInRenewal', note: 'عايز عرض سعر للتجديد قبل نهاية العقد.' }], next: { day: 0, hour: 23 } },
  { contracts: [[-12, 353, 42000]] },
  { contracts: [[-400, -35, 18000]], contacts: [{ daysAgo: 20, outcome: 'CallBackLater', note: 'طلب نكلمه بعد ما يراجع الميزانية.' }], next: { day: -3, hour: 12 } },
  {
    contracts: [[-150, 215, 30000]],
    contacts: [
      { daysAgo: 9, outcome: 'Satisfied', note: 'مبسوط من السيستم ومفيش ملاحظات.' },
      { daysAgo: 2, outcome: 'HasIssue', note: 'الفواتير مش بتطبع من امبارح.', channel: 'WhatsApp' },
    ],
    next: { day: 1, hour: 11 },
    tickets: [['مشكلة في طباعة الفواتير', 'InProgress', 'High', 2], ['إضافة مستخدم جديد', 'Closed', 'Low', 60]],
  },
  { contracts: [[-380, -15, 15000]], contacts: [{ daysAgo: 15, outcome: 'NotInterested', note: 'اتعاقد مع شركة تانية.', reason: 'ChoseCompetitor' }] },
  { contracts: [[-200, 165, 36000]], contacts: [{ daysAgo: 1, outcome: 'Satisfied', note: 'كله تمام، بيفكر في فرع جديد.' }] },
  { contracts: [] },
  { contracts: [[-345, 20, 28000]], contacts: [{ daysAgo: 4, outcome: 'NoAnswer', note: 'اتصلت مرتين ومردش.' }], next: { day: 2, hour: 13 } },
  { contracts: [[14, 379, 50000], [-355, -5, 45000]], contacts: [{ daysAgo: 6, outcome: 'InterestedInUpsell', note: 'مهتم بتطبيق الموبايل.', channel: 'Meeting' }] },
  { contracts: [[-500, null, 60000]], contacts: [{ daysAgo: 95, outcome: 'Satisfied', note: 'متابعة دورية، مفيش مشاكل.' }] },
  { contracts: [[-300, 65, 12000, 'Cancelled']], doNotContact: 'طلب عدم الاتصال به نهائيًا.' },
  { contracts: [[-120, 245, 33000]], tickets: [['بطء في فتح التقارير', 'Open', 'Medium', 5]] },
];

const FIRST_NAMES = ['أحمد', 'محمد', 'سلمى', 'خالد', 'نورا', 'عمر', 'ياسمين', 'طارق', 'هدى', 'مصطفى', 'رانيا', 'وليد'];
const LAST_NAMES = ['سمير', 'فتحي', 'عبد الله', 'شوقي', 'رمزي', 'الشناوي', 'جمال'];
const COMPANIES = ['النور للتجارة', 'مطاعم البيت', 'صيدليات الشفاء', 'الأمل للمقاولات', 'ستايل للملابس', 'أكاديمية المستقبل', null];
const CUSTOMER_COUNT = 48;

function at(dayOffset: number, hour = 12): string {
  return cairoTimeToIso(dayFromToday(dayOffset), hour * 60);
}

const pick = <T>(list: readonly T[], i: number): T => list[i % list.length];

export function seedFollowUpMock(): FollowUpMockState {
  let nextId = 5000;
  const customers: StoredCustomer[] = [];
  const logs: StoredLog[] = [];

  for (let i = 0; i < CUSTOMER_COUNT; i++) {
    const scenario = pick(SCENARIOS, i);
    const rep = i % 11 === 6 ? null : pick(MOCK_LOOKUPS.salesPeople, i);
    const service = pick(MOCK_LOOKUPS.services, i);
    const id = 900_001 + i;
    const inEgypt = i % 8 !== 5;

    const contracts = scenario.contracts.map(([start, end, price, status], n): StoredContract => ({
      id: ++nextId,
      title: `عقد ${service.name}`,
      status: status ?? 'Active',
      price: price + (i % 5) * 1500,
      startDate: dayFromToday(start),
      endDate: end === null ? null : dayFromToday(end),
      renewalsCount: n === 0 && scenario.contracts.length > 1 ? 1 : 0,
    }));

    customers.push({
      id,
      fullName: `${pick(FIRST_NAMES, i)} ${pick(LAST_NAMES, i)}`,
      companyName: pick(COMPANIES, i),
      // 019 is not an assigned Egyptian mobile prefix — these can never reach a real person.
      phone: `+2019${String(10_000_000 + i * 137)}`,
      email: i % 3 === 0 ? `customer${i + 1}@example.com` : null,
      sourceId: pick(MOCK_LOOKUPS.sources, i).id,
      countryId: inEgypt ? 20 : 966,
      governorateId: inEgypt ? pick(MOCK_LOOKUPS.governorates, i).id : null,
      createdAt: at(-(20 + i * 9)),
      serviceIds: i % 4 === 0 ? [service.id, pick(MOCK_LOOKUPS.services, i + 2).id] : [service.id],
      salesPersonId: rep?.id ?? null,
      supportPersonId: scenario.tickets ? pick(MOCK_LOOKUPS.supportPeople, i).id : null,
      noteSales: i % 6 === 0 ? 'عميل مهم، بيفضل التواصل بعد الضهر.' : null,
      doNotContact: scenario.doNotContact ? { reason: scenario.doNotContact, at: at(-10), byName: rep?.name ?? 'منى علي' } : null,
      contracts,
      tickets: (scenario.tickets ?? []).map(([title, statusName, priorityName, daysAgo]): StoredTicket => ({
        id: ++nextId,
        title,
        statusName,
        priorityName,
        createdAt: at(-daysAgo, 10),
        resolvedAt: statusName === 'Closed' ? at(-daysAgo + 2, 10) : null,
      })),
    });

    const contacts = scenario.contacts ?? [];
    contacts.forEach((contact, n) => {
      const isLast = n === contacts.length - 1;
      logs.push({
        id: ++nextId,
        customerId: id,
        kind: 'Contact',
        channel: contact.channel ?? 'Call',
        outcome: contact.outcome,
        notInterestedReason: contact.reason ?? null,
        note: contact.note,
        nextFollowUpAt: isLast && scenario.next ? at(scenario.next.day, scenario.next.hour) : null,
        contractId: contracts[0]?.id ?? null,
        ticketId: contact.outcome === 'HasIssue' ? customers[i].tickets[0]?.id ?? null : null,
        clientRequestId: null,
        createdById: rep?.id ?? 'demo-rep-1',
        createdByName: rep?.name ?? 'منى علي',
        createdAt: at(-contact.daysAgo, 14),
        updatedAt: null,
      });
    });
  }

  return { settings: { ...DEFAULT_FOLLOW_UP_SETTINGS }, customers, logs, nextId };
}
