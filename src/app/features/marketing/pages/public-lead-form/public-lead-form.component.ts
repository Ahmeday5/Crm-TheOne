import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PublicLeadForm, UtmParams } from '../../models';
import { MktLeadFormViewComponent } from '../../components/lead-form-view/lead-form-view.component';
import { MarketingLeadFormsService } from '../../data/lead-forms.gateway';
import { fieldErrorsOf, reasonOf } from '../../utils/marketing-error.util';

/** postMessage type the embed script listens for to size the iframe. */
export const LEAD_FORM_HEIGHT_MESSAGE = 'theone-form-height';

const MESSAGES = {
  ar: {
    notFound: 'الفورم ده مش متاح دلوقتي.',
    tooMany: 'محاولات كتير، جرّب كمان دقيقة.',
    origin: 'الفورم ده مش مسموح بيه على الموقع ده.',
    generic: 'حصلت مشكلة، جرّب تاني.',
    check: 'راجع البيانات اللي متعلّم عليها.',
  },
  en: {
    notFound: 'This form is not available right now.',
    tooMany: 'Too many attempts — try again in a minute.',
    origin: 'This form is not allowed on this website.',
    generic: 'Something went wrong — please try again.',
    check: 'Please check the highlighted fields.',
  },
} as const;

/**
 * `/f/:publicKey` — §10.3: the anonymous website form, outside the staff
 * shell and meant to live in an iframe on the company's sites. Forwards the
 * page URL / referrer / UTM tags the embed script passes in the query string,
 * and reports its height to the parent page.
 */
@Component({
  selector: 'app-mkt-public-lead-form',
  standalone: true,
  imports: [MktLeadFormViewComponent],
  templateUrl: './public-lead-form.component.html',
  styleUrl: './public-lead-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicLeadFormComponent implements OnInit {
  private readonly forms = inject(MarketingLeadFormsService);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  readonly embedded = window.self !== window.top;
  readonly loading = signal(true);
  readonly form = signal<PublicLeadForm | null>(null);
  /** Browser-language message while there is no form to take the language from. */
  readonly fatal = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly errors = signal<Record<string, string[]>>({});
  readonly success = signal<string | null>(null);

  private key = '';

  constructor() {
    afterNextRender(() => this.watchHeight());
  }

  ngOnInit(): void {
    this.key = this.route.snapshot.paramMap.get('publicKey') ?? '';
    this.forms.gateway.publicForm(this.key).subscribe({
      next: (f) => {
        this.form.set(f);
        this.loading.set(false);
        document.title = f.appearance.title;
      },
      error: (err) => {
        this.loading.set(false);
        this.fatal.set(this.msg(reasonOf(err) === 'lead_form_not_found' || err?.status === 404 ? 'notFound' : 'generic'));
      },
    });
  }

  submit(e: { values: Record<string, string | string[]>; website: string }): void {
    const f = this.form();
    if (!f || this.submitting()) return;
    const qp = this.route.snapshot.queryParamMap;
    const utm: UtmParams = {
      source: qp.get('utm_source'),
      medium: qp.get('utm_medium'),
      campaign: qp.get('utm_campaign'),
      term: qp.get('utm_term'),
      content: qp.get('utm_content'),
    };
    this.submitting.set(true);
    this.errors.set({});
    this.forms.gateway
      .submit({
        formKey: f.publicKey,
        values: e.values,
        website: e.website,
        utm,
        pageUrl: qp.get('pageUrl') ?? (this.embedded ? document.referrer || null : location.href),
        referrer: qp.get('ref') ?? (this.embedded ? null : document.referrer || null),
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          if (res.redirectUrl && /^https?:\/\//i.test(res.redirectUrl)) {
            window.open(res.redirectUrl, '_top');
            return;
          }
          this.success.set(res.message || f.appearance.successMessage);
        },
        error: (err) => {
          this.submitting.set(false);
          const fe = fieldErrorsOf(err);
          const reason = reasonOf(err);
          if (Object.keys(fe).length) this.errors.set({ ...fe, _form: [this.msg('check')] });
          else if (reason === 'too_many_submissions' || err?.status === 429) this.errors.set({ _form: [this.msg('tooMany')] });
          else if (reason === 'origin_not_allowed') this.errors.set({ _form: [this.msg('origin')] });
          else if (reason === 'lead_form_not_found') this.fatal.set(this.msg('notFound'));
          else this.errors.set({ _form: [this.msg('generic')] });
        },
      });
  }

  again(): void {
    this.success.set(null);
    this.errors.set({});
  }

  private msg(k: keyof (typeof MESSAGES)['ar']): string {
    const lang = this.form()?.appearance.language ?? (navigator.language?.startsWith('ar') ? 'ar' : 'en');
    return MESSAGES[lang === 'en' ? 'en' : 'ar'][k];
  }

  /** Lets the embed script grow / shrink the iframe with the content. */
  private watchHeight(): void {
    if (!this.embedded || typeof ResizeObserver === 'undefined') return;
    const el = this.host.nativeElement as HTMLElement;
    const post = () => window.parent.postMessage({ type: LEAD_FORM_HEIGHT_MESSAGE, key: this.key, height: Math.ceil(el.getBoundingClientRect().height) }, '*');
    const ro = new ResizeObserver(post);
    ro.observe(el);
    post();
    this.destroyRef.onDestroy(() => ro.disconnect());
  }
}
