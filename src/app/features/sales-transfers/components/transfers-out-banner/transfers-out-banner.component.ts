import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, map, merge, of, switchMap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SalesTransfersService } from '../../data/sales-transfers.service';
import { TransferBatch } from '../../models/sales-transfers.models';

const SEEN_KEY = 'crm.transfersOut.seen';
const LOOKBACK_DAYS = 30;

/**
 * Tells a sales rep that some of THEIR customers were moved to colleagues:
 * "12 of your customers were transferred (2 operations) — latest to Ahmed".
 * Shown on the rep's customer list until dismissed; a newer operation brings
 * it back. Admin / the sales manager never see it (they ran the transfer).
 *
 * Reads the rep's `SalesTransfers/history` and keeps the operations where the
 * rep is `from` — the server must include those in the rep's scope
 * (docs/backend-prompt-sales-transfers-out.md); until then it stays hidden.
 */
@Component({
  selector: 'app-transfers-out-banner',
  standalone: true,
  imports: [RouterLink, TranslatePipe, CairoDatePipe],
  template: `
    @if (visible()) {
      @let last = latest()!;
      <aside class="to" role="status" aria-live="polite">
        <span class="to__icon" aria-hidden="true"><i class="fa-solid fa-people-arrows"></i></span>
        <div class="to__text">
          <strong>{{ 'salesTransfers.out.title' | translate: { n: total() } }}</strong>
          <span>
            {{ (batches().length > 1 ? 'salesTransfers.out.many' : 'salesTransfers.out.one') | translate: { n: batches().length, name: last.to?.fullName ?? '—' } }}
            · {{ last.createdAt | cairoDate: 'datetime' }}
          </span>
        </div>
        <a class="to__link" routerLink="/sales-transfers">
          {{ 'salesTransfers.out.view' | translate }}<i class="fa-solid fa-arrow-left rtl-flip" aria-hidden="true"></i>
        </a>
        <button type="button" class="to__close" (click)="dismiss()" [attr.aria-label]="'salesTransfers.out.dismiss' | translate" [title]="'salesTransfers.out.dismiss' | translate">
          <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </aside>
    }
  `,
  styles: `
    :host { display: block; }
    .to {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 1rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--warning);
      border-inline-start-width: 4px;
      border-radius: var(--radius-lg);
      background: var(--warning-soft);
      animation: to-in 0.4s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .to__icon {
      display: grid; place-items: center; flex-shrink: 0;
      width: 2.3rem; height: 2.3rem; border-radius: 50%;
      background: var(--warning); color: #fff;
      animation: to-nudge 2.6s ease-in-out 0.5s 3;
    }
    .to__text { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }
    .to__text strong { color: var(--text-1); font-weight: var(--fw-700); }
    .to__text span { color: var(--text-2); font-size: var(--fs-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .to__link {
      display: inline-flex; align-items: center; gap: 0.35rem; flex-shrink: 0;
      padding: 0.35rem 0.75rem; border-radius: 999px; background: var(--surface-0);
      color: var(--brand-600); font-weight: var(--fw-600); font-size: var(--fs-sm); text-decoration: none; white-space: nowrap;
    }
    .to__link:hover { background: var(--brand-500); color: #fff; }
    .to__link i { font-size: 0.7rem; }
    .to__close { display: grid; place-items: center; flex-shrink: 0; width: 1.9rem; height: 1.9rem; border: 0; border-radius: 50%; background: none; color: var(--text-3); cursor: pointer; }
    .to__close:hover { background: var(--surface-0); color: var(--text-1); }
    @keyframes to-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
    @keyframes to-nudge { 0%, 70%, 100% { transform: none; } 80% { transform: translateX(-4px); } 90% { transform: translateX(4px); } }
    @media (max-width: 575.98px) {
      .to { flex-wrap: wrap; }
      .to__text { flex-basis: calc(100% - 5rem); }
      .to__link { width: 100%; justify-content: center; }
    }
    @media (prefers-reduced-motion: reduce) { .to, .to__icon { animation: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransfersOutBannerComponent implements OnInit {
  private readonly api = inject(SalesTransfersService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly me = computed(() => this.auth.currentUser()?.userId ?? null);
  /** Plain sales reps only — Admin / sales manager run the transfers themselves. */
  private readonly inAudience = computed(() => this.auth.department() === 'Sales' && !this.auth.seesAllOf('Sales'));

  /** Unseen operations that took customers FROM me, newest first. */
  protected readonly batches = signal<TransferBatch[]>([]);
  protected readonly total = computed(() => this.batches().reduce((n, b) => n + (b.count ?? 0), 0));
  protected readonly latest = computed(() => this.batches()[0] ?? null);
  protected readonly visible = computed(() => this.inAudience() && this.total() > 0);

  ngOnInit(): void {
    if (!this.inAudience()) return;
    merge(of(null), this.api.changed$)
      .pipe(
        switchMap(() => {
          const from = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
          return this.api.history({ kind: 'Transfer', from, pageIndex: 1, pageSize: 50 }).pipe(
            map((page) => {
              const me = this.me();
              const seen = this.seenId();
              return page.data
                .filter((b) => b.from?.id === me && b.id > seen)
                .sort((a, b) => b.id - a.id);
            }),
            catchError(() => EMPTY),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rows) => this.batches.set(rows));
  }

  protected dismiss(): void {
    const top = this.latest();
    if (top) {
      try {
        localStorage.setItem(this.key(), String(top.id));
      } catch {
        /* private mode — it just comes back after a reload */
      }
    }
    this.batches.set([]);
  }

  private seenId(): number {
    try {
      return Number(localStorage.getItem(this.key())) || 0;
    } catch {
      return 0;
    }
  }

  private key(): string {
    return `${SEEN_KEY}.${this.me() ?? ''}`;
  }
}
