import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TRANSLATIONS, TranslationParams, interpolate, resolveKey } from '../../../../core/i18n';
import { DialogService } from '../../../../core/services/dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { CustomerTransferTimelineComponent } from '../../../sales-transfers/components/customer-transfer-timeline/customer-transfer-timeline.component';
import { TransferResultDialogComponent } from '../../../sales-transfers/components/transfer-result-dialog/transfer-result-dialog.component';
import { TransferredBadgeComponent } from '../../../sales-transfers/components/transferred-badge/transferred-badge.component';
import { SalesTransfersService } from '../../../sales-transfers/data/sales-transfers.service';
import { TransferResult } from '../../../sales-transfers/models/sales-transfers.models';
import { transferFailureOf } from '../../../sales-transfers/utils/transfer.util';
import { AuthService } from '../../../../core/services/auth.service';
import { LanguageService } from '../../../../core/services/language.service';
import { CustomerLocationComponent } from '../../../../shared/components/customer-location/customer-location.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { CustomerDetails, CustomerNoteResponse } from '../../../../shared/models';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { formatCairoDate } from '../../../../shared/pipes/cairo-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { WaThreadComponent } from '../../../whatsapp/components/wa-thread/wa-thread.component';
import { ThreadSource } from '../../../whatsapp/state/whatsapp-thread.store';
import { canUseWhatsApp } from '../../../whatsapp/utils/whatsapp.util';
import { CustomersService } from '../../services/customers.service';
import { resolveCustomerStatus } from '../../utils/customer-status.util';

export type CustomerDetailsTab = 'details' | 'whatsapp' | 'transfers';

type NoteSlot = 'marketing' | 'sales' | 'support';

/** One authored note, flattened from `CustomerNotes/customer/{id}` rows. */
export interface AuthoredNote {
  key: string;
  slot: NoteSlot;
  text: string;
  author: string | null;
  at: string | null;
}

@Component({
  selector: 'app-customer-details-dialog',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    TranslatePipe,
    ModalComponent,
    LoadErrorComponent,
    WaThreadComponent,
    CustomerLocationComponent,
    CustomerTransferTimelineComponent,
    TransferredBadgeComponent,
    TransferResultDialogComponent,
    CairoDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-details-dialog.component.html',
  styleUrl: './customer-details-dialog.component.scss',
})
export class CustomerDetailsDialogComponent implements OnInit {
  @Input({ required: true }) customerId!: number;
  /** Tab to open on — the customer lists' WhatsApp button opens straight on the chat. */
  @Input() initialTab: CustomerDetailsTab = 'details';
  @Output() closed = new EventEmitter<void>();

  private readonly customers = inject(CustomersService);
  private readonly language = inject(LanguageService);
  private readonly auth = inject(AuthService);
  private readonly transfers = inject(SalesTransfersService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly customer = signal<CustomerDetails | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  /** Only the roles that chat with customers get the WhatsApp tab. */
  readonly canChat = computed(() => canUseWhatsApp(this.auth.currentRole()));
  readonly tab = signal<CustomerDetailsTab>('details');
  readonly whatsappSource = signal<ThreadSource | null>(null);

  /** Admin + sales see the customer's transfer log; Admin / sales manager may return it. */
  readonly canSeeTransfers = computed(() => {
    const dept = this.auth.department();
    return dept === 'Admin' || dept === 'Sales';
  });
  readonly canReturn = computed(() => this.auth.seesAllOf('Sales'));
  readonly showTabs = computed(() => this.canChat() || this.canSeeTransfers());
  readonly transferResult = signal<TransferResult | null>(null);

  /** Authored notes (several reps after a transfer); null until loaded / when the call fails. */
  readonly notes = signal<AuthoredNote[] | null>(null);

  ngOnInit(): void {
    this.whatsappSource.set({ kind: 'customer', customerId: this.customerId });
    const wanted = this.initialTab;
    this.tab.set(
      wanted === 'whatsapp' && this.canChat()
        ? 'whatsapp'
        : wanted === 'transfers' && this.canSeeTransfers()
          ? 'transfers'
          : 'details',
    );
    this.reload();
    this.loadNotes();
  }

  reload(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.customers.getById(this.customerId).subscribe({
      next: (data) => {
        this.customer.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.t('customers.messages.loadFailed'));
      },
    });
  }

  private loadNotes(): void {
    this.customers.notes(this.customerId).subscribe({
      next: (rows) => this.notes.set(flattenNotes(rows)),
      error: () => this.notes.set(null),
    });
  }

  /** "رجّع لصاحبه" from the details view. */
  async returnToOwner(): Promise<void> {
    const ok = await this.dialog.confirm({
      title: this.t('salesTransfers.return.confirmTitle'),
      message: this.t('salesTransfers.return.confirmIds', { n: 1 }),
      confirmText: this.t('salesTransfers.return.cta'),
      cancelText: this.t('common.cancel'),
      type: 'warning',
    });
    if (!ok) return;
    this.transfers.returnCustomers({ customerIds: [this.customerId], holderUserId: null, ownerUserId: null, note: null }).subscribe({
      next: (result) => {
        this.transferResult.set(result);
        this.reload();
      },
      error: (err) => {
        const f = transferFailureOf(err);
        if (f.reason === 'no_eligible_customers') this.transferResult.set({ moved: 0, batches: [], skipped: f.skipped });
        else this.toast.error(f.message || this.t('salesTransfers.errors.generic'));
      },
    });
  }

  openBatch(id: number): void {
    this.transferResult.set(null);
    this.closed.emit();
    this.router.navigate(['/sales-transfers', 'history', id]);
  }

  /** Server timestamps are UTC without a `Z`; read as UTC, shown in Cairo time. */
  formatDate(dateStr: string | null): string {
    return formatCairoDate(dateStr, this.language.lang(), 'datetime', this.t('customers.details.notAvailable'));
  }

  resolveStatus(statusName: string | null | undefined): string {
    if (!statusName || statusName === 'none') {
      return this.t('customers.table.unknownStatus');
    }
    return resolveCustomerStatus(statusName, this.language.lang(), statusName);
  }

  private t(key: string, params?: TranslationParams): string {
    return interpolate(resolveKey(TRANSLATIONS[this.language.lang()], key), params);
  }
}

/** One entry per filled slot, newest first. */
function flattenNotes(rows: CustomerNoteResponse[]): AuthoredNote[] {
  const out: AuthoredNote[] = [];
  for (const r of rows ?? []) {
    const push = (slot: NoteSlot, text: string | null, author: string | null) => {
      if (text?.trim()) out.push({ key: `${r.id}-${slot}`, slot, text: text.trim(), author: author?.trim() || null, at: r.createdAt ?? null });
    };
    push('marketing', r.noteMarketing, r.noteMarketingName);
    push('sales', r.noteSales, r.noteSalesName);
    push('support', r.noteSupport, r.noteSupportName);
  }
  return out.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
}
