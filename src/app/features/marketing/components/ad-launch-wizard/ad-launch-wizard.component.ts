import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingAdsService, adLaunchProblem } from '../../data/ads.gateway';
import { MarketingSocialService } from '../../data/social.gateway';
import { AD_CTAS, AD_OBJECTIVES, AdAccount, AdCallToAction, AdLaunch, AdLaunchInput, AdObjective, Attachment, CampaignHubRow } from '../../models';
import { dayOf } from '../../utils/spend.util';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { reasonOf } from '../../utils/marketing-error.util';
import { MktAttachmentsComponent } from '../attachments/attachments.component';

type Step = 1 | 2 | 3;

/**
 * Launch the campaign's ads on the connected ad accounts (§17). Three steps:
 * objective + budget split → creative → review. Ads are created PAUSED on
 * the platform; nothing is spent until someone resumes them.
 */
@Component({
  selector: 'app-mkt-ad-launch-wizard',
  standalone: true,
  imports: [FormsModule, RouterLink, ModalComponent, MoneyPipe, TranslatePipe, MktAttachmentsComponent],
  templateUrl: './ad-launch-wizard.component.html',
  styleUrl: './ad-launch-wizard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MktAdLaunchWizardComponent {
  private readonly ads = inject(MarketingAdsService);
  private readonly social = inject(MarketingSocialService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  readonly campaign = input.required<CampaignHubRow>();
  readonly launched = output<AdLaunch>();
  readonly closed = output<void>();

  readonly objectives = AD_OBJECTIVES;
  readonly ctas = AD_CTAS;

  readonly step = signal<Step>(1);
  readonly accounts = signal<AdAccount[]>([]);
  readonly accountsLoading = signal(false);

  readonly objective = signal<AdObjective>('Leads');
  readonly budgets = signal<Record<number, number | null>>({});
  readonly primaryText = signal('');
  readonly headline = signal('');
  readonly description = signal('');
  readonly destinationUrl = signal('https://');
  readonly cta = signal<AdCallToAction>('LearnMore');
  readonly media = signal<Attachment[]>([]);
  readonly launching = signal(false);
  readonly serverReason = signal<string | null>(null);

  readonly remaining = computed(() => Math.max((this.campaign()?.budget ?? 0) - (this.campaign()?.spent ?? 0), 0));
  readonly ended = computed(() => {
    const c = this.campaign();
    return !!c && (c.status === 'Completed' || c.status === 'Cancelled' || dayOf(c.endDate) < cairoToday());
  });

  readonly allocations = computed(() =>
    Object.entries(this.budgets())
      .filter(([, v]) => v != null && Number(v) > 0)
      .map(([id, v]) => ({ adAccountId: Number(id), budget: Number(v) })),
  );
  readonly allocated = computed(() => this.allocations().reduce((a, x) => a + x.budget, 0));

  readonly input = computed<AdLaunchInput>(() => ({
    objective: this.objective(),
    allocations: this.allocations(),
    creative: {
      primaryText: this.primaryText().trim(),
      headline: this.headline().trim(),
      description: this.description().trim() || null,
      mediaIds: this.media().map((m) => m.id),
      imageUrls: [],
      videoUrls: [],
      destinationUrl: this.destinationUrl().trim(),
      callToAction: this.cta(),
    },
  }));

  readonly problem = computed(() => adLaunchProblem(this.input(), this.remaining(), this.ended()));

  /** Problems each step owns, so "next" is blocked only by its own fields. */
  readonly stepProblem = computed<string | null>(() => {
    if (this.step() === 3) return this.problem();
    const input = this.input();
    if (this.step() === 1) {
      if (!input.allocations.length) return 'no_ad_account_selected';
      if (this.ended()) return 'campaign_ended';
      if (this.remaining() <= 0) return 'campaign_no_budget';
      return this.allocated() > this.remaining() ? 'allocation_exceeds_budget' : null;
    }
    const c = input.creative;
    if (!c.primaryText) return 'creative_text_required';
    if (!/^https:\/\/\S+\.\S+/i.test(c.destinationUrl)) return 'destination_url_required';
    return c.mediaIds.length ? null : 'media_required';
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.reset());
    });
  }

  setBudget(id: number, value: number | null): void {
    this.serverReason.set(null);
    this.budgets.update((b) => ({ ...b, [id]: value }));
  }

  splitEvenly(): void {
    const ids = this.accounts().map((a) => a.id);
    if (!ids.length) return;
    const each = Math.floor(this.remaining() / ids.length);
    this.budgets.set(Object.fromEntries(ids.map((id) => [id, each])));
  }

  next(): void {
    if (this.stepProblem()) return;
    this.step.update((s) => (s < 3 ? ((s + 1) as Step) : s));
  }

  back(): void {
    this.step.update((s) => (s > 1 ? ((s - 1) as Step) : s));
  }

  accountName(id: number): string {
    return this.accounts().find((a) => a.id === id)?.name ?? `#${id}`;
  }

  launch(): void {
    if (this.problem() || this.launching()) return;
    this.launching.set(true);
    this.serverReason.set(null);
    this.ads.gateway
      .launch(this.campaign().id, this.input())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (launch) => {
          this.launching.set(false);
          const failed = launch.ads.filter((a) => a.status === 'Failed').length;
          if (failed) this.feedback.error({ message: this.feedback.t('marketing.ads.partialFailure', { n: failed }) });
          else this.feedback.success('marketing.ads.launched');
          this.launched.emit(launch);
        },
        error: (err) => {
          this.launching.set(false);
          this.serverReason.set(reasonOf(err));
          this.feedback.error(err);
        },
      });
  }

  private reset(): void {
    this.step.set(1);
    this.objective.set('Leads');
    this.budgets.set({});
    this.primaryText.set('');
    this.headline.set(this.campaign()?.name ?? '');
    this.description.set('');
    this.destinationUrl.set('https://');
    this.cta.set('LearnMore');
    this.media.set([]);
    this.serverReason.set(null);
    this.accountsLoading.set(true);
    this.social.gateway
      .adAccounts()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.accounts.set(list.filter((a) => a.status === 'Active'));
          this.accountsLoading.set(false);
        },
        error: () => {
          this.accounts.set([]);
          this.accountsLoading.set(false);
        },
      });
  }
}
