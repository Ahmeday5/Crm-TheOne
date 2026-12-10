import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CopyButtonComponent } from '../../../../shared/components/copy-button/copy-button.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { AppService, CampaignDropdownItem } from '../../../../shared/models';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CustomersService } from '../../../leads/services/customers.service';
import { ServicesService } from '../../../services/services/services.service';
import { ContentDraft, MktContentEditorDialogComponent } from '../../components/content-editor-dialog/content-editor-dialog.component';
import { MktPlatformIconComponent } from '../../components/platform-icon/platform-icon.component';
import { MarketingAiService } from '../../data/ai.gateway';
import {
  AI_KINDS,
  AI_LENGTHS,
  AI_TONES,
  AiGenerateInput,
  AiGenerateResult,
  AiKind,
  AiLength,
  AiStatus,
  AiTone,
  CONTENT_LANGUAGES,
  ContentLanguage,
  ContentPost,
  SOCIAL_PLATFORMS,
  SocialPlatform,
} from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { reasonOf } from '../../utils/marketing-error.util';

const KIND_ICONS: Record<AiKind, string> = {
  Post: 'fa-solid fa-pen-nib',
  Caption: 'fa-solid fa-quote-right',
  Hashtags: 'fa-solid fa-hashtag',
  CampaignIdeas: 'fa-solid fa-lightbulb',
  CampaignAnalysis: 'fa-solid fa-magnifying-glass-chart',
};

/** Kinds that write social copy (platform / tone / length apply). */
const COPY_KINDS: readonly AiKind[] = ['Post', 'Caption', 'Hashtags'];

interface HistoryItem {
  id: number;
  input: AiGenerateInput;
  result: AiGenerateResult;
}

/**
 * `/marketing/assistant` — §27: draft posts, captions, hashtags and campaign
 * ideas, or get recommendations for a campaign from its real numbers. Falls
 * back to built-in templates when the server has no AI provider; a result can
 * go straight into a new content post.
 */
@Component({
  selector: 'app-mkt-assistant',
  standalone: true,
  imports: [FormsModule, PageHeaderComponent, MockRibbonComponent, EmptyStateComponent, CopyButtonComponent, TranslatePipe, MktPlatformIconComponent, MktContentEditorDialogComponent],
  templateUrl: './assistant.component.html',
  styleUrl: './assistant.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiAssistantComponent implements OnInit {
  private readonly ai = inject(MarketingAiService);
  private readonly customers = inject(CustomersService);
  private readonly servicesApi = inject(ServicesService);
  private readonly access = inject(MarketingAccessStore);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly kinds = AI_KINDS;
  readonly tones = AI_TONES;
  readonly lengths = AI_LENGTHS;
  readonly languages = CONTENT_LANGUAGES;
  readonly platforms = SOCIAL_PLATFORMS;
  readonly kindIcons = KIND_ICONS;
  readonly canCreatePost = computed(() => this.access.can('content.manage'));

  readonly status = signal<AiStatus | null>(null);
  readonly campaigns = signal<CampaignDropdownItem[]>([]);
  readonly services = signal<AppService[]>([]);

  // form
  readonly kind = signal<AiKind>('Post');
  readonly prompt = signal('');
  readonly tone = signal<AiTone>('Friendly');
  readonly length = signal<AiLength>('Medium');
  readonly language = signal<ContentLanguage>('arEg');
  readonly platform = signal<SocialPlatform | null>('Facebook');
  readonly campaignId = signal<number | null>(null);
  readonly serviceId = signal<number | null>(null);
  readonly variants = signal(2);

  readonly generating = signal(false);
  readonly problem = signal<string | null>(null);
  readonly history = signal<HistoryItem[]>([]);
  readonly current = computed(() => this.history()[0] ?? null);

  // post from a result
  readonly editorOpen = signal(false);
  readonly draft = signal<ContentDraft | null>(null);

  readonly isCopy = computed(() => COPY_KINDS.includes(this.kind()));
  readonly needsCampaign = computed(() => this.kind() === 'CampaignAnalysis');
  readonly allowsCampaign = computed(() => this.kind() === 'CampaignIdeas' || this.kind() === 'CampaignAnalysis');
  readonly promptRequired = computed(() => this.kind() !== 'CampaignAnalysis');
  readonly templateMode = computed(() => this.status()?.available === false);
  readonly quotaLeft = computed(() => {
    const s = this.status();
    return s?.available && s.dailyLimit !== null ? Math.max(s.dailyLimit - s.usedToday, 0) : null;
  });

  private seq = 0;

  ngOnInit(): void {
    this.ai.status().subscribe({ next: (s) => this.status.set(s), error: () => this.status.set(null) });
    this.customers.campaignsDropdown().subscribe({ next: (c) => this.campaigns.set(c ?? []), error: () => undefined });
    this.servicesApi.list({ pageIndex: 1, pageSize: 200 }).subscribe({ next: (p) => this.services.set(p.data ?? []), error: () => undefined });

    // Deep link from a campaign: `?kind=CampaignAnalysis&campaignId=7`.
    const qp = this.route.snapshot.queryParamMap;
    const kind = qp.get('kind') as AiKind | null;
    if (kind && AI_KINDS.includes(kind)) this.kind.set(kind);
    const cid = Number(qp.get('campaignId'));
    if (Number.isInteger(cid) && cid > 0) this.campaignId.set(cid);
  }

  setKind(k: AiKind): void {
    this.kind.set(k);
    this.problem.set(null);
  }

  generate(): void {
    if (this.generating()) return;
    const input: AiGenerateInput = {
      kind: this.kind(),
      prompt: this.prompt().trim(),
      tone: this.tone(),
      length: this.length(),
      language: this.language(),
      platform: this.isCopy() ? this.platform() : null,
      campaignId: this.allowsCampaign() ? this.campaignId() : null,
      serviceId: this.serviceId(),
      variants: this.kind() === 'CampaignAnalysis' ? 1 : this.variants(),
    };
    this.problem.set(null);
    this.generating.set(true);
    const serviceName = this.serviceName(input.serviceId);
    this.ai.generate(input, { serviceName }, this.templateMode()).subscribe({
      next: (result) => {
        this.generating.set(false);
        this.history.update((list) => [{ id: ++this.seq, input, result }, ...list].slice(0, 10));
        const s = this.status();
        if (result.source === 'Ai' && s) this.status.set({ ...s, usedToday: s.usedToday + 1 });
      },
      error: (err) => {
        this.generating.set(false);
        const reason = reasonOf(err);
        if (reason && ['campaign_required', 'prompt_length', 'ai_rate_limited'].includes(reason)) this.problem.set(`marketing.assistant.reasons.${reason}`);
        else this.feedback.error(err);
      },
    });
  }

  restore(item: HistoryItem): void {
    this.history.update((list) => [item, ...list.filter((x) => x.id !== item.id)]);
  }

  fullText(v: { text: string; hashtags: string[] }): string {
    return [v.text, v.hashtags.join(' ')].filter(Boolean).join('\n\n');
  }

  useInPost(v: { text: string; hashtags: string[] }): void {
    const item = this.current();
    const platform = item?.input.platform;
    this.draft.set({
      title: (item?.input.prompt || this.feedback.t('marketing.assistant.untitled')).slice(0, 120),
      body: v.text,
      hashtags: v.hashtags,
      platforms: platform ? [platform] : undefined,
    });
    this.editorOpen.set(true);
  }

  onPostSaved(post: ContentPost): void {
    this.editorOpen.set(false);
    this.feedback.success('marketing.assistant.postCreated');
    this.router.navigate(['/marketing/content'], { queryParams: { id: post.id } });
  }

  onCopied(): void {
    this.feedback.success('marketing.assistant.copied');
  }

  serviceLabel(s: AppService): string {
    return s.nameAr || s.nameEn;
  }

  private serviceName(id: number | null): string | null {
    const s = id ? this.services().find((x) => x.id === id) : null;
    return s ? this.serviceLabel(s) : null;
  }
}
