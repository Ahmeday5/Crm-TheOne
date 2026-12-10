import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CompanySettingsService } from '../../../../core/services/company-settings.service';
import { LanguageService } from '../../../../core/services/language.service';
import { LoadErrorComponent } from '../../../../shared/components/load-error/load-error.component';
import { MockRibbonComponent } from '../../../../shared/components/mock-ribbon/mock-ribbon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { AppService, CampaignDropdownItem, ChannelSource } from '../../../../shared/models';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CustomersService } from '../../../leads/services/customers.service';
import { ChannelSourcesService } from '../../../marketing-campaigns/services/channel-sources.service';
import { ServicesService } from '../../../services/services/services.service';
import { MktLeadFormViewComponent } from '../../components/lead-form-view/lead-form-view.component';
import { MarketingLeadFormsService } from '../../data/lead-forms.gateway';
import { LEAD_FORM_FIELD_MAPS, LEAD_FORM_FIELD_TYPES, LeadForm, LeadFormAppearance, LeadFormField, LeadFormFieldType, LeadFormInput } from '../../models';
import { MarketingFeedback } from '../../utils/marketing-feedback.service';
import { fieldErrorsOf, reasonOf } from '../../utils/marketing-error.util';
import { DEFAULT_LEAD_FORM_APPEARANCE, REQUIRED_LEAD_FORM_FIELDS } from '../../utils/lead-form.defaults';
import { LEAD_FORM_MAX_FIELDS, isChoice, leadFormProblems, normalizeDomain, suggestKey } from '../../utils/lead-form.rules';

type Step = 'settings' | 'fields' | 'appearance';
const STEPS: Step[] = ['settings', 'fields', 'appearance'];

const TYPE_ICONS: Record<LeadFormFieldType, string> = {
  Text: 'fa-solid fa-font',
  Phone: 'fa-solid fa-phone',
  Email: 'fa-solid fa-at',
  Textarea: 'fa-solid fa-align-left',
  Select: 'fa-solid fa-square-caret-down',
  Radio: 'fa-solid fa-circle-dot',
  Checkbox: 'fa-solid fa-square-check',
  Number: 'fa-solid fa-hashtag',
  Date: 'fa-solid fa-calendar',
  Hidden: 'fa-solid fa-eye-slash',
};

/** A field while being edited: options as text, and whether the key was typed by hand. */
interface DraftField extends LeadFormField {
  uid: number;
  optionsText: string;
  keyTouched: boolean;
}

let uidSeq = 0;

function toDraft(f: LeadFormField): DraftField {
  return { ...f, uid: ++uidSeq, optionsText: (f.options ?? []).join('\n'), keyTouched: true };
}

/**
 * `/marketing/lead-forms/:id` (`new` or an id) — §10: build a website form in
 * three steps (settings → fields → look) with a live preview of exactly what
 * visitors will see. Validation mirrors the server (`leadFormProblems`).
 */
@Component({
  selector: 'app-mkt-lead-form-builder',
  standalone: true,
  imports: [FormsModule, RouterLink, PageHeaderComponent, MockRibbonComponent, LoadErrorComponent, TranslatePipe, MktLeadFormViewComponent],
  templateUrl: './lead-form-builder.component.html',
  styleUrl: './lead-form-builder.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeadFormBuilderComponent implements OnInit {
  private readonly forms = inject(MarketingLeadFormsService);
  private readonly customers = inject(CustomersService);
  private readonly sourcesApi = inject(ChannelSourcesService);
  private readonly servicesApi = inject(ServicesService);
  private readonly company = inject(CompanySettingsService);
  private readonly language = inject(LanguageService);
  private readonly feedback = inject(MarketingFeedback);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly steps = STEPS;
  readonly fieldTypes = LEAD_FORM_FIELD_TYPES;
  readonly fieldMaps = LEAD_FORM_FIELD_MAPS;
  readonly typeIcons = TYPE_ICONS;
  readonly maxFields = LEAD_FORM_MAX_FIELDS;
  readonly companyName = this.company.companyName;
  readonly logoUrl = this.company.logoUrl;

  readonly id = signal<number | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly dirty = signal(false);
  readonly step = signal<Step>('settings');
  readonly tried = signal(false);
  readonly serverErrors = signal<Record<string, string[]>>({});
  readonly saved = signal<LeadForm | null>(null);

  // settings
  readonly name = signal('');
  readonly description = signal('');
  readonly isActive = signal(true);
  readonly campaignId = signal<number | null>(null);
  readonly channelSourceId = signal<number | null>(null);
  readonly serviceIds = signal<number[]>([]);
  readonly assignToSalesTeam = signal(true);
  readonly domains = signal<string[]>([]);
  readonly domainInput = signal('');
  // fields
  readonly fields = signal<DraftField[]>(REQUIRED_LEAD_FORM_FIELDS.map(toDraft));
  readonly openUid = signal<number | null>(null);
  // look
  readonly appearance = signal<LeadFormAppearance>({ ...DEFAULT_LEAD_FORM_APPEARANCE });

  // lookups
  readonly campaigns = signal<CampaignDropdownItem[]>([]);
  readonly sources = signal<ChannelSource[]>([]);
  readonly services = signal<AppService[]>([]);

  readonly input = computed<LeadFormInput>(() => ({
    name: this.name(),
    description: this.description().trim() || null,
    isActive: this.isActive(),
    campaignId: this.campaignId(),
    channelSourceId: this.channelSourceId(),
    serviceIds: this.serviceIds(),
    assignToSalesTeam: this.assignToSalesTeam(),
    fields: this.fields().map((f, i) => this.toField(f, i)),
    appearance: this.appearance(),
    allowedDomains: this.domains(),
  }));

  readonly problems = computed(() => leadFormProblems(this.input()));
  /** Client problems once the user tried to save, merged with the server's. */
  readonly errors = computed<Record<string, string[]>>(() => ({ ...(this.tried() ? this.problems().errors : {}), ...this.serverErrors() }));
  readonly stepHasError = computed<Record<Step, boolean>>(() => {
    const keys = Object.keys(this.errors());
    return {
      settings: keys.some((k) => k === 'name' || k === 'allowedDomains'),
      fields: keys.some((k) => k.startsWith('fields')),
      appearance: keys.some((k) => k.startsWith('appearance')),
    };
  });
  readonly previewFields = computed(() => this.input().fields);
  readonly title = computed(() => (this.id() ? this.name() || this.feedback.t('marketing.leadForms.builder.editTitle') : this.feedback.t('marketing.leadForms.builder.newTitle')));

  ngOnInit(): void {
    this.customers.campaignsDropdown().subscribe({ next: (c) => this.campaigns.set(c ?? []), error: () => undefined });
    this.sourcesApi.list().subscribe({ next: (s) => this.sources.set(s ?? []), error: () => undefined });
    this.servicesApi.list({ pageIndex: 1, pageSize: 200 }).subscribe({ next: (p) => this.services.set(p.data ?? []), error: () => undefined });

    const raw = this.route.snapshot.paramMap.get('id');
    const id = Number(raw);
    if (raw !== 'new' && Number.isInteger(id) && id > 0) {
      this.id.set(id);
      this.load(id);
    } else if (this.language.lang() === 'en') {
      this.appearance.update((a) => ({ ...a, language: 'en', title: 'Get a free consultation', buttonText: 'Send', successMessage: "Thanks! We'll be in touch soon" }));
    }
  }

  load(id: number): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.forms.gateway.get(id).subscribe({
      next: (f) => {
        this.apply(f);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(this.feedback.message(err));
      },
    });
  }

  // ── generic edits ──

  touch(): void {
    this.dirty.set(true);
    this.serverErrors.set({});
  }

  setAppearance<K extends keyof LeadFormAppearance>(key: K, value: LeadFormAppearance[K]): void {
    this.appearance.update((a) => ({ ...a, [key]: value }));
    this.touch();
  }

  toggleService(id: number, on: boolean): void {
    this.serviceIds.update((list) => (on ? [...new Set([...list, id])] : list.filter((x) => x !== id)));
    this.touch();
  }

  addDomain(): void {
    const parts = this.domainInput().split(/[\s,،]+/).map(normalizeDomain).filter(Boolean);
    if (!parts.length) return;
    this.domains.update((list) => [...new Set([...list, ...parts])]);
    this.domainInput.set('');
    this.touch();
  }

  removeDomain(d: string): void {
    this.domains.update((list) => list.filter((x) => x !== d));
    this.touch();
  }

  // ── fields ──

  addField(type: LeadFormFieldType): void {
    if (this.fields().length >= LEAD_FORM_MAX_FIELDS) return;
    const label = this.feedback.t(`marketing.enums.LeadFormFieldType.${type}`);
    const taken = new Set(this.fields().map((f) => f.key.toLowerCase()));
    const field: DraftField = {
      uid: ++uidSeq,
      key: suggestKey(type === 'Email' ? 'email' : label, taken),
      label,
      type,
      mapTo: type === 'Email' ? 'Email' : 'Custom',
      required: false,
      placeholder: null,
      options: [],
      optionsText: isChoice(type) ? `${this.feedback.t('marketing.leadForms.builder.option')} 1\n${this.feedback.t('marketing.leadForms.builder.option')} 2` : '',
      order: this.fields().length + 1,
      keyTouched: false,
      // Typed email fields default to the Email column if none maps there yet.
    };
    if (type === 'Email' && this.fields().some((f) => f.mapTo === 'Email')) field.mapTo = 'Custom';
    this.fields.update((list) => [...list, field]);
    this.openUid.set(field.uid);
    this.touch();
  }

  patchField(uid: number, patch: Partial<DraftField>): void {
    this.fields.update((list) =>
      list.map((f) => {
        if (f.uid !== uid) return f;
        const next = { ...f, ...patch };
        // Keep the key in step with the label until it is edited by hand.
        if (patch.label !== undefined && !f.keyTouched) {
          const taken = new Set(list.filter((x) => x.uid !== uid).map((x) => x.key.toLowerCase()));
          next.key = suggestKey(patch.label, taken);
        }
        if (patch.key !== undefined) next.keyTouched = true;
        if (patch.type && !isChoice(patch.type) && next.mapTo === 'Service') next.mapTo = 'Custom';
        if (patch.mapTo === 'Phone') next.required = true;
        return next;
      }),
    );
    this.touch();
  }

  moveField(index: number, delta: -1 | 1): void {
    this.fields.update((list) => {
      const to = index + delta;
      if (to < 0 || to >= list.length) return list;
      const next = [...list];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
    this.touch();
  }

  /** The only name / phone field cannot be removed — every lead needs them. */
  canRemove(f: DraftField): boolean {
    if (f.mapTo !== 'FullName' && f.mapTo !== 'Phone') return true;
    return this.fields().filter((x) => x.mapTo === f.mapTo).length > 1;
  }

  removeField(uid: number): void {
    this.fields.update((list) => list.filter((f) => f.uid !== uid));
    this.touch();
  }

  fieldError(index: number, prop: string): string | null {
    return this.errors()[`fields.${index}.${prop}`]?.[0] ?? null;
  }

  fieldHasError(index: number): boolean {
    return Object.keys(this.errors()).some((k) => k.startsWith(`fields.${index}.`));
  }

  isChoiceType(t: LeadFormFieldType): boolean {
    return isChoice(t);
  }

  // ── navigation / save ──

  next(): void {
    const i = STEPS.indexOf(this.step());
    if (i < STEPS.length - 1) this.step.set(STEPS[i + 1]);
  }

  prev(): void {
    const i = STEPS.indexOf(this.step());
    if (i > 0) this.step.set(STEPS[i - 1]);
  }

  save(): void {
    this.tried.set(true);
    if (Object.keys(this.problems().errors).length) {
      const first = STEPS.find((s) => this.stepHasError()[s]);
      if (first) this.step.set(first);
      const fi = Object.keys(this.problems().errors).find((k) => /^fields\.\d+\./.test(k));
      if (fi) this.openUid.set(this.fields()[Number(fi.split('.')[1])]?.uid ?? null);
      this.feedback.error({ message: this.feedback.t('marketing.leadForms.builder.fixErrors') });
      return;
    }
    const id = this.id();
    this.saving.set(true);
    (id ? this.forms.gateway.update(id, this.input()) : this.forms.gateway.create(this.input())).subscribe({
      next: (f) => {
        this.saving.set(false);
        this.dirty.set(false);
        this.feedback.success(id ? 'marketing.leadForms.builder.updated' : 'marketing.leadForms.builder.created');
        if (!id) {
          this.router.navigate(['/marketing/lead-forms', f.id], { replaceUrl: true });
          return;
        }
        this.apply(f);
      },
      error: (err) => {
        this.saving.set(false);
        const fe = fieldErrorsOf(err);
        if (Object.keys(fe).length) this.serverErrors.set(fe);
        else if (reasonOf(err) === 'lead_form_missing_required_fields') {
          this.serverErrors.set({ fields: [this.feedback.message(err)] });
          this.step.set('fields');
        } else this.feedback.error(err);
      },
    });
  }

  async back(): Promise<void> {
    if (this.dirty() && !(await this.feedback.confirm('marketing.leadForms.builder.leaveTitle', 'marketing.leadForms.builder.leaveMessage', undefined, 'warning'))) return;
    this.router.navigate(['/marketing/lead-forms']);
  }

  // ── internals ──

  private apply(f: LeadForm): void {
    this.saved.set(f);
    this.name.set(f.name);
    this.description.set(f.description ?? '');
    this.isActive.set(f.isActive);
    this.campaignId.set(f.campaignId);
    this.channelSourceId.set(f.channelSourceId);
    this.serviceIds.set([...f.serviceIds]);
    this.assignToSalesTeam.set(f.assignToSalesTeam);
    this.domains.set([...f.allowedDomains]);
    this.fields.set(f.fields.map(toDraft));
    this.appearance.set({ ...DEFAULT_LEAD_FORM_APPEARANCE, ...f.appearance });
    this.tried.set(false);
    this.serverErrors.set({});
    this.dirty.set(false);
  }

  private toField(f: DraftField, i: number): LeadFormField {
    return {
      key: f.key.trim(),
      label: f.label,
      type: f.type,
      mapTo: f.mapTo,
      required: f.required,
      placeholder: f.placeholder?.trim() || null,
      options: isChoice(f.type) ? f.optionsText.split('\n').map((o) => o.trim()).filter(Boolean) : [],
      order: i + 1,
    };
  }
}
