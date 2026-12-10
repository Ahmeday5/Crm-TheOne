import { LeadFormAppearance, LeadFormField } from '../models/leads.models';

/** Starting look of a new lead form (§10.1). */
export const DEFAULT_LEAD_FORM_APPEARANCE: LeadFormAppearance = {
  title: 'اطلب استشارة مجانية',
  subtitle: null,
  buttonText: 'إرسال',
  successMessage: 'شكرًا! هنتواصل معاك قريب',
  redirectUrl: null,
  primaryColor: '#0066CC',
  theme: 'Light',
  language: 'ar',
  showLogo: true,
};

/** The two fields every form must keep (§10.1 validation). */
export const REQUIRED_LEAD_FORM_FIELDS: readonly LeadFormField[] = [
  { key: 'fullName', label: 'الاسم', type: 'Text', mapTo: 'FullName', required: true, placeholder: null, options: [], order: 1 },
  { key: 'phone', label: 'الموبايل', type: 'Phone', mapTo: 'Phone', required: true, placeholder: null, options: [], order: 2 },
];
