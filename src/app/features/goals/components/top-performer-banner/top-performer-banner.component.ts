import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../../core/services/language.service';
import { formatMonthLabel, localeFor } from '../../../../core/utils/cairo-time.util';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { TopPerformerStore } from '../../state/top-performer.store';

const DISMISS_KEY = 'crm.topPerformer.dismissed';

/**
 * Slim strip pinned above every page: "Top performer of November — Ahmed · 120 pts".
 *
 * Product rules:
 *   - Shown to every staff role except developers (`TOP_PERFORMER_AUDIENCE`).
 *   - Hidden while nobody has earned a point this month.
 *   - Closing hides it only until the crown changes hands (or the month
 *     changes) — remembered per browser in localStorage.
 *   - "View board" only for roles that can open `/goals/leaderboard`.
 */
@Component({
  selector: 'app-top-performer-banner',
  standalone: true,
  imports: [RouterLink, TranslatePipe, UserAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './top-performer-banner.component.html',
  styleUrl: './top-performer-banner.component.scss',
})
export class TopPerformerBannerComponent implements OnInit {
  protected readonly store = inject(TopPerformerStore);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly dismissedKey = signal<string | null>(readDismissed());

  /** Identity of what's on screen — a new leader or month re-shows the strip. */
  private readonly signature = computed(() => {
    const ids = this.store.leaders().map((l) => l.userId).sort().join(',');
    return ids ? `${this.store.month()}|${ids}` : null;
  });

  protected readonly visible = computed(
    () => this.store.inAudience() && !!this.signature() && this.signature() !== this.dismissedKey(),
  );

  /** Others tied for first, shown as "+N". */
  protected readonly tiedOthers = computed(() => Math.max(0, this.store.leaders().length - 1));

  protected readonly monthLabel = computed(() =>
    formatMonthLabel(this.store.month(), localeFor(this.language.lang())).split(' ')[0],
  );

  protected readonly points = computed(() => {
    const pts = this.store.leader()?.totalPoints ?? 0;
    return pts.toLocaleString(this.language.lang() === 'ar' ? 'ar-EG' : 'en-US', { maximumFractionDigits: 1 });
  });

  ngOnInit(): void {
    this.store.connect(this.destroyRef);
  }

  protected dismiss(): void {
    const sig = this.signature();
    if (!sig) return;
    this.dismissedKey.set(sig);
    try {
      localStorage.setItem(DISMISS_KEY, sig);
    } catch {
      /* private mode — dismissal just won't survive a reload */
    }
  }
}

function readDismissed(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}
