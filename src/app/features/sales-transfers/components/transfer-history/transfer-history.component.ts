import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { EMPTY, Subject, catchError, debounceTime, finalize, merge, switchMap } from 'rxjs';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { SalesTransfersService } from '../../data/sales-transfers.service';
import { TransferBatch, TransferKind, TransferSummaryRow } from '../../models/sales-transfers.models';
import { CustomerStatusClassPipe, CustomerStatusPipe } from '../../utils/customer-status.pipe';

const PAGE_SIZE = 20;

/**
 * The operations log. Admin / the sales manager see every operation and can
 * filter by rep; a rep sees only what was moved (or returned) to them.
 */
@Component({
  selector: 'app-transfer-history',
  standalone: true,
  imports: [FormsModule, TranslatePipe, CairoDatePipe, CustomerStatusPipe, CustomerStatusClassPipe, PaginationComponent, EmptyStateComponent],
  templateUrl: './transfer-history.component.html',
  styleUrl: './transfer-history.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferHistoryComponent implements OnInit {
  private readonly api = inject(SalesTransfersService);
  private readonly destroyRef = inject(DestroyRef);

  /** Admin / sales manager: the rep filter. */
  readonly canFilterUser = input(false);
  readonly team = input<TransferSummaryRow[]>([]);
  readonly activeId = input<number | null>(null);
  readonly open = output<number>();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly kinds: (TransferKind | '')[] = ['', 'Transfer', 'Return'];

  protected readonly userId = signal('');
  protected readonly kind = signal<TransferKind | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(1);

  protected readonly rows = signal<TransferBatch[]>([]);
  protected readonly count = signal(0);
  protected readonly loading = signal(true);

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    merge(this.reload$, this.api.changed$)
      .pipe(
        debounceTime(150),
        switchMap(() => {
          this.loading.set(true);
          return this.api
            .history({
              userId: this.userId() || null,
              kind: this.kind() || null,
              from: this.from() || null,
              to: this.to() || null,
              pageIndex: this.page(),
              pageSize: PAGE_SIZE,
            })
            .pipe(
              catchError(() => EMPTY),
              finalize(() => this.loading.set(false)),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((p) => {
        this.rows.set(p.data);
        this.count.set(p.count ?? 0);
      });
    this.reload$.next();
  }

  protected set(field: 'userId' | 'from' | 'to', value: string): void {
    this[field].set(value ?? '');
    this.page.set(1);
    this.reload$.next();
  }

  protected setKind(kind: TransferKind | ''): void {
    this.kind.set(kind);
    this.page.set(1);
    this.reload$.next();
  }

  protected onPage(page: number): void {
    this.page.set(page);
    this.reload$.next();
  }

  protected clear(): void {
    this.userId.set('');
    this.kind.set('');
    this.from.set('');
    this.to.set('');
    this.page.set(1);
    this.reload$.next();
  }

  protected hasFilters(): boolean {
    return !!(this.userId() || this.kind() || this.from() || this.to());
  }
}
