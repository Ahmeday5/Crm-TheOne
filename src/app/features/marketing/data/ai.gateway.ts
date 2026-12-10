import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { isMocked } from '../../../core/constants/contract-mocks.const';
import { fail, mockReply } from '../../../core/mocks/mock-http.util';
import { ApiService } from '../../../core/services/api.service';
import { AiGenerateInput, AiGenerateResult, AiStatus, CampaignHubRow } from '../models';
import { TemplateContext, generateFromTemplate } from '../utils/ai-templates';
import { reasonOf } from '../utils/marketing-error.util';
import { MarketingCampaignsService } from './campaigns.gateway';
import { arr, readCtx, writeCtx } from './marketing-http.util';
import { MarketingMockDb } from './mock/marketing-mock.db';

/** §27 — flag `marketingAi`. */
export interface MarketingAiGateway {
  status(): Observable<AiStatus>;
  generate(input: AiGenerateInput): Observable<AiGenerateResult>;
}

const EP = API_ENDPOINTS.marketingHub;

class HttpAiGateway implements MarketingAiGateway {
  constructor(private readonly api: ApiService) {}

  status(): Observable<AiStatus> {
    return this.api.get<AiStatus>(EP.aiStatus, { context: readCtx() });
  }

  generate(input: AiGenerateInput): Observable<AiGenerateResult> {
    return this.api
      .post<AiGenerateResult>(EP.aiGenerate, input, { context: writeCtx() })
      .pipe(map((r) => ({ ...r, variants: arr(r.variants).map((v) => ({ text: v.text ?? '', hashtags: arr(v.hashtags) })) })));
  }
}

/** No AI provider on mock — the service falls back to templates. */
@Injectable({ providedIn: 'root' })
export class MockAiGateway implements MarketingAiGateway {
  private readonly db = inject(MarketingMockDb);

  status(): Observable<AiStatus> {
    return mockReply(() => {
      this.db.require('ai.use');
      return { available: false, provider: null, model: null, dailyLimit: null, usedToday: 0 };
    });
  }

  generate(): Observable<AiGenerateResult> {
    return mockReply(() => fail(503, 'ai_unavailable', 'المساعد الذكي مش متاح'));
  }
}

/** Shared validation (client + before the template fallback). */
export function aiInputProblem(input: AiGenerateInput): string | null {
  if (input.kind === 'CampaignAnalysis') return input.campaignId ? null : 'campaign_required';
  const len = input.prompt.trim().length;
  return len < 3 || len > 2000 ? 'prompt_length' : null;
}

/**
 * Picks the gateway and owns the fallback: when the provider is unavailable
 * (503 `ai_unavailable`, or the mock) the result comes from
 * `utils/ai-templates.ts`, flagged `source: 'Template'`.
 */
@Injectable({ providedIn: 'root' })
export class MarketingAiService {
  private readonly http = new HttpAiGateway(inject(ApiService));
  private readonly mock = inject(MockAiGateway);
  private readonly campaigns = inject(MarketingCampaignsService);

  get gateway(): MarketingAiGateway {
    return isMocked('marketingAi') ? this.mock : this.http;
  }

  status(): Observable<AiStatus> {
    return this.gateway.status();
  }

  generate(input: AiGenerateInput, ctx: Omit<TemplateContext, 'campaign'> = {}, preferTemplate = false): Observable<AiGenerateResult> {
    const problem = aiInputProblem(input);
    if (problem) return throwError(() => ({ status: 400, reason: problem, message: problem }));
    const fallback$ = () => this.templateCtx(input, ctx).pipe(map((full) => generateFromTemplate(input, full)));
    if (preferTemplate) return fallback$();
    return this.gateway.generate(input).pipe(
      catchError((err) => (reasonOf(err) === 'ai_unavailable' || err?.status === 503 ? fallback$() : throwError(() => err))),
    );
  }

  private templateCtx(input: AiGenerateInput, ctx: Omit<TemplateContext, 'campaign'>): Observable<TemplateContext> {
    if (input.kind !== 'CampaignAnalysis' || !input.campaignId) return of(ctx);
    return this.campaigns.gateway.get(input.campaignId).pipe(
      map((campaign: CampaignHubRow) => ({ ...ctx, campaign })),
    );
  }
}
