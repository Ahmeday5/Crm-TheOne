import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { resolveAssetUrl } from '../../../../core/utils/asset-url.util';
import { MarketingWorkService } from '../../data/work.gateway';
import { Attachment, MarketingTask, MarketingTaskStatus, TaskComment, TASK_STATUSES } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { MktAttachmentsComponent } from '../attachments/attachments.component';

/**
 * Task detail + reply thread (§B.3). The assignee / creator / manager can
 * reply with a note and/or files (not just a status change), mirroring how a
 * request is delivered. Status buttons and the edit button follow the task's
 * own `permissions`.
 */
@Component({
  selector: 'app-mkt-task-detail-dialog',
  standalone: true,
  imports: [FormsModule, DatePipe, ModalComponent, TranslatePipe, UserAvatarComponent, MktAttachmentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-detail-dialog.component.html',
  styleUrl: './task-detail-dialog.component.scss',
})
export class MktTaskDetailDialogComponent {
  private readonly work = inject(MarketingWorkService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input.required<boolean>();
  readonly taskId = input.required<number>();

  /** Ask the host to open the edit form for this task. */
  readonly edit = output<MarketingTask>();
  /** A change happened (status / comment) — host should refresh its list. */
  readonly changed = output<void>();
  readonly closed = output<void>();

  readonly task = signal<MarketingTask | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);

  readonly replyText = signal('');
  readonly replyFiles = signal<Attachment[]>([]);

  /** Delivery dialog (opened when moving to InReview/Completed). */
  readonly deliveryFor = signal<MarketingTaskStatus | null>(null);
  readonly deliveryNote = signal('');
  readonly deliveryFiles = signal<Attachment[]>([]);

  readonly statuses = TASK_STATUSES;
  readonly comments = computed<TaskComment[]>(() => this.task()?.comments ?? []);
  readonly canReply = computed(() => this.task()?.permissions.canComment ?? false);
  readonly canSetStatus = computed(() => this.task()?.permissions.canChangeStatus ?? false);
  readonly hasReply = computed(() => this.replyText().trim().length > 0 || this.replyFiles().length > 0);

  constructor() {
    effect(() => {
      if (this.open() && this.taskId()) {
        untracked(() => this.load());
      }
    });
  }

  private load(): void {
    this.loading.set(true);
    this.replyText.set('');
    this.replyFiles.set([]);
    this.work.gateway
      .task(this.taskId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (t) => {
          this.task.set(t);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.feedback.error(err);
          this.closed.emit();
        },
      });
  }

  assetUrl(url: string): string {
    return resolveAssetUrl(url) ?? url;
  }

  isImage(a: Attachment): boolean {
    return a.kind === 'Image';
  }

  setStatus(status: MarketingTaskStatus): void {
    const t = this.task();
    if (!t || t.status === status || !this.canSetStatus() || this.busy()) return;
    // Moving to review/done opens a delivery dialog (optional note + files).
    if (status === 'InReview' || status === 'Completed') {
      this.deliveryNote.set('');
      this.deliveryFiles.set([]);
      this.deliveryFor.set(status);
      return;
    }
    this.applyStatus(status);
  }

  cancelDelivery(): void {
    this.deliveryFor.set(null);
  }

  confirmDelivery(): void {
    const status = this.deliveryFor();
    if (!status) return;
    this.applyStatus(status, {
      note: this.deliveryNote().trim() || null,
      attachmentIds: this.deliveryFiles().map((a) => a.id),
    });
  }

  private applyStatus(status: MarketingTaskStatus, delivery?: { note: string | null; attachmentIds: number[] }): void {
    const t = this.task();
    if (!t) return;
    this.busy.set(true);
    this.work.gateway
      .setTaskStatus(t.id, status, delivery)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.deliveryFor.set(null);
          this.task.set(updated);
          this.feedback.success('marketing.common.saved');
          this.changed.emit();
        },
        error: (err) => {
          this.busy.set(false);
          this.feedback.error(err);
        },
      });
  }

  sendReply(): void {
    const t = this.task();
    if (!t || !this.hasReply() || this.busy()) return;
    this.busy.set(true);
    this.work.gateway
      .addTaskComment(t.id, { text: this.replyText().trim() || null, attachmentIds: this.replyFiles().map((a) => a.id) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (comment) => {
          this.busy.set(false);
          this.task.update((cur) => (cur ? { ...cur, comments: [...(cur.comments ?? []), comment] } : cur));
          this.replyText.set('');
          this.replyFiles.set([]);
          this.feedback.success('marketing.tasks.replySent');
          this.changed.emit();
        },
        error: (err) => {
          this.busy.set(false);
          this.feedback.error(err);
        },
      });
  }
}
