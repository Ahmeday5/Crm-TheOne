import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { CopyButtonComponent } from '../../../../shared/components/copy-button/copy-button.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { SalesPerson } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CustomersService } from '../../../leads/services/customers.service';
import { DAYS, EVENT_AUTOMATIONS, MarketingAutomationService } from '../../data/automation.gateway';
import { AUTOMATION_KEYS, AUTOMATION_RUN_STATUSES, Automation, AutomationInput, AutomationKey, AutomationRun, AutomationRunStatus, WeeklyReportPreview } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { TeamMembersStore } from '../../state/team-members.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf, reasonOf } from '../../utils/marketing-error.util';

const ICONS: Record<AutomationKey, string> = {
  OverdueAlerts: 'fa-solid fa-clock-rotate-left',
  BudgetAlerts: 'fa-solid fa-wallet',
  CampaignsEndingSoon: 'fa-solid fa-hourglass-end',
  WeeklyReport: 'fa-solid fa-envelope-open-text',
  NotifySalesOnNewLead: 'fa-solid fa-bell',
  AutoAssignLeads: 'fa-solid fa-shuffle',
};

const RUN_TONE: Record<AutomationRunStatus, string> = { Running: 'info', Success: 'success', Failed: 'danger', Skipped: 'muted' };

/** Generic, template-friendly view of a rule's config. */
type Config = Record<string, unknown>;

/**
 * `/marketing/automation` — §26: the six server-side rules — switch them on
 * and off, tune them, run the scheduled ones now, see the run history and
 * preview the weekly report.
 */
@Component({
  selector: 'app-mkt-automation',
  standalone: true,
  imports: [
    FormsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    LoadErrorComponent,
    EmptyStateComponent,
    ModalComponent,
    PaginationComponent,
    CopyButtonComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    MoneyPipe,
    TimeAgoPipe,
    TranslatePipe,
  ],
  templateUrl: './automation.component.html',
  styleUrl: './automation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationComponent implements OnInit {
  private readonly automation = inject(MarketingAutomationService);
  private readonly customers = inject(CustomersService);
  private readonly team = inject(TeamMembersStore);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly icons = ICONS;
  readonly runTone = RUN_TONE;
  readonly days = DAYS;
  readonly keys = AUTOMATION_KEYS;
  readonly runStatuses = AUTOMATION_RUN_STATUSES;
  readonly canManage = computed(() => this.access.can('automation.manage'));
  readonly members = this.team.members;

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly rules = signal<Automation[]>([]);
  readonly busyKey = signal<AutomationKey | null>(null);
  readonly salesTeam = signal<SalesPerson[]>([]);

  // editing (one rule at a time)
  readonly editing = signal<AutomationKey | null>(null);
  readonly draft = signal<AutomationInput | null>(null);
  readonly draftErrors = signal<Record<string, string[]>>({});

  // runs
  readonly runKey = signal<AutomationKey | null>(null);
  readonly runStatus = signal<AutomationRunStatus | null>(null);
  readonly runsPage = signal(1);
  readonly runsLoading = signal(true);
  readonly runs = signal<AutomationRun[]>([]);
  readonly runsCount = signal(0);

  // weekly preview
  readonly previewOpen = signal(false);
  readonly preview = signal<WeeklyReportPreview | null>(null);
  readonly previewLoading = signal(false);

  readonly enabledCount = computed(() => this.rules().filter((r) => r.isEnabled).length);

  private readonly reload$ = new Subject<void>();
  private readonly runs$ = new Subject<void>();

  ngOnInit(): void {
    this.customers.salesTeam().subscribe({ next: (t) => this.salesTeam.set(t ?? []), error: () => undefined });
    this.team.ensure();

    this.reload$
      .pipe(
        debounceTime(100),
        switchMap(() =>
          this.automation.gateway.list().pipe(
            catchError((err) => {
              this.loading.set(false);
              this.error.set(this.feedback.message(err));
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rules) => {
        this.error.set(null);
        this.rules.set(rules);
        this.loading.set(false);
      });

    this.runs$
      .pipe(
        debounceTime(100),
        switchMap(() =>
          this.automation.gateway.runs({ key: this.runKey(), status: this.runStatus(), pageIndex: this.runsPage(), pageSize: 10 }).pipe(
            catchError(() => {
              this.runsLoading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((p) => {
        this.runs.set(p.data);
        this.runsCount.set(p.count);
        this.runsLoading.set(false);
      });

    this.events.on('automations').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.reload$.next();
      this.runs$.next();
    });
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
    this.reloadRuns();
  }

  reloadRuns(): void {
    this.runsLoading.set(true);
    this.runs$.next();
  }

  isEvent(key: AutomationKey): boolean {
    return EVENT_AUTOMATIONS.includes(key);
  }

  cfg(r: Automation): Config {
    return r.config as unknown as Config;
  }

  /** Short, human description of the current settings (card subtitle). */
  configSummary(r: Automation): string {
    const c = this.cfg(r);
    const t = (k: string, p?: Record<string, string | number>) => this.feedback.t(`marketing.automation.summary.${k}`, p);
    switch (r.key) {
      case 'OverdueAlerts':
        return [c['includeTasks'] && t('tasks'), c['includePosts'] && t('posts')].filter(Boolean).join(' + ') || t('nothing');
      case 'BudgetAlerts':
        return t('budget', { n: Number(c['warningPercent']) });
      case 'CampaignsEndingSoon':
        return t('ending', { n: Number(c['daysBefore']) });
      case 'WeeklyReport':
        return t('weekly', { n: (c['recipientIds'] as string[]).length });
      case 'NotifySalesOnNewLead':
        return t(c['target'] === 'AssignedOnly' ? 'assignedOnly' : 'allSales');
      default:
        return t('assign', { n: (c['salesPersonIds'] as string[]).length });
    }
  }

  // ── enable / disable ──

  toggle(r: Automation, on: boolean): void {
    if (on && r.key === 'AutoAssignLeads' && !(this.cfg(r)['salesPersonIds'] as string[]).length) {
      this.feedback.error({ message: this.feedback.t('marketing.automation.reasons.no_sales_selected') });
      this.edit(r);
      this.rules.update((list) => [...list]);
      return;
    }
    this.save(r.key, { isEnabled: on, schedule: r.schedule, config: r.config }, on ? 'marketing.automation.enabled' : 'marketing.automation.disabled');
  }

  // ── edit ──

  edit(r: Automation): void {
    this.editing.set(r.key);
    this.draft.set({ isEnabled: r.isEnabled, schedule: { ...r.schedule }, config: JSON.parse(JSON.stringify(r.config)) });
    this.draftErrors.set({});
  }

  cancelEdit(): void {
    this.editing.set(null);
    this.draft.set(null);
  }

  dcfg(): Config {
    return (this.draft()?.config ?? {}) as unknown as Config;
  }

  setCfg(key: string, value: unknown): void {
    this.draft.update((d) => (d ? { ...d, config: { ...(d.config as object), [key]: value } as AutomationInput['config'] } : d));
    this.draftErrors.set({});
  }

  setTime(time: string): void {
    this.draft.update((d) => (d ? { ...d, schedule: { ...d.schedule, time: time || null } } : d));
  }

  toggleId(key: 'recipientIds' | 'salesPersonIds', id: string, on: boolean): void {
    const list = (this.dcfg()[key] as string[]) ?? [];
    this.setCfg(key, on ? [...new Set([...list, id])] : list.filter((x) => x !== id));
  }

  hasId(key: 'recipientIds' | 'salesPersonIds', id: string): boolean {
    return ((this.dcfg()[key] as string[]) ?? []).includes(id);
  }

  saveDraft(): void {
    const key = this.editing();
    const d = this.draft();
    if (!key || !d) return;
    this.save(key, d, 'marketing.automation.saved', true);
  }

  // ── run ──

  async runNow(r: Automation): Promise<void> {
    if (!(await this.feedback.confirm('marketing.automation.runTitle', 'marketing.automation.runMessage', { name: this.feedback.t(`marketing.enums.AutomationKey.${r.key}`) }, 'info'))) return;
    this.busyKey.set(r.key);
    this.automation.gateway.run(r.key).subscribe({
      next: (run) => {
        this.busyKey.set(null);
        this.feedback.success('marketing.automation.ran', { summary: run.summary ?? '' });
        this.reload();
      },
      error: (err) => {
        this.busyKey.set(null);
        this.feedback.error(err);
      },
    });
  }

  // ── runs ──

  setRunKey(k: AutomationKey | null): void {
    this.runKey.set(k);
    this.runsPage.set(1);
    this.reloadRuns();
  }

  setRunStatus(s: AutomationRunStatus | null): void {
    this.runStatus.set(s);
    this.runsPage.set(1);
    this.reloadRuns();
  }

  onRunsPage(p: number): void {
    this.runsPage.set(p);
    this.reloadRuns();
  }

  duration(r: AutomationRun): string {
    if (!r.finishedAt) return '—';
    const sec = Math.max(0, Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000));
    return sec < 60 ? `${sec}s` : `${Math.round(sec / 60)}m`;
  }

  // ── weekly preview ──

  openPreview(): void {
    this.previewOpen.set(true);
    this.previewLoading.set(true);
    this.automation.gateway.weeklyPreview().subscribe({
      next: (p) => {
        this.preview.set(p);
        this.previewLoading.set(false);
      },
      error: (err) => {
        this.previewLoading.set(false);
        this.previewOpen.set(false);
        this.feedback.error(err);
      },
    });
  }

  onCopied(): void {
    this.feedback.success('marketing.automation.copied');
  }

  // ── internals ──

  private save(key: AutomationKey, input: AutomationInput, successKey: string, closeEditor = false): void {
    this.busyKey.set(key);
    this.automation.gateway.update(key, input).subscribe({
      next: (updated) => {
        this.busyKey.set(null);
        this.rules.update((list) => list.map((r) => (r.key === key ? updated : r)));
        if (closeEditor) this.cancelEdit();
        this.feedback.success(successKey);
      },
      error: (err) => {
        this.busyKey.set(null);
        this.rules.update((list) => [...list]); // re-sync switches
        const fe = fieldErrorsOf(err);
        const reason = reasonOf(err);
        if (Object.keys(fe).length && this.editing() === key) this.draftErrors.set(fe);
        else if (reason === 'no_sales_selected') {
          this.feedback.error({ message: this.feedback.t('marketing.automation.reasons.no_sales_selected') });
          const r = this.rules().find((x) => x.key === key);
          if (r && this.editing() !== key) this.edit(r);
        } else this.feedback.error(err);
      },
    });
  }
}
