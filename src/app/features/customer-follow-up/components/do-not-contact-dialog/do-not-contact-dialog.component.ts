import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ApiError } from '../../../../core/models/api-response.model';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CUSTOMER_FOLLOW_UP_GATEWAY } from '../../data/customer-follow-up.gateway';
import { DO_NOT_CONTACT_REASON_MAX, FollowUpCustomer } from '../../models/customer-follow-up.models';

/** Marks a customer as "do not contact" — a reason is mandatory. */
@Component({
  selector: 'app-do-not-contact-dialog',
  standalone: true,
  imports: [FormsModule, ModalComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './do-not-contact-dialog.component.html',
})
export class DoNotContactDialogComponent {
  private readonly gateway = inject(CUSTOMER_FOLLOW_UP_GATEWAY);
  private readonly destroyRef = inject(DestroyRef);

  readonly customer = input.required<FollowUpCustomer>();
  readonly saved = output<void>();
  readonly cancelled = output<void>();

  protected readonly reasonMax = DO_NOT_CONTACT_REASON_MAX;
  protected readonly reason = signal('');
  protected readonly submitting = signal(false);
  /** `''` = failed without a server message. */
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    const reason = this.reason().trim();
    if (!reason || this.submitting()) return;
    this.submitting.set(true);
    this.error.set(null);
    this.gateway
      .setDoNotContact(this.customer().customerId, true, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.saved.emit(),
        error: (err: ApiError) => {
          this.submitting.set(false);
          this.error.set(err?.message ?? '');
        },
      });
  }
}
