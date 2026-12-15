import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { RbacService } from '../../../../core/data/rbac.gateway';
import { TRANSLATIONS, resolveKey } from '../../../../core/i18n';
import { ApiError } from '../../../../core/models/api-response.model';
import { AppRoleSummary, PermissionCatalog } from '../../../../core/models/rbac.model';
import { DialogService } from '../../../../core/services/dialog.service';
import { LanguageService } from '../../../../core/services/language.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AccessStore } from '../../../../core/services/access.store';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { RoleEditorDialogComponent } from './role-editor-dialog/role-editor-dialog.component';

const ROLE_META: Record<string, { icon: string; tone: string }> = {
  Admin: { icon: 'fa-solid fa-shield-halved', tone: 'danger' },
  Developer: { icon: 'fa-solid fa-code', tone: 'info' },
  Sales: { icon: 'fa-solid fa-chart-line', tone: 'success' },
  Marketing: { icon: 'fa-solid fa-bullhorn', tone: 'warning' },
  Support: { icon: 'fa-solid fa-headset', tone: 'purple' },
  SalesManager: { icon: 'fa-solid fa-user-tie', tone: 'success' },
  SupportManager: { icon: 'fa-solid fa-user-tie', tone: 'purple' },
  DeveloperManager: { icon: 'fa-solid fa-user-tie', tone: 'info' },
  MarketingManager: { icon: 'fa-solid fa-user-tie', tone: 'warning' },
};

interface EditorState {
  mode: 'add' | 'edit';
  roleId: string | null;
}

/**
 * Roles & permissions — the Admin builds roles and grants per-section
 * (resource) × per-action (view/create/edit/delete/print/export) permissions.
 * The ten system roles are seeded with today's behaviour and can't be deleted
 * (their codes are editable); custom roles are fully managed here.
 *
 * Runs on `RbacService` — the in-memory mock while `CONTRACT_MOCKS.rbac` is on,
 * the real backend after the flip, with no other change.
 */
@Component({
  selector: 'app-roles-permissions',
  standalone: true,
  imports: [CommonModule, TranslatePipe, PageHeaderComponent, LoadErrorComponent, MockRibbonComponent, RoleEditorDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './roles-permissions.component.html',
  styleUrl: './roles-permissions.component.scss',
})
export class RolesPermissionsComponent {
  private readonly rbac = inject(RbacService);
  private readonly lang = inject(LanguageService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);
  private readonly access = inject(AccessStore);

  readonly roles = signal<AppRoleSummary[]>([]);
  readonly catalog = signal<PermissionCatalog | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly editor = signal<EditorState | null>(null);

  readonly systemRoles = computed(() => this.roles().filter((r) => r.isSystem));
  readonly customRoles = computed(() => this.roles().filter((r) => !r.isSystem));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ roles: this.rbac.gateway.roles(), catalog: this.rbac.gateway.catalog() }).subscribe({
      next: ({ roles, catalog }) => {
        this.roles.set(roles ?? []);
        this.catalog.set(catalog);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('load');
      },
    });
  }

  meta(name: string): { icon: string; tone: string } {
    return ROLE_META[name] ?? { icon: 'fa-solid fa-user-shield', tone: 'primary' };
  }

  roleLabel(r: AppRoleSummary): string {
    return this.lang.lang() === 'en' ? r.displayNameEn : r.displayNameAr;
  }

  // ── editor ──

  addRole(): void {
    this.editor.set({ mode: 'add', roleId: null });
  }

  editRole(r: AppRoleSummary): void {
    this.editor.set({ mode: 'edit', roleId: r.id });
  }

  onSaved(): void {
    this.editor.set(null);
    this.load();
    this.access.reload(); // the admin may have changed their own role's codes
  }

  onCancel(): void {
    this.editor.set(null);
  }

  async removeRole(r: AppRoleSummary): Promise<void> {
    if (r.isSystem) return;
    const ok = await this.dialog.confirm({
      title: this.t('settings.roles.delete.title'),
      message: this.t('settings.roles.delete.message').replace('{name}', this.roleLabel(r)),
      confirmText: this.t('common.delete'),
      type: 'danger',
    });
    if (!ok) return;
    this.rbac.gateway.deleteRole(r.id).subscribe({
      next: () => {
        this.toast.success(this.t('settings.roles.delete.done'));
        this.load();
      },
      error: (e: ApiError) => this.toast.error(e?.message || this.t('settings.roles.delete.failed')),
    });
  }

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.lang.lang()], key);
  }
}
