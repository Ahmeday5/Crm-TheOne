import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { TRANSLATIONS, TranslationParams, interpolate, resolveKey } from '../../../../core/i18n';
import { DialogService } from '../../../../core/services/dialog.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ToastService } from '../../../../core/services/toast.service';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { SlidePanelComponent } from '../../../../shared/components/slide-panel/slide-panel.component';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { TipDirective } from '../../../../shared/directives/tip.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SalesTransfersService } from '../../data/sales-transfers.service';
import { BatchCustomer, TransferBatchDetails, TransferResult } from '../../models/sales-transfers.models';
import { CustomerStatusClassPipe, CustomerStatusPipe } from '../../utils/customer-status.pipe';
import { transferFailureOf } from '../../utils/transfer.util';

/**
 * One transfer / return operation: who, when, why — and every customer in it.
 * Customers no longer with the recipient are faded; a manager can send the
 * rest (all or picked) back to their original reps.
 */
@Component({
  selector: 'app-batch-details',
  standalone: true,
  imports: [SlidePanelComponent, LoadErrorComponent, TranslatePipe, CairoDatePipe, CustomerStatusPipe, CustomerStatusClassPipe, ResponsiveTableDirective, TipDirective],
  templateUrl: './batch-details.component.html',
  styleUrl: './batch-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BatchDetailsComponent {
  private readonly api = inject(SalesTransfersService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly batchId = input<number | null>(null);
  /** Admin / sales manager — may send customers back. */
  readonly canReturn = input(false);
  readonly closed = output<void>();
  readonly returned = output<TransferResult>();

  protected readonly batch = signal<TransferBatchDetails | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly picked = signal<ReadonlySet<number>>(new Set());
  protected readonly returning = signal(false);

  /** Rows a return can still act on: a transfer's customers that are still with its recipient. */
  protected readonly returnable = computed(() => {
    const b = this.batch();
    return b && b.kind === 'Transfer' ? b.customers.filter((c) => c.stillWithRecipient) : [];
  });
  protected readonly stillCount = computed(() => this.batch()?.customers.filter((c) => c.stillWithRecipient).length ?? 0);
  protected readonly allPicked = computed(() => {
    const rows = this.returnable();
    const p = this.picked();
    return rows.length > 0 && rows.every((r) => p.has(r.customerId));
  });

  constructor() {
    effect(
      () => {
        const id = this.batchId();
        untracked(() => (id ? this.load(id) : this.batch.set(null)));
      },
      { allowSignalWrites: true },
    );
  }

  protected load(id = this.batchId()): void {
    if (!id) return;
    this.loading.set(true);
    this.error.set(null);
    this.picked.set(new Set());
    this.api
      .batch(id)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (b) => this.batch.set(b),
        error: (err) => {
          this.batch.set(null);
          this.error.set((err as { status?: number })?.status === 403 ? this.t('salesTransfers.details.forbidden') : this.t('salesTransfers.details.loadFailed'));
        },
      });
  }

  protected isReturnable(c: BatchCustomer): boolean {
    return this.canReturn() && this.batch()?.kind === 'Transfer' && c.stillWithRecipient;
  }

  protected isPicked(id: number): boolean {
    return this.picked().has(id);
  }

  protected toggle(c: BatchCustomer): void {
    if (!this.isReturnable(c)) return;
    this.picked.update((s) => {
      const next = new Set(s);
      if (next.has(c.customerId)) next.delete(c.customerId);
      else next.add(c.customerId);
      return next;
    });
  }

  protected toggleAll(): void {
    const all = this.allPicked();
    this.picked.set(all ? new Set() : new Set(this.returnable().map((r) => r.customerId)));
  }

  protected returnPicked(): void {
    this.doReturn([...this.picked()]);
  }

  protected returnAll(): void {
    this.doReturn(this.returnable().map((r) => r.customerId));
  }

  private async doReturn(ids: number[]): Promise<void> {
    if (!ids.length || this.returning()) return;
    const ok = await this.dialog.confirm({
      title: this.t('salesTransfers.return.confirmTitle'),
      message: this.t('salesTransfers.return.confirmIds', { n: ids.length }),
      confirmText: this.t('salesTransfers.return.cta'),
      cancelText: this.t('common.cancel'),
      type: 'warning',
    });
    if (!ok) return;
    this.returning.set(true);
    this.api
      .returnCustomers({ customerIds: ids, holderUserId: null, ownerUserId: null, note: null })
      .pipe(
        finalize(() => this.returning.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (r) => {
          this.returned.emit(r);
          this.load();
        },
        error: (err) => this.toast.error(transferFailureOf(err).message || this.t('salesTransfers.errors.generic')),
      });
  }

  private t(key: string, params?: TranslationParams): string {
    return interpolate(resolveKey(TRANSLATIONS[this.language.lang()], key), params);
  }
}
