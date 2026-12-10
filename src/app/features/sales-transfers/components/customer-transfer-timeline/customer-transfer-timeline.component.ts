import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SalesTransfersService } from '../../data/sales-transfers.service';
import { CustomerTransferEvent } from '../../models/sales-transfers.models';
import { CustomerStatusClassPipe, CustomerStatusPipe } from '../../utils/customer-status.pipe';

/** "Transfer history" tab of a customer: every move between reps, newest first. */
@Component({
  selector: 'app-customer-transfer-timeline',
  standalone: true,
  imports: [TranslatePipe, CairoDatePipe, CustomerStatusPipe, CustomerStatusClassPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <div class="ct-loading"><span class="spinner-border spinner-border-sm text-primary"></span></div>
    } @else if (forbidden()) {
      <p class="ct-empty"><i class="fa-solid fa-lock"></i>{{ 'salesTransfers.timeline.forbidden' | translate }}</p>
    } @else if (failed()) {
      <p class="ct-empty"><i class="fa-solid fa-triangle-exclamation"></i>{{ 'salesTransfers.timeline.failed' | translate }}
        <button type="button" class="btn btn-link btn-sm" (click)="load()">{{ 'common.retry' | translate }}</button></p>
    } @else {
      <ol class="ct">
        @for (e of events(); track e.batchId + '-' + e.createdAt; let i = $index) {
          <li class="ct-item" [attr.data-kind]="e.kind" [style.animation-delay.ms]="i * 50">
            <span class="ct-dot" aria-hidden="true"><i [class]="e.kind === 'Return' ? 'fa-solid fa-arrow-rotate-left' : 'fa-solid fa-people-arrows'"></i></span>
            <div class="ct-card">
              <div class="ct-line">
                <span class="ct-kind">{{ 'salesTransfers.kind.' + e.kind | translate }}</span>
                <strong>{{ e.from?.fullName ?? '—' }}</strong>
                <i class="fa-solid fa-arrow-left-long rtl-flip ct-arrow" aria-hidden="true"></i>
                <strong>{{ e.to?.fullName ?? '—' }}</strong>
              </div>
              <div class="ct-meta">
                <span>{{ e.createdAt | cairoDate }}</span>
                <span>{{ 'salesTransfers.history.by' | translate: { name: e.by?.fullName ?? '—' } }}</span>
                @if (e.owner) { <span>{{ 'salesTransfers.timeline.owner' | translate: { name: e.owner.fullName } }}</span> }
                @if (e.statusAtTransfer) { <span class="badge" [class]="e.statusAtTransfer | customerStatusClass">{{ e.statusAtTransfer | customerStatus }}</span> }
              </div>
              @if (e.note) { <p class="ct-note">{{ e.note }}</p> }
              <button type="button" class="ct-open" (click)="openBatch.emit(e.batchId)">{{ 'salesTransfers.timeline.openBatch' | translate }}</button>
            </div>
          </li>
        } @empty {
          <li class="ct-empty"><i class="fa-regular fa-circle-check"></i>{{ 'salesTransfers.timeline.empty' | translate }}</li>
        }
      </ol>
    }
  `,
  styles: `
    :host { display: block; }
    .ct-loading { display: grid; place-items: center; padding: 2rem; }
    .ct-empty { display: flex; align-items: center; justify-content: center; gap: 0.45rem; padding: 1.5rem; color: var(--text-3); list-style: none; margin: 0; }
    .ct { position: relative; list-style: none; margin: 0; padding: 0 0 0 0; }
    .ct::before { content: ''; position: absolute; inset-block: 0.5rem; inset-inline-start: 1.05rem; width: 2px; background: var(--border); }
    .ct-item { position: relative; display: flex; gap: 0.85rem; padding-bottom: 0.9rem; animation: ct-in 0.3s ease-out both; }
    .ct-dot {
      position: relative; z-index: 1; display: grid; place-items: center; flex: 0 0 auto;
      width: 2.15rem; height: 2.15rem; border-radius: 50%; background: var(--brand-500); color: #fff; font-size: 0.8rem;
      box-shadow: 0 0 0 4px var(--surface-0);
    }
    [data-kind='Return'] .ct-dot { background: var(--info); }
    .ct-card { flex: 1 1 auto; min-width: 0; padding: 0.65rem 0.85rem; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface-0); }
    .ct-line { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
    .ct-arrow { color: var(--text-3); font-size: 0.75rem; }
    .ct-kind { padding: 0.05rem 0.45rem; border-radius: var(--radius-pill); background: var(--brand-soft); color: var(--brand-700); font-size: var(--fs-xs); font-weight: var(--fw-700); }
    [data-kind='Return'] .ct-kind { background: var(--info-soft); color: var(--info); }
    .ct-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.8rem; margin-top: 0.3rem; font-size: var(--fs-xs); color: var(--text-2); }
    .ct-note { margin: 0.45rem 0 0; font-size: var(--fs-sm); color: var(--text-1); white-space: pre-wrap; }
    .ct-open { margin-top: 0.35rem; padding: 0; border: 0; background: none; color: var(--brand-600); font-size: var(--fs-xs); font-weight: var(--fw-600); cursor: pointer; }
    .ct-open:hover { text-decoration: underline; }
    @keyframes ct-in { from { opacity: 0; transform: translateY(5px); } }
    @media (prefers-reduced-motion: reduce) { .ct-item { animation: none; } }
  `,
})
export class CustomerTransferTimelineComponent implements OnInit {
  private readonly api = inject(SalesTransfersService);
  private readonly destroyRef = inject(DestroyRef);

  readonly customerId = input.required<number>();
  readonly openBatch = output<number>();

  protected readonly events = signal<CustomerTransferEvent[]>([]);
  protected readonly loading = signal(true);
  protected readonly forbidden = signal(false);
  protected readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.forbidden.set(false);
    this.api
      .customerTimeline(this.customerId())
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (rows) => this.events.set(rows),
        error: (err) => ((err as { status?: number })?.status === 403 ? this.forbidden.set(true) : this.failed.set(true)),
      });
  }
}
