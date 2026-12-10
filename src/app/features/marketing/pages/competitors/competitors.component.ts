import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, forkJoin, of, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { RowMenuComponent, RowMenuItem } from '../../../../shared/components/row-menu/row-menu.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CompetitorDto, CompetitorRequest } from '../../../sales-playbook/data/sales-playbook.dto';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MarketingAnalyticsService } from '../../data/analytics.gateway';
import { MarketingCompetitorsApi } from '../../data/competitors.api';
import { CompetitorInsights } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';

const DAY_OPTIONS = [30, 90, 180, 365] as const;

const MENU: RowMenuItem[] = [
  { id: 'edit', labelKey: 'marketing.common.edit', icon: 'fa-solid fa-pen' },
  { id: 'delete', labelKey: 'marketing.common.delete', icon: 'fa-solid fa-trash', tone: 'danger' },
];

interface CompetitorForm {
  name: string;
  website: string;
  strengths: string;
  weaknesses: string;
  notes: string;
}

const EMPTY_FORM: CompetitorForm = { name: '', website: '', strengths: '', weaknesses: '', notes: '' };

/** One item per line (or comma) → trimmed, de-duplicated list. */
function toList(text: string): string[] {
  return [...new Set(text.split(/[\n,،]/).map((x) => x.trim()).filter(Boolean))];
}

/**
 * `/marketing/competitors` — §24: who we lose leads to (customers closed as
 * "chose a competitor" in the last N days), from which campaigns, how often
 * each competitor comes up, and — for `competitors.manage` — the shared
 * competitor list itself (the sales playbook's).
 */
@Component({
  selector: 'app-mkt-competitors',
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
    RowMenuComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
  ],
  templateUrl: './competitors.component.html',
  styleUrl: './competitors.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompetitorsInsightsComponent implements OnInit {
  private readonly analytics = inject(MarketingAnalyticsService);
  private readonly competitorsApi = inject(MarketingCompetitorsApi);
  private readonly access = inject(MarketingAccessStore);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly dayOptions = DAY_OPTIONS;
  readonly menu = MENU;
  readonly canManage = computed(() => this.access.can('competitors.manage'));

  readonly days = signal<number>(90);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly insights = signal<CompetitorInsights | null>(null);
  readonly competitors = signal<CompetitorDto[]>([]);

  // form
  readonly formOpen = signal(false);
  readonly editing = signal<CompetitorDto | null>(null);
  readonly form = signal<CompetitorForm>({ ...EMPTY_FORM });
  readonly formErrors = signal<Record<string, string[]>>({});
  readonly saving = signal(false);
  readonly busyId = signal<number | null>(null);

  readonly byCompetitorMax = computed(() => Math.max(1, ...(this.insights()?.lostByCompetitor.map((x) => x.count) ?? [1])));
  readonly byCampaignMax = computed(() => Math.max(1, ...(this.insights()?.lostByCampaign.map((x) => x.count) ?? [1])));
  readonly topCompetitor = computed(() => this.insights()?.lostByCompetitor[0] ?? null);
  readonly totalMentions = computed(() => this.insights()?.mentions.reduce((a, m) => a + m.mentionsCount, 0) ?? 0);

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const d = Number(this.route.snapshot.queryParamMap.get('days'));
    if ((DAY_OPTIONS as readonly number[]).includes(d)) this.days.set(d);

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() =>
          forkJoin({
            insights: this.analytics.gateway.competitorInsights(this.days()),
            competitors: this.canManage() ? this.competitorsApi.list().pipe(catchError(() => of([] as CompetitorDto[]))) : of([] as CompetitorDto[]),
          }).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ insights, competitors }) => {
        this.error.set(null);
        this.insights.set(insights);
        this.competitors.set([...competitors].sort((a, b) => b.mentionsCount - a.mentionsCount || a.name.localeCompare(b.name)));
        this.loading.set(false);
      });

    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  setDays(d: number): void {
    if (d === this.days()) return;
    this.days.set(d);
    this.router.navigate([], { relativeTo: this.route, queryParams: { days: d }, queryParamsHandling: 'merge', replaceUrl: true });
    this.reload();
  }

  // ── competitor list ──

  openCreate(): void {
    this.editing.set(null);
    this.form.set({ ...EMPTY_FORM });
    this.formErrors.set({});
    this.formOpen.set(true);
  }

  openEdit(c: CompetitorDto): void {
    this.editing.set(c);
    this.form.set({
      name: c.name,
      website: c.website ?? '',
      strengths: (c.strengths ?? []).join('\n'),
      weaknesses: (c.weaknesses ?? []).join('\n'),
      notes: c.notes ?? '',
    });
    this.formErrors.set({});
    this.formOpen.set(true);
  }

  patch<K extends keyof CompetitorForm>(key: K, value: CompetitorForm[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  onMenu(c: CompetitorDto, id: string): void {
    if (id === 'edit') this.openEdit(c);
    else if (id === 'delete') void this.remove(c);
  }

  save(): void {
    const f = this.form();
    const name = f.name.trim();
    if (!name) {
      this.formErrors.set({ name: [this.feedback.t('marketing.competitors.nameRequired')] });
      return;
    }
    const body: CompetitorRequest = {
      name,
      website: f.website.trim() || null,
      strengths: toList(f.strengths),
      weaknesses: toList(f.weaknesses),
      notes: f.notes.trim() || null,
    };
    const current = this.editing();
    this.saving.set(true);
    (current ? this.competitorsApi.update(current.id, body) : this.competitorsApi.create(body)).subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.feedback.success(current ? 'marketing.competitors.updated' : 'marketing.competitors.created');
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        const fe = fieldErrorsOf(err);
        if (Object.keys(fe).length) this.formErrors.set(fe);
        else this.feedback.error(err);
      },
    });
  }

  private async remove(c: CompetitorDto): Promise<void> {
    if (!(await this.feedback.confirmDelete(c.name))) return;
    this.busyId.set(c.id);
    this.competitorsApi.delete(c.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.feedback.success('marketing.competitors.deleted');
        this.reload();
      },
      error: (err) => {
        this.busyId.set(null);
        this.feedback.error(err);
      },
    });
  }
}
