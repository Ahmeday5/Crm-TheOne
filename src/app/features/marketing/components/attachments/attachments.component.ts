import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { LanguageService } from '../../../../core/services/language.service';
import { AssetUrlPipe } from '../../../../shared/pipes/asset-url.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { MarketingCoreService, mediaKindOf, MEDIA_LIMITS } from '../../data/core.gateway';
import { Attachment } from '../../models/common.models';
import { MediaPurpose } from '../../models/core.models';
import { marketingErrorMessage } from '../../utils/marketing-error.util';
import { formatBytes } from '../../utils/marketing-ui.util';

interface Uploading {
  key: string;
  name: string;
  percent: number;
  error: string | null;
}

/**
 * Upload + list for hub attachments (`POST Marketing/media`, §5). Two-way
 * `[(items)]` holds the uploaded `Attachment`s; the form sends their ids.
 * `readonly` = list only (download links).
 */
@Component({
  selector: 'app-mkt-attachments',
  standalone: true,
  imports: [TranslatePipe, AssetUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './attachments.component.html',
  styleUrl: './attachments.component.scss',
})
export class MktAttachmentsComponent {
  private readonly core = inject(MarketingCoreService);
  private readonly lang = inject(LanguageService);

  readonly items = model<Attachment[]>([]);
  readonly purpose = input<MediaPurpose>('Content');
  readonly readonly = input(false);
  readonly accept = input<string>('image/*,video/mp4,video/quicktime,.pdf,.docx,.xlsx,.pptx,.zip');
  readonly max = input(10);
  readonly compact = input(false);

  protected readonly uploading = signal<Uploading[]>([]);
  protected readonly dragOver = signal(false);
  protected readonly formatBytes = formatBytes;

  protected onPick(input: HTMLInputElement): void {
    this.addFiles(Array.from(input.files ?? []));
    input.value = '';
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    this.addFiles(Array.from(e.dataTransfer?.files ?? []));
  }

  protected remove(a: Attachment): void {
    this.items.update((list) => list.filter((x) => x.id !== a.id));
  }

  protected dismiss(key: string): void {
    this.uploading.update((list) => list.filter((u) => u.key !== key));
  }

  protected icon(a: Attachment): string {
    return a.kind === 'Image' ? 'fa-regular fa-image' : a.kind === 'Video' ? 'fa-solid fa-film' : 'fa-regular fa-file-lines';
  }

  private addFiles(files: File[]): void {
    const room = this.max() - this.items().length - this.uploading().filter((u) => !u.error).length;
    for (const file of files.slice(0, Math.max(0, room))) {
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      const kind = mediaKindOf(file.name);
      const isAr = this.lang.lang() === 'ar';
      if (!kind) {
        this.uploading.update((l) => [...l, { key, name: file.name, percent: 0, error: isAr ? 'نوع الملف غير مسموح' : 'File type not allowed' }]);
        continue;
      }
      if (file.size > MEDIA_LIMITS[kind].maxBytes) {
        this.uploading.update((l) => [...l, { key, name: file.name, percent: 0, error: isAr ? 'حجم الملف أكبر من المسموح' : 'File too large' }]);
        continue;
      }
      this.uploading.update((l) => [...l, { key, name: file.name, percent: 0, error: null }]);
      this.core.gateway.upload(file, this.purpose()).subscribe({
        next: (evt) => {
          if (evt.kind === 'progress') {
            this.uploading.update((l) => l.map((u) => (u.key === key ? { ...u, percent: evt.percent } : u)));
          } else {
            this.dismiss(key);
            this.items.update((list) => [...list, evt.data]);
          }
        },
        error: (err) =>
          this.uploading.update((l) => l.map((u) => (u.key === key ? { ...u, error: marketingErrorMessage(err, this.lang.lang()) } : u))),
      });
    }
  }
}
