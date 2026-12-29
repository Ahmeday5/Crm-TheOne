import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { toTelHref, toWhatsAppHref } from '../../../../core/utils/phone.util';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { TipDirective } from '../../../../shared/directives/tip.directive';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { FollowUpCustomer } from '../../models/customer-follow-up.models';
import { PRIORITY_TONES, STATUS_META } from '../../utils/follow-up-meta.const';
import { ContractSummaryComponent } from '../contract-summary/contract-summary.component';

/** Presentational list: one row per customer, extra contracts unfold in place. */
@Component({
  selector: 'app-follow-up-table',
  standalone: true,
  imports: [
    CairoDatePipe,
    ClampTextDirective,
    ContractSummaryComponent,
    ResponsiveTableDirective,
    TimeAgoPipe,
    TipDirective,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './follow-up-table.component.html',
  styleUrl: './follow-up-table.component.scss',
})
export class FollowUpTableComponent {
  readonly rows = input.required<readonly FollowUpCustomer[]>();
  readonly selection = input.required<ReadonlySet<number>>();
  readonly allSelected = input(false);
  readonly refreshing = input(false);
  readonly canWrite = input(false);
  readonly contractLinks = input(false);
  /** Customer whose tickets are being fetched. */
  readonly ticketsLoadingId = input<number | null>(null);

  readonly opened = output<FollowUpCustomer>();
  readonly logRequested = output<FollowUpCustomer>();
  readonly ticketsRequested = output<FollowUpCustomer>();
  readonly toggled = output<number>();
  readonly pageToggled = output<void>();

  protected readonly statusMeta = STATUS_META;
  protected readonly priorityTones = PRIORITY_TONES;
  protected readonly telHref = toTelHref;
  protected readonly whatsAppHref = toWhatsAppHref;

  private readonly expanded = signal<ReadonlySet<number>>(new Set());

  protected isExpanded(row: FollowUpCustomer): boolean {
    return this.expanded().has(row.customerId);
  }

  /** Anywhere on the row opens the customer, except its own controls and text being selected. */
  protected onRowClick(event: MouseEvent, row: FollowUpCustomer): void {
    const control = (event.target as HTMLElement).closest('a, button, input, label, .ft__check, .ft__note');
    if (control || window.getSelection()?.toString()) return;
    this.opened.emit(row);
  }

  protected toggleContracts(row: FollowUpCustomer): void {
    this.expanded.update((current) => {
      const next = new Set(current);
      if (!next.delete(row.customerId)) next.add(row.customerId);
      return next;
    });
  }
}
