import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { CopyButtonComponent } from '../../../../shared/components/copy-button/copy-button.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { RowMenuComponent, RowMenuItem } from '../../../../shared/components/row-menu/row-menu.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CampaignDropdownItem } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CustomersService } from '../../../leads/services/customers.service';
import { MarketingLeadFormsService } from '../../data/lead-forms.gateway';
import { LeadForm, LeadFormSubmission, SubmissionStatus } from '../../models';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { LEAD_FORM_HEIGHT_MESSAGE } from '../public-lead-form/public-lead-form.component';

type ActiveFilter = 'all' | 'active' | 'inactive';

const SUBMISSION_STATUSES: SubmissionStatus[] = ['Created', 'Duplicate', 'Rejected'];
const STATUS_TONE: Record<SubmissionStatus, string> = { Created: 'success', Duplicate: 'warning', Rejected: 'danger' };

/** Public URL of a form. */
export function publicFormUrl(publicKey: string): string {
  return `${location.origin}/f/${encodeURIComponent(publicKey)}`;
}

/**
 * Script embed: forwards the page URL, referrer and UTM tags into the iframe
 * and lets the form size the iframe to its content.
 */
export function embedScript(publicKey: string): string {
  const origin = location.origin;
  const id = `theone-form-${publicKey}`;
  return [
    `<div id="${id}"></div>`,
    `<script>`,
    `(function () {`,
    `  var box = document.getElementById('${id}'), q = new URLSearchParams(location.search);`,
    `  var u = new URL('${origin}/f/${publicKey}');`,
    `  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) { if (q.get(k)) u.searchParams.set(k, q.get(k)); });`,
    `  u.searchParams.set('pageUrl', location.href);`,
    `  if (document.referrer) u.searchParams.set('ref', document.referrer);`,
    `  var f = document.createElement('iframe');`,
    `  f.src = u.toString(); f.title = 'form'; f.loading = 'lazy';`,
    `  f.style.cssText = 'width:100%;border:0;min-height:520px;color-scheme:normal';`,
    `  box.appendChild(f);`,
    `  window.addEventListener('message', function (e) {`,
    `    if (e.origin === '${origin}' && e.data && e.data.type === '${LEAD_FORM_HEIGHT_MESSAGE}' && e.data.key === '${publicKey}') { f.style.minHeight = '0'; f.style.height = e.data.height + 'px'; }`,
    `  });`,
    `})();`,
    `</script>`,
  ].join('\n');
}

export function embedIframe(publicKey: string): string {
  return `<iframe src="${publicFormUrl(publicKey)}" title="form" style="width:100%;border:0;min-height:560px" loading="lazy"></iframe>`;
}

/**
 * `/marketing/lead-forms` — §10: the website lead forms, their status,
 * submissions and embed code.
 */
@Component({
  selector: 'app-mkt-lead-forms',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalComponent,
    SlidePanelComponent,
    PaginationComponent,
    RowMenuComponent,
    CopyButtonComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    TimeAgoPipe,
    TranslatePipe,
  ],
  templateUrl: './lead-forms.component.html',
  styleUrl: './lead-forms.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeadFormsComponent implements OnInit {
  private readonly forms = inject(MarketingLeadFormsService);
  private readonly customers = inject(CustomersService);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly submissionStatuses = SUBMISSION_STATUSES;
  readonly statusTone = STATUS_TONE;

  readonly search = signal('');
  readonly active = signal<ActiveFilter>('all');
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<LeadForm[]>([]);
  readonly busyId = signal<number | null>(null);
  readonly campaigns = signal<CampaignDropdownItem[]>([]);

  // embed
  readonly embedFor = signal<LeadForm | null>(null);
  readonly embedMode = signal<'script' | 'iframe' | 'link'>('script');
  readonly embedCode = computed(() => {
    const f = this.embedFor();
    if (!f) return '';
    const mode = this.embedMode();
    return mode === 'script' ? embedScript(f.publicKey) : mode === 'iframe' ? embedIframe(f.publicKey) : publicFormUrl(f.publicKey);
  });

  // submissions
  readonly subsFor = signal<LeadForm | null>(null);
  readonly subsStatus = signal<SubmissionStatus | null>(null);
  readonly subsPage = signal(1);
  readonly subsLoading = signal(false);
  readonly subs = signal<LeadFormSubmission[]>([]);
  readonly subsCount = signal(0);
  readonly openSub = signal<number | null>(null);

  readonly counts = computed(() => {
    const list = this.items();
    return { all: list.length, active: list.filter((f) => f.isActive).length, inactive: list.filter((f) => !f.isActive).length };
  });

  private readonly reload$ = new Subject<void>();
  private readonly subs$ = new Subject<void>();

  ngOnInit(): void {
    this.customers.campaignsDropdown().subscribe({ next: (c) => this.campaigns.set(c ?? []), error: () => undefined });

    this.reload$
      .pipe(
        debounceTime(200),
        switchMap(() =>
          this.forms.gateway.list({ search: this.search().trim() || null }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rows) => {
        this.error.set(null);
        this.items.set(rows);
        this.loading.set(false);
      });

    this.subs$
      .pipe(
        debounceTime(80),
        switchMap(() => {
          const f = this.subsFor();
          if (!f) return EMPTY;
          return this.forms.gateway.submissions(f.id, { status: this.subsStatus(), pageIndex: this.subsPage(), pageSize: 20 }).pipe(
            catchError((err) => {
              this.subsLoading.set(false);
              this.feedback.error(err);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((p) => {
        this.subs.set(p.data);
        this.subsCount.set(p.count);
        this.subsLoading.set(false);
      });

    this.events.on('leadForms').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.reload$.next();
      if (this.subsFor()) this.subs$.next();
    });
    this.reload();
  }

  readonly visible = computed(() => {
    const a = this.active();
    return this.items().filter((f) => a === 'all' || (a === 'active') === f.isActive);
  });

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setSearch(term: string): void {
    this.search.set(term);
    this.reload();
  }

  campaignOf(f: LeadForm): string | null {
    return f.campaignName ?? (f.campaignId ? (this.campaigns().find((c) => c.id === f.campaignId)?.name ?? null) : null);
  }

  menuFor(f: LeadForm): RowMenuItem[] {
    return [
      { id: 'edit', labelKey: 'marketing.common.edit', icon: 'fa-solid fa-pen' },
      { id: 'preview', labelKey: 'marketing.leadForms.openPublic', icon: 'fa-solid fa-arrow-up-right-from-square' },
      { id: 'regenerate', labelKey: 'marketing.leadForms.regenerate', icon: 'fa-solid fa-key' },
      { id: 'delete', labelKey: 'marketing.common.delete', icon: 'fa-solid fa-trash', tone: 'danger' },
    ];
  }

  onMenu(f: LeadForm, id: string): void {
    switch (id) {
      case 'edit':
        this.router.navigate(['/marketing/lead-forms', f.id]);
        break;
      case 'preview':
        window.open(publicFormUrl(f.publicKey), '_blank', 'noopener');
        break;
      case 'regenerate':
        void this.regenerate(f);
        break;
      case 'delete':
        void this.remove(f);
        break;
    }
  }

  toggleActive(f: LeadForm, on: boolean): void {
    this.busyId.set(f.id);
    this.forms.gateway.setActive(f.id, on).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.items.update((list) => list.map((x) => (x.id === f.id ? updated : x)));
        this.feedback.success(on ? 'marketing.leadForms.activated' : 'marketing.leadForms.deactivated');
      },
      error: (err) => {
        this.busyId.set(null);
        this.feedback.error(err);
        this.items.update((list) => [...list]); // re-sync the switch
      },
    });
  }

  // ── embed ──

  openEmbed(f: LeadForm): void {
    this.embedMode.set('script');
    this.embedFor.set(f);
  }

  onCopied(): void {
    this.feedback.success('marketing.leadForms.copied');
  }

  // ── submissions ──

  openSubmissions(f: LeadForm): void {
    this.subsFor.set(f);
    this.subsStatus.set(null);
    this.subsPage.set(1);
    this.openSub.set(null);
    this.subs.set([]);
    this.loadSubs();
  }

  setSubsStatus(s: SubmissionStatus | null): void {
    this.subsStatus.set(s);
    this.subsPage.set(1);
    this.loadSubs();
  }

  onSubsPage(p: number): void {
    this.subsPage.set(p);
    this.loadSubs();
  }

  valueEntries(s: LeadFormSubmission): { key: string; label: string; value: string }[] {
    const fields = this.subsFor()?.fields ?? [];
    return Object.entries(s.values).map(([key, v]) => ({
      key,
      label: fields.find((f) => f.key === key)?.label ?? key,
      value: Array.isArray(v) ? v.join('، ') : v,
    }));
  }

  utmText(s: LeadFormSubmission): string {
    return [s.utm.source, s.utm.medium, s.utm.campaign].filter(Boolean).join(' / ');
  }

  private loadSubs(): void {
    this.subsLoading.set(true);
    this.subs$.next();
  }

  private async regenerate(f: LeadForm): Promise<void> {
    if (!(await this.feedback.confirm('marketing.leadForms.regenerateTitle', 'marketing.leadForms.regenerateMessage', { name: f.name }, 'warning'))) return;
    this.busyId.set(f.id);
    this.forms.gateway.regenerateKey(f.id).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.items.update((list) => list.map((x) => (x.id === f.id ? updated : x)));
        this.feedback.success('marketing.leadForms.regenerated');
        this.openEmbed(updated);
      },
      error: (err) => {
        this.busyId.set(null);
        this.feedback.error(err);
      },
    });
  }

  private async remove(f: LeadForm): Promise<void> {
    if (!(await this.feedback.confirmDelete(f.name))) return;
    this.busyId.set(f.id);
    this.forms.gateway.remove(f.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.items.update((list) => list.filter((x) => x.id !== f.id));
        this.feedback.success('marketing.common.deleted');
      },
      error: (err) => {
        this.busyId.set(null);
        this.feedback.error(err);
      },
    });
  }
}
