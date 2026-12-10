import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { LanguageService } from '../../../../core/services/language.service';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { DEFAULT_PLATFORM_RULES, MarketingPublishingService, checkPlatformRules } from '../../data/publishing.gateway';
import { MarketingSocialService } from '../../data/social.gateway';
import { ContentPost, PlatformRule, PlatformViolation, Publication, SocialAccount } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { cairoInputToIso, isoToCairoInput } from '../../utils/marketing-ui.util';
import { MktPlatformIconComponent } from '../platform-icon/platform-icon.component';

/**
 * Publish / schedule an approved post to connected accounts (§15.3). Platform
 * rules are checked here first; the server's `platform_rule_violation`
 * answer is shown the same way.
 */
@Component({
  selector: 'app-mkt-publish-dialog',
  standalone: true,
  imports: [FormsModule, RouterLink, ModalComponent, TranslatePipe, MktPlatformIconComponent],
  template: `
    <app-modal [open]="open()" size="md" icon="fa-solid fa-paper-plane" iconTone="success" [title]="'marketing.publishing.title' | translate" (closed)="closed.emit()">
      @if (post(); as p) {
        <p class="mkt-muted mb-3">«{{ p.title }}»</p>

        @if (!candidates().length) {
          <div class="mkt-alert" data-tone="warning">
            <i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i>
            <div>{{ 'marketing.publishing.noConnected' | translate }} <a routerLink="/marketing/connections">{{ 'marketing.publishing.goConnect' | translate }}</a></div>
          </div>
        } @else {
          <fieldset class="pd-set">
            <legend class="form-label">{{ 'marketing.publishing.accounts' | translate }}</legend>
            @for (a of candidates(); track a.id) {
              <label class="pd-account" [class.is-bad]="badAccounts().has(a.id)">
                <input type="checkbox" class="form-check-input" [checked]="selected().includes(a.id)" (change)="toggle(a.id)" />
                <app-mkt-platform-icon [platform]="a.platform" size="sm" />
                <span>{{ a.name }}</span>
                @if (!ruleFor(a)?.supportsScheduling && mode() === 'Scheduled') { <small class="mkt-muted">({{ 'marketing.publishing.scheduledByUs' | translate }})</small> }
              </label>
            }
          </fieldset>

          <div class="mkt-seg my-3" role="group">
            <button type="button" [class.is-active]="mode() === 'Now'" (click)="mode.set('Now')"><i class="fa-solid fa-bolt" aria-hidden="true"></i> {{ 'marketing.publishing.now' | translate }}</button>
            <button type="button" [class.is-active]="mode() === 'Scheduled'" (click)="mode.set('Scheduled')"><i class="fa-regular fa-clock" aria-hidden="true"></i> {{ 'marketing.publishing.schedule' | translate }}</button>
          </div>
          @if (mode() === 'Scheduled') {
            <label class="form-label" for="pd-when">{{ 'marketing.content.scheduledAt' | translate }}</label>
            <input id="pd-when" type="datetime-local" class="form-control" [ngModel]="when()" (ngModelChange)="when.set($event)" />
            <small class="mkt-muted">{{ 'marketing.publishing.minLead' | translate }}</small>
          }

          @if (violations().length) {
            <div class="mkt-alert mt-3" data-tone="danger">
              <i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
              <ul class="pd-violations">
                @for (v of violations(); track $index) {
                  <li><b>{{ 'marketing.enums.SocialPlatform.' + v.platform | translate }}:</b> {{ v.message }}</li>
                }
              </ul>
            </div>
          }
        }
      }
      <ng-container modal-footer>
        <div class="btn-row">
          <button type="button" class="btn btn-light" (click)="closed.emit()">{{ 'marketing.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-success" [disabled]="!canSubmit()" (click)="submit()">
            @if (busy()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> }
            {{ (mode() === 'Now' ? 'marketing.publishing.publishNow' : 'marketing.publishing.scheduleIt') | translate }}
          </button>
        </div>
      </ng-container>
    </app-modal>
  `,
  styles: `
    .pd-set { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.4rem; }
    .pd-account { display: flex; align-items: center; gap: 0.5rem; padding: 0.45rem 0.6rem; border: 1px solid var(--border); border-radius: var(--radius-md); cursor: pointer;
      &.is-bad { border-color: var(--danger); background: var(--danger-soft); } .form-check-input { margin: 0; } }
    .pd-violations { margin: 0; padding-inline-start: 1rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MktPublishDialogComponent {
  private readonly publishing = inject(MarketingPublishingService);
  private readonly social = inject(MarketingSocialService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  readonly post = input<ContentPost | null>(null);
  readonly published = output<Publication[]>();
  readonly closed = output<void>();

  readonly accounts = signal<SocialAccount[]>([]);
  readonly rules = signal<readonly PlatformRule[]>(DEFAULT_PLATFORM_RULES);
  readonly selected = signal<number[]>([]);
  readonly mode = signal<'Now' | 'Scheduled'>('Now');
  readonly when = signal('');
  readonly busy = signal(false);
  readonly serverViolations = signal<PlatformViolation[]>([]);

  /** Connected accounts on the post's platforms that support publishing. */
  readonly candidates = computed(() => {
    const p = this.post();
    if (!p) return [];
    const publishable = new Set(this.rules().filter((r) => r.supportsPublishing).map((r) => r.platform));
    return this.accounts().filter((a) => a.isConnected && p.platforms.includes(a.platform) && publishable.has(a.platform));
  });

  readonly violations = computed<PlatformViolation[]>(() => {
    const p = this.post();
    if (!p) return [];
    const targets = this.candidates()
      .filter((a) => this.selected().includes(a.id))
      .map((a) => ({ socialAccountId: a.id, platform: a.platform }));
    const local = checkPlatformRules(p, targets, this.rules(), this.language.lang() === 'ar');
    return local.length ? local : this.serverViolations();
  });

  readonly badAccounts = computed(() => new Set(this.violations().map((v) => v.socialAccountId)));
  readonly canSubmit = computed(() => !this.busy() && this.selected().length > 0 && !this.violations().length && (this.mode() === 'Now' || !!this.when()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const p = this.post();
      untracked(() => this.reset(p));
    });
  }

  ruleFor(a: SocialAccount): PlatformRule | undefined {
    return this.rules().find((r) => r.platform === a.platform);
  }

  toggle(id: number): void {
    this.serverViolations.set([]);
    this.selected.update((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  submit(): void {
    const p = this.post();
    if (!p || !this.canSubmit()) return;
    this.busy.set(true);
    this.publishing.gateway
      .publish(p.id, { socialAccountIds: this.selected(), mode: this.mode(), scheduledAt: this.mode() === 'Scheduled' ? cairoInputToIso(this.when()) : null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (pubs) => {
          this.busy.set(false);
          this.feedback.success(this.mode() === 'Now' ? 'marketing.publishing.sent' : 'marketing.publishing.scheduled');
          this.published.emit(pubs);
        },
        error: (err) => {
          this.busy.set(false);
          const data = (err as { raw?: { data?: { violations?: PlatformViolation[] } } })?.raw?.data;
          if (data?.violations?.length) this.serverViolations.set(data.violations);
          this.feedback.error(err);
        },
      });
  }

  private reset(p: ContentPost | null): void {
    this.serverViolations.set([]);
    this.mode.set(p?.status === 'Scheduled' || (p?.scheduledAt && Date.parse(p.scheduledAt) > Date.now() + 10 * 60_000) ? 'Scheduled' : 'Now');
    this.when.set(isoToCairoInput(p?.scheduledAt ?? null));
    this.selected.set([]);
    forkJoin({ accounts: this.social.gateway.accounts({ isConnected: true }), rules: this.publishing.gateway.rules() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ accounts, rules }) => {
          this.accounts.set(accounts);
          if (rules.length) this.rules.set(rules);
          const preferred = new Set(p?.accounts.map((a) => a.id) ?? []);
          this.selected.set(this.candidates().filter((a) => preferred.has(a.id)).map((a) => a.id));
        },
        error: () => this.accounts.set([]),
      });
  }
}
