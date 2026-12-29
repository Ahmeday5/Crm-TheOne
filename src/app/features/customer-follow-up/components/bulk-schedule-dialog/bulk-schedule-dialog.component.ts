import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiError } from '../../../../core/models/api-response.model';
import { localInputToIso } from '../../../../core/utils/datetime-local.util';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CUSTOMER_FOLLOW_UP_GATEWAY } from '../../data/customer-follow-up.gateway';
import { BulkScheduleResult } from '../../models/customer-follow-up.models';
import { NextDateFieldComponent } from '../next-date-field/next-date-field.component';

/** One follow-up date for every selected customer. */
@Component({
  selector: 'app-bulk-schedule-dialog',
  standalone: true,
  imports: [ModalComponent, NextDateFieldComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bulk-schedule-dialog.component.html',
})
export class BulkScheduleDialogComponent {
  private readonly gateway = inject(CUSTOMER_FOLLOW_UP_GATEWAY);
  private readonly destroyRef = inject(DestroyRef);

  readonly customerIds = input.required<readonly number[]>();
  readonly saved = output<BulkScheduleResult>();
  readonly cancelled = output<void>();

  protected readonly nextAt = signal('');
  protected readonly submitting = signal(false);
  /** `''` = failed without a server message. */
  protected readonly error = signal<string | null>(null);

  private readonly nextIso = computed(() => localInputToIso(this.nextAt()));
  protected readonly valid = computed(() => {
    const iso = this.nextIso();
    return iso !== null && Date.parse(iso) > Date.now();
  });

  protected submit(): void {
    const nextFollowUpAt = this.nextIso();
    if (!nextFollowUpAt || !this.valid() || this.submitting()) return;
    this.submitting.set(true);
    this.error.set(null);
    this.gateway
      .bulkSchedule({ customerIds: [...this.customerIds()], nextFollowUpAt })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => this.saved.emit(result),
        error: (err: ApiError) => {
          this.submitting.set(false);
          this.error.set(err?.message ?? '');
        },
      });
  }
}
