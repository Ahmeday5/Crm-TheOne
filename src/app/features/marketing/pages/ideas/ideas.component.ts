import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { EMPTY, Observable, Subject, catchError, debounceTime, forkJoin, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktAttachmentsComponent } from '../../components/attachments/attachments.component';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MktUserPickerComponent } from '../../components/user-picker/user-picker.component';
import { MarketingIdeasService } from '../../data/ideas.gateway';
import {
  Attachment,
  IDEA_CATEGORIES,
  IDEA_STATUSES,
  Idea,
  IdeaCategory,
  IdeaReviewInput,
  IdeaStatus,
  IdeasSummary,
  MarketingTaskType,
  PRIORITIES,
  Priority,
  TASK_TYPES,
} from '../../models';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';

type Tab = IdeaStatus | 'all';

const CATEGORY_ICONS: Record<IdeaCategory, string> = {
  Campaign: 'fa-solid fa-bullhorn',
  Content: 'fa-solid fa-pen-nib',
  Event: 'fa-solid fa-calendar-day',
  Partnership: 'fa-solid fa-handshake',
  Branding: 'fa-solid fa-palette',
  Offer: 'fa-solid fa-tags',
  Other: 'fa-solid fa-lightbulb',
};

/** `/marketing/ideas` — §25: suggest, vote, review, convert to a task. Open to every role. */
@Component({
  selector: 'app-mkt-ideas',
  standalone: true,
  imports: [
    FormsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    PaginationComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalComponent,
    UserAvatarComponent,
    ClampTextDirective,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktAttachmentsComponent,
    MktUserPickerComponent,
  ],
  templateUrl: './ideas.component.html',
  styleUrl: './ideas.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdeasBankComponent implements OnInit {
  private readonly ideas = inject(MarketingIdeasService);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly categories = IDEA_CATEGORIES;
  readonly statusTabs: Tab[] = ['all', ...IDEA_STATUSES];
  readonly taskTypes = TASK_TYPES;
  readonly priorities = PRIORITIES;
  readonly categoryIcons = CATEGORY_ICONS;

  readonly tab = signal<Tab>('all');
  readonly search = signal('');
  readonly category = signal<IdeaCategory | ''>('');
  readonly mine = signal(false);
  readonly sort = signal<'Votes' | 'Newest'>('Votes');
  readonly pageIndex = signal(1);
  readonly pageSize = signal(12);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly summary = signal<IdeasSummary | null>(null);
  readonly rows = signal<Idea[]>([]);
  readonly count = signal(0);
  readonly votingId = signal<number | null>(null);
  readonly saving = signal(false);
  readonly fieldErrors = signal<Record<string, string[]>>({});

  // idea form
  readonly formOpen = signal(false);
  readonly editing = signal<Idea | null>(null);
  readonly fTitle = signal('');
  readonly fDescription = signal('');
  readonly fCategory = signal<IdeaCategory>('Campaign');
  readonly fAttachments = signal<Attachment[]>([]);

  // review
  readonly reviewing = signal<Idea | null>(null);
  readonly rDecision = signal<IdeaReviewInput['decision']>('Approved');
  readonly rNote = signal('');

  // convert
  readonly converting = signal<Idea | null>(null);
  readonly cTitle = signal('');
  readonly cType = signal<MarketingTaskType>('CampaignManagement');
  readonly cPriority = signal<Priority>('Medium');
  readonly cAssignee = signal<string | null>(null);
  readonly cDue = signal('');

  readonly tabCount = computed<Record<Tab, number>>(() => {
    const s = this.summary();
    return {
      all: s?.total ?? 0,
      New: s?.new ?? 0,
      UnderReview: s?.underReview ?? 0,
      Approved: s?.approved ?? 0,
      Rejected: s?.rejected ?? 0,
      Converted: s?.converted ?? 0,
    };
  });
  readonly pending = computed(() => (this.summary()?.new ?? 0) + (this.summary()?.underReview ?? 0));
  readonly hasFilters = computed(() => !!(this.search() || this.category() || this.mine()));
  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() =>
          forkJoin({
            summary: this.ideas.gateway.summary(),
            page: this.ideas.gateway.list({
              status: this.tab() === 'all' ? null : (this.tab() as IdeaStatus),
              category: this.category() || null,
              search: this.search().trim() || null,
              mine: this.mine() || null,
              sort: this.sort(),
              pageIndex: this.pageIndex(),
              pageSize: this.pageSize(),
            }),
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
      .subscribe(({ summary, page }) => {
        this.error.set(null);
        this.summary.set(summary);
        this.rows.set(page.data);
        this.count.set(page.count);
        this.loading.set(false);
      });
    this.events.on('ideas').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  refilter(): void {
    this.pageIndex.set(1);
    this.reload();
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    this.refilter();
  }

  setSort(s: 'Votes' | 'Newest'): void {
    this.sort.set(s);
    this.refilter();
  }

  clearFilters(): void {
    this.search.set('');
    this.category.set('');
    this.mine.set(false);
    this.refilter();
  }

  onPage(i: number): void {
    this.pageIndex.set(i);
    this.reload();
  }

  fieldError(key: string): string | null {
    return this.fieldErrors()[key]?.[0] ?? null;
  }

  isClosed(i: Idea): boolean {
    return i.status === 'Rejected' || i.status === 'Converted';
  }

  // ── vote (optimistic) ──

  toggleVote(idea: Idea): void {
    if (this.votingId() || this.isClosed(idea)) return;
    const next = !idea.hasVoted;
    this.patch(idea.id, { hasVoted: next, votesCount: idea.votesCount + (next ? 1 : -1) });
    this.votingId.set(idea.id);
    (next ? this.ideas.gateway.vote(idea.id) : this.ideas.gateway.unvote(idea.id)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.votingId.set(null);
        this.patch(idea.id, r);
      },
      error: (err) => {
        this.votingId.set(null);
        this.patch(idea.id, { hasVoted: idea.hasVoted, votesCount: idea.votesCount });
        this.feedback.error(err);
      },
    });
  }

  // ── create / edit ──

  openForm(idea: Idea | null): void {
    this.editing.set(idea);
    this.fTitle.set(idea?.title ?? '');
    this.fDescription.set(idea?.description ?? '');
    this.fCategory.set(idea?.category ?? 'Campaign');
    this.fAttachments.set(idea?.attachments ?? []);
    this.fieldErrors.set({});
    this.formOpen.set(true);
  }

  saveIdea(): void {
    if (!this.fTitle().trim()) {
      this.fieldErrors.set({ title: [this.feedback.t('marketing.common.required')] });
      return;
    }
    const input = {
      title: this.fTitle().trim(),
      description: this.fDescription().trim() || null,
      category: this.fCategory(),
      attachmentIds: this.fAttachments().map((a) => a.id),
    };
    const e = this.editing();
    this.run(e ? this.ideas.gateway.update(e.id, input) : this.ideas.gateway.create(input), e ? 'marketing.common.saved' : 'marketing.ideas.created', () =>
      this.formOpen.set(false),
    );
  }

  async remove(idea: Idea): Promise<void> {
    if (!(await this.feedback.confirmDelete(idea.title))) return;
    this.run(this.ideas.gateway.remove(idea.id), 'marketing.common.deleted');
  }

  // ── review ──

  openReview(idea: Idea, decision: IdeaReviewInput['decision']): void {
    this.reviewing.set(idea);
    this.rDecision.set(decision);
    this.rNote.set('');
    this.fieldErrors.set({});
  }

  submitReview(): void {
    const idea = this.reviewing();
    if (!idea) return;
    if (this.rDecision() === 'Rejected' && !this.rNote().trim()) {
      this.fieldErrors.set({ note: [this.feedback.t('marketing.ideas.rejectNeedsNote')] });
      return;
    }
    this.run(this.ideas.gateway.review(idea.id, { decision: this.rDecision(), note: this.rNote().trim() || null }), 'marketing.ideas.reviewed', () =>
      this.reviewing.set(null),
    );
  }

  // ── convert to task ──

  openConvert(idea: Idea): void {
    this.converting.set(idea);
    this.cTitle.set(idea.title);
    this.cType.set(idea.category === 'Content' ? 'ContentWriting' : idea.category === 'Branding' ? 'GraphicDesign' : 'CampaignManagement');
    this.cPriority.set('Medium');
    this.cAssignee.set(null);
    this.cDue.set('');
    this.fieldErrors.set({});
  }

  submitConvert(): void {
    const idea = this.converting();
    if (!idea) return;
    if (!this.cTitle().trim()) {
      this.fieldErrors.set({ title: [this.feedback.t('marketing.common.required')] });
      return;
    }
    const call = this.ideas.gateway.convert(idea.id, {
      target: 'Task',
      task: {
        title: this.cTitle().trim(),
        description: idea.description,
        type: this.cType(),
        priority: this.cPriority(),
        assigneeId: this.cAssignee(),
        dueDate: this.cDue() || null,
        projectId: null,
        campaignId: null,
        contentId: null,
        attachmentIds: idea.attachments.map((a) => a.id),
      },
    });
    this.run(call, 'marketing.ideas.converted', () => this.converting.set(null));
  }

  openConverted(idea: Idea): void {
    if (idea.convertedTo?.type === 'Task') void this.router.navigate(['/marketing/tasks'], { queryParams: { view: 'list' } });
    else if (idea.convertedTo?.type === 'Campaign') void this.router.navigate(['/marketing/campaigns', idea.convertedTo.id]);
  }

  // ── internals ──

  private patch(id: number, changes: Partial<Idea>): void {
    this.rows.update((rows) => rows.map((r) => (r.id === id ? { ...r, ...changes } : r)));
  }

  private run(call: Observable<unknown>, successKey: string, after?: () => void): void {
    this.saving.set(true);
    this.fieldErrors.set({});
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        after?.();
        this.feedback.success(successKey);
        this.reload$.next();
      },
      error: (err) => {
        this.saving.set(false);
        this.fieldErrors.set(fieldErrorsOf(err));
        this.feedback.error(err);
      },
    });
  }
}
