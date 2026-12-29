import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { ApiError } from '../../../../core/models/api-response.model';
import { LanguageService } from '../../../../core/services/language.service';
import { ToastService } from '../../../../core/services/toast.service';
import { localInputToIso } from '../../../../core/utils/datetime-local.util';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { SupportTicketPriorityName } from '../../../../shared/models';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { generateUUID } from '../../../../shared/utils/uuid.util';
import { CUSTOMER_FOLLOW_UP_GATEWAY } from '../../data/customer-follow-up.gateway';
import {
  CreateFollowUpLogInput,
  FOLLOW_UP_CHANNELS,
  FOLLOW_UP_NOTE_MAX,
  FOLLOW_UP_OUTCOMES,
  FollowUpChannel,
  FollowUpCustomer,
  FollowUpCustomerDetails,
  FollowUpOutcome,
  FollowUpTicket,
  NOT_INTERESTED_REASONS,
  NotInterestedReason,
} from '../../models/customer-follow-up.models';
import { CHANNEL_ICONS, OUTCOME_META, isOpenTicket } from '../../utils/follow-up-meta.const';
import { NextDateFieldComponent } from '../next-date-field/next-date-field.component';

type TicketMode = 'none' | 'existing' | 'new';

export interface FollowUpSaved {
  /** "Save & next": go on to the following customer of the list. */
  next: boolean;
}

/**
 * Records a contact (channel, outcome, next step, optional support ticket) or
 * an internal note. Re-reads the customer on open, so the warnings reflect a
 * call a colleague may have just made.
 */
@Component({
  selector: 'app-follow-up-log-dialog',
  standalone: true,
  imports: [FormsModule, ModalComponent, NextDateFieldComponent, TimeAgoPipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './log-dialog.component.html',
  styleUrl: './log-dialog.component.scss',
})
export class FollowUpLogDialogComponent implements OnInit {
  private readonly gateway = inject(CUSTOMER_FOLLOW_UP_GATEWAY);
  private readonly toast = inject(ToastService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly customer = input.required<FollowUpCustomer>();
  /** Offers "Save & next". */
  readonly hasNext = input(false);
  readonly saved = output<FollowUpSaved>();
  readonly cancelled = output<void>();
  readonly ticketOpened = output<FollowUpTicket>();

  protected readonly channels = FOLLOW_UP_CHANNELS;
  protected readonly outcomes = FOLLOW_UP_OUTCOMES;
  protected readonly reasons = NOT_INTERESTED_REASONS;
  protected readonly ticketModes: readonly TicketMode[] = ['none', 'existing', 'new'];
  protected readonly ticketPriorities: readonly SupportTicketPriorityName[] = ['High', 'Medium', 'Low'];
  protected readonly channelIcons = CHANNEL_ICONS;
  protected readonly outcomeMeta = OUTCOME_META;
  protected readonly noteMax = FOLLOW_UP_NOTE_MAX;

  private readonly details = signal<FollowUpCustomerDetails | null>(null);
  /** Fresh once loaded, the list row until then. */
  protected readonly current = computed<FollowUpCustomer>(() => this.details() ?? this.customer());
  protected readonly tickets = computed(() => this.details()?.tickets ?? []);
  protected readonly openTickets = computed(() => this.tickets().filter(isOpenTicket));

  protected readonly kind = signal<'Contact' | 'Note'>('Contact');
  protected readonly channel = signal<FollowUpChannel>('Call');
  protected readonly outcome = signal<FollowUpOutcome | null>(null);
  protected readonly reason = signal<NotInterestedReason | null>(null);
  protected readonly note = signal('');
  protected readonly nextAt = signal('');
  protected readonly contractId = signal<number | null>(null);
  protected readonly ticketMode = signal<TicketMode>('none');
  protected readonly ticketId = signal<number | null>(null);
  protected readonly ticketTitle = signal('');
  protected readonly ticketServiceId = signal<number | null>(null);
  protected readonly ticketPriority = signal<SupportTicketPriorityName>('Medium');

  protected readonly submitting = signal(false);
  protected readonly attempted = signal(false);
  protected readonly serverError = signal<string | null>(null);

  /** Same key on every retry of this form, so a lost answer can't log twice. */
  private readonly requestId = generateUUID();

  /** Do-not-contact customers only take internal notes. */
  protected readonly isNote = computed(() => this.kind() === 'Note' || this.current().doNotContact);
  protected readonly nextRequired = computed(() => this.outcome() === 'CallBackLater');

  /** First missing piece, as a translation key; `null` = ready to send. */
  protected readonly problem = computed<string | null>(() => {
    const hasNote = !!this.note().trim();
    if (this.isNote()) return hasNote ? null : 'noteRequired';
    if (!this.outcome()) return 'outcomeRequired';
    if (this.outcome() === 'NotInterested') {
      if (!this.reason()) return 'reasonRequired';
      if (this.reason() === 'Other' && !hasNote) return 'noteRequired';
    }
    if (this.outcome() === 'HasIssue') {
      if (this.ticketMode() === 'existing' && !this.ticketId()) return 'ticketRequired';
      if (this.ticketMode() === 'new' && (!this.ticketTitle().trim() || !this.ticketServiceId() || !hasNote)) return 'ticketFieldsRequired';
    }
    const next = localInputToIso(this.nextAt());
    if (this.nextRequired() && !next) return 'nextRequired';
    return next && Date.parse(next) <= Date.now() ? 'nextInPast' : null;
  });

  ngOnInit(): void {
    const customer = this.customer();
    this.contractId.set(customer.currentContractId);
    this.ticketServiceId.set(customer.services[0]?.id ?? null);
    this.gateway
      .customer(customer.customerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      // On failure the row's own data still drives the form.
      .subscribe({ next: (d) => this.details.set(d), error: () => undefined });
  }

  protected submit(next: boolean): void {
    if (this.submitting()) return;
    this.attempted.set(true);
    if (this.problem()) return;

    this.submitting.set(true);
    this.serverError.set(null);
    this.gateway
      .addLog(this.customer().customerId, this.payload())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.toast.success(this.t('customerFollowUp.log.saved'));
          this.saved.emit({ next });
        },
        error: (err: ApiError) => {
          this.submitting.set(false);
          this.serverError.set(err?.message?.trim() || this.t('customerFollowUp.saveFailed'));
        },
      });
  }

  private payload(): CreateFollowUpLogInput {
    const note = this.note().trim() || null;
    const base: CreateFollowUpLogInput = {
      clientRequestId: this.requestId,
      kind: 'Note',
      channel: null,
      outcome: null,
      notInterestedReason: null,
      note,
      nextFollowUpAt: null,
      contractId: null,
      ticketId: null,
      newTicket: null,
    };
    if (this.isNote()) return base;

    const outcome = this.outcome();
    const ticketMode = outcome === 'HasIssue' ? this.ticketMode() : 'none';
    const serviceId = this.ticketServiceId();
    return {
      ...base,
      kind: 'Contact',
      channel: this.channel(),
      outcome,
      notInterestedReason: outcome === 'NotInterested' ? this.reason() : null,
      nextFollowUpAt: localInputToIso(this.nextAt()),
      contractId: this.contractId(),
      ticketId: ticketMode === 'existing' ? this.ticketId() : null,
      newTicket:
        ticketMode === 'new' && serviceId !== null
          ? { title: this.ticketTitle().trim(), description: note ?? '', serviceId, priority: this.ticketPriority() }
          : null,
    };
  }

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.language.lang()], key);
  }
}
