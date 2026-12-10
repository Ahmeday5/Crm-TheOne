import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Observable, Subject, catchError, debounceTime, forkJoin, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktAttachmentsComponent } from '../../components/attachments/attachments.component';
import { MktContentEditorDialogComponent } from '../../components/content-editor-dialog/content-editor-dialog.component';
import { MktKpiComponent } from '../../components/kpi-tile/kpi-tile.component';
import { MktPlatformIconComponent } from '../../components/platform-icon/platform-icon.component';
import { MktPublishDialogComponent } from '../../components/publish-dialog/publish-dialog.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MktUserPickerComponent } from '../../components/user-picker/user-picker.component';
import { CONTENT_TRANSITIONS, MANUAL_CONTENT_TARGETS, MarketingContentService } from '../../data/content.gateway';
import { MarketingPublishingService } from '../../data/publishing.gateway';
import {
  CONTENT_STATUSES,
  CONTENT_TYPES,
  ContentCategory,
  ContentPost,
  ContentQuery,
  ContentStatus,
  ContentSummary,
  ContentType,
  Publication,
  SOCIAL_PLATFORMS,
  SocialPlatform,
} from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';

type View = 'board' | 'list';

const STATUS_ICONS: Record<ContentStatus, string> = {
  Idea: 'fa-regular fa-lightbulb',
  Draft: 'fa-regular fa-file-lines',
  InProgress: 'fa-solid fa-pen-nib',
  InReview: 'fa-regular fa-eye',
  Approved: 'fa-solid fa-circle-check',
  Scheduled: 'fa-regular fa-clock',
  Published: 'fa-solid fa-paper-plane',
};

/** Posts that can be published through the API (connected accounts only). */
const PUBLISHABLE_PLATFORMS: readonly SocialPlatform[] = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'X', 'YouTube', 'Snapchat'];

const CATEGORY_COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#475569'];

/**
 * `/marketing/content` — §12: content pipeline (Idea → … → Published) as a
 * board or a paged list; detail panel with review, publishing and history;
 * categories management.
 */
@Component({
  selector: 'app-mkt-content',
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
    SlidePanelComponent,
    UserAvatarComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    CairoDatePipe,
    TimeAgoPipe,
    TranslatePipe,
    MktKpiComponent,
    MktStatusChipComponent,
    MktPlatformIconComponent,
    MktUserPickerComponent,
    MktAttachmentsComponent,
    MktContentEditorDialogComponent,
    MktPublishDialogComponent,
  ],
  templateUrl: './content.component.html',
  styleUrl: './content.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContentComponent implements OnInit {
  private readonly content = inject(MarketingContentService);
  private readonly publishing = inject(MarketingPublishingService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly statuses = CONTENT_STATUSES;
  readonly types = CONTENT_TYPES;
  readonly platforms = SOCIAL_PLATFORMS;
  readonly statusIcons = STATUS_ICONS;
  readonly categoryColors = CATEGORY_COLORS;

  readonly canManage = computed(() => this.access.can('content.manage'));
  readonly canApprove = computed(() => this.access.can('content.approve'));
  readonly canPublish = computed(() => this.access.can('content.publish'));

  // filters
  readonly view = signal<View>('board');
  readonly search = signal('');
  readonly status = signal<ContentStatus | ''>('');
  readonly platform = signal<SocialPlatform | ''>('');
  readonly categoryId = signal<number | null>(null);
  readonly contentType = signal<ContentType | ''>('');
  readonly ownerId = signal<string | null>(null);
  readonly overdue = signal(false);
  readonly pageIndex = signal(1);
  readonly pageSize = signal(20);

  // data
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly summary = signal<ContentSummary | null>(null);
  readonly rows = signal<ContentPost[]>([]);
  readonly count = signal(0);
  readonly categories = signal<ContentCategory[]>([]);
  readonly busyId = signal<number | null>(null);

  // board drag & drop
  readonly dragId = signal<number | null>(null);
  readonly dropTarget = signal<ContentStatus | null>(null);

  // detail
  readonly detail = signal<ContentPost | null>(null);
  readonly detailOpen = signal(false);
  readonly detailLoading = signal(false);

  // dialogs
  readonly editorOpen = signal(false);
  readonly editing = signal<ContentPost | null>(null);
  readonly publishOpen = signal(false);
  readonly noteAction = signal<'approve' | 'changes' | null>(null);
  readonly note = signal('');
  readonly noteError = signal<string | null>(null);
  readonly saving = signal(false);

  // categories
  readonly categoriesOpen = signal(false);
  readonly catEditId = signal<number | null>(null);
  readonly catName = signal('');
  readonly catColor = signal(CATEGORY_COLORS[0]);
  readonly catErrors = signal<Record<string, string[]>>({});

  readonly hasFilters = computed(
    () => !!(this.search() || this.status() || this.platform() || this.categoryId() || this.contentType() || this.ownerId() || this.overdue()),
  );

  readonly columns = computed(() =>
    this.statuses.map((st) => {
      const items = this.rows().filter((p) => p.status === st);
      return { status: st, items, count: items.length };
    }),
  );

  /** Manual targets reachable from a post's current status (for the tile's select). */
  readonly targetsOf = (p: ContentPost): ContentStatus[] =>
    [p.status, ...CONTENT_TRANSITIONS[p.status].filter((t) => MANUAL_CONTENT_TARGETS.includes(t) && !(t === 'Approved' && p.status === 'InReview'))];

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('view') === 'list') this.view.set('list');
    const st = qp.get('status') as ContentStatus | null;
    if (st && CONTENT_STATUSES.includes(st)) {
      this.status.set(st);
      this.view.set('list');
    }
    if (qp.get('overdue') === 'true') this.overdue.set(true);

    this.reload$
      .pipe(
        debounceTime(150),
        switchMap(() =>
          forkJoin({ summary: this.content.gateway.summary(), page: this.content.gateway.list(this.query()) }).pipe(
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

    this.events
      .on('content', 'publications')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.reload$.next();
        const d = this.detail();
        if (d && this.detailOpen()) this.loadDetail(d.id, true);
      });

    this.loadCategories();
    this.reload();

    const id = Number(qp.get('id'));
    if (id) this.openDetail(id);
    if (qp.get('new') === '1' && this.canManage()) this.openEditor(null);
  }

  // ── list ──

  reload(): void {
    this.loading.set(true);
    this.reload$.next();
  }

  refilter(): void {
    this.pageIndex.set(1);
    this.reload();
  }

  setView(v: View): void {
    if (this.view() === v) return;
    this.view.set(v);
    this.syncUrl({ view: v === 'list' ? 'list' : null });
    this.refilter();
  }

  clearFilters(): void {
    this.search.set('');
    this.status.set('');
    this.platform.set('');
    this.categoryId.set(null);
    this.contentType.set('');
    this.ownerId.set(null);
    this.overdue.set(false);
    this.syncUrl({ status: null, overdue: null });
    this.refilter();
  }

  pickKpi(kind: 'review' | 'overdue' | 'published'): void {
    this.view.set('list');
    this.status.set(kind === 'review' ? 'InReview' : kind === 'published' ? 'Published' : '');
    this.overdue.set(kind === 'overdue');
    this.syncUrl({ view: 'list', status: this.status() || null, overdue: this.overdue() ? 'true' : null });
    this.refilter();
  }

  onPage(i: number): void {
    this.pageIndex.set(i);
    this.reload();
  }

  onPageSize(n: number): void {
    this.pageSize.set(n);
    this.refilter();
  }

  // ── board ──

  changeStatus(post: ContentPost, status: ContentStatus): void {
    if (post.status === status || !this.canManage()) return;
    if (!this.targetsOf(post).includes(status)) {
      this.feedback.error({ message: this.feedback.t('marketing.content.invalidMove') });
      return;
    }
    const previous = post.status;
    this.patchRow({ ...post, status });
    this.busyId.set(post.id);
    this.content.gateway
      .setStatus(post.id, status)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.busyId.set(null);
          this.patchRow(p);
          this.reload$.next();
        },
        error: (err) => {
          this.busyId.set(null);
          this.patchRow({ ...post, status: previous });
          this.feedback.error(err);
        },
      });
  }

  onDragStart(event: DragEvent, post: ContentPost): void {
    if (!this.canManage() || post.status === 'Published') {
      event.preventDefault();
      return;
    }
    this.dragId.set(post.id);
    event.dataTransfer?.setData('text/plain', String(post.id));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(event: DragEvent, status: ContentStatus): void {
    const post = this.rows().find((p) => p.id === this.dragId());
    if (!post || !this.targetsOf(post).includes(status)) return;
    event.preventDefault();
    this.dropTarget.set(status);
  }

  onDrop(event: DragEvent, status: ContentStatus): void {
    event.preventDefault();
    const post = this.rows().find((p) => p.id === this.dragId());
    this.onDragEnd();
    if (post) this.changeStatus(post, status);
  }

  onDragEnd(): void {
    this.dragId.set(null);
    this.dropTarget.set(null);
  }

  // ── detail ──

  openDetail(id: number): void {
    this.detail.set(this.rows().find((p) => p.id === id) ?? null);
    this.detailOpen.set(true);
    this.syncUrl({ id: String(id) });
    this.loadDetail(id, false);
  }

  closeDetail(): void {
    this.detailOpen.set(false);
    this.syncUrl({ id: null });
  }

  thumbOf(p: ContentPost): string | null {
    const m = p.media[0];
    if (!m) return null;
    return m.thumbnailUrl ?? (m.kind === 'Image' ? m.url : null);
  }

  canPublishPost(p: ContentPost): boolean {
    return this.canPublish() && (p.status === 'Approved' || p.status === 'Scheduled') && p.platforms.some((x) => PUBLISHABLE_PLATFORMS.includes(x));
  }

  submitForReview(p: ContentPost): void {
    this.run(this.content.gateway.setStatus(p.id, 'InReview'), 'marketing.content.sentToReview');
  }

  backToWork(p: ContentPost): void {
    this.run(this.content.gateway.setStatus(p.id, 'InProgress'), 'marketing.common.saved');
  }

  openNote(action: 'approve' | 'changes'): void {
    this.note.set('');
    this.noteError.set(null);
    this.noteAction.set(action);
  }

  confirmNote(): void {
    const p = this.detail();
    const action = this.noteAction();
    if (!p || !action) return;
    const note = this.note().trim();
    if (action === 'changes' && note.length < 3) {
      this.noteError.set(this.feedback.t('marketing.common.required'));
      return;
    }
    const call = action === 'approve' ? this.content.gateway.approve(p.id, note || null) : this.content.gateway.requestChanges(p.id, note);
    this.run(call, action === 'approve' ? 'marketing.content.approved' : 'marketing.content.changesRequested', () => this.noteAction.set(null));
  }

  async markPublished(p: ContentPost): Promise<void> {
    if (!(await this.feedback.confirm('marketing.content.markPublishedTitle', 'marketing.content.markPublishedMessage', { name: p.title }, 'info'))) return;
    this.run(this.content.gateway.markPublished(p.id), 'marketing.content.markedPublished');
  }

  duplicate(p: ContentPost): void {
    this.saving.set(true);
    this.content.gateway
      .duplicate(p.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (copy) => {
          this.saving.set(false);
          this.feedback.success('marketing.content.duplicated');
          this.reload$.next();
          this.openDetail(copy.id);
        },
        error: (err) => {
          this.saving.set(false);
          this.feedback.error(err);
        },
      });
  }

  async remove(p: ContentPost): Promise<void> {
    if (!(await this.feedback.confirmDelete(p.title))) return;
    this.content.gateway
      .remove(p.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          this.closeDetail();
          this.detail.set(null);
          this.rows.update((rows) => rows.filter((r) => r.id !== p.id));
          this.reload$.next();
        },
        error: (err) => this.feedback.error(err),
      });
  }

  retry(pub: Publication): void {
    this.publicationAction(this.publishing.gateway.retry(pub.id), 'marketing.publishing.retried');
  }

  async cancelPublication(pub: Publication): Promise<void> {
    if (!(await this.feedback.confirm('marketing.publishing.cancelTitle', 'marketing.publishing.cancelMessage', { name: pub.accountName }, 'warning'))) return;
    this.publicationAction(this.publishing.gateway.cancel(pub.id), 'marketing.publishing.cancelled');
  }

  // ── editor / publish ──

  openEditor(post: ContentPost | null): void {
    this.editing.set(post);
    this.editorOpen.set(true);
  }

  closeEditor(): void {
    this.editorOpen.set(false);
    if (this.route.snapshot.queryParamMap.get('new')) this.syncUrl({ new: null });
  }

  onSaved(post: ContentPost): void {
    const wasNew = !this.editing();
    this.closeEditor();
    this.reload$.next();
    if (wasNew) this.openDetail(post.id);
    else if (this.detail()?.id === post.id) this.detail.set(post);
  }

  onPublished(): void {
    this.publishOpen.set(false);
    const d = this.detail();
    if (d) this.loadDetail(d.id, true);
    this.reload$.next();
  }

  // ── categories ──

  openCategories(): void {
    this.resetCategoryForm();
    this.categoriesOpen.set(true);
  }

  editCategory(c: ContentCategory): void {
    this.catEditId.set(c.id);
    this.catName.set(c.name);
    this.catColor.set(c.color);
    this.catErrors.set({});
  }

  resetCategoryForm(): void {
    this.catEditId.set(null);
    this.catName.set('');
    this.catColor.set(CATEGORY_COLORS[this.categories().length % CATEGORY_COLORS.length]);
    this.catErrors.set({});
  }

  catError(key: string): string | null {
    return this.catErrors()[key]?.[0] ?? null;
  }

  saveCategory(): void {
    const name = this.catName().trim();
    if (!name) {
      this.catErrors.set({ name: [this.feedback.t('marketing.common.required')] });
      return;
    }
    const id = this.catEditId();
    const input = { name, color: this.catColor() };
    this.saving.set(true);
    (id ? this.content.gateway.updateCategory(id, input) : this.content.gateway.createCategory(input))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.feedback.success('marketing.common.saved');
          this.loadCategories();
          this.resetCategoryForm();
          if (id) this.reload$.next();
        },
        error: (err) => {
          this.saving.set(false);
          this.catErrors.set(fieldErrorsOf(err));
          this.feedback.error(err);
        },
      });
  }

  async deleteCategory(c: ContentCategory): Promise<void> {
    if (!(await this.feedback.confirmDelete(c.name))) return;
    this.content.gateway
      .deleteCategory(c.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.feedback.success('marketing.common.deleted');
          if (this.categoryId() === c.id) {
            this.categoryId.set(null);
            this.refilter();
          }
          this.loadCategories();
        },
        error: (err) => this.feedback.error(err),
      });
  }

  // ── internals ──

  private query(): ContentQuery {
    const board = this.view() === 'board';
    return {
      status: board ? null : this.status() || null,
      platform: this.platform() || null,
      categoryId: this.categoryId(),
      contentType: this.contentType() || null,
      ownerId: this.ownerId(),
      search: this.search().trim() || null,
      overdue: this.overdue() || null,
      sort: board ? 'UpdatedDesc' : 'Newest',
      pageIndex: board ? 1 : this.pageIndex(),
      pageSize: board ? 300 : this.pageSize(),
    };
  }

  private loadDetail(id: number, quiet: boolean): void {
    if (!quiet) this.detailLoading.set(true);
    this.content.gateway
      .get(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.detail.set(p);
          this.detailLoading.set(false);
        },
        error: (err) => {
          this.detailLoading.set(false);
          if (!quiet) {
            this.feedback.error(err);
            this.closeDetail();
          }
        },
      });
  }

  private loadCategories(): void {
    this.content.gateway
      .categories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (c) => this.categories.set(c), error: () => this.categories.set([]) });
  }

  private run(call: Observable<ContentPost>, successKey: string, after?: () => void): void {
    this.saving.set(true);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (p) => {
        this.saving.set(false);
        this.detail.set(p);
        this.patchRow(p);
        this.feedback.success(successKey);
        after?.();
        this.reload$.next();
      },
      error: (err) => {
        this.saving.set(false);
        if (this.noteAction()) this.noteError.set(fieldErrorsOf(err)['note']?.[0] ?? null);
        this.feedback.error(err);
      },
    });
  }

  private publicationAction(call: Observable<Publication>, successKey: string): void {
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.feedback.success(successKey);
        const d = this.detail();
        if (d) this.loadDetail(d.id, true);
      },
      error: (err) => this.feedback.error(err),
    });
  }

  private patchRow(post: ContentPost): void {
    this.rows.update((rows) => rows.map((r) => (r.id === post.id ? { ...r, ...post } : r)));
  }

  private syncUrl(params: Record<string, string | null>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: params, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
