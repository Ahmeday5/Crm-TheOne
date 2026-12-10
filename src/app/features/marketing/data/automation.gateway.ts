import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply, nowIso } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { addDays, cairoDayOf, cairoTimeToIso, cairoToday, inclusiveDays, weekdayOf } from '../../../core/utils/cairo-time.util';
import {
  AUTOMATION_KEYS,
  Automation,
  AutomationInput,
  AutomationKey,
  AutomationRun,
  AutomationRunsQuery,
  AutomationTrigger,
  DayOfWeek,
  PagedResult,
  WeeklyReportPreview,
} from '../models';
import { arr, cleanParams, mapPage, pageOf, readCtx, writeCtx } from './marketing-http.util';
import { cohort, inWindow } from './mock/lead-analytics';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { AutomationRecord, AutomationRunRecord, MarketingMockState } from './mock/marketing-mock.records';
import { MockLiveDataService } from './mock/mock-live-data.service';
import { isTaskOverdue } from './work.gateway';

/** §26 automation — flag `marketingAutomation`. */
export interface MarketingAutomationGateway {
  list(): Observable<Automation[]>;
  update<K extends AutomationKey>(key: K, input: AutomationInput<K>): Observable<Automation<K>>;
  run(key: AutomationKey): Observable<AutomationRun>;
  runs(query: AutomationRunsQuery): Observable<PagedResult<AutomationRun>>;
  weeklyPreview(from?: string | null, to?: string | null): Observable<WeeklyReportPreview>;
}

export const EVENT_AUTOMATIONS: readonly AutomationKey[] = ['NotifySalesOnNewLead', 'AutoAssignLeads'];
export const DAYS: readonly DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const EP = API_ENDPOINTS.marketingHub;

class HttpAutomationGateway implements MarketingAutomationGateway {
  constructor(private readonly api: ApiService) {}

  list(): Observable<Automation[]> {
    return this.api.get<Automation[]>(EP.automations, { context: readCtx() }).pipe(map(arr));
  }

  update<K extends AutomationKey>(key: K, input: AutomationInput<K>): Observable<Automation<K>> {
    return this.api.put<Automation<K>>(EP.automation(key), input, { context: writeCtx() });
  }

  run(key: AutomationKey): Observable<AutomationRun> {
    return this.api.post<AutomationRun>(EP.automationRun(key), {}, { context: writeCtx() });
  }

  runs(query: AutomationRunsQuery): Observable<PagedResult<AutomationRun>> {
    return this.api.get<PagedResult<AutomationRun>>(EP.automationRuns, { params: cleanParams(query), context: readCtx() }).pipe(map((p) => mapPage(p, (x) => x)));
  }

  weeklyPreview(from?: string | null, to?: string | null): Observable<WeeklyReportPreview> {
    return this.api.get<WeeklyReportPreview>(EP.weeklyReportPreview, { params: cleanParams({ from, to }), context: readCtx() });
  }
}

// ─── mock ───

interface WeeklyData {
  from: string;
  to: string;
  sections: WeeklyReportPreview['sections'];
}

@Injectable({ providedIn: 'root' })
export class MockAutomationGateway implements MarketingAutomationGateway {
  private readonly db = inject(MarketingMockDb);
  private readonly live = inject(MockLiveDataService);

  list(): Observable<Automation[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      return AUTOMATION_KEYS.map((k) => this.toDto(s, this.record(s, k)));
    });
  }

  update<K extends AutomationKey>(key: K, input: AutomationInput<K>): Observable<Automation<K>> {
    return mockReply(() =>
      this.db.write(
        'automations',
        (s) => {
          this.db.require('automation.manage', s);
          const r = this.record(s, key) as AutomationRecord<K>;
          this.validate(key, input);
          const event = EVENT_AUTOMATIONS.includes(key);
          const config = { ...input.config } as AutomationRecord<K>['config'];
          const dayOfWeek = key === 'WeeklyReport' ? ((config as { dayOfWeek: DayOfWeek }).dayOfWeek ?? 'Sunday') : null;
          Object.assign(r, {
            isEnabled: !!input.isEnabled,
            schedule: event ? { time: null, dayOfWeek: null } : { time: input.schedule.time || s.settings.automationRunTime, dayOfWeek },
            config,
            updatedById: this.db.me(s).id,
            updatedAt: nowIso(),
          });
          return this.toDto(s, r) as Automation<K>;
        },
        { id: key },
      ),
    );
  }

  run(key: AutomationKey): Observable<AutomationRun> {
    if (EVENT_AUTOMATIONS.includes(key)) return mockReply(() => fail(409, 'automation_not_runnable', 'القاعدة دي بتشتغل لما يحصل الحدث، مش بتتشغل يدوي'));
    const weekly$: Observable<WeeklyData | null> = key === 'WeeklyReport' ? this.weeklyData() : of(null);
    return weekly$.pipe(
      switchMap((weekly) =>
        mockReply(
          () =>
            this.db.write(
              'automations',
              (s) => {
                this.db.require('automation.manage', s);
                const { summary, items } = this.execute(s, key, weekly);
                const row: AutomationRunRecord = {
                  id: this.db.nextId(s, 'automationRuns'),
                  key,
                  trigger: 'Manual',
                  status: items > 0 || key === 'WeeklyReport' ? 'Success' : 'Skipped',
                  startedAt: nowIso(),
                  finishedAt: new Date(Date.now() + 900).toISOString(),
                  summary,
                  itemsCount: items,
                  triggeredById: this.db.me(s).id,
                  errorMessage: null,
                };
                s.automationRuns.push(row);
                return this.runDto(s, row);
              },
              { id: key },
            ),
          700,
        ),
      ),
    );
  }

  runs(query: AutomationRunsQuery): Observable<PagedResult<AutomationRun>> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const rows = s.automationRuns
        .filter((r) => !query.key || r.key === query.key)
        .filter((r) => !query.status || r.status === query.status)
        .filter((r) => !query.from || cairoDayOf(r.startedAt) >= query.from)
        .filter((r) => !query.to || cairoDayOf(r.startedAt) <= query.to)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .map((r) => this.runDto(s, r));
      return pageOf(rows, query.pageIndex, query.pageSize);
    });
  }

  weeklyPreview(from?: string | null, to?: string | null): Observable<WeeklyReportPreview> {
    return this.weeklyData(from, to).pipe(
      switchMap((d) =>
        mockReply(() => {
          this.db.requireHub(this.db.read());
          return { ...d, text: weeklyText(d) };
        }),
      ),
    );
  }

  // ── internals ──

  private record(s: MarketingMockState, key: AutomationKey): AutomationRecord {
    const r = s.automations.find((a) => a.key === key);
    if (!r) fail(404, 'not_found', 'القاعدة مش موجودة');
    return r!;
  }

  private validate<K extends AutomationKey>(key: K, input: AutomationInput<K>): void {
    const errors: Record<string, string[]> = {};
    const c = input.config as unknown as Record<string, unknown>;
    if (input.schedule?.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.schedule.time)) errors['schedule.time'] = ['الوقت لازم يكون HH:mm'];
    if (key === 'BudgetAlerts' && !(Number(c['warningPercent']) >= 1 && Number(c['warningPercent']) <= 100)) errors['config.warningPercent'] = ['من 1 لـ 100'];
    if (key === 'CampaignsEndingSoon' && !(Number(c['daysBefore']) >= 1 && Number(c['daysBefore']) <= 30)) errors['config.daysBefore'] = ['من 1 لـ 30 يوم'];
    if (key === 'WeeklyReport' && input.isEnabled && !(c['recipientIds'] as string[] | undefined)?.length) errors['config.recipientIds'] = ['اختار مستلم واحد على الأقل'];
    if (key === 'AutoAssignLeads' && input.isEnabled && !(c['salesPersonIds'] as string[] | undefined)?.length) {
      fail(400, 'no_sales_selected', 'اختار موظف مبيعات واحد على الأقل');
    }
    if (Object.keys(errors).length) throw { status: 400, message: 'راجع الإعدادات', fieldErrors: errors, reason: 'validation' };
  }

  /** What the rule would do right now — the mock only reports it. */
  private execute(s: MarketingMockState, key: AutomationKey, weekly: WeeklyData | null): { summary: string; items: number } {
    const r = this.record(s, key);
    switch (key) {
      case 'OverdueAlerts': {
        const c = r.config as AutomationRecord<'OverdueAlerts'>['config'];
        const tasks = c.includeTasks ? s.tasks.filter((t) => !t.isDeleted && isTaskOverdue(t)).length : 0;
        const posts = c.includePosts ? s.content.filter((p) => !p.isDeleted && p.scheduledAt && Date.parse(p.scheduledAt) < Date.now() && p.status !== 'Published').length : 0;
        return { summary: tasks + posts ? `${tasks} مهمة متأخرة و${posts} منشور فات ميعاده — اتبعت إشعارات` : 'مفيش حاجة متأخرة', items: tasks + posts };
      }
      case 'BudgetAlerts': {
        const c = r.config as AutomationRecord<'BudgetAlerts'>['config'];
        const today = cairoToday();
        const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
        const b = s.budgets.find((x) => x.year === y && x.month === m);
        if (!b || !b.totalBudget) return { summary: 'ميزانية الشهر مش متحددة', items: 0 };
        const spent = s.expenses.filter((e) => !e.isDeleted && e.status === 'Approved' && e.date.startsWith(today.slice(0, 7))).reduce((a, e) => a + e.amount, 0);
        const pct = Math.round((spent / b.totalBudget) * 100);
        return pct >= c.warningPercent ? { summary: `تنبيه: الميزانية وصلت ${pct}%`, items: 1 } : { summary: `الاستهلاك ${pct}% — أقل من الحد (${c.warningPercent}%)`, items: 0 };
      }
      case 'CampaignsEndingSoon': {
        const c = r.config as AutomationRecord<'CampaignsEndingSoon'>['config'];
        return { summary: `اتراجعت الحملات اللي بتخلص خلال ${c.daysBefore} يوم`, items: 0 };
      }
      default: {
        const recipients = (r.config as AutomationRecord<'WeeklyReport'>['config']).recipientIds.length;
        const l = weekly?.sections.leads;
        return { summary: `التقرير الأسبوعي اتبعت لـ ${recipients} مستلم${l ? ` — ${l.total} عميل، ${l.buyers} مشتري` : ''}`, items: recipients };
      }
    }
  }

  private weeklyData(from?: string | null, to?: string | null): Observable<WeeklyData> {
    return this.live.campaigns().pipe(
      switchMap((campaigns) =>
        this.live.leads().pipe(
          map((leads) => {
            const end = to ?? addDays(cairoToday(), -1);
            const start = from ?? addDays(end, -6);
            if (start > end || inclusiveDays(start, end) > 31) fail(400, 'validation', 'الفترة لازم تكون شهر بالكتير');
            const s = this.db.read();
            const inW = (iso: string | null | undefined) => !!iso && cairoDayOf(iso) >= start && cairoDayOf(iso) <= end;
            const tasks = s.tasks.filter((t) => !t.isDeleted);
            const posts = s.content.filter((p) => !p.isDeleted);
            const expenses = s.expenses.filter((e) => !e.isDeleted && e.date >= start && e.date <= end);
            const approved = expenses.filter((e) => e.status === 'Approved');
            const pending = expenses.filter((e) => e.status === 'Pending');
            const n = cohort(leads.filter((l) => inWindow(l, { from: start, to: end })));
            const today = cairoToday();
            const soonDays = s.settings.campaignEndingSoonDays;
            return {
              from: start,
              to: end,
              sections: {
                tasks: { created: tasks.filter((t) => inW(t.createdAt)).length, completed: tasks.filter((t) => t.status === 'Completed' && inW(t.completedAt)).length, overdue: tasks.filter((t) => isTaskOverdue(t)).length },
                content: {
                  published: posts.filter((p) => p.status === 'Published' && inW(p.publishedAt)).length,
                  scheduled: posts.filter((p) => p.status === 'Scheduled').length,
                  overdue: posts.filter((p) => p.scheduledAt && Date.parse(p.scheduledAt) < Date.now() && p.status !== 'Published').length,
                },
                expenses: {
                  approvedAmount: approved.reduce((a, e) => a + e.amount, 0),
                  pendingAmount: pending.reduce((a, e) => a + e.amount, 0),
                  approvedCount: approved.length,
                  pendingCount: pending.length,
                },
                leads: { total: n.leads, transferredToSales: n.transferredToSales, buyers: n.buyers },
                campaigns: {
                  active: campaigns.filter((c) => c.status === 'Active').length,
                  endingSoon: campaigns.filter((c) => {
                    if (c.status !== 'Active' || !c.endDate) return false;
                    const end = cairoDayOf(c.endDate);
                    return end >= today && end <= addDays(today, soonDays);
                  }).length,
                },
              },
            };
          }),
        ),
      ),
    );
  }

  private toDto(s: MarketingMockState, r: AutomationRecord): Automation {
    const event = EVENT_AUTOMATIONS.includes(r.key);
    const last = s.automationRuns.filter((x) => x.key === r.key).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    return {
      key: r.key,
      isEnabled: r.isEnabled,
      trigger: (event ? 'Event' : 'Schedule') as AutomationTrigger,
      schedule: r.schedule,
      config: r.config,
      lastRun: last ? { id: last.id, startedAt: last.startedAt, finishedAt: last.finishedAt, status: last.status, summary: last.summary, itemsCount: last.itemsCount } : null,
      nextRunAt: !event && r.isEnabled ? nextRun(r.schedule.time ?? s.settings.automationRunTime, r.key === 'WeeklyReport' ? r.schedule.dayOfWeek : null) : null,
      updatedBy: this.db.userRef(s, r.updatedById),
      updatedAt: r.updatedAt,
    };
  }

  private runDto(s: MarketingMockState, r: AutomationRunRecord): AutomationRun {
    const { triggeredById, isDeleted: _d, ...rest } = r;
    return { ...rest, triggeredBy: this.db.userRef(s, triggeredById) };
  }
}

/** Next Cairo occurrence of `HH:mm` (on `day` for weekly rules). */
function nextRun(time: string, day: DayOfWeek | null): string {
  const [h, m] = time.split(':').map(Number);
  const minutes = h * 60 + m;
  let d = cairoToday();
  for (let i = 0; i < 8; i++, d = addDays(d, 1)) {
    if (day && DAYS[weekdayOf(d)] !== day) continue;
    const iso = cairoTimeToIso(d, minutes);
    if (Date.parse(iso) > Date.now()) return iso;
  }
  return cairoTimeToIso(addDays(cairoToday(), 1), minutes);
}

function weeklyText(d: WeeklyData): string {
  const x = d.sections;
  return [
    `📊 تقرير التسويق الأسبوعي (${d.from} → ${d.to})`,
    `• المهام: ${x.tasks.created} جديدة، ${x.tasks.completed} خلصت، ${x.tasks.overdue} متأخرة`,
    `• المحتوى: ${x.content.published} اتنشر، ${x.content.scheduled} مجدول، ${x.content.overdue} متأخر`,
    `• المصروفات: ${x.expenses.approvedAmount.toLocaleString('ar-EG')} معتمد (${x.expenses.approvedCount})، ${x.expenses.pendingAmount.toLocaleString('ar-EG')} مستني (${x.expenses.pendingCount})`,
    `• العملاء: ${x.leads.total} عميل محتمل، ${x.leads.transferredToSales} اتحولوا للمبيعات، ${x.leads.buyers} اشتروا`,
    `• الحملات: ${x.campaigns.active} شغالة، ${x.campaigns.endingSoon} قربت تخلص`,
  ].join('\n');
}

@Injectable({ providedIn: 'root' })
export class MarketingAutomationService {
  private readonly http = new HttpAutomationGateway(inject(ApiService));
  private readonly mock = inject(MockAutomationGateway);

  get gateway(): MarketingAutomationGateway {
    return isMocked('marketingAutomation') ? this.mock : this.http;
  }
}
