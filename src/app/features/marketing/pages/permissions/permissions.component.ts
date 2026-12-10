import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingCoreService } from '../../data/core.gateway';
import { PERMISSION_GROUPS, PermissionGroup, MarketingPermission } from '../../marketing.permissions';
import { MarketingTitle, PermissionsMatrix } from '../../models';
import { MarketingAccessStore } from '../../state/marketing-access.store';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';

interface MatrixGroup {
  group: PermissionGroup;
  rows: { code: MarketingPermission; byTitle: Record<string, boolean>; mine: boolean }[];
}

/** `/marketing/permissions` — §3: the fixed server matrix (read-only) + "what I can do". */
@Component({
  selector: 'app-mkt-permissions',
  standalone: true,
  imports: [PageHeaderComponent, MockRibbonComponent, LoadErrorComponent, TranslatePipe],
  templateUrl: './permissions.component.html',
  styleUrl: './permissions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingPermissionsComponent implements OnInit {
  private readonly core = inject(MarketingCoreService);
  private readonly access = inject(MarketingAccessStore);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly matrix = signal<PermissionsMatrix | null>(null);

  readonly myTitle = this.access.title;
  readonly myCount = computed(() => this.access.permissions().size);
  readonly titles = computed<MarketingTitle[]>(() => this.matrix()?.titles.map((t) => t.title) ?? []);

  readonly groups = computed<MatrixGroup[]>(() => {
    const m = this.matrix();
    if (!m) return [];
    const mine = this.access.permissions();
    const sets = new Map(m.titles.map((t) => [t.title, new Set(t.permissions)]));
    return PERMISSION_GROUPS.map((group) => ({
      group,
      rows: m.permissions
        .filter((p) => p.group === group)
        .map((p) => ({
          code: p.code,
          mine: mine.has(p.code),
          byTitle: Object.fromEntries(m.titles.map((t) => [t.title, !!sets.get(t.title)?.has(p.code)])),
        })),
    })).filter((g) => g.rows.length);
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.core.gateway
      .matrix()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (m) => {
          this.matrix.set(m);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(this.feedback.message(err));
          this.loading.set(false);
        },
      });
  }

  /** i18n key segment for a code (`campaigns.view` → `campaigns_view`). */
  key(code: string): string {
    return code.replace('.', '_');
  }
}
