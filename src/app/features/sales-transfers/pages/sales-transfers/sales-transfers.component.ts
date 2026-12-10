import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { TRANSLATIONS, TranslationParams, interpolate, resolveKey } from '../../../../core/i18n';
import { AuthService } from '../../../../core/services/auth.service';
import { DialogService } from '../../../../core/services/dialog.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ToastService } from '../../../../core/services/toast.service';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { RefreshButtonComponent } from '../../../../shared/components/refresh-button/refresh-button.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { BatchDetailsComponent } from '../../components/batch-details/batch-details.component';
import { TeamSummaryComponent } from '../../components/team-summary/team-summary.component';
import { TransferHistoryComponent } from '../../components/transfer-history/transfer-history.component';
import { TransferResultDialogComponent } from '../../components/transfer-result-dialog/transfer-result-dialog.component';
import { TransferWizardComponent } from '../../components/transfer-wizard/transfer-wizard.component';
import { SalesTransfersService } from '../../data/sales-transfers.service';
import { ReturnInput, TransferResult, TransferSummaryRow } from '../../models/sales-transfers.models';
import { transferFailureOf } from '../../utils/transfer.util';

type Tab = 'transfer' | 'history';

/**
 * `/sales-transfers` — Admin + sales manager move customers between reps and
 * read the log; a rep reads the operations that moved customers to them.
 * `/sales-transfers/history/:id` opens one operation (notifications 54 / 55).
 */
@Component({
  selector: 'app-sales-transfers',
  standalone: true,
  imports: [
    TranslatePipe,
    PageHeaderComponent,
    RefreshButtonComponent,
    TeamSummaryComponent,
    TransferWizardComponent,
    TransferHistoryComponent,
    BatchDetailsComponent,
    TransferResultDialogComponent,
  ],
  templateUrl: './sales-transfers.component.html',
  styleUrl: './sales-transfers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SalesTransfersComponent implements OnInit {
  private readonly api = inject(SalesTransfersService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Admin / sales manager — run transfers and returns. */
  protected readonly manages = computed(() => this.auth.seesAllOf('Sales'));
  protected readonly tab = signal<Tab>('transfer');

  protected readonly team = signal<TransferSummaryRow[]>([]);
  protected readonly teamLoading = signal(false);
  protected readonly fromId = signal<string | null>(null);
  protected readonly toId = signal<string | null>(null);

  protected readonly batchId = signal<number | null>(null);
  protected readonly result = signal<TransferResult | null>(null);

  ngOnInit(): void {
    if (!this.manages()) this.tab.set('history');
    else {
      const q = this.route.snapshot.queryParamMap;
      if (q.get('tab') === 'history') this.tab.set('history');
      this.fromId.set(q.get('from'));
      this.toId.set(q.get('to'));
      this.loadTeam();
      this.api.changed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadTeam());
    }

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((p) => {
      const id = Number(p.get('id'));
      if (Number.isInteger(id) && id > 0) {
        this.tab.set('history');
        this.batchId.set(id);
      }
    });
  }

  protected loadTeam(): void {
    this.teamLoading.set(true);
    this.api
      .summary()
      .pipe(
        finalize(() => this.teamLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ next: (rows) => this.team.set(rows), error: () => undefined });
  }

  protected setTab(tab: Tab): void {
    this.tab.set(tab);
  }

  // ── summary card actions ──

  protected pickFrom(row: TransferSummaryRow): void {
    this.fromId.set(this.fromId() === row.userId ? null : row.userId);
    if (this.toId() === row.userId) this.toId.set(null);
    this.scrollToWizard();
  }

  protected pickTo(row: TransferSummaryRow): void {
    if (row.userId === this.fromId()) return;
    this.toId.set(this.toId() === row.userId ? null : row.userId);
    this.scrollToWizard();
  }

  protected returnOwn(row: TransferSummaryRow): void {
    void this.runReturn(
      { customerIds: null, holderUserId: null, ownerUserId: row.userId, note: null },
      this.t('salesTransfers.return.confirmOwn', { n: row.transferredOut, name: row.fullName }),
    );
  }

  protected returnHeld(row: TransferSummaryRow): void {
    void this.runReturn(
      { customerIds: null, holderUserId: row.userId, ownerUserId: null, note: null },
      this.t('salesTransfers.return.confirmHeld', { n: row.transferredIn, name: row.fullName }),
    );
  }

  private async runReturn(input: ReturnInput, message: string): Promise<void> {
    const ok = await this.dialog.confirm({
      title: this.t('salesTransfers.return.confirmTitle'),
      message,
      confirmText: this.t('salesTransfers.return.cta'),
      cancelText: this.t('common.cancel'),
      type: 'warning',
    });
    if (!ok) return;
    this.api
      .returnCustomers(input)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => this.result.set(r),
        error: (err) => {
          const f = transferFailureOf(err);
          if (f.reason === 'no_eligible_customers') this.result.set({ moved: 0, batches: [], skipped: f.skipped });
          else this.toast.error(f.message || this.t('salesTransfers.errors.generic'));
        },
      });
  }

  // ── results / details ──

  protected onCompleted(result: TransferResult): void {
    this.result.set(result);
  }

  protected openBatch(id: number): void {
    this.result.set(null);
    this.router.navigate(['/sales-transfers', 'history', id], { queryParamsHandling: 'preserve' });
  }

  protected closeBatch(): void {
    this.batchId.set(null);
    this.router.navigate(['/sales-transfers'], { queryParams: this.manages() ? { tab: 'history' } : {}, replaceUrl: true });
  }

  protected onReturned(result: TransferResult): void {
    this.result.set(result);
  }

  private scrollToWizard(): void {
    if (this.fromId() && this.toId()) {
      setTimeout(() => document.getElementById('transfer-wizard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  private t(key: string, params?: TranslationParams): string {
    return interpolate(resolveKey(TRANSLATIONS[this.language.lang()], key), params);
  }
}
