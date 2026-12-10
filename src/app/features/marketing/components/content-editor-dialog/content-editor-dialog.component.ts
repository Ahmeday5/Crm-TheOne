import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingContentService, normalizeHashtags } from '../../data/content.gateway';
import { DEFAULT_PLATFORM_RULES, MarketingPublishingService, publishText } from '../../data/publishing.gateway';
import { MarketingSocialService } from '../../data/social.gateway';
import {
  Attachment,
  CONTENT_TYPES,
  ContentCategory,
  ContentInput,
  ContentPost,
  ContentType,
  PlatformRule,
  SOCIAL_PLATFORMS,
  SocialAccount,
  SocialPlatform,
} from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';
import { cairoInputToIso, isoToCairoInput } from '../../utils/marketing-ui.util';
import { MktAttachmentsComponent } from '../attachments/attachments.component';
import { MktPlatformIconComponent } from '../platform-icon/platform-icon.component';
import { MktUserPickerComponent } from '../user-picker/user-picker.component';

/**
 * Create / edit a content post (§12). Shows a live character budget against
 * the strictest selected platform (§15.1) and warns that editing an approved
 * post sends it back to review.
 */
/** Text to start a new post from. */
export interface ContentDraft {
  title?: string;
  body?: string;
  hashtags?: string[];
  platforms?: SocialPlatform[];
}

@Component({
  selector: 'app-mkt-content-editor-dialog',
  standalone: true,
  imports: [FormsModule, ModalComponent, TranslatePipe, MktAttachmentsComponent, MktPlatformIconComponent, MktUserPickerComponent],
  templateUrl: './content-editor-dialog.component.html',
  styleUrl: './content-editor-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MktContentEditorDialogComponent {
  private readonly content = inject(MarketingContentService);
  private readonly social = inject(MarketingSocialService);
  private readonly publishing = inject(MarketingPublishingService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  readonly post = input<ContentPost | null>(null);
  /** Pre-filled schedule (from a calendar day) as a UTC instant. */
  readonly scheduledAt = input<string | null>(null);
  /** Pre-filled text for a new post (e.g. from the AI assistant). Ignored when editing. */
  readonly draft = input<ContentDraft | null>(null);
  readonly saved = output<ContentPost>();
  readonly closed = output<void>();

  readonly platforms = SOCIAL_PLATFORMS;
  readonly contentTypes = CONTENT_TYPES;

  readonly categories = signal<ContentCategory[]>([]);
  readonly accounts = signal<SocialAccount[]>([]);
  readonly rules = signal<readonly PlatformRule[]>(DEFAULT_PLATFORM_RULES);
  readonly saving = signal(false);
  readonly errors = signal<Record<string, string[]>>({});

  // form state
  readonly title = signal('');
  readonly idea = signal('');
  readonly body = signal('');
  readonly hashtagsText = signal('');
  readonly selectedPlatforms = signal<SocialPlatform[]>([]);
  readonly accountIds = signal<number[]>([]);
  readonly categoryId = signal<number | null>(null);
  readonly contentType = signal<ContentType>('ImagePost');
  readonly asIdea = signal(false);
  readonly ownerId = signal<string | null>(null);
  readonly designerId = signal<string | null>(null);
  readonly scheduleLocal = signal('');
  readonly media = signal<Attachment[]>([]);

  readonly isEdit = computed(() => !!this.post());
  readonly reapprovalWarning = computed(() => {
    const s = this.post()?.status;
    return s === 'Approved' || s === 'Scheduled';
  });
  readonly availableAccounts = computed(() => this.accounts().filter((a) => this.selectedPlatforms().includes(a.platform)));
  readonly hashtags = computed(() => normalizeHashtags(this.hashtagsText().split(/[\s,،]+/)));
  readonly textLength = computed(() => publishText({ body: this.body(), hashtags: this.hashtags() }).length);
  /** Strictest text limit among the selected platforms. */
  readonly textLimit = computed(() => {
    const limits = this.rules()
      .filter((r) => this.selectedPlatforms().includes(r.platform) && r.maxTextLength !== null)
      .map((r) => ({ platform: r.platform, max: r.maxTextLength! }));
    return limits.sort((a, b) => a.max - b.max)[0] ?? null;
  });
  readonly overLimit = computed(() => {
    const l = this.textLimit();
    return !!l && this.textLength() > l.max;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const post = this.post();
      const at = this.scheduledAt();
      const draft = this.draft();
      untracked(() => this.reset(post, at, draft));
    });
  }

  err(field: string): string | null {
    return this.errors()[field]?.[0] ?? null;
  }

  togglePlatform(p: SocialPlatform): void {
    const next = this.selectedPlatforms().includes(p) ? this.selectedPlatforms().filter((x) => x !== p) : [...this.selectedPlatforms(), p];
    this.selectedPlatforms.set(next);
    // drop accounts whose platform is no longer selected (server rule: account_platform_mismatch)
    const allowed = new Set(this.accounts().filter((a) => next.includes(a.platform)).map((a) => a.id));
    this.accountIds.update((ids) => ids.filter((id) => allowed.has(id)));
  }

  toggleAccount(id: number): void {
    this.accountIds.update((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  submit(): void {
    if (!this.title().trim()) {
      this.errors.set({ title: [this.feedback.t('marketing.common.required')] });
      return;
    }
    const post = this.post();
    const input: ContentInput = {
      title: this.title().trim(),
      idea: this.idea().trim() || null,
      body: this.body().trim() || null,
      hashtags: this.hashtags(),
      platforms: this.selectedPlatforms(),
      accountIds: this.accountIds(),
      categoryId: this.categoryId(),
      contentType: this.contentType(),
      status: post ? post.status : this.asIdea() ? 'Idea' : 'Draft',
      ownerId: this.ownerId(),
      designerId: this.designerId(),
      campaignId: post?.campaignId ?? null,
      scheduledAt: cairoInputToIso(this.scheduleLocal()),
      mediaIds: this.media().map((m) => m.id),
    };
    this.saving.set(true);
    this.errors.set({});
    (post ? this.content.gateway.update(post.id, input) : this.content.gateway.create(input)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.feedback.success(post && this.reapprovalWarning() ? 'marketing.content.editor.sentBackToReview' : 'marketing.common.saved');
        this.saved.emit(saved);
      },
      error: (err) => {
        this.saving.set(false);
        this.errors.set(fieldErrorsOf(err));
        this.feedback.error(err);
      },
    });
  }

  private reset(post: ContentPost | null, at: string | null, draft: ContentDraft | null = null): void {
    const d = post ? null : draft;
    this.errors.set({});
    this.title.set(post?.title ?? d?.title ?? '');
    this.idea.set(post?.idea ?? '');
    this.body.set(post?.body ?? d?.body ?? '');
    this.hashtagsText.set((post?.hashtags ?? d?.hashtags ?? []).join(' '));
    this.selectedPlatforms.set([...(post?.platforms ?? (d?.platforms?.length ? d.platforms : ['Facebook', 'Instagram']))]);
    this.accountIds.set(post?.accounts.map((a) => a.id) ?? []);
    this.categoryId.set(post?.categoryId ?? null);
    this.contentType.set(post?.contentType ?? 'ImagePost');
    this.asIdea.set(false);
    this.ownerId.set(post?.owner?.id ?? null);
    this.designerId.set(post?.designer?.id ?? null);
    this.scheduleLocal.set(isoToCairoInput(post?.scheduledAt ?? at));
    this.media.set(post?.media ?? []);

    forkJoin({
      categories: this.content.gateway.categories(),
      accounts: this.social.gateway.accounts(),
      rules: this.publishing.gateway.rules(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ categories, accounts, rules }) => {
          this.categories.set(categories);
          this.accounts.set(accounts);
          if (rules.length) this.rules.set(rules);
        },
        error: () => {
          /* pickers stay empty; the form still works */
        },
      });
  }

}
