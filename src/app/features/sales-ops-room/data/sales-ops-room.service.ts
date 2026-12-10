import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { withCacheBypass, withSkipLoader } from '../../../core/http/http-context.tokens';
import { ApiService } from '../../../core/services/api.service';
import { OpsAttentionItem, OpsMember, SalesOpsRoom } from '../models/sales-ops-room.models';

type Raw = Record<string, unknown>;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});

/** Live floor data — never cached, no global spinner (it polls). */
@Injectable({ providedIn: 'root' })
export class SalesOpsRoomService {
  private readonly api = inject(ApiService);

  load(): Observable<SalesOpsRoom> {
    return this.api
      .get<Raw | null>(API_ENDPOINTS.salesOpsRoom, { context: withSkipLoader(withCacheBypass()) })
      .pipe(map((raw) => normalize(obj(raw))));
  }
}

function normalize(r: Raw): SalesOpsRoom {
  const rules = obj(r['rules']);
  const s = obj(r['summary']);
  const d = obj(r['dailySales']);
  const p = obj(r['pipeline']);
  const attention = obj(r['needsAttention']);
  const items = Array.isArray(attention['items']) ? (attention['items'] as unknown[]) : [];
  const best = r['bestEmployee'];
  return {
    generatedAt: str(r['generatedAt']),
    rules: {
      minDailyCalls: num(rules['minDailyCalls']) || 10,
      liveWindowMinutes: num(rules['liveWindowMinutes']) || 15,
      stalledAfterDays: num(rules['stalledAfterDays']) || 3,
      expectedCloseWindowDays: num(rules['expectedCloseWindowDays']) || 7,
    },
    summary: {
      teamSize: num(s['teamSize']),
      workingNow: num(s['workingNow']),
      talkingNow: num(s['talkingNow']),
      membersWithOverdueFollowUps: num(s['membersWithOverdueFollowUps']),
      overdueFollowUps: num(s['overdueFollowUps']),
      targetAchieved: num(s['targetAchieved']),
      targetBehind: num(s['targetBehind']),
      belowMinimumCalls: num(s['belowMinimumCalls']),
      callsToday: num(s['callsToday']),
      answeredCallsToday: num(s['answeredCallsToday']),
      conversionRate: num(s['conversionRate']),
    },
    dailySales: {
      contractsValue: num(d['contractsValue']),
      contractsCount: num(d['contractsCount']),
      collectedAmount: num(d['collectedAmount']),
      collectedCount: num(d['collectedCount']),
      closedDeals: num(d['closedDeals']),
      newCustomers: num(d['newCustomers']),
      quotesCount: num(d['quotesCount']),
      quotesValue: num(d['quotesValue']),
    },
    pipeline: {
      openDeals: num(p['openDeals']),
      negotiatingDeals: num(p['negotiatingDeals']),
      openDealsValue: num(p['openDealsValue']),
      expectedToClose: num(p['expectedToClose']),
      expectedToCloseValue: num(p['expectedToCloseValue']),
    },
    team: (Array.isArray(r['team']) ? (r['team'] as unknown[]) : []).map((m) => member(obj(m))),
    bestEmployee: best && typeof best === 'object' ? (best as SalesOpsRoom['bestEmployee']) : null,
    needsAttention: { total: num(attention['total']) || items.length, items: items.map((i) => attentionItem(obj(i))) },
  };
}

function member(m: Raw): OpsMember {
  return {
    userId: String(m['userId'] ?? ''),
    fullName: str(m['fullName']) ?? '—',
    imageUrl: str(m['imageUrl']),
    isWorking: !!m['isWorking'],
    checkInAt: str(m['checkInAt']),
    checkOutAt: str(m['checkOutAt']),
    lastActivityAt: str(m['lastActivityAt']),
    isTalkingNow: !!m['isTalkingNow'],
    talkingChannel: str(m['talkingChannel']),
    talkingCustomerId: m['talkingCustomerId'] == null ? null : num(m['talkingCustomerId']),
    talkingCustomerName: str(m['talkingCustomerName']),
    callsToday: num(m['callsToday']),
    answeredCallsToday: num(m['answeredCallsToday']),
    belowMinimumCalls: !!m['belowMinimumCalls'],
    overdueFollowUps: num(m['overdueFollowUps']),
    openDeals: num(m['openDeals']),
    quotesToday: num(m['quotesToday']),
    closedToday: num(m['closedToday']),
    salesToday: num(m['salesToday']),
    conversionRate: num(m['conversionRate']),
    targetStatus: str(m['targetStatus']) ?? 'NoTarget',
    targetValue: num(m['targetValue']),
    targetProgress: num(m['targetProgress']),
    targetPercent: num(m['targetPercent']),
    expectedPercent: num(m['expectedPercent']),
  };
}

/** Item shape is open on the server side — take the first readable fields. */
function attentionItem(i: Raw): OpsAttentionItem {
  return {
    kind: str(i['kind']) ?? str(i['type']) ?? str(i['code']),
    severity: str(i['severity']) ?? str(i['level']),
    title: str(i['message']) ?? str(i['title']) ?? str(i['reason']) ?? str(i['description']) ?? '—',
    userId: str(i['userId']),
    fullName: str(i['fullName']) ?? str(i['userName']) ?? str(i['salesPersonName']),
    customerId: i['customerId'] == null ? null : num(i['customerId']),
    customerName: str(i['customerName']),
    at: str(i['at']) ?? str(i['createdAt']) ?? str(i['date']),
  };
}
