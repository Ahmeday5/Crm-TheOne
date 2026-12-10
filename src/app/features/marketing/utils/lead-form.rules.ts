import { normalizePhone } from '../../../core/utils/phone.util';
import { LeadFormField, LeadFormFieldType, LeadFormInput } from '../models';

/** §10.1 limits — mirrored by the server. */
export const LEAD_FORM_MAX_FIELDS = 30;
export const FIELD_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const DOMAIN_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const CHOICE_TYPES: readonly LeadFormFieldType[] = ['Select', 'Radio', 'Checkbox'];

export function isChoice(type: LeadFormFieldType): boolean {
  return CHOICE_TYPES.includes(type);
}

/** `"https://www.Site.com/x"` → `"www.site.com"`. */
export function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '');
}

/**
 * Builder / server validation of a form definition. Keys: `name`, `fields`
 * (form-level), `fields.<index>.<prop>`, `appearance.<prop>`, `allowedDomains`.
 * `reason` is set when the server would answer with a specific reason.
 */
export function leadFormProblems(input: LeadFormInput): { errors: Record<string, string[]>; reason: string | null } {
  const errors: Record<string, string[]> = {};
  let reason: string | null = null;
  const add = (k: string, msg: string) => (errors[k] = [...(errors[k] ?? []), msg]);

  if (!input.name?.trim()) add('name', 'اسم الفورم مطلوب');
  else if (input.name.trim().length > 150) add('name', 'الاسم أطول من 150 حرف');

  const fields = input.fields ?? [];
  if (fields.length > LEAD_FORM_MAX_FIELDS) add('fields', `أقصى عدد ${LEAD_FORM_MAX_FIELDS} حقل`);
  const phones = fields.filter((f) => f.mapTo === 'Phone');
  const names = fields.filter((f) => f.mapTo === 'FullName');
  if (phones.length !== 1 || !phones[0].required || names.length !== 1) {
    add('fields', 'لازم حقل واحد للاسم وحقل واحد إجباري للموبايل');
    reason = 'lead_form_missing_required_fields';
  }

  const seen = new Set<string>();
  fields.forEach((f, i) => {
    const p = `fields.${i}`;
    if (!FIELD_KEY_RE.test(f.key ?? '')) add(`${p}.key`, 'المفتاح لازم يبدأ بحرف إنجليزي وحروف وأرقام و _ بس');
    else if (seen.has(f.key.toLowerCase())) add(`${p}.key`, 'المفتاح متكرر');
    seen.add((f.key ?? '').toLowerCase());
    if (!f.label?.trim()) add(`${p}.label`, 'العنوان مطلوب');
    if (isChoice(f.type) && !(f.options ?? []).some((o) => o.trim())) add(`${p}.options`, 'ضيف اختيار واحد على الأقل');
    if (f.mapTo === 'Service' && !isChoice(f.type)) add(`${p}.mapTo`, 'حقل الخدمة لازم يكون اختيارات');
  });

  const a = input.appearance;
  if (!a?.title?.trim()) add('appearance.title', 'عنوان الفورم مطلوب');
  if (!a?.buttonText?.trim()) add('appearance.buttonText', 'نص الزرار مطلوب');
  if (!a?.successMessage?.trim()) add('appearance.successMessage', 'رسالة النجاح مطلوبة');
  if (a && !HEX_RE.test(a.primaryColor ?? '')) add('appearance.primaryColor', 'اللون لازم يكون hex زي #0066CC');
  if (a?.redirectUrl && !/^https?:\/\/\S+$/i.test(a.redirectUrl)) add('appearance.redirectUrl', 'الرابط لازم يبدأ بـ https://');

  const bad = (input.allowedDomains ?? []).filter((d) => !DOMAIN_RE.test(d));
  if (bad.length) add('allowedDomains', `دومين مش صحيح: ${bad.join('، ')}`);

  return { errors, reason };
}

/**
 * Public submission validation (§10.3) — errors keyed by field `key`.
 * Returns normalized values (trimmed, phone normalized, empty dropped).
 */
export function submissionProblems(
  fields: readonly LeadFormField[],
  values: Record<string, string | string[]>,
): { errors: Record<string, string[]>; clean: Record<string, string | string[]> } {
  const errors: Record<string, string[]> = {};
  const clean: Record<string, string | string[]> = {};
  for (const f of fields) {
    const raw = values[f.key];
    const list = Array.isArray(raw) ? raw.map((x) => x.trim()).filter(Boolean) : null;
    const text = typeof raw === 'string' ? raw.trim() : '';
    const empty = list ? !list.length : !text;
    if (empty) {
      if (f.required && f.type !== 'Hidden') errors[f.key] = ['الحقل ده مطلوب'];
      continue;
    }
    const opts = (f.options ?? []).map((o) => o.trim());
    switch (f.type) {
      case 'Phone': {
        const phone = normalizePhone(text);
        if (!phone) errors[f.key] = ['رقم الموبايل مش صحيح'];
        else clean[f.key] = phone;
        continue;
      }
      case 'Email':
        if (!EMAIL_RE.test(text)) errors[f.key] = ['الإيميل مش صحيح'];
        break;
      case 'Number':
        if (!Number.isFinite(Number(text))) errors[f.key] = ['لازم يكون رقم'];
        break;
      case 'Date':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) errors[f.key] = ['التاريخ مش صحيح'];
        break;
      case 'Select':
      case 'Radio':
        if (!opts.includes(text)) errors[f.key] = ['اختار من الاختيارات'];
        break;
      case 'Checkbox':
        if ((list ?? [text]).some((v) => !opts.includes(v))) errors[f.key] = ['اختار من الاختيارات'];
        break;
      default:
        if (text.length > 2000) errors[f.key] = ['النص طويل أوي'];
    }
    if (!errors[f.key]) clean[f.key] = list ?? text;
  }
  return { errors, clean };
}

/** `"Full name"` → `"fullName"`; falls back to `field<n>` for non-latin labels. */
export function suggestKey(label: string, taken: ReadonlySet<string>): string {
  const words = label
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let base = words.length ? words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('') : 'field';
  if (!/^[a-zA-Z]/.test(base)) base = `f${base}`;
  base = base.slice(0, 32);
  if (!taken.has(base.toLowerCase()) && base !== 'field') return base;
  for (let n = 1; ; n++) {
    const k = `${base}${n}`;
    if (!taken.has(k.toLowerCase())) return k;
  }
}
