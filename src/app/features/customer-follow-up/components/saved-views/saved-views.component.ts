import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { FollowUpFilterParams, FollowUpQueue, FollowUpSort } from '../../models/customer-follow-up.models';
import { SAVED_VIEW_NAME_MAX, SavedView, SavedViewsService } from '../../state/saved-views.service';

/** Named filter sets: apply with a tap, or save the current one. */
@Component({
  selector: 'app-saved-views',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './saved-views.component.html',
  styleUrl: './saved-views.component.scss',
})
export class SavedViewsComponent {
  protected readonly store = inject(SavedViewsService);

  readonly queue = input.required<FollowUpQueue>();
  readonly sort = input.required<FollowUpSort>();
  readonly filters = input.required<FollowUpFilterParams>();
  readonly applied = output<SavedView>();

  protected readonly nameMax = SAVED_VIEW_NAME_MAX;
  protected readonly naming = signal(false);
  protected readonly name = signal('');

  protected save(): void {
    const name = this.name().trim();
    if (!name) return;
    this.store.add({ name, queue: this.queue(), sort: this.sort(), filters: this.filters() });
    this.close();
  }

  protected close(): void {
    this.naming.set(false);
    this.name.set('');
  }
}
