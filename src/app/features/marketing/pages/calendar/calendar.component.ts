import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { LanguageService } from '../../../../core/services/language.service';
import {
  addDays,
  addMonths,
  cairoDayOf,
  cairoMinutesOf,
  cairoTimeToIso,
  cairoToday,
  eachDay,
  firstDayOfMonth,
  formatLongDay,
  formatMonthLabel,
  formatShortDay,
  formatWeekday,
  lastDayOfMonth,
  localeFor,
  monthOf,
  weekdayOf,
} from '../../../../core/utils/cairo-time.util';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktContentEditorDialogComponent } from '../../components/content-editor-dialog/content-editor-dialog.component';
import { MktPlatformIconComponent } from '../../components/platform-icon/platform-icon.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MarketingContentService } from '../../data/content.gateway';
import { CONTENT_STATUSES, CalendarItem, ContentPost, ContentStatus, SOCIAL_PLATFORMS, SocialPlatform } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingEventsService } from '../../state/marketing-events.service';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { cairoInputToIso, isoToCairoInput } from '../../utils/marketing-ui.util';

type View = 'month' | 'week';

interface DayCell {
  day: string;
  inMonth: boolean;
  isToday: boolean;
  isPast: boolean;
  items: CalendarItem[];
}

/** Egypt's week starts on Saturday. */
const WEEK_START = 6;
/** Items shown in a month cell before "+N". */
const CELL_LIMIT = 3;
/** Default time for a post created from an empty day (10:00 Cairo). */
const DEFAULT_MINUTES = 10 * 60;

/**
 * `/marketing/calendar` — §12.4: month grid / week list of scheduled and
 * published posts; drag a post to another day to reschedule (time kept),
 * click a day to plan a post on it.
 */
@Component({
  selector: 'app-mkt-calendar',
  standalone: true,
  imports: [
    FormsModule,
    PageHeaderComponent,
    MockRibbonComponent,
    RefreshButtonComponent,
    LoadErrorComponent,
    ModalComponent,
    ClampTextDirective,
    CairoDatePipe,
    TranslatePipe,
    MktPlatformIconComponent,
    MktStatusChipComponent,
    MktContentEditorDialogComponent,
  ],
  templateUrl: './calendar.component.html',
  styleUrl: './calendar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContentCalendarComponent implements OnInit {
  private readonly content = inject(MarketingContentService);
  private readonly access = inject(MarketingAccessStore);
  private readonly events = inject(MarketingEventsService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly platforms = SOCIAL_PLATFORMS;
  readonly statuses = CONTENT_STATUSES;
  readonly cellLimit = CELL_LIMIT;

  readonly canSchedule = computed(() => this.access.can('calendar.manage') || this.access.can('content.manage'));
  readonly canCreate = computed(() => this.access.can('content.manage'));

  readonly today = signal(cairoToday());
  readonly view = signal<View>('month');
  /** Any day inside the visible month / week. */
  readonly anchor = signal(cairoToday());
  readonly platform = signal<SocialPlatform | ''>('');
  readonly status = signal<ContentStatus | ''>('');

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<CalendarItem[]>([]);
  readonly busyId = signal<number | null>(null);

  readonly dragId = signal<number | null>(null);
  readonly dropDay = signal<string | null>(null);

  // dialogs
  readonly dayOpen = signal<string | null>(null);
  readonly selected = signal<CalendarItem | null>(null);
  readonly rescheduleAt = signal('');
  readonly editorOpen = signal(false);
  readonly editorAt = signal<string | null>(null);

  private readonly locale = computed(() => localeFor(this.language.lang()));

  /** Visible range: whole weeks covering the month, or one week. */
  readonly range = computed(() => {
    const a = this.anchor();
    if (this.view() === 'week') {
      const from = this.weekStart(a);
      return { from, to: addDays(from, 6) };
    }
    const month = monthOf(a);
    const from = this.weekStart(firstDayOfMonth(month));
    const last = lastDayOfMonth(month);
    const to = addDays(this.weekStart(last), 6);
    return { from, to };
  });

  readonly title = computed(() => {
    const { from, to } = this.range();
    return this.view() === 'month'
      ? formatMonthLabel(monthOf(this.anchor()), this.locale())
      : `${formatShortDay(from, this.locale())} – ${formatShortDay(to, this.locale())}`;
  });

  readonly weekdays = computed(() => eachDay(this.range().from, addDays(this.range().from, 6)).map((d) => formatWeekday(d, this.locale(), 'short')));

  readonly cells = computed<DayCell[]>(() => {
    const { from, to } = this.range();
    const month = monthOf(this.anchor());
    const today = this.today();
    const byDay = new Map<string, CalendarItem[]>();
    for (const item of this.items()) {
      const at = item.publishedAt ?? item.scheduledAt;
      if (!at) continue;
      const day = cairoDayOf(at);
      byDay.set(day, [...(byDay.get(day) ?? []), item]);
    }
    return eachDay(from, to).map((day) => ({
      day,
      inMonth: this.view() === 'week' || monthOf(day) === month,
      isToday: day === today,
      isPast: day < today,
      items: byDay.get(day) ?? [],
    }));
  });

  readonly dayItems = computed(() => this.cells().find((c) => c.day === this.dayOpen())?.items ?? []);
  readonly hasFilters = computed(() => !!(this.platform() || this.status()));

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('view') === 'week') this.view.set('week');
    const month = qp.get('month');
    if (month && /^\d{4}-\d{2}$/.test(month)) this.anchor.set(firstDayOfMonth(month));

    this.reload$
      .pipe(
        debounceTime(120),
        switchMap(() =>
          this.content.gateway
            .calendar({ ...this.range(), platform: this.platform() || null, status: this.status() || null })
            .pipe(
              catchError((err) => {
                this.loading.set(false);
                this.error.set(this.feedback.message(err));
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => {
        this.error.set(null);
        this.items.set(items);
        this.loading.set(false);
      });

    this.events.on('content', 'publications').pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload$.next());
    this.reload();
  }

  reload(): void {
    this.today.set(cairoToday());
    this.loading.set(true);
    this.reload$.next();
  }

  setView(v: View): void {
    if (this.view() === v) return;
    this.view.set(v);
    this.syncUrl();
    this.reload();
  }

  step(delta: number): void {
    this.anchor.update((a) => (this.view() === 'week' ? addDays(a, delta * 7) : firstDayOfMonth(addMonths(monthOf(a), delta))));
    this.syncUrl();
    this.reload();
  }

  goToday(): void {
    this.anchor.set(cairoToday());
    this.syncUrl();
    this.reload();
  }

  clearFilters(): void {
    this.platform.set('');
    this.status.set('');
    this.reload();
  }

  longDay(day: string): string {
    return formatLongDay(day, this.locale());
  }

  dayNumber(day: string): string {
    return new Intl.NumberFormat(this.locale()).format(Number(day.slice(8)));
  }

  canMove(item: CalendarItem): boolean {
    return this.canSchedule() && item.status !== 'Published';
  }

  // ── day / item ──

  openDay(cell: DayCell): void {
    if (cell.items.length) {
      this.dayOpen.set(cell.day);
      return;
    }
    if (this.canCreate() && !cell.isPast) this.createOn(cell.day);
  }

  createOn(day: string): void {
    this.dayOpen.set(null);
    this.editorAt.set(cairoTimeToIso(day, DEFAULT_MINUTES));
    this.editorOpen.set(true);
  }

  select(item: CalendarItem, event?: Event): void {
    event?.stopPropagation();
    this.dayOpen.set(null);
    this.rescheduleAt.set(isoToCairoInput(item.scheduledAt));
    this.selected.set(item);
  }

  openInContent(item: CalendarItem): void {
    this.selected.set(null);
    void this.router.navigate(['/marketing/content'], { queryParams: { id: item.id } });
  }

  saveReschedule(): void {
    const item = this.selected();
    if (!item) return;
    const iso = cairoInputToIso(this.rescheduleAt());
    this.schedule(item, iso, () => this.selected.set(null));
  }

  clearSchedule(): void {
    const item = this.selected();
    if (item) this.schedule(item, null, () => this.selected.set(null));
  }

  onSaved(_post: ContentPost): void {
    this.editorOpen.set(false);
    this.reload$.next();
  }

  // ── drag & drop ──

  onDragStart(event: DragEvent, item: CalendarItem): void {
    if (!this.canMove(item)) {
      event.preventDefault();
      return;
    }
    this.dragId.set(item.id);
    event.dataTransfer?.setData('text/plain', String(item.id));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(event: DragEvent, cell: DayCell): void {
    if (this.dragId() === null || cell.isPast) return;
    event.preventDefault();
    this.dropDay.set(cell.day);
  }

  onDrop(event: DragEvent, cell: DayCell): void {
    event.preventDefault();
    const item = this.items().find((i) => i.id === this.dragId());
    this.onDragEnd();
    if (!item?.scheduledAt || cell.isPast || cairoDayOf(item.scheduledAt) === cell.day) return;
    this.schedule(item, cairoTimeToIso(cell.day, cairoMinutesOf(item.scheduledAt)));
  }

  onDragEnd(): void {
    this.dragId.set(null);
    this.dropDay.set(null);
  }

  // ── internals ──

  private schedule(item: CalendarItem, iso: string | null, after?: () => void): void {
    const previous = item.scheduledAt;
    this.items.update((list) => list.map((i) => (i.id === item.id ? { ...i, scheduledAt: iso } : i)));
    this.busyId.set(item.id);
    this.content.gateway
      .schedule(item.id, iso)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.feedback.success(iso ? 'marketing.calendar.rescheduled' : 'marketing.calendar.unscheduled');
          after?.();
          this.reload$.next();
        },
        error: (err) => {
          this.busyId.set(null);
          this.items.update((list) => list.map((i) => (i.id === item.id ? { ...i, scheduledAt: previous } : i)));
          this.feedback.error(err);
        },
      });
  }

  private weekStart(day: string): string {
    return addDays(day, -((weekdayOf(day) - WEEK_START + 7) % 7));
  }

  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: this.view() === 'week' ? 'week' : null, month: monthOf(this.anchor()) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
