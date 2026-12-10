import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { MarketingPermission } from '../marketing.permissions';
import { MarketingAccessStore } from './marketing-access.store';

/**
 * `*appCan="'content.approve'"` — renders only when the caller holds the
 * code. An array means "any of": `*appCan="['budget.manage', 'budget.approve']"`.
 */
@Directive({
  selector: '[appCan]',
  standalone: true,
})
export class MarketingCanDirective {
  private readonly tpl = inject(TemplateRef<unknown>);
  private readonly vcr = inject(ViewContainerRef);
  private readonly access = inject(MarketingAccessStore);

  readonly appCan = input.required<MarketingPermission | readonly MarketingPermission[]>();

  private shown = false;

  constructor() {
    effect(() => {
      const codes = this.appCan();
      const list = (Array.isArray(codes) ? codes : [codes]) as MarketingPermission[];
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
