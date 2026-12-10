import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { withCacheBypass, withInlineHandling, withSkipAuth } from '../../../core/http/http-context.tokens';
import { fail, mockReply, nowIso, randomToken } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { CompanySettingsService } from '../../../core/services/company-settings.service';
import {
  LeadForm,
  LeadFormInput,
  LeadFormSubmission,
  PagedResult,
  PublicLeadForm,
  SubmissionsQuery,
  WebFormSubmitInput,
  WebFormSubmitResult,
} from '../models';
import { leadFormProblems, normalizeDomain, submissionProblems } from '../utils/lead-form.rules';
import { arr, cleanParams, mapPage, pageOf, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';
import { LeadFormRecord, MarketingMockState, SubmissionRecord } from './mock/marketing-mock.records';

export interface LeadFormsQuery {
  search?: string | null;
  isActive?: boolean | null;
}

/** §10 website lead forms (staff) + §10.3 the anonymous form — flag `marketingLeadForms`. */
export interface MarketingLeadFormsGateway {
  list(query: LeadFormsQuery): Observable<LeadForm[]>;
  get(id: number): Observable<LeadForm>;
  create(input: LeadFormInput): Observable<LeadForm>;
  update(id: number, input: LeadFormInput): Observable<LeadForm>;
  remove(id: number): Observable<unknown>;
  setActive(id: number, isActive: boolean): Observable<LeadForm>;
  regenerateKey(id: number): Observable<LeadForm>;
  submissions(id: number, query: SubmissionsQuery): Observable<PagedResult<LeadFormSubmission>>;
  /** Anonymous. */
  publicForm(publicKey: string): Observable<PublicLeadForm>;
  /** Anonymous — `POST Leads/WebForm`. */
  submit(input: WebFormSubmitInput): Observable<WebFormSubmitResult>;
}

const EP = API_ENDPOINTS.marketingHub;
const publicCtx = () => withSkipAuth(withInlineHandling(withCacheBypass()));

class HttpLeadFormsGateway implements MarketingLeadFormsGateway {
  constructor(private readonly api: ApiService) {}

  list(query: LeadFormsQuery): Observable<LeadForm[]> {
    return this.api.get<LeadForm[]>(EP.leadForms, { params: cleanParams(query), context: readCtx() }).pipe(map((rows) => arr(rows).map(normalize)));
  }

  get(id: number): Observable<LeadForm> {
    return this.api.get<LeadForm>(EP.leadForm(id), { context: readCtx() }).pipe(map(normalize));
  }

  create(input: LeadFormInput): Observable<LeadForm> {
    return this.api.post<LeadForm>(EP.leadForms, input, { context: writeCtx() }).pipe(map(normalize));
  }

  update(id: number, input: LeadFormInput): Observable<LeadForm> {
    return this.api.put<LeadForm>(EP.leadForm(id), input, { context: writeCtx() }).pipe(map(normalize));
  }

  remove(id: number): Observable<unknown> {
    return this.api.delete(EP.leadForm(id), { context: writeCtx() });
  }

  setActive(id: number, isActive: boolean): Observable<LeadForm> {
    return this.api.patch<LeadForm>(EP.leadFormActive(id), { isActive }, { context: writeCtx() }).pipe(map(normalize));
  }

  regenerateKey(id: number): Observable<LeadForm> {
    return this.api.post<LeadForm>(EP.leadFormRegenerateKey(id), {}, { context: writeCtx() }).pipe(map(normalize));
  }

  submissions(id: number, query: SubmissionsQuery): Observable<PagedResult<LeadFormSubmission>> {
    return this.api
      .get<PagedResult<LeadFormSubmission>>(EP.leadFormSubmissions(id), { params: cleanParams(query), context: readCtx() })
      .pipe(map((p) => mapPage(p, (x) => ({ ...x, values: x.values ?? {} }))));
  }

  publicForm(publicKey: string): Observable<PublicLeadForm> {
    return this.api.get<PublicLeadForm>(EP.publicLeadForm(publicKey), { context: publicCtx() }).pipe(map((f) => ({ ...f, fields: sortFields(arr(f.fields)) })));
  }

  submit(input: WebFormSubmitInput): Observable<WebFormSubmitResult> {
    return this.api.post<WebFormSubmitResult>(EP.webForm, input, { context: withSkipAuth(withInlineHandling()) });
  }
}

function sortFields<T extends { order: number }>(fields: T[]): T[] {
  return [...fields].sort((a, b) => a.order - b.order);
}

function normalize(f: LeadForm): LeadForm {
  return { ...f, serviceIds: arr(f.serviceIds), allowedDomains: arr(f.allowedDomains), fields: sortFields(arr(f.fields).map((x) => ({ ...x, options: arr(x.options) }))) };
}

@Injectable({ providedIn: 'root' })
export class MockLeadFormsGateway implements MarketingLeadFormsGateway {
  private readonly db = inject(MarketingMockDb);
  private readonly company = inject(CompanySettingsService);

  list(query: LeadFormsQuery): Observable<LeadForm[]> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      const term = query.search?.trim().toLowerCase();
      return s.leadForms
        .filter((f) => !f.isDeleted)
        .filter((f) => query.isActive === null || query.isActive === undefined || f.isActive === query.isActive)
        .filter((f) => !term || f.name.toLowerCase().includes(term) || (f.campaignName ?? '').toLowerCase().includes(term))
        .sort((a, b) => Number(b.isActive) - Number(a.isActive) || (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))
        .map((f) => this.toDto(s, f));
    });
  }

  get(id: number): Observable<LeadForm> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      return this.toDto(s, this.find(s, id));
    });
  }

  create(input: LeadFormInput): Observable<LeadForm> {
    return mockReply(
      () =>
        this.db.write(
          'leadForms',
          (s) => {
            this.db.require('leadForms.manage', s);
            const clean = this.validate(input);
            const row: LeadFormRecord = {
              id: this.db.nextId(s, 'leadForms'),
              ...clean,
              campaignName: null,
              channelSourceName: null,
              publicKey: this.newKey(s),
              createdById: this.db.me(s).id,
              createdAt: nowIso(),
              updatedAt: null,
            };
            s.leadForms.push(row);
            return this.toDto(s, row);
          },
          { changeType: 'Created' },
        ),
      300,
    );
  }

  update(id: number, input: LeadFormInput): Observable<LeadForm> {
    return mockReply(
      () =>
        this.db.write(
          'leadForms',
          (s) => {
            this.db.require('leadForms.manage', s);
            const row = this.find(s, id);
            Object.assign(row, this.validate(input), { updatedAt: nowIso() });
            return this.toDto(s, row);
          },
          { id },
        ),
      300,
    );
  }

  remove(id: number): Observable<unknown> {
    return mockReply(() =>
      this.db.write(
        'leadForms',
        (s) => {
          this.db.require('leadForms.manage', s);
          this.find(s, id).isDeleted = true;
          return null;
        },
        { id, changeType: 'Deleted' },
      ),
    );
  }

  setActive(id: number, isActive: boolean): Observable<LeadForm> {
    return mockReply(() =>
      this.db.write(
        'leadForms',
        (s) => {
          this.db.require('leadForms.manage', s);
          const row = this.find(s, id);
          row.isActive = !!isActive;
          row.updatedAt = nowIso();
          return this.toDto(s, row);
        },
        { id },
      ),
    );
  }

  regenerateKey(id: number): Observable<LeadForm> {
    return mockReply(() =>
      this.db.write(
        'leadForms',
        (s) => {
          this.db.require('leadForms.manage', s);
          const row = this.find(s, id);
          row.publicKey = this.newKey(s);
          row.updatedAt = nowIso();
          return this.toDto(s, row);
        },
        { id },
      ),
    );
  }

  submissions(id: number, query: SubmissionsQuery): Observable<PagedResult<LeadFormSubmission>> {
    return mockReply(() => {
      const s = this.db.read();
      this.db.requireHub(s);
      this.find(s, id);
      const rows = s.submissions
        .filter((x) => x.formId === id)
        .filter((x) => !query.status || x.status === query.status)
        .filter((x) => !query.from || x.submittedAt.slice(0, 10) >= query.from)
        .filter((x) => !query.to || x.submittedAt.slice(0, 10) <= query.to)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
        .map(({ formId: _f, isDeleted: _d, ...dto }) => dto as LeadFormSubmission);
      return pageOf(rows, query.pageIndex, query.pageSize);
    });
  }

  publicForm(publicKey: string): Observable<PublicLeadForm> {
    return mockReply(() => {
      const form = this.publicRow(this.db.read(), publicKey);
      return {
        publicKey: form.publicKey,
        fields: sortFields(form.fields),
        appearance: form.appearance,
        companyName: this.company.companyName() || null,
        logoUrl: this.company.logoUrl() || null,
      };
    });
  }

  /**
   * Mirrors §10.3: honeypot → silent `Rejected`, a phone seen before →
   * silent `Duplicate`, else `Created`. No real customer is created on mock.
   */
  submit(input: WebFormSubmitInput): Observable<WebFormSubmitResult> {
    return mockReply(
      () =>
        this.db.write(
          'leadForms',
          (s) => {
            const form = this.publicRow(s, input.formKey);
            if (form.allowedDomains.length && input.pageUrl) {
              const host = normalizeDomain(input.pageUrl);
              const ok = form.allowedDomains.some((d) => host === d || host.endsWith(`.${d}`));
              // The preview inside the CRM itself is always allowed.
              if (!ok && host !== normalizeDomain(location.origin)) fail(403, 'origin_not_allowed', 'الفورم ده مش مسموح بيه على الموقع ده');
            }
            const minuteAgo = Date.now() - 60_000;
            if (s.submissions.filter((x) => x.formId === form.id && Date.parse(x.submittedAt) > minuteAgo).length >= 5) {
              fail(429, 'too_many_submissions', 'محاولات كتير، جرّب كمان دقيقة');
            }

            const base: Omit<SubmissionRecord, 'status' | 'customerId' | 'customerName' | 'phone' | 'duplicateOfCustomerId' | 'values'> = {
              id: this.db.nextId(s, 'submissions'),
              formId: form.id,
              submittedAt: nowIso(),
              utm: input.utm,
              pageUrl: input.pageUrl,
              referrer: input.referrer,
            };
            const reply = { submissionId: base.id, message: form.appearance.successMessage, redirectUrl: form.appearance.redirectUrl };

            if (input.website?.trim()) {
              s.submissions.push({ ...base, status: 'Rejected', customerId: null, customerName: null, phone: null, duplicateOfCustomerId: null, values: input.values });
              return reply;
            }

            const { errors, clean } = submissionProblems(form.fields, input.values ?? {});
            if (Object.keys(errors).length) throw { status: 400, message: 'راجع البيانات', fieldErrors: errors, reason: 'validation' };

            const phoneKey = form.fields.find((f) => f.mapTo === 'Phone')!.key;
            const nameKey = form.fields.find((f) => f.mapTo === 'FullName')?.key;
            const phone = String(clean[phoneKey]);
            const name = nameKey ? String(clean[nameKey] ?? '') : '';
            const previous = s.submissions.find((x) => x.phone === phone && x.customerId);
            s.submissions.push({
              ...base,
              status: previous ? 'Duplicate' : 'Created',
              customerId: previous ? previous.customerId : 900_000 + base.id,
              customerName: previous ? previous.customerName : name || null,
              phone,
              duplicateOfCustomerId: previous ? previous.customerId : null,
              values: clean,
            });
            return reply;
          },
          { changeType: 'Created' },
        ),
      400,
    );
  }

  // ── internals ──

  private find(s: MarketingMockState, id: number): LeadFormRecord {
    const f = s.leadForms.find((x) => x.id === id && !x.isDeleted);
    if (!f) fail(404, 'not_found', 'الفورم مش موجود');
    return f!;
  }

  private publicRow(s: MarketingMockState, key: string): LeadFormRecord {
    const f = s.leadForms.find((x) => x.publicKey === key && x.isActive && !x.isDeleted);
    if (!f) fail(404, 'lead_form_not_found', 'الفورم ده مش متاح');
    return f!;
  }

  private newKey(s: MarketingMockState): string {
    let key: string;
    do key = `lf_${randomToken(12)}`;
    while (s.leadForms.some((f) => f.publicKey === key));
    return key;
  }

  private validate(input: LeadFormInput): Omit<LeadFormRecord, 'id' | 'publicKey' | 'createdById' | 'createdAt' | 'updatedAt' | 'campaignName' | 'channelSourceName'> {
    const domains = [...new Set((input.allowedDomains ?? []).map(normalizeDomain).filter(Boolean))];
    const candidate: LeadFormInput = { ...input, allowedDomains: domains };
    const { errors, reason } = leadFormProblems(candidate);
    if (Object.keys(errors).length) {
      if (reason && Object.keys(errors).length === 1) fail(400, reason, errors['fields'][0]);
      throw { status: 400, message: 'راجع بيانات الفورم', fieldErrors: errors, reason: 'validation' };
    }
    return {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      isActive: !!input.isActive,
      campaignId: input.campaignId ?? null,
      channelSourceId: input.channelSourceId ?? null,
      serviceIds: [...new Set(input.serviceIds ?? [])],
      assignToSalesTeam: !!input.assignToSalesTeam,
      fields: input.fields.map((f, i) => ({
        ...f,
        key: f.key.trim(),
        label: f.label.trim(),
        placeholder: f.placeholder?.trim() || null,
        options: (f.options ?? []).map((o) => o.trim()).filter(Boolean),
        order: i + 1,
      })),
      appearance: { ...input.appearance, title: input.appearance.title.trim(), subtitle: input.appearance.subtitle?.trim() || null, redirectUrl: input.appearance.redirectUrl?.trim() || null },
      allowedDomains: domains,
    };
  }

  private toDto(s: MarketingMockState, f: LeadFormRecord): LeadForm {
    const subs = s.submissions.filter((x) => x.formId === f.id);
    const { isDeleted: _d, createdById, ...rest } = f;
    return {
      ...rest,
      fields: sortFields(f.fields),
      submissionsCount: subs.length,
      lastSubmissionAt: subs.map((x) => x.submittedAt).sort().at(-1) ?? null,
      createdBy: this.db.userRef(s, createdById),
    };
  }
}

@Injectable({ providedIn: 'root' })
export class MarketingLeadFormsService {
  private readonly http = new HttpLeadFormsGateway(inject(ApiService));
  private readonly mock = inject(MockLeadFormsGateway);

  get gateway(): MarketingLeadFormsGateway {
    return isMocked('marketingLeadForms') ? this.mock : this.http;
  }
}
