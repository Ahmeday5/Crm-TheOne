import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ManagerBadgeComponent } from '../../../../shared/components/manager-badge/manager-badge.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { TransferSummaryRow } from '../../models/sales-transfers.models';

interface StatusSegment {
  key: string;
  count: number;
  percent: number;
}

/** Status order + tone for the stacked bar (buyers last — they never move). */
const SEGMENTS: readonly { key: string; tone: string }[] = [
  { key: 'New', tone: 'brand' },
  { key: 'Negotiating', tone: 'warning' },
  { key: 'NotBuyer', tone: 'danger' },
  { key: 'Buyer', tone: 'success' },
];

/**
 * The sales team at a glance: one card per rep with what they hold, what's
 * theirs, and what moved in / out. Cards pick the transfer's "from" / "to"
 * and offer the two returns (their customers back to them / what they hold
 * back to its owners).
 */
@Component({
  selector: 'app-team-summary',
  standalone: true,
  imports: [TranslatePipe, UserAvatarComponent, ManagerBadgeComponent],
  templateUrl: './team-summary.component.html',
  styleUrl: './team-summary.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamSummaryComponent {
  readonly rows = input<TransferSummaryRow[]>([]);
  readonly loading = input(false);
  readonly fromId = input<string | null>(null);
  readonly toId = input<string | null>(null);

  readonly pickFrom = output<TransferSummaryRow>();
  readonly pickTo = output<TransferSummaryRow>();
  /** Bring this rep's own customers back from everyone else (`ownerUserId`). */
  readonly returnOwn = output<TransferSummaryRow>();
  /** Send what this rep holds back to its owners (`holderUserId`). */
  readonly returnHeld = output<TransferSummaryRow>();

  protected readonly segmentsDef = SEGMENTS;
  protected readonly skeletons = [1, 2, 3, 4];

  protected readonly totals = computed(() =>
    this.rows().reduce(
      (t, r) => ({
        potential: t.potential + r.potential,
        transferredIn: t.transferredIn + r.transferredIn,
        buyers: t.buyers + r.buyers,
      }),
      { potential: 0, transferredIn: 0, buyers: 0 },
    ),
  );

  protected segments(row: TransferSummaryRow): StatusSegment[] {
    const total = SEGMENTS.reduce((s, d) => s + (row.byStatus[d.key] ?? 0), 0);
    if (!total) return [];
    return SEGMENTS.map((d) => {
      const count = row.byStatus[d.key] ?? 0;
      return { key: d.key, count, percent: (count / total) * 100 };
    }).filter((s) => s.count > 0);
  }

  protected toneOf(key: string): string {
    return SEGMENTS.find((s) => s.key === key)?.tone ?? 'muted';
  }
}
