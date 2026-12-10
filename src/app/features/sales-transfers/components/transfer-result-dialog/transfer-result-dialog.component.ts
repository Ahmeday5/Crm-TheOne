import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { TransferResult } from '../../models/sales-transfers.models';
import { SkippedListComponent } from '../skipped-list/skipped-list.component';

/**
 * Outcome of a transfer / return: how many moved (with a success burst) and,
 * when some were left behind, why — grouped by reason.
 */
@Component({
  selector: 'app-transfer-result-dialog',
  standalone: true,
  imports: [ModalComponent, TranslatePipe, SkippedListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [open]="!!result()" size="md" [showHeader]="false" (closed)="closed.emit()">
      @if (result(); as r) {
        <div class="tr" [class.is-empty]="!r.moved">
          <div class="tr__icon" aria-hidden="true">
            <i [class]="r.moved ? 'fa-solid fa-check' : 'fa-solid fa-circle-exclamation'"></i>
          </div>
          <h4 class="tr__title">
            @if (r.moved) {
              {{ (kind() === 'Return' ? 'salesTransfers.result.returned' : 'salesTransfers.result.moved') | translate: { n: r.moved } }}
            } @else {
              {{ 'salesTransfers.result.none' | translate }}
            }
          </h4>
          @if (route(); as rt) {
            <p class="tr__route"><strong>{{ rt.from }}</strong><i class="fa-solid fa-arrow-left-long rtl-flip"></i><strong>{{ rt.to }}</strong></p>
          }
          @if (r.batches.length > 1) {
            <p class="tr__sub">{{ 'salesTransfers.result.batches' | translate: { n: r.batches.length } }}</p>
          }
        </div>
        @if (r.skipped.length) {
          <div class="tr__skipped">
            <h6><i class="fa-solid fa-filter-circle-xmark"></i>{{ 'salesTransfers.result.skipped' | translate: { n: r.skipped.length } }}</h6>
            <app-skipped-list [rows]="r.skipped" />
          </div>
        }
      }
      <ng-container modal-footer>
        <div class="btn-row">
          @if (result()?.batches?.length === 1) {
            <button type="button" class="btn btn-light" (click)="openBatch.emit(result()!.batches[0].id)">
              <i class="fa-solid fa-list-ul me-1"></i>{{ 'salesTransfers.result.openBatch' | translate }}
            </button>
          }
          <button type="button" class="btn btn-primary" (click)="closed.emit()">{{ 'salesTransfers.result.done' | translate }}</button>
        </div>
      </ng-container>
    </app-modal>
  `,
  styles: `
    .tr { display: flex; flex-direction: column; align-items: center; gap: 0.4rem; padding: 0.75rem 0 0.5rem; text-align: center; }
    .tr__icon {
      display: grid; place-items: center; width: 4rem; height: 4rem; border-radius: 50%;
      background: var(--success-soft); color: var(--success); font-size: 1.8rem;
      animation: tr-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .is-empty .tr__icon { background: var(--warning-soft); color: var(--warning); }
    .tr__title { margin: 0.4rem 0 0; font-weight: var(--fw-700); }
    .tr__route { display: inline-flex; align-items: center; gap: 0.6rem; margin: 0; color: var(--text-2); i { color: var(--text-3); } }
    .tr__sub { margin: 0; font-size: var(--fs-sm); color: var(--text-3); }
    .tr__skipped {
      margin-top: 1rem;
      h6 { display: flex; align-items: center; gap: 0.45rem; font-weight: var(--fw-700); margin-bottom: 0.6rem; color: var(--warning); }
    }
    @keyframes tr-pop { from { transform: scale(0.3); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .tr__icon { animation: none; } }
  `,
})
export class TransferResultDialogComponent {
  readonly result = input<TransferResult | null>(null);
  readonly closed = output<void>();
  readonly openBatch = output<number>();

  protected readonly kind = computed(() => this.result()?.batches[0]?.kind ?? 'Transfer');
  /** "from → to" when every batch shares the same pair. */
  protected readonly route = computed(() => {
    const b = this.result()?.batches ?? [];
    if (!b.length) return null;
    const first = b[0];
    const same = b.every((x) => x.from?.id === first.from?.id && x.to?.id === first.to?.id);
    return same && first.from && first.to ? { from: first.from.fullName, to: first.to.fullName } : null;
  });
}
