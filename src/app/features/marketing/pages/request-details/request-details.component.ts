import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { cairoToday } from '../../../../core/utils/cairo-time.util';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { CairoDatePipe } from '../../../../shared/pipes/cairo-date.pipe';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MktAttachmentsComponent } from '../../components/attachments/attachments.component';
import { MktRequestFormDialogComponent } from '../../components/request-form-dialog/request-form-dialog.component';
import { MktStatusChipComponent } from '../../components/status-chip/status-chip.component';
import { MktUserPickerComponent } from '../../components/user-picker/user-picker.component';
import { MarketingRequestsService, REQUEST_TRANSITIONS } from '../../data/requests.gateway';
import { Attachment, MarketingRequest, RequestTimelineAction } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf } from '../../utils/marketing-error.util';

type ActionDialog = 'accept' | 'deliver' | 'reject' | 'cancel' | null;

const ACTION_ICONS: Record<RequestTimelineAction, string> = {
  Created: 'fa-solid fa-paper-plane',
  Updated: 'fa-solid fa-pen',
  Accepted: 'fa-solid fa-handshake',
  Started: 'fa-solid fa-play',
  Delivered: 'fa-solid fa-circle-check',
  Rejected: 'fa-solid fa-circle-xmark',
  Cancelled: 'fa-solid fa-ban',
  Commented: 'fa-regular fa-comment',
};

/** `/marketing/requests/:id` — §11: the request, its actions and its timeline. */
@Component({
  selector: 'app-mkt-request-details',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    MockRibbonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalComponent,
    UserAvatarComponent,
    CairoDatePipe,
    TimeAgoPipe,
    TranslatePipe,
    MktStatusChipComponent,
    MktAttachmentsComponent,
    MktUserPickerComponent,
    MktRequestFormDialogComponent,
  ],
  templateUrl: './request-details.component.html',
  styleUrl: './request-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestDetailsComponent implements OnInit {
  private readonly requests = inject(MarketingRequestsService);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly id = Number(this.route.snapshot.paramMap.get('id'));
  readonly icons = ACTION_ICONS;
  readonly today = cairoToday();

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly notFound = signal(false);
  readonly request = signal<MarketingRequest | null>(null);
  readonly busy = signal(false);

  readonly editOpen = signal(false);
  readonly dialog = signal<ActionDialog>(null);
  readonly fieldErrors = signal<Record<string, string[]>>({});

  // action form state
  readonly assigneeId = signal<string | null>(null);
  readonly dueDate = signal('');
  readonly note = signal('');
  readonly deliverables = signal<Attachment[]>([]);
  readonly comment = signal('');

  readonly isWorker = computed(() => {
    const r = this.request();
    return !!r && (r.permissions.canManage || r.assignee?.id === this.auth.currentUser()?.userId);
  });
  readonly can = computed(() => {
    const r = this.request();
    const next = r ? REQUEST_TRANSITIONS[r.status] : [];
    return {
      // The manager OR the chosen employee (canAccept) may accept.
      accept: !!r?.permissions.canAccept,
      reject: !!r?.permissions.canManage && next.includes('Rejected'),
      start: this.isWorker() && r?.status === 'Accepted',
      deliver: this.isWorker() && next.includes('Delivered'),
      cancel: !!r?.permissions.canCancel,
      edit: !!r?.permissions.canEdit,
    };
  });
  /** The accept dialog shows the employee picker only for a manager. */
  readonly acceptAsManager = computed(() => !!this.request()?.permissions.canManage);
  readonly hasActions = computed(() => Object.values(this.can()).some(Boolean));
  readonly timeline = computed(() => [...(this.request()?.timeline ?? [])].reverse());

  ngOnInit(): void {
    if (!this.id) {
      this.notFound.set(true);
      this.loading.set(false);
      return;
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.requests.gateway
      .get(this.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.request.set(r);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          const status = (err as { status?: number })?.status;
          if (status === 404 || status === 403) this.notFound.set(true);
          else this.error.set(this.feedback.message(err));
        },
      });
  }

  fieldError(key: string): string | null {
    return this.fieldErrors()[key]?.[0] ?? null;
  }

  openDialog(kind: Exclude<ActionDialog, null>): void {
    const r = this.request();
    this.fieldErrors.set({});
    this.note.set('');
    this.assigneeId.set(r?.assignee?.id ?? null);
    this.dueDate.set(r?.dueDate ?? '');
    this.deliverables.set([]);
    this.dialog.set(kind);
  }

  start(): void {
    this.run(this.requests.gateway.start(this.id), 'marketing.requests.done.started');
  }

  submitDialog(): void {
    const kind = this.dialog();
    const note = this.note().trim() || null;
    switch (kind) {
      case 'accept': {
        const r = this.request();
        // Manager assigns (picker required when the request has no assignee yet);
        // the chosen employee accepts for themselves and sends no assigneeId.
        if (this.acceptAsManager()) {
          const assigneeId = this.assigneeId() || r?.assignee?.id || null;
          if (!assigneeId) {
            this.fieldErrors.set({ assigneeId: [this.feedback.t('marketing.common.required')] });
            return;
          }
          this.run(this.requests.gateway.accept(this.id, { assigneeId, dueDate: this.dueDate() || null, note }), 'marketing.requests.done.accepted');
        } else {
          this.run(this.requests.gateway.accept(this.id, { assigneeId: null, dueDate: this.dueDate() || null, note }), 'marketing.requests.done.accepted');
        }
        break;
      }
      case 'deliver':
        this.run(this.requests.gateway.deliver(this.id, { note, attachmentIds: this.deliverables().map((a) => a.id) }), 'marketing.requests.done.delivered');
        break;
      case 'reject':
        if ((note ?? '').length < 3) {
          this.fieldErrors.set({ reason: [this.feedback.t('marketing.requests.reasonMin')] });
          return;
        }
        this.run(this.requests.gateway.reject(this.id, note!), 'marketing.requests.done.rejected');
        break;
      case 'cancel':
        this.run(this.requests.gateway.cancel(this.id, note), 'marketing.requests.done.cancelled');
        break;
    }
  }

  sendComment(): void {
    const text = this.comment().trim();
    if (!text || this.busy()) return;
    this.run(this.requests.gateway.comment(this.id, text), null, () => this.comment.set(''));
  }

  onEdited(r: MarketingRequest): void {
    this.editOpen.set(false);
    this.request.set(r);
  }

  back(): void {
    void this.router.navigate(['/marketing/requests']);
  }

  private run(call: Observable<MarketingRequest>, successKey: string | null, after?: () => void): void {
    this.busy.set(true);
    this.fieldErrors.set({});
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.request.set(r);
        this.dialog.set(null);
        after?.();
        if (successKey) this.feedback.success(successKey);
      },
      error: (err) => {
        this.busy.set(false);
        this.fieldErrors.set(fieldErrorsOf(err));
        this.feedback.error(err);
        if ((err as { status?: number })?.status === 409) this.load();
      },
    });
  }
}
