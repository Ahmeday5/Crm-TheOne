import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { MockStore, fail, mockReply, nowIso, page } from '../../../../core/mocks/mock-http.util';
import { AuthService } from '../../../../core/services/auth.service';
import { cairoDayOf, cairoToday, diffDays } from '../../../../core/utils/cairo-time.util';
import { PagedResult } from '../../../../shared/models';
import {
  BulkScheduleInput,
  BulkScheduleResult,
  BulkSkipReason,
  CONTRACT_STATES,
  CreateFollowUpLogInput,
  CreateFollowUpLogResult,
  FOLLOW_UP_QUEUES,
  FollowUpAccess,
  FollowUpContract,
  FollowUpCustomer,
  FollowUpCustomerDetails,
  FollowUpFilterParams,
  FollowUpListQuery,
  FollowUpLog,
  FollowUpLookups,
  FollowUpQueue,
  FollowUpSettings,
  FollowUpStatus,
  FollowUpSummary,
  FollowUpTicket,
} from '../../models/customer-follow-up.models';
import { isOpenTicket } from '../../utils/follow-up-meta.const';
import { CustomerFollowUpGateway } from '../customer-follow-up.gateway';
import {
  MockRow,
  compareBy,
  contractStateOf,
  currentContractOf,
  currentOf,
  inQueue,
  isRunning,
  isWithinLastDays,
  matchesFilters,
  priorityOf,
  statusAfter,
} from './follow-up-rules';
import {
  FollowUpMockState,
  MOCK_LOOKUPS,
  MOCK_OWN_REP_ID,
  StoredCustomer,
  StoredLog,
  StoredTicket,
  seedFollowUpMock,
} from './follow-up-mock.seed';

const STORE_KEY = 'mock.customerFollowUps.v1';
const EDIT_WINDOW_MS = 24 * 3_600_000;
const TICKETS_IN_DETAILS = 10;

const nameOf = (list: readonly { id: string | number; name: string }[], id: string | number | null) =>
  list.find((o) => o.id === id)?.name ?? null;

/**
 * In-memory backend for `CONTRACT_MOCKS.customerFollowUps`, persisted in this
 * browser. Enforces the contract's rules and `reason` codes, so the screens
 * behave the same after the switch.
 */
@Injectable({ providedIn: 'root' })
export class MockCustomerFollowUpGateway implements CustomerFollowUpGateway {
  private readonly auth = inject(AuthService);
  private readonly store = new MockStore<FollowUpMockState>(STORE_KEY, seedFollowUpMock);

  // ─────────── access & settings ───────────

  access(): Observable<FollowUpAccess> {
    return mockReply(() => this.currentAccess());
  }

  settings(): Observable<FollowUpSettings> {
    return mockReply(() => this.store.get().settings);
  }

  updateSettings(settings: FollowUpSettings): Observable<FollowUpSettings> {
    return mockReply(() => {
      if (!this.auth.isAdmin()) fail(403, 'access_denied', 'الإعدادات للأدمن فقط.');
      const { openToSalesReps: _open, ...days } = settings;
      if (Object.values(days).some((d) => !Number.isInteger(d) || d < 1 || d > 365)) {
        fail(400, 'invalid_settings', 'عدد الأيام لازم يكون من 1 إلى 365.');
      }
      this.store.update((s) => (s.settings = { ...settings }));
      return settings;
    });
  }

  lookups(): Observable<FollowUpLookups> {
    return mockReply(() => MOCK_LOOKUPS);
  }

  // ─────────── reads ───────────

  list(query: FollowUpListQuery): Observable<PagedResult<FollowUpCustomer>> {
    return mockReply(() => {
      const { PageIndex, PageSize, Queue = 'All', Sort = 'Priority', ...filters } = query;
      const rows = this.rows(filters)
        .filter((c) => inQueue(c, Queue))
        .sort(compareBy(Sort));
      return page(rows, PageIndex, PageSize);
    });
  }

  summary(filters: FollowUpFilterParams): Observable<FollowUpSummary> {
    return mockReply(() => {
      const rows = this.rows(filters);
      const today = cairoToday();
      const contracts = rows.flatMap((c) => c.contracts);
      const states = [...CONTRACT_STATES, 'None'] as const;
      return {
        totalCustomers: rows.length,
        totalContracts: contracts.length,
        activeContractsValue: contracts.filter((c) => isRunning(c.state)).reduce((sum, c) => sum + c.price, 0),
        contactedToday: rows.filter((c) => c.lastContactedAt && cairoDayOf(c.lastContactedAt) === today).length,
        contactedLast7Days: rows.filter((c) => isWithinLastDays(c.lastContactedAt, 7)).length,
        queues: Object.fromEntries(
          FOLLOW_UP_QUEUES.map((q) => [q, rows.filter((c) => inQueue(c, q)).length]),
        ) as Record<FollowUpQueue, number>,
        byContractState: Object.fromEntries(
          states.map((s) => [s, rows.filter((c) => (currentOf(c)?.state ?? 'None') === s).length]),
        ) as FollowUpSummary['byContractState'],
      };
    });
  }

  customer(customerId: number): Observable<FollowUpCustomerDetails> {
    return mockReply(() => {
      const stored = this.find(customerId);
      const tickets = [...stored.tickets]
        .sort((a, b) => Number(isOpenTicket(b)) - Number(isOpenTicket(a)) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, TICKETS_IN_DETAILS)
        .map((t): FollowUpTicket => ({ ...t, ticketNumber: t.id }));
      return {
        ...this.toRow(stored),
        email: stored.email,
        address: null,
        noteMarketing: null,
        noteSales: stored.noteSales,
        noteSupport: null,
        doNotContactAt: stored.doNotContact?.at ?? null,
        doNotContactByName: stored.doNotContact?.byName ?? null,
        tickets,
      };
    });
  }

  logs(customerId: number, pageIndex: number, pageSize: number): Observable<PagedResult<FollowUpLog>> {
    return mockReply(() => {
      const customer = this.find(customerId);
      const logs = this.logsOf(customerId).reverse().map((l) => this.toLog(l, customer));
      return page(logs, pageIndex, pageSize);
    });
  }

  // ─────────── writes ───────────

  addLog(customerId: number, input: CreateFollowUpLogInput): Observable<CreateFollowUpLogResult> {
    return mockReply(() => {
      const customer = this.find(customerId);
      const repeated = this.store.get().logs.find((l) => l.clientRequestId === input.clientRequestId);
      if (repeated) return { log: this.toLog(repeated, customer), customer: this.toRow(customer) };

      const note = input.note?.trim() || null;
      if (input.kind === 'Note') {
        if (!note) fail(400, 'note_required', 'اكتب الملاحظة الأول.');
        const log = this.append(customerId, { kind: 'Note', note, clientRequestId: input.clientRequestId });
        return { log: this.toLog(log, customer), customer: this.toRow(customer) };
      }

      this.validateContact(customer, input, note);
      const ticketId = input.newTicket ? this.createTicket(customer, input.newTicket) : input.ticketId;
      const log = this.append(customerId, {
        kind: 'Contact',
        channel: input.channel,
        outcome: input.outcome,
        notInterestedReason: input.outcome === 'NotInterested' ? input.notInterestedReason : null,
        note,
        nextFollowUpAt: input.nextFollowUpAt,
        contractId: input.contractId,
        ticketId,
        clientRequestId: input.clientRequestId,
      });
      return { log: this.toLog(log, customer), customer: this.toRow(customer) };
    });
  }

  updateLog(logId: number, note: string): Observable<FollowUpLog> {
    return mockReply(() => {
      const log = this.editableLog(logId);
      if (log.kind === 'Note' && !note.trim()) fail(400, 'note_required', 'اكتب الملاحظة الأول.');
      this.store.update(() => {
        log.note = note.trim() || null;
        log.updatedAt = nowIso();
      });
      return this.toLog(log, this.find(log.customerId));
    });
  }

  deleteLog(logId: number): Observable<{ customer: FollowUpCustomer }> {
    return mockReply(() => {
      const log = this.editableLog(logId);
      this.store.update((s) => (s.logs = s.logs.filter((l) => l.id !== logId)));
      return { customer: this.toRow(this.find(log.customerId)) };
    });
  }

  setDoNotContact(customerId: number, doNotContact: boolean, reason: string | null): Observable<FollowUpCustomer> {
    return mockReply(() => {
      const customer = this.find(customerId);
      const text = reason?.trim() || null;
      if (doNotContact && !text) fail(400, 'reason_required', 'اكتب سبب عدم التواصل.');
      this.store.update(() => {
        customer.doNotContact = doNotContact && text ? { reason: text, at: nowIso(), byName: this.actor().name } : null;
      });
      this.append(customerId, { kind: 'System', note: doNotContact ? `عدم التواصل: ${text}` : 'تم السماح بالتواصل مرة تانية.' });
      return this.toRow(customer);
    });
  }

  bulkSchedule(input: BulkScheduleInput): Observable<BulkScheduleResult> {
    return mockReply(() => {
      if (Date.parse(input.nextFollowUpAt) < Date.now()) fail(400, 'next_follow_up_in_past', 'الموعد لازم يكون في المستقبل.');
      const skipped: BulkScheduleResult['skipped'] = [];
      let updated = 0;
      for (const customerId of input.customerIds) {
        const reason = this.bulkSkipReason(customerId);
        if (reason) {
          skipped.push({ customerId, reason });
          continue;
        }
        this.append(customerId, { kind: 'System', note: 'تحديد موعد متابعة جماعي.', nextFollowUpAt: input.nextFollowUpAt });
        updated++;
      }
      return { updated, skipped };
    });
  }

  // ─────────── rules ───────────

  private currentAccess(): FollowUpAccess {
    const seesAll = this.auth.seesAllOf('Sales');
    const asRep = this.auth.currentRole() === 'Sales' && this.store.get().settings.openToSalesReps;
    const canAccess = seesAll || asRep;
    return {
      canAccess,
      scope: seesAll ? 'All' : asRep ? 'Own' : 'None',
      canCreate: canAccess,
      canExport: canAccess,
      canManageSettings: this.auth.isAdmin(),
    };
  }

  private isInScope(c: StoredCustomer): boolean {
    const { canAccess, scope } = this.currentAccess();
    if (!canAccess) fail(403, 'access_denied', 'الصفحة غير متاحة لحسابك.');
    return scope === 'All' || c.salesPersonId === MOCK_OWN_REP_ID;
  }

  private find(customerId: number): StoredCustomer {
    const customer = this.store.get().customers.find((c) => c.id === customerId);
    if (!customer) fail(404, 'customer_not_buyer', 'العميل غير موجود ضمن المشترين.');
    if (!this.isInScope(customer)) fail(403, 'not_your_customer', 'العميل ده مش من عملائك.');
    return customer;
  }

  private bulkSkipReason(customerId: number): BulkSkipReason | null {
    const customer = this.store.get().customers.find((c) => c.id === customerId);
    if (!customer) return 'customer_not_buyer';
    if (!this.isInScope(customer)) return 'not_your_customer';
    if (customer.doNotContact) return 'do_not_contact';
    return this.toRow(customer).status === 'NotInterested' ? 'not_interested' : null;
  }

  private validateContact(customer: StoredCustomer, input: CreateFollowUpLogInput, note: string | null): void {
    if (customer.doNotContact) fail(409, 'do_not_contact', 'العميل طلب عدم التواصل.');
    if (!input.channel) fail(400, 'channel_required', 'اختار طريقة التواصل.');
    if (!input.outcome) fail(400, 'outcome_required', 'اختار نتيجة التواصل.');
    if (input.outcome === 'CallBackLater' && !input.nextFollowUpAt) fail(400, 'next_follow_up_required', 'حدد موعد المتابعة الجاي.');
    if (input.outcome === 'NotInterested') {
      if (!input.notInterestedReason) fail(400, 'reason_required', 'اختار سبب عدم الاهتمام.');
      if (input.notInterestedReason === 'Other' && !note) fail(400, 'note_required', 'اكتب السبب في الملاحظات.');
    }
    if (input.nextFollowUpAt && Date.parse(input.nextFollowUpAt) < Date.now()) {
      fail(400, 'next_follow_up_in_past', 'الموعد لازم يكون في المستقبل.');
    }
    if (input.contractId && !customer.contracts.some((c) => c.id === input.contractId)) {
      fail(400, 'contract_not_for_customer', 'العقد ده مش بتاع العميل.');
    }
    if (input.ticketId && !customer.tickets.some((t) => t.id === input.ticketId)) {
      fail(400, 'ticket_not_for_customer', 'التذكرة دي مش بتاعة العميل.');
    }
    if (input.newTicket && (input.ticketId || input.outcome !== 'HasIssue')) fail(400, 'ticket_conflict', 'اختار تذكرة موجودة أو افتح جديدة.');
    if (input.newTicket && !customer.serviceIds.includes(input.newTicket.serviceId)) {
      fail(400, 'invalid_service', 'الخدمة دي مش من خدمات العميل.');
    }
  }

  private createTicket(customer: StoredCustomer, ticket: NonNullable<CreateFollowUpLogInput['newTicket']>): number {
    const id = this.takeId();
    this.store.update(() => {
      customer.tickets.push({ id, title: ticket.title, statusName: 'Open', priorityName: ticket.priority, createdAt: nowIso(), resolvedAt: null });
    });
    return id;
  }

  private editableLog(logId: number): StoredLog {
    const log = this.store.get().logs.find((l) => l.id === logId);
    if (!log) fail(404, 'log_not_found', 'السجل غير موجود.');
    this.find(log.customerId);
    if (!this.canModify(log)) fail(403, 'edit_window_closed', 'انتهت مدة تعديل السجل.');
    return log;
  }

  private canModify(log: StoredLog): boolean {
    if (log.kind === 'System') return false;
    if (this.auth.seesAllOf('Sales')) return true;
    return log.createdById === this.actor().id && Date.now() - Date.parse(log.createdAt) < EDIT_WINDOW_MS;
  }

  // ─────────── storage ───────────

  private actor(): { id: string; name: string } {
    const user = this.auth.currentUser();
    return { id: user?.userId ?? '', name: user?.fullName || user?.email || '—' };
  }

  private takeId(): number {
    let id = 0;
    this.store.update((s) => (id = ++s.nextId));
    return id;
  }

  private append(customerId: number, entry: Partial<StoredLog> & Pick<StoredLog, 'kind'>): StoredLog {
    const actor = this.actor();
    const log: StoredLog = {
      channel: null,
      outcome: null,
      notInterestedReason: null,
      note: null,
      nextFollowUpAt: null,
      contractId: null,
      ticketId: null,
      clientRequestId: null,
      ...entry,
      id: this.takeId(),
      customerId,
      createdById: actor.id,
      createdByName: actor.name,
      createdAt: nowIso(),
      updatedAt: null,
    };
    this.store.update((s) => s.logs.push(log));
    return log;
  }

  /** Oldest first. */
  private logsOf(customerId: number): StoredLog[] {
    return this.store
      .get()
      .logs.filter((l) => l.customerId === customerId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
  }

  // ─────────── projections ───────────

  private rows(filters: FollowUpFilterParams): MockRow[] {
    if (filters.SalesPersonId && filters.Unassigned) fail(400, 'invalid_filter', 'اختار موظف أو "بدون موظف"، مش الاتنين.');
    return this.store
      .get()
      .customers.filter((c) => this.isInScope(c))
      .map((c) => this.toRow(c))
      .filter((c) => matchesFilters(c, filters));
  }

  /** Status and next date are replayed from the log, so deleting an entry rolls them back. */
  private toRow(c: StoredCustomer): MockRow {
    const rules = this.store.get().settings;
    const logs = this.logsOf(c.id);
    const contacts = logs.filter((l) => l.kind === 'Contact');
    const last = contacts.at(-1) ?? null;
    const status = contacts.reduce<FollowUpStatus>((s, l) => (l.outcome ? statusAfter(s, l.outcome) : s), 'NotContacted');
    const nextFollowUpAt = logs.filter((l) => l.kind !== 'Note').at(-1)?.nextFollowUpAt ?? null;
    const contracts = this.contractsOf(c, rules);
    const current = currentContractOf(contracts);
    const base = {
      status,
      doNotContact: c.doNotContact !== null,
      isOverdue: nextFollowUpAt !== null && Date.parse(nextFollowUpAt) < Date.now(),
      openTickets: c.tickets.filter(isOpenTicket).length,
      lastContactedAt: last?.createdAt ?? null,
      contracts: current ? [current, ...contracts.filter((x) => x !== current)] : contracts,
      currentContractId: current?.id ?? null,
    };
    return {
      ...base,
      ...priorityOf(base, rules),
      customerId: c.id,
      fullName: c.fullName,
      companyName: c.companyName,
      phone: c.phone,
      sourceId: c.sourceId,
      source: nameOf(MOCK_LOOKUPS.sources, c.sourceId),
      countryId: c.countryId,
      countryName: nameOf(MOCK_LOOKUPS.countries, c.countryId),
      governorateId: c.governorateId,
      governorateName: nameOf(MOCK_LOOKUPS.governorates, c.governorateId),
      createdAt: c.createdAt,
      services: MOCK_LOOKUPS.services.filter((s) => c.serviceIds.includes(s.id)),
      salesPersonId: c.salesPersonId,
      salesPersonName: nameOf(MOCK_LOOKUPS.salesPeople, c.salesPersonId),
      supportPersonId: c.supportPersonId,
      supportPersonName: nameOf(MOCK_LOOKUPS.supportPeople, c.supportPersonId),
      lastOutcome: last?.outcome ?? null,
      notInterestedReason: status === 'NotInterested' ? contacts.filter((l) => l.notInterestedReason).at(-1)?.notInterestedReason ?? null : null,
      doNotContactReason: c.doNotContact?.reason ?? null,
      lastContactedById: last?.createdById ?? null,
      lastContactedByName: last?.createdByName ?? null,
      lastNote: logs.filter((l) => l.kind !== 'System' && l.note).at(-1)?.note ?? null,
      isRecentlyContacted: isWithinLastDays(base.lastContactedAt, rules.recentContactDays),
      contactsCount: contacts.length,
      nextFollowUpAt,
      totalTickets: c.tickets.length,
      contractsCount: contracts.length,
      contractsValue: contracts.filter((x) => x.state !== 'Cancelled').reduce((sum, x) => sum + x.price, 0),
    };
  }

  private contractsOf(c: StoredCustomer, rules: FollowUpSettings): FollowUpContract[] {
    const today = cairoToday();
    return c.contracts
      .map((x) => ({
        ...x,
        state: contractStateOf(x, rules, today),
        daysRemaining: x.endDate === null ? null : diffDays(today, x.endDate),
        createdByName: nameOf(MOCK_LOOKUPS.salesPeople, c.salesPersonId),
      }))
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }

  private toLog(l: StoredLog, customer: StoredCustomer): FollowUpLog {
    const { clientRequestId: _key, ...log } = l;
    const ticket = customer.tickets.find((t) => t.id === l.ticketId);
    const canModify = this.canModify(l);
    return {
      ...log,
      contractTitle: customer.contracts.find((c) => c.id === l.contractId)?.title ?? null,
      ticketNumber: ticket?.id ?? null,
      ticketStatusName: ticket?.statusName ?? null,
      createdByImageUrl: null,
      canEdit: canModify,
      canDelete: canModify,
    };
  }
}

