import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { StorageService } from '../../../core/services/storage.service';
import { generateUUID } from '../../../shared/utils/uuid.util';
import { FollowUpFilterParams, FollowUpQueue, FollowUpSort } from '../models/customer-follow-up.models';

export interface SavedView {
  id: string;
  name: string;
  queue: FollowUpQueue;
  sort: FollowUpSort;
  filters: FollowUpFilterParams;
}

export const SAVED_VIEWS_MAX = 10;
export const SAVED_VIEW_NAME_MAX = 40;

/** Named filter sets, kept per user in this browser. */
@Injectable({ providedIn: 'root' })
export class SavedViewsService {
  private readonly storage = inject(StorageService);
  private readonly auth = inject(AuthService);

  private readonly key = computed(() => `customerFollowUps.views.${this.auth.currentUser()?.userId ?? 'anonymous'}`);
  private readonly version = signal(0);

  readonly views = computed<SavedView[]>(() => {
    this.version();
    const stored = this.storage.getJson<SavedView[]>(this.key());
    return Array.isArray(stored) ? stored : [];
  });
  readonly isFull = computed(() => this.views().length >= SAVED_VIEWS_MAX);

  add(view: Omit<SavedView, 'id'>): void {
    if (this.isFull()) return;
    this.write([...this.views(), { ...view, id: generateUUID() }]);
  }

  remove(id: string): void {
    this.write(this.views().filter((v) => v.id !== id));
  }

  private write(views: SavedView[]): void {
    this.storage.setJson(this.key(), views);
    this.version.update((v) => v + 1);
  }
}
