import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { roleLabel } from '../../../../../core/constants/roles.const';
import { UserRole } from '../../../../../core/models/auth.model';
import { RbacService } from '../../../../../core/data/rbac.gateway';
import { ApiError } from '../../../../../core/models/api-response.model';
import {
  AppRole,
  CatalogGroup,
  DEPARTMENTS,
  Department,
  PermissionAction,
  PermissionCatalog,
  PermissionCode,
  RoleInput,
} from '../../../../../core/models/rbac.model';
import { LanguageService } from '../../../../../core/services/language.service';
import { ToastService } from '../../../../../core/services/toast.service';
import { TRANSLATIONS, resolveKey } from '../../../../../core/i18n';
import { TranslatePipe } from '../../../../../shared/pipes/translate.pipe';

type Mode = 'add' | 'edit';

/**
 * Create or edit a role and its permissions as a resource × action grid.
 * The admin ticks view/create/edit/delete/print/export per section; Admin and
 * other system roles keep their name but their codes are editable (Admin stays
 * full). Runs against `RbacService` — mock now, real backend after the flip.
 */
@Component({
  selector: 'app-role-editor-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './role-editor-dialog.component.html',
  styleUrl: './role-editor-dialog.component.scss',
})
export class RoleEditorDialogComponent implements OnInit {
  @Input({ required: true }) mode!: Mode;
  @Input() catalog!: PermissionCatalog;
  /** Required in edit mode. */
  @Input() roleId: string | null = null;

  @Output() saved = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  private readonly rbac = inject(RbacService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LanguageService);

  readonly departments = DEPARTMENTS;

  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly isSystem = signal(false);
  readonly isAdminRole = signal(false);
  readonly roleName = signal<string>('');

  readonly displayNameAr = signal('');
  readonly displayNameEn = signal('');
  readonly department = signal<Department | null>(null);
  readonly isManager = signal(false);

  /** The set of granted `resource.action` codes being edited. */
  private readonly granted = signal<Set<PermissionCode>>(new Set());

  readonly title = computed(() =>
    this.mode === 'add' ? 'settings.roles.editor.addTitle' : 'settings.roles.editor.editTitle',
  );
  readonly grantedCount = computed(() => this.granted().size);

  get groups(): CatalogGroup[] {
    return this.catalog?.groups ?? [];
  }

  ngOnInit(): void {
    if (this.mode === 'edit' && this.roleId) {
      this.loading.set(true);
      this.rbac.gateway.role(this.roleId).subscribe({
        next: (r) => this.hydrate(r),
        error: (e) => {
          this.loading.set(false);
          this.toast.error(this.msg(e, 'settings.roles.editor.loadFailed'));
          this.cancel.emit();
        },
      });
    }
  }

  private hydrate(r: AppRole): void {
    this.isSystem.set(r.isSystem);
    this.isAdminRole.set(r.name === 'Admin');
    this.roleName.set(r.name);
    this.displayNameAr.set(r.displayNameAr);
    this.displayNameEn.set(r.displayNameEn);
    this.department.set(r.department);
    this.isManager.set(r.isManager);
    this.granted.set(new Set(r.permissions));
    this.loading.set(false);
  }

  // ── grid helpers ──

  label(ar: string, en: string): string {
    return this.lang.lang() === 'en' ? en : ar;
  }

  departmentLabel(dept: string): string {
    return roleLabel(dept as UserRole, this.lang.lang());
  }

  /** Human label for an action key, from the catalog's `actionLabels`. */
  actionLabel(action: string): string {
    const l = this.catalog?.actionLabels?.find((x) => x.key === action);
    if (l) return this.lang.lang() === 'en' ? l.labelEn : l.labelAr;
    return action;
  }

  private resourceActions(resource: string): string[] {
    for (const g of this.groups) {
      const r = g.resources.find((x) => x.key === resource);
      if (r) return r.actions;
    }
    return [];
  }

  has(resource: string, action: PermissionAction): boolean {
    return this.granted().has(`${resource}.${action}`);
  }

  toggle(resource: string, action: PermissionAction): void {
    if (this.isAdminRole()) return; // Admin stays full
    const code = `${resource}.${action}`;
    const next = new Set(this.granted());
    if (next.has(code)) {
      next.delete(code);
    } else {
      next.add(code);
      // Checking any action on a resource that has `view` also checks view (UI only).
      if (action !== 'view' && this.resourceActions(resource).includes('view')) {
        next.add(`${resource}.view`);
      }
    }
    this.granted.set(next);
  }

  /** Whole-row toggle for a resource (all its actions on/off). */
  rowAllOn(resource: string, actions: PermissionAction[]): boolean {
    return actions.every((a) => this.granted().has(`${resource}.${a}`));
  }

  toggleRow(resource: string, actions: PermissionAction[]): void {
    if (this.isAdminRole()) return;
    const next = new Set(this.granted());
    const allOn = this.rowAllOn(resource, actions);
    for (const a of actions) {
      const code = `${resource}.${a}`;
      if (allOn) next.delete(code);
      else next.add(code);
    }
    this.granted.set(next);
  }

  /** Whole-group toggle (every resource/action in a group). */
  toggleGroup(group: CatalogGroup, on: boolean): void {
    if (this.isAdminRole()) return;
    const next = new Set(this.granted());
    for (const r of group.resources) {
      for (const a of r.actions) {
        const code = `${r.key}.${a}`;
        if (on) next.add(code);
        else next.delete(code);
      }
    }
    this.granted.set(next);
  }

  groupAllOn(group: CatalogGroup): boolean {
    return group.resources.every((r) => r.actions.every((a) => this.granted().has(`${r.key}.${a}`)));
  }

  // ── save ──

  submit(): void {
    if (this.isAdminRole()) {
      // Nothing to change in codes; only labels.
    }
    if (!this.displayNameAr().trim() || !this.displayNameEn().trim()) {
      this.toast.error(this.t('settings.roles.editor.nameRequired'));
      return;
    }
    const input: RoleInput = {
      displayNameAr: this.displayNameAr().trim(),
      displayNameEn: this.displayNameEn().trim(),
      department: this.department() || null,
      isManager: this.isManager(),
      permissions: Array.from(this.granted()),
    };
    this.submitting.set(true);
    const op$ =
      this.mode === 'add'
        ? this.rbac.gateway.createRole(input)
        : this.rbac.gateway.updateRole(this.roleId!, input);
    op$.subscribe({
      next: () => {
        this.submitting.set(false);
        this.toast.success(this.t('settings.roles.editor.saved'));
        this.saved.emit();
      },
      error: (e) => {
        this.submitting.set(false);
        this.toast.error(this.msg(e, 'settings.roles.editor.saveFailed'));
      },
    });
  }

  onBackdrop(ev: MouseEvent): void {
    if (ev.target === ev.currentTarget) this.cancel.emit();
  }

  private t(key: string): string {
    return resolveKey(TRANSLATIONS[this.lang.lang()], key);
  }

  private msg(e: unknown, fallbackKey: string): string {
    const err = e as ApiError;
    return err?.message || this.t(fallbackKey);
  }
}
