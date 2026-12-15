import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AccessStore } from '../../core/services/access.store';
import { PermissionCode } from '../../core/models/rbac.model';

/**
 * `*appAllow="'customers.edit'"` — renders only when the signed-in user holds
 * the permission code. An array means "any of":
 * `*appAllow="['contracts.create', 'contracts.edit']"`.
 *
 * The global counterpart of the marketing `*appCan`. The server still enforces
 * every code; this only hides what the user can't do.
 */
@Directive({
  selector: '[appAllow]',
  standalone: true,
})
export class AllowDirective {
  private readonly tpl = inject(TemplateRef<unknown>);
  private readonly vcr = inject(ViewContainerRef);
  private readonly access = inject(AccessStore);

  readonly appAllow = input.required<PermissionCode | readonly PermissionCode[]>();

  private shown = false;

  constructor() {
    effect(() => {
      const value = this.appAllow();
      const list = (Array.isArray(value) ? value : [value]) as PermissionCode[];
      const allowed = this.access.canAny(...list);
      if (allowed && !this.shown) {
        this.vcr.createEmbeddedView(this.tpl);
        this.shown = true;
      } else if (!allowed && this.shown) {
        this.vcr.clear();
        this.shown = false;
      }
    });
  }
}
