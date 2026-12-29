import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { FOLLOW_UP_QUEUES, FOLLOW_UP_SORTS, FollowUpFilterParams, FollowUpQueue, FollowUpSort } from '../models/customer-follow-up.models';

export interface ListPosition {
  queue: FollowUpQueue;
  sort: FollowUpSort;
  filters: FollowUpFilterParams;
  pageIndex: number;
  pageSize: number;
}

/** Remembers where the user was in the list, for this browser tab, so coming back from a contract resumes there. */
@Injectable({ providedIn: 'root' })
export class ListMemoryService {
  private readonly auth = inject(AuthService);

  read(): ListPosition | null {
    try {
      const saved = JSON.parse(sessionStorage.getItem(this.key()) ?? 'null') as ListPosition | null;
      const valid =
        !!saved && FOLLOW_UP_QUEUES.includes(saved.queue) && FOLLOW_UP_SORTS.includes(saved.sort) && saved.pageIndex >= 1 && saved.pageSize >= 1 && !!saved.filters;
      return valid ? saved : null;
    } catch {
      return null;
    }
  }

  write(position: ListPosition): void {
    try {
      sessionStorage.setItem(this.key(), JSON.stringify(position));
    } catch {
      // Storage blocked or full: the list just starts fresh next time.
    }
  }

  private key(): string {
    return `customerFollowUps.position.${this.auth.currentUser()?.userId ?? 'anonymous'}`;
  }
}
