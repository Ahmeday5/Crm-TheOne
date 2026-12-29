import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isMocked } from '../../../../core/constants/contract-mocks.const';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { SUPPORT_TICKET_STATUSES, SupportTicket } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SupportTicketsService } from '../../../appSupport/services/support-tickets.service';
import { FollowUpTicket } from '../../models/customer-follow-up.models';
import { PRIORITY_TONES, TICKET_STATUS_TONES } from '../../utils/follow-up-meta.const';

/**
 * A customer's support ticket, opened in place. What the follow-up API already
 * sent shows at once; the description comes from the support API, which may
 * refuse a sales user — the dialog then says so and keeps the rest.
 */
@Component({
  selector: 'app-follow-up-ticket-dialog',
  standalone: true,
  imports: [CairoDatePipe, ModalComponent, TimeAgoPipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ticket-dialog.component.html',
  styleUrl: './ticket-dialog.component.scss',
})
export class FollowUpTicketDialogComponent implements OnInit {
  private readonly tickets = inject(SupportTicketsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ticket = input.required<FollowUpTicket>();
  readonly customerName = input('');
  readonly canEdit = input(false);
  readonly editRequested = output<number>();
  readonly closed = output<void>();

  protected readonly priorityTones = PRIORITY_TONES;
  protected readonly statusTones = TICKET_STATUS_TONES;
  protected readonly statusKey = computed(
    () => SUPPORT_TICKET_STATUSES.find((s) => s.enumName === this.ticket().statusName)?.i18nKey ?? this.ticket().statusName,
  );

  protected readonly details = signal<SupportTicket | null>(null);
  protected readonly loading = signal(false);
  protected readonly unavailable = signal(false);

  ngOnInit(): void {
    // Demo tickets don't exist on the support API.
    if (isMocked('customerFollowUps')) {
      this.unavailable.set(true);
      return;
    }
    this.loading.set(true);
    this.tickets
      .getById(this.ticket().id, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (details) => {
          this.loading.set(false);
          this.details.set(details);
        },
        error: () => {
          this.loading.set(false);
          this.unavailable.set(true);
        },
      });
  }
}
