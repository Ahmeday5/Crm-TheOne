import { ChangeDetectionStrategy, Component, computed, forwardRef, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { AuthService } from '../../../../core/services/auth.service';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { TeamMembersStore } from '../../state/team-members.store';

/**
 * Marketing team picker (`Marketing/team/members`) — a native select so it
 * works on phones, usable with reactive forms (`formControlName`) or
 * `[value]` + `(change)`. Value = user id or `null`.
 */
@Component({
  selector: 'app-mkt-user-picker',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MktUserPickerComponent), multi: true }],
  template: `
    <select class="form-select" [class.form-select-sm]="small()" [disabled]="disabled()" [value]="current() ?? ''"
            (change)="pick($any($event.target).value)" (blur)="onTouched()" [attr.id]="inputId()"
            [attr.aria-label]="(placeholder() || 'marketing.common.user.pick') | translate">
      <option value="">{{ (placeholder() || (allowEmpty() ? 'marketing.common.unassigned' : 'marketing.common.user.pick')) | translate }}</option>
      @for (m of options(); track m.id) {
        <option [value]="m.id">{{ m.fullName }}{{ m.id === meId() ? ' (' + ('marketing.common.user.me' | translate) + ')' : '' }} — {{ 'marketing.enums.MarketingTitle.' + m.title | translate }}</option>
      }
    </select>
  `,
  styles: `:host { display: block; min-width: 0; } :host([hidden]) { display: none; }`,
  // Users who may not list the team (see TeamMembersStore) get no empty picker.
  host: { '[hidden]': '!available()' },
})
export class MktUserPickerComponent implements ControlValueAccessor {
  private readonly store = inject(TeamMembersStore);
  private readonly auth = inject(AuthService);

  readonly placeholder = input<string | null>(null);
  readonly allowEmpty = input(true);
  readonly small = input(false);
  readonly inputId = input<string | null>(null);
  /** Only these ids (e.g. project members). */
  readonly only = input<readonly string[] | null>(null);

  protected readonly current = signal<string | null>(null);
  protected readonly disabled = signal(false);
  protected readonly available = this.store.available;
  protected readonly meId = computed(() => this.auth.currentUser()?.userId ?? null);
  protected readonly options = computed(() => {
    const only = this.only();
    const list = this.store.members();
    return only ? list.filter((m) => only.includes(m.id)) : list;
  });

  private onChange: (v: string | null) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  constructor() {
    this.store.ensure();
  }

  writeValue(v: string | null): void {
    this.current.set(v || null);
  }
  registerOnChange(fn: (v: string | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(d: boolean): void {
    this.disabled.set(d);
  }

  protected pick(v: string): void {
    const value = v || null;
    this.current.set(value);
    this.onChange(value);
  }
}
