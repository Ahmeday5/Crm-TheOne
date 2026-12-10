import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SkippedCustomer } from '../../models/sales-transfers.models';
import { groupSkipped, skipReasonKey } from '../../utils/transfer.util';

/** Customers a transfer / return left behind, grouped by the reason (in Arabic). */
@Component({
  selector: 'app-skipped-list',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sk-list">
      @for (g of groups(); track g.reason) {
        <section class="sk-group" [class.is-open]="open().has(g.reason)">
          <button type="button" class="sk-group__head" (click)="toggle(g.reason)" [attr.aria-expanded]="open().has(g.reason)">
            <span class="sk-group__count">{{ g.rows.length }}</span>
            <span class="sk-group__reason">{{ reasonKey(g.reason) | translate }}</span>
            <i class="fa-solid fa-chevron-down sk-group__chev" aria-hidden="true"></i>
          </button>
          @if (open().has(g.reason)) {
            <ul class="sk-group__rows">
              @for (r of g.rows; track r.customerId) {
                <li><span>{{ r.customerName || ('#' + r.customerId) }}</span><small dir="ltr">#{{ r.customerId }}</small></li>
              }
            </ul>
          }
        </section>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .sk-list { display: flex; flex-direction: column; gap: 0.4rem; }
    .sk-group { border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface-0); overflow: hidden; }
    .sk-group__head {
      display: flex; align-items: center; gap: 0.6rem; width: 100%;
      padding: 0.55rem 0.75rem; border: 0; background: none; color: inherit; text-align: start; cursor: pointer;
      &:hover { background: var(--surface-1); }
    }
    .sk-group__count {
      min-width: 1.8rem; padding: 0.05rem 0.45rem; border-radius: var(--radius-pill);
      background: var(--warning-soft); color: var(--warning); font-weight: var(--fw-700); text-align: center; font-variant-numeric: tabular-nums;
    }
    .sk-group__reason { flex: 1 1 auto; font-size: var(--fs-sm); font-weight: var(--fw-600); }
    .sk-group__chev { color: var(--text-3); transition: transform 0.2s ease; }
    .is-open .sk-group__chev { transform: rotate(180deg); }
    .sk-group__rows {
      list-style: none; margin: 0; padding: 0.25rem 0.75rem 0.6rem; max-height: 220px; overflow-y: auto;
      li { display: flex; justify-content: space-between; gap: 0.5rem; padding: 0.3rem 0; border-bottom: 1px dashed var(--border); font-size: var(--fs-sm); }
      li:last-child { border-bottom: 0; }
      small { color: var(--text-3); }
    }
  `,
})
export class SkippedListComponent {
  readonly rows = input<SkippedCustomer[]>([]);

  protected readonly groups = computed(() => groupSkipped(this.rows()));
  protected readonly open = signal<ReadonlySet<string>>(new Set());

  protected reasonKey(reason: string): string {
    return skipReasonKey(reason);
  }

  protected toggle(reason: string): void {
    this.open.update((s) => {
      const next = new Set(s);
      if (next.has(reason)) next.delete(reason);
      else next.add(reason);
      return next;
    });
  }
}
