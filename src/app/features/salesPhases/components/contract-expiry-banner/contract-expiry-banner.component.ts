import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, debounceTime, filter, map, merge, switchMap, timer } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { NotificationsStore } from '../../../../core/services/notifications.store';
import { isContractNotification } from '../../../../shared/models/notifications/notification.model';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { ContractsService } from '../../services/contracts.service';

const DISMISS_KEY = 'crm.contractExpiry.dismissed';
const REFRESH_MS = 15 * 60_000;

/**
 * Slim strip above every page: "N contracts are about to expire" (expired ones
 * are not counted). Admin / sales manager see the whole team, a rep their own —
 * the server scopes `ContractStatistics`. Dismissing hides it until the count
 * changes or the next day. Refreshes every 15 min and on contract notifications.
 */
@Component({
  selector: 'app-contract-expiry-banner',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './contract-expiry-banner.component.html',
  styleUrl: './contract-expiry-banner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractExpiryBannerComponent {
  private readonly auth = inject(AuthService);
  private readonly contracts = inject(ContractsService);
  private readonly notifications = inject(NotificationsStore);

  /** Contract notifications reach Admin + sales only. */
  private readonly inAudience = computed(() => {
    const dept = this.auth.department();
    return dept === 'Admin' || dept === 'Sales';
  });
  protected readonly seesTeam = computed(() => this.auth.seesAllOf('Sales'));

  protected readonly count = signal(0);
  private readonly dismissed = signal<string | null>(readDismissed());

  private readonly signature = computed(() => `${this.auth.currentUser()?.userId ?? ''}:${this.count()}:${today()}`);
  protected readonly visible = computed(() => this.inAudience() && this.count() > 0 && this.dismissed() !== this.signature());

  constructor() {
    const destroyRef = inject(DestroyRef);
    toObservable(this.inAudience)
      .pipe(
        switchMap((yes) =>
          yes
            ? merge(
                timer(1500, REFRESH_MS),
                this.notifications.arrivals$.pipe(
                  filter((list) => list.some((n) => isContractNotification(n))),
                  debounceTime(1000),
                ),
              ).pipe(
                switchMap((tick) =>
                  this.contracts.statistics(typeof tick !== 'number' || tick > 0).pipe(
                    map((s) => s.expiringSoonContracts),
                    catchError(() => EMPTY),
                  ),
                ),
              )
            : EMPTY,
        ),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((n) => this.count.set(n));
  }

  protected dismiss(): void {
    const sig = this.signature();
    this.dismissed.set(sig);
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

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
