import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ALL_ROLES, roleLabel } from '../../../../core/constants/roles.const';
import { isManagerRole } from '../../../../core/utils/role-access.util';
import { AppRoleSummary } from '../../../../core/models/rbac.model';
import { RbacService } from '../../../../core/data/rbac.gateway';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { ApiError } from '../../../../core/models/api-response.model';
import { UserRole } from '../../../../core/models/auth.model';
import { AppUser } from '../../../../core/models/user.model';
import { DialogService } from '../../../../core/services/dialog.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ExportColumn } from '../../../../core/services/table-export.service';
import { ToastService } from '../../../../core/services/toast.service';
import { UserDirectoryService } from '../../../../core/services/user-directory.service';
import { UsersService } from '../../../../core/services/users.service';
import { ClampTextDirective } from '../../../../shared/directives/clamp-text.directive';
import { ClickOutsideDirective } from '../../../../shared/directives/click-outside.directive';
import { ResponsiveTableDirective } from '../../../../shared/directives/responsive-table.directive';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { TableToolsComponent } from '../../../../shared/components/table-tools/table-tools.component';
import { UserAvatarComponent } from '../../../../shared/components/user-avatar/user-avatar.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { UserFormDialogComponent } from './user-form-dialog/user-form-dialog.component';

type RoleFilter = 'all' | UserRole | string;

@Component({
  selector: 'app-user-management',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    LoadErrorComponent,
    UserFormDialogComponent,
    ClickOutsideDirective,
    TableToolsComponent,
    EmptyStateComponent,
    ClampTextDirective,
    ResponsiveTableDirective,
    UserAvatarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-management.component.html',
  styleUrl: './user-management.component.scss',
})
export class UserManagementComponent {
  private readonly users = inject(UsersService);
  private readonly directory = inject(UserDirectoryService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);
  private readonly language = inject(LanguageService);
  private readonly rbac = inject(RbacService);

  /** Role options (system + custom) for the filter — from RBAC, falling back to the bundled list. */
  readonly roles = signal<AppRoleSummary[]>(
    ALL_ROLES.filter((r) => r !== 'Client').map((r) => ({
      id: `sys-${r}`, name: r, displayNameAr: roleLabel(r as UserRole, 'ar'), displayNameEn: roleLabel(r as UserRole, 'en'),
      isSystem: true, isManager: isManagerRole(r), department: null, usersCount: 0, permissionsCount: 0,
    })),
  );

  /** Loaded user list (full result from the API). */
  readonly all = signal<AppUser[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);

  /** Filter / search state. */
  searchTerm = '';
  readonly searchSignal = signal('');
  readonly roleFilter = signal<RoleFilter>('all');

  /** Per-row dropdown menu — only one open at a time. */
  readonly openMenuId = signal<string | null>(null);

  /** Add / edit modal state. */
  readonly dialogMode = signal<'add' | 'edit' | null>(null);
  readonly editingUser = signal<AppUser | null>(null);

  /** Filtered list — recomputes on (all, searchSignal, roleFilter) change. */
  readonly visible = computed<AppUser[]>(() => {
    const list = this.all();
    const q = this.searchSignal().trim().toLowerCase();
    const role = this.roleFilter();
    return list.filter((u) => {
      if (q) {
        const hay =
          (u.fullName ?? '').toLowerCase() +
          ' ' +
          u.email.toLowerCase() +
          ' ' +
          (u.phone ?? '').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      // The list endpoint now returns `role`, so filter on it directly.
      if (role !== 'all' && (u.role ?? '') !== role) return false;
      return true;
    });
  });

  /** KPI numbers derived from `all`. */
  readonly kpis = computed(() => {
    const total = this.all().length;
    return {
      total,
      // No `isActive` field on the API yet — assume all loaded users are active.
      active: total,
      inactive: 0,
      rolesCount: this.roles().length,
    };
  });

  ngOnInit(): void {
    this.reload();
    // System + admin-created custom roles for the filter and role labels.
    this.rbac.gateway.roles().subscribe({
      next: (roles) => {
        if (roles?.length) this.roles.set(roles);
      },
      error: () => undefined,
    });
  }

  // ─────────── data loading ───────────

  reload(force = false): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.users.list(force).subscribe({
      next: (rows) => {
        this.all.set(rows);
        this.directory.register(rows);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(this.t('settings.users.messages.loadFailed'));
      },
    });
  }

  // ─────────── search / filter ───────────

  onSearchInput(value: string): void {
    this.searchSignal.set(value);
  }

  onRoleFilterChange(value: RoleFilter): void {
    this.roleFilter.set(value);
  }

  // ─────────── row dropdown ───────────

  toggleMenu(userId: string): void {
    this.openMenuId.update((id) => (id === userId ? null : userId));
  }

  closeMenus(): void {
    this.openMenuId.set(null);
  }

  // ─────────── add / edit ───────────

  openAdd(): void {
    this.editingUser.set(null);
    this.dialogMode.set('add');
    this.closeMenus();
  }

  openEdit(user: AppUser): void {
    this.editingUser.set(user);
    this.dialogMode.set('edit');
    this.closeMenus();
  }

  closeDialog(): void {
    this.dialogMode.set(null);
    this.editingUser.set(null);
  }

  onDialogSuccess(): void {
    this.closeDialog();
    this.reload();
  }

  // ─────────── delete ───────────

  async confirmDelete(user: AppUser): Promise<void> {
    this.closeMenus();
    const ok = await this.dialog.confirm({
      title: this.t('settings.users.deleteDialog.title'),
      message: this.t('settings.users.deleteDialog.message'),
      confirmText: this.t('settings.users.deleteDialog.confirm'),
      cancelText: this.t('settings.users.deleteDialog.cancel'),
      type: 'danger',
    });
    if (!ok) return;

    this.users.delete(user.userId).subscribe({
      next: () => {
        this.toast.success(this.t('settings.users.messages.deleted'));
        this.reload();
      },
      error: (err: ApiError) => {
        if (err?.message) this.toast.error(err.message);
      },
    });
  }

  // ─────────── view helpers ───────────

  displayName(user: AppUser): string {
    return user.fullName ?? user.email;
  }

  displayPhone(user: AppUser): string {
    return user.phone || this.t('settings.users.placeholders.notProvided');
  }

  isManager(role: string | null | undefined): boolean {
    return isManagerRole(role);
  }

  roleLabelFor(role: string | null | undefined): string {
    if (!role) return '';
    // Prefer the RBAC display name (covers custom roles); fall back to i18n labels.
    const match = this.roles().find((r) => r.name === role);
    if (match && !match.isSystem) return this.language.lang() === 'en' ? match.displayNameEn : match.displayNameAr;
    return roleLabel(role as UserRole, this.language.lang());
  }

  // ─────────── export / print ───────────

  get exportColumns(): ExportColumn<AppUser>[] {
    return [
      {
        header: this.t('settings.users.list.col.name'),
        value: (u) => this.displayName(u),
      },
      {
        header: this.t('settings.users.list.col.email'),
        value: (u) => u.email,
      },
      {
        header: this.t('settings.users.list.col.phone'),
        value: (u) => u.phone,
      },
      {
        header: this.t('settings.users.list.col.role'),
        value: (u) => this.roleLabelFor(u.role),
      },
      {
        header: this.t('settings.users.list.col.specialty'),
        value: (u) => u.specialty ?? '',
      },
    ];
  }

  trackById = (_: number, u: AppUser) => u.userId;

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.language.lang()], key);
  }
}
