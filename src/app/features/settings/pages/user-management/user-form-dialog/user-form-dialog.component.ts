import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ALL_ROLES, roleLabel } from '../../../../../core/constants/roles.const';
import { UserRole } from '../../../../../core/models/auth.model';
import { AppRoleSummary } from '../../../../../core/models/rbac.model';
import { RbacService } from '../../../../../core/data/rbac.gateway';
import { isManagerRole } from '../../../../../core/utils/role-access.util';
import { TRANSLATIONS, resolveKey } from '../../../../../core/i18n';
import { ApiError } from '../../../../../core/models/api-response.model';
import {
  AddUserRequest,
  AppUser,
  UpdateUserRequest,
} from '../../../../../core/models/user.model';
import { LanguageService } from '../../../../../core/services/language.service';
import { ToastService } from '../../../../../core/services/toast.service';
import { UsersService } from '../../../../../core/services/users.service';
import { MarketingCoreService } from '../../../../marketing/data/core.gateway';
import { MARKETING_TITLES, MarketingTitle } from '../../../../marketing/models/common.models';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { FormErrorComponent } from '../../../../../shared/components/form-error/form-error.component';
import { TranslatePipe } from '../../../../../shared/pipes/translate.pipe';

type Mode = 'add' | 'edit';

@Component({
  selector: 'app-user-form-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TranslatePipe, FormErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-form-dialog.component.html',
  styleUrl: './user-form-dialog.component.scss',
})
export class UserFormDialogComponent implements OnChanges, OnInit {
  @Input({ required: true }) mode!: Mode;
  /** Required in edit mode. */
  @Input() user: AppUser | null = null;

  /** Emitted after a successful add/update — host should reload the list. */
  @Output() close = new EventEmitter<void>();
  /** User cancelled / clicked the backdrop. */
  @Output() cancel = new EventEmitter<void>();

  /**
   * Roles come from the RBAC service (system + admin-created custom roles),
   * falling back to the bundled list until they load. Each option's value is
   * the role's technical `name` (what the user's `role` string stores); the
   * `roleId` is used after save to bind the user to the role in RBAC.
   */
  private readonly apiRoles = signal<AppRoleSummary[]>([]);
  readonly roles = computed<AppRoleSummary[]>(() => {
    const fromApi = this.apiRoles();
    if (fromApi.length) return fromApi;
    // bundled fallback (system roles only) as pseudo-summaries
    return ALL_ROLES.filter((r) => r !== 'Client').map((r) => ({
      id: `sys-${r}`, name: r, displayNameAr: roleLabel(r as UserRole, 'ar'), displayNameEn: roleLabel(r as UserRole, 'en'),
      isSystem: true, isManager: isManagerRole(r), department: null, usersCount: 0, permissionsCount: 0,
    }));
  });
  /** Staff system roles, department managers, and custom roles — three groups. */
  readonly staffRoles = computed(() => this.roles().filter((r) => r.isSystem && !isManagerRole(r.name)));
  readonly managerRoles = computed(() => this.roles().filter((r) => r.isSystem && isManagerRole(r.name)));
  readonly customRoles = computed(() => this.roles().filter((r) => !r.isSystem));

  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  private readonly fb = inject(FormBuilder);
  private readonly users = inject(UsersService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LanguageService);
  private readonly marketingCore = inject(MarketingCoreService);
  private readonly rbac = inject(RbacService);

  /** Marketing job titles offered next to the "Marketing" role (the manager's title is fixed by its role). */
  readonly marketingTitles: readonly MarketingTitle[] = MARKETING_TITLES.filter((t) => t !== 'MarketingManager');
  /** The title the user had when the dialog opened (edit) — only changed titles are sent. */
  private initialTitle: MarketingTitle | null = null;

  /**
   * Reactive form. `password` is add-only; `role` / `address` / `specialty` now
   * apply to both add and edit (the update endpoint accepts them). Validators
   * that only apply in add mode are toggled in `ngOnChanges`.
   */
  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.minLength(6)]],
    role: ['Sales' as string, [Validators.required]],
    address: ['', [Validators.required]],
    specialty: [''],
    password: [''],
    marketingTitle: ['MarketingStaff' as MarketingTitle],
  });

  /** The title picker shows only for the plain Marketing role. */
  readonly role = signal<string>('Sales');
  readonly showTitle = computed(() => this.role() === 'Marketing');

  ngOnInit(): void {
    this.form.controls.role.valueChanges.subscribe((r) => this.role.set(r));
    // System + admin-created custom roles (RBAC). Falls back to the bundled list on error.
    this.rbac.gateway.roles().subscribe({
      next: (roles) => this.apiRoles.set(roles ?? []),
      error: () => undefined,
    });
  }

  /** The role id for the role name currently selected — used to bind the user in RBAC. */
  private roleIdFor(name: string): string | null {
    return this.roles().find((r) => r.name === name)?.id ?? null;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ('mode' in changes || 'user' in changes) {
      this.errorMessage.set(null);
      this.submitting.set(false);

      this.form.reset({
        fullName: this.user?.fullName ?? '',
        email: this.user?.email ?? '',
        phone: this.user?.phone ?? '',
        role: (this.user?.role as string) || 'Sales',
        address: this.user?.address ?? '',
        specialty: this.user?.specialty ?? '',
        password: '',
        marketingTitle: 'MarketingStaff',
      });
      this.role.set(this.form.controls.role.value);
      this.initialTitle = null;
      // Edit: preselect the member's current marketing title.
      if (this.mode === 'edit' && this.user?.role === 'Marketing') {
        const id = this.user.userId;
        this.marketingCore.gateway.members().subscribe({
          next: (list) => {
            const t = list.find((m) => m.id === id)?.title ?? null;
            this.initialTitle = t;
            if (t && t !== 'MarketingManager') this.form.controls.marketingTitle.setValue(t);
          },
          error: () => undefined,
        });
      }

      // Password is required only when creating.
      const passwordC = this.form.controls.password;
      if (this.mode === 'add') {
        passwordC.setValidators([Validators.required, Validators.minLength(6)]);
      } else {
        passwordC.clearValidators();
      }
      passwordC.updateValueAndValidity({ emitEvent: false });
    }
  }

  submit(): void {
    if (this.submitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.submitting.set(true);

    if (this.mode === 'add') {
      const v = this.form.getRawValue();
      const payload: AddUserRequest = {
        fullName: v.fullName.trim(),
        address: v.address.trim(),
        password: v.password,
        email: v.email.trim(),
        phoneNumber: v.phone.trim(),
        role: v.role,
        specialty: v.specialty.trim(),
      };
      this.users
        .add(payload)
        .pipe(
          switchMap((res) => {
            const id = this.idFrom(res, payload.email);
            return this.applyRbacRole(id, payload.email, v.role).pipe(
              switchMap(() => this.applyTitle(id, payload.email, v.role, v.marketingTitle)),
            );
          }),
        )
        .subscribe({
        next: (titleOk) => {
          this.submitting.set(false);
          this.toast.success(this.t('settings.users.messages.added'));
          if (!titleOk) this.toast.warning(this.t('settings.users.addDialog.titleFailed'));
          this.close.emit();
        },
        error: (err: ApiError) => {
          this.submitting.set(false);
          this.errorMessage.set(err?.message ?? null);
        },
      });
      return;
    }

    if (!this.user) return;
    const v = this.form.getRawValue();
    const payload: UpdateUserRequest = {
      email: v.email.trim(),
      phone: v.phone.trim(),
      fullName: v.fullName.trim(),
      role: v.role,
      address: v.address.trim(),
      specialty: v.specialty.trim(),
    };
    const userId = this.user.userId;
    const titleChanged = v.marketingTitle !== this.initialTitle;
    this.users
      .update(userId, payload)
      .pipe(
        switchMap(() => this.applyRbacRole(userId, payload.email, v.role)),
        switchMap(() => (titleChanged ? this.applyTitle(userId, payload.email, v.role, v.marketingTitle) : of(true))),
      )
      .subscribe({
      next: (titleOk) => {
        this.submitting.set(false);
        this.toast.success(this.t('settings.users.messages.updated'));
        if (!titleOk) this.toast.warning(this.t('settings.users.addDialog.titleFailed'));
        this.close.emit();
      },
      error: (err: ApiError) => {
        this.submitting.set(false);
        this.errorMessage.set(err?.message ?? null);
      },
    });
  }

  /**
   * Sets the marketing title (`PUT Marketing/team/{id}/title`) for a plain
   * Marketing user. Resolves `true` when nothing was needed or it worked — a
   * failure never undoes the saved user, it only warns.
   */
  private applyTitle(userId: string | null, email: string, role: string, title: MarketingTitle): Observable<boolean> {
    if (role !== 'Marketing') return of(true);
    const id$ = userId
      ? of(userId)
      : this.users.list(true).pipe(map((all) => all.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.userId ?? null));
    return id$.pipe(
      switchMap((id) => (id ? this.marketingCore.gateway.setTitle(id, title).pipe(map(() => true)) : of(false))),
      catchError(() => of(false)),
    );
  }

  /**
   * Binds the user to their role in RBAC (`PUT Auth/users/{id}/role`) so
   * `permissions/me` reflects the admin's choice — needed for custom roles,
   * harmless for system roles. Never fails the save; a problem is logged only.
   */
  private applyRbacRole(userId: string | null, email: string, roleName: string): Observable<boolean> {
    const roleId = this.roleIdFor(roleName);
    if (!roleId) return of(true); // unknown (e.g. bundled fallback) — the `role` string already carries it
    const id$ = userId
      ? of(userId)
      : this.users.list(true).pipe(map((all) => all.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.userId ?? null));
    return id$.pipe(
      switchMap((id) => (id ? this.rbac.gateway.setUserRole(id, roleId).pipe(map(() => true)) : of(false))),
      catchError(() => of(false)),
    );
  }

  /** The add endpoint may echo the new user (`userId` / `id`) — otherwise we look it up by email. */
  private idFrom(res: unknown, _email: string): string | null {
    const r = (res ?? {}) as { userId?: string; id?: string; data?: { userId?: string; id?: string } };
    return r.userId ?? r.id ?? r.data?.userId ?? r.data?.id ?? null;
  }

  titleLabel(title: string): string {
    return this.t(`marketing.enums.MarketingTitle.${title}`);
  }

  onBackdropClick(): void {
    if (this.submitting()) return;
    this.cancel.emit();
  }

  isInvalid(ctrl: AbstractControl): boolean {
    return ctrl.invalid && (ctrl.dirty || ctrl.touched);
  }

  /** Inline translation helper. */
  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.lang.lang()], key);
  }

  roleLabelFor(role: AppRoleSummary): string {
    // Custom roles carry their own display name; system roles use the i18n labels.
    if (!role.isSystem) return this.lang.lang() === 'en' ? role.displayNameEn : role.displayNameAr;
    return roleLabel(role.name as UserRole, this.lang.lang());
  }
}
