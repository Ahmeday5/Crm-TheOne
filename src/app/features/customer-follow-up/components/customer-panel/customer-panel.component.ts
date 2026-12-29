import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { ApiError } from '../../../../core/models/api-response.model';
import { DialogService } from '../../../../core/services/dialog.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ToastService } from '../../../../core/services/toast.service';
import { toTelHref, toWhatsAppHref } from '../../../../core/utils/phone.util';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { SUPPORT_TICKET_STATUSES, SupportTicketStatusName } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CUSTOMER_FOLLOW_UP_GATEWAY } from '../../data/customer-follow-up.gateway';
import { FOLLOW_UP_NOTE_MAX, FollowUpContract, FollowUpCustomerDetails, FollowUpLog, FollowUpTicket } from '../../models/customer-follow-up.models';
import { CHANNEL_ICONS, OUTCOME_META, STATUS_META, TICKET_STATUS_TONES } from '../../utils/follow-up-meta.const';
import { ContractSummaryComponent } from '../contract-summary/contract-summary.component';

const LOGS_PAGE_SIZE = 20;

/** Everything about one customer: contracts, tickets, notes and the follow-up timeline. */
@Component({
  selector: 'app-follow-up-customer-panel',
  standalone: true,
  imports: [
    CairoDatePipe,
    ContractSummaryComponent,
    FormsModule,
    LoadErrorComponent,
    MoneyPipe,
    RouterLink,
    SlidePanelComponent,
    TimeAgoPipe,
    TranslatePipe,
    UserAvatarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-panel.component.html',
  styleUrl: './customer-panel.component.scss',
})
export class FollowUpCustomerPanelComponent {
  private readonly gateway = inject(CUSTOMER_FOLLOW_UP_GATEWAY);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly language = inject(LanguageService);

  readonly customerId = input.required<number>();
  /** Bumped by the page after a write elsewhere — re-reads the customer. */
  readonly version = input(0);
  readonly canWrite = input(false);
  /** Open / renew / create contracts — off on demo data and for roles the contracts API refuses. */
  readonly contractActions = input(false);
  /** Scroll to the support tickets once loaded. */
  readonly focusTickets = input(false);
  /** A dialog is open above the panel: Esc belongs to it. */
  readonly covered = input(false);

  readonly closed = output<void>();
  /** The customer changed here — the list behind must refresh. */
  readonly changed = output<void>();
  readonly logRequested = output<FollowUpCustomerDetails>();
  readonly ticketOpened = output<{ customer: FollowUpCustomerDetails; ticket: FollowUpTicket }>();
  readonly blockRequested = output<FollowUpCustomerDetails>();
  readonly renewRequested = output<{ customer: FollowUpCustomerDetails; contract: FollowUpContract }>();
  readonly newContractRequested = output<number>();

  protected readonly noteMax = FOLLOW_UP_NOTE_MAX;
  protected readonly statusMeta = STATUS_META;
  protected readonly outcomeMeta = OUTCOME_META;
  protected readonly channelIcons = CHANNEL_ICONS;
  protected readonly ticketTones = TICKET_STATUS_TONES;
  protected readonly telHref = toTelHref;
  protected readonly whatsAppHref = toWhatsAppHref;

  protected readonly customer = signal<FollowUpCustomerDetails | null>(null);
  /** `''` = failed without a server message. */
  protected readonly loadError = signal<string | null>(null);
  protected readonly logs = signal<FollowUpLog[]>([]);
  private readonly logsCount = signal(0);
  protected readonly hasMoreLogs = computed(() => this.logs().length < this.logsCount());
  protected readonly loadingMore = signal(false);

  protected readonly editingId = signal<number | null>(null);
  protected readonly editText = signal('');
  protected readonly busy = signal(false);

  protected readonly teamNotes = computed(() => {
    const c = this.customer();
    if (!c) return [];
    return [
      { key: 'noteSales', text: c.noteSales },
      { key: 'noteSupport', text: c.noteSupport },
      { key: 'noteMarketing', text: c.noteMarketing },
    ].filter((n) => !!n.text?.trim());
  });

  private readonly injector = inject(Injector);
  private readonly ticketsSection = viewChild<ElementRef<HTMLElement>>('ticketsSection');

  private readonly requests$ = new Subject<number>();
  private logsPage = 1;

  constructor() {
    this.requests$
      .pipe(
        switchMap((id) =>
          forkJoin({ customer: this.gateway.customer(id), logs: this.gateway.logs(id, 1, LOGS_PAGE_SIZE) }).pipe(
            map((data) => ({ data, error: '' })),
            catchError((e: ApiError) => of({ data: null, error: e?.message ?? '' })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ data, error }) => {
        if (!data) {
          this.loadError.set(error);
          return;
        }
        const firstLoad = this.customer() === null;
        this.customer.set(data.customer);
        if (firstLoad && this.focusTickets()) {
          afterNextRender(() => this.ticketsSection()?.nativeElement.scrollIntoView({ block: 'start' }), { injector: this.injector });
        }
        this.logs.set(data.logs.data);
        this.logsCount.set(data.logs.count);
        this.logsPage = 1;
        this.loadingMore.set(false);
      });

    effect(() => {
      const id = this.customerId();
      this.version();
      untracked(() => {
        if (this.customer()?.customerId !== id) this.customer.set(null);
        this.reload();
      });
    });
  }

  protected reload(): void {
    this.loadError.set(null);
    this.editingId.set(null);
    this.requests$.next(this.customerId());
  }

  protected loadMoreLogs(): void {
    const id = this.customerId();
    this.loadingMore.set(true);
    this.gateway.logs(id, this.logsPage + 1, LOGS_PAGE_SIZE).subscribe({
      next: (page) => {
        this.loadingMore.set(false);
        if (id !== this.customerId()) return;
        this.logsPage = page.pageIndex;
        this.logsCount.set(page.count);
        // A new entry shifts the pages: never show one twice.
        const known = new Set(this.logs().map((l) => l.id));
        this.logs.update((logs) => [...logs, ...page.data.filter((l) => !known.has(l.id))]);
      },
      error: (err: ApiError) => {
        this.loadingMore.set(false);
        this.fail(err);
      },
    });
  }

  protected startEdit(log: FollowUpLog): void {
    this.editingId.set(log.id);
    this.editText.set(log.note ?? '');
  }

  protected saveEdit(log: FollowUpLog): void {
    this.busy.set(true);
    this.gateway.updateLog(log.id, this.editText().trim()).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.editingId.set(null);
        this.logs.update((logs) => logs.map((l) => (l.id === updated.id ? updated : l)));
        this.changed.emit();
      },
      error: (err: ApiError) => this.fail(err),
    });
  }

  protected async deleteLog(log: FollowUpLog): Promise<void> {
    const ok = await this.dialog.confirm({
      title: this.t('customerFollowUp.panel.deleteTitle'),
      message: this.t('customerFollowUp.panel.deleteMessage'),
      confirmText: this.t('common.delete'),
      cancelText: this.t('common.cancel'),
      type: 'danger',
    });
    if (!ok) return;
    this.busy.set(true);
    this.gateway.deleteLog(log.id).subscribe({ next: () => this.onChanged(), error: (err: ApiError) => this.fail(err) });
  }

  protected allowContact(customer: FollowUpCustomerDetails): void {
    this.busy.set(true);
    this.gateway
      .setDoNotContact(customer.customerId, false, null)
      .subscribe({ next: () => this.onChanged(), error: (err: ApiError) => this.fail(err) });
  }

  /** One active contract per customer: while it exists it is renewed, not replaced. */
  protected readonly activeContract = computed(() => this.customer()?.contracts.find((c) => c.status === 'Active') ?? null);

  protected canRenew(contract: FollowUpContract): boolean {
    const active = this.activeContract();
    return active ? contract.id === active.id : contract.state === 'Expired';
  }

  /** The server refuses to empty an internal note or the explanation of an "other" reason. */
  protected canSaveEdit(log: FollowUpLog): boolean {
    return !!this.editText().trim() || (log.kind !== 'Note' && log.notInterestedReason !== 'Other');
  }

  protected ticketStatusKey(name: SupportTicketStatusName): string {
    return SUPPORT_TICKET_STATUSES.find((s) => s.enumName === name)?.i18nKey ?? name;
  }

  private onChanged(): void {
    this.busy.set(false);
    this.reload();
    this.changed.emit();
  }

  private fail(err: ApiError): void {
    this.busy.set(false);
    this.toast.error(err?.message?.trim() || this.t('customerFollowUp.saveFailed'));
  }

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.language.lang()], key);
  }
}
