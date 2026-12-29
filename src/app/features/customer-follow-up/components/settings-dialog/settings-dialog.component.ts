import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ApiError } from '../../../../core/models/api-response.model';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CUSTOMER_FOLLOW_UP_GATEWAY } from '../../data/customer-follow-up.gateway';
import { FollowUpSettings } from '../../models/customer-follow-up.models';

type DaysKey = Exclude<keyof FollowUpSettings, 'openToSalesReps'>;

const MIN_DAYS = 1;
const MAX_DAYS = 365;

/** Admin: the "open to sales reps" switch and the day thresholds behind the queues. */
@Component({
  selector: 'app-follow-up-settings-dialog',
  standalone: true,
  imports: [FormsModule, LoadErrorComponent, ModalComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-dialog.component.html',
  styleUrl: './settings-dialog.component.scss',
})
export class FollowUpSettingsDialogComponent implements OnInit {
  private readonly gateway = inject(CUSTOMER_FOLLOW_UP_GATEWAY);
  private readonly destroyRef = inject(DestroyRef);

  readonly saved = output<void>();
  readonly cancelled = output<void>();

  protected readonly dayFields: readonly DaysKey[] = ['recentContactDays', 'expiringSoonDays', 'newContractDays', 'staleAfterDays'];
  protected readonly minDays = MIN_DAYS;
  protected readonly maxDays = MAX_DAYS;

  protected readonly settings = signal<FollowUpSettings | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly submitting = signal(false);
  /** `''` = failed without a server message. */
  protected readonly error = signal<string | null>(null);

  protected readonly valid = computed(() => {
    const s = this.settings();
    return !!s && this.dayFields.every((k) => Number.isInteger(s[k]) && s[k] >= MIN_DAYS && s[k] <= MAX_DAYS);
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loadFailed.set(false);
    this.gateway
      .settings()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (s) => this.settings.set(s), error: () => this.loadFailed.set(true) });
  }

  protected patch(patch: Partial<FollowUpSettings>): void {
    this.settings.update((s) => (s ? { ...s, ...patch } : s));
  }

  protected setDays(key: DaysKey, value: number | null): void {
    this.patch({ [key]: value ?? 0 });
  }

  protected submit(): void {
    const settings = this.settings();
    if (!settings || !this.valid() || this.submitting()) return;
    this.submitting.set(true);
    this.error.set(null);
    this.gateway
      .updateSettings(settings)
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
