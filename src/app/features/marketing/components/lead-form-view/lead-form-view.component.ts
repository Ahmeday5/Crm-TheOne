import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LeadFormAppearance, LeadFormField } from '../../models';

/** Labels of the form chrome itself, in the form's own language (not the CRM's). */
const CHROME = {
  ar: { required: 'مطلوب', choose: 'اختار…', sending: 'جاري الإرسال…', again: 'إرسال تاني', preview: 'معاينة — الإرسال مقفول هنا' },
  en: { required: 'Required', choose: 'Choose…', sending: 'Sending…', again: 'Send another', preview: 'Preview — submitting is disabled here' },
} as const;

/**
 * Renders a lead form (§10) exactly as visitors see it. Used by the builder's
 * live preview (`preview`: inputs work, submit is disabled) and by the public
 * page `/f/:publicKey`. Field values are owned here; the host gets them on
 * submit and feeds back `errors` / `successMessage`.
 */
@Component({
  selector: 'app-mkt-lead-form-view',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './lead-form-view.component.html',
  styleUrl: './lead-form-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MktLeadFormViewComponent {
  readonly fields = input.required<readonly LeadFormField[]>();
  readonly appearance = input.required<LeadFormAppearance>();
  readonly companyName = input<string | null>(null);
  readonly logoUrl = input<string | null>(null);
  readonly preview = input(false);
  readonly submitting = input(false);
  /** Field errors keyed by field `key`, plus `_form` for a general one. */
  readonly errors = input<Record<string, string[]>>({});
  /** Set → the thank-you state replaces the form. */
  readonly successMessage = input<string | null>(null);

  readonly submitted = output<{ values: Record<string, string | string[]>; website: string }>();
  readonly reset = output<void>();

  readonly values = signal<Record<string, string | string[]>>({});
  readonly honeypot = signal('');

  readonly chrome = computed(() => CHROME[this.appearance().language === 'en' ? 'en' : 'ar']);
  readonly dir = computed(() => (this.appearance().language === 'en' ? 'ltr' : 'rtl'));
  readonly visibleFields = computed(() => [...this.fields()].filter((f) => f.type !== 'Hidden').sort((a, b) => a.order - b.order));

  constructor() {
    // Drop values of fields that no longer exist (builder edits).
    effect(() => {
      const keys = new Set(this.fields().map((f) => f.key));
      untracked(() => {
        const current = this.values();
        if (Object.keys(current).some((k) => !keys.has(k))) {
          this.values.set(Object.fromEntries(Object.entries(current).filter(([k]) => keys.has(k))));
        }
      });
    });
  }

  text(key: string): string {
    const v = this.values()[key];
    return typeof v === 'string' ? v : '';
  }

  checked(key: string, option: string): boolean {
    const v = this.values()[key];
    return Array.isArray(v) && v.includes(option);
  }

  set(key: string, value: string): void {
    this.values.update((v) => ({ ...v, [key]: value }));
  }

  toggle(key: string, option: string, on: boolean): void {
    this.values.update((v) => {
      const list = Array.isArray(v[key]) ? (v[key] as string[]) : [];
      return { ...v, [key]: on ? [...list, option] : list.filter((x) => x !== option) };
    });
  }

  errorOf(key: string): string | null {
    return this.errors()[key]?.[0] ?? null;
  }

  onSubmit(): void {
    if (this.preview() || this.submitting()) return;
    this.submitted.emit({ values: this.values(), website: this.honeypot() });
  }

  again(): void {
    this.values.set({});
    this.reset.emit();
  }
}
