import { CustomerListQuery } from '../../../shared/models';
import { LeadFormFieldMap, LeadFormFieldType, UserRef } from './common.models';

/** §9 `getLeadCustomer` with the new `CampaignId` filter. */
export type LeadListQuery = CustomerListQuery & { CampaignId?: number };

/** §9 `GET Customers/lead-stats` */
export interface LeadStats {
  total: number;
  new: number;
  transferredToSales: number;
  unassigned: number;
}

/** Same filters as `getLeadCustomer` (PascalCase — existing endpoint) minus status/paging. */
export interface LeadStatsQuery {
  Search?: string;
  SourceId?: number;
  CampaignId?: number;
  CountryId?: number;
  GovernorateId?: number;
  From?: string;
  To?: string;
}

// ─── §10 lead forms ───

export interface LeadFormField {
  key: string;
  label: string;
  type: LeadFormFieldType;
  mapTo: LeadFormFieldMap;
  required: boolean;
  placeholder: string | null;
  options: string[];
  order: number;
}

export interface LeadFormAppearance {
  title: string;
  subtitle: string | null;
  buttonText: string;
  successMessage: string;
  redirectUrl: string | null;
  primaryColor: string;
  theme: 'Light' | 'Dark';
  language: 'ar' | 'en';
  showLogo: boolean;
}

export interface LeadForm {
  id: number;
  name: string;
  description: string | null;
  publicKey: string;
  isActive: boolean;
  campaignId: number | null;
  campaignName: string | null;
  channelSourceId: number | null;
  channelSourceName: string | null;
  serviceIds: number[];
  assignToSalesTeam: boolean;
  fields: LeadFormField[];
  appearance: LeadFormAppearance;
  allowedDomains: string[];
  submissionsCount: number;
  lastSubmissionAt: string | null;
  createdBy: UserRef | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface LeadFormInput {
  name: string;
  description: string | null;
  isActive: boolean;
  campaignId: number | null;
  channelSourceId: number | null;
  serviceIds: number[];
  assignToSalesTeam: boolean;
  fields: LeadFormField[];
  appearance: LeadFormAppearance;
  allowedDomains: string[];
}

export type SubmissionStatus = 'Created' | 'Duplicate' | 'Rejected';

export interface UtmParams {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  term: string | null;
  content: string | null;
}

export interface LeadFormSubmission {
  id: number;
  submittedAt: string;
  status: SubmissionStatus;
  customerId: number | null;
  customerName: string | null;
  phone: string | null;
  duplicateOfCustomerId: number | null;
  values: Record<string, string | string[]>;
  utm: UtmParams;
  pageUrl: string | null;
  referrer: string | null;
}

export interface SubmissionsQuery {
  status?: SubmissionStatus | null;
  from?: string | null;
  to?: string | null;
  pageIndex?: number;
  pageSize?: number;
}

/** §10.3 anonymous */
export interface PublicLeadForm {
  publicKey: string;
  fields: LeadFormField[];
  appearance: LeadFormAppearance;
  companyName: string | null;
  logoUrl: string | null;
}

export interface WebFormSubmitInput {
  formKey: string;
  values: Record<string, string | string[]>;
  /** Honeypot — must stay empty. */
  website: string;
  utm: UtmParams;
  pageUrl: string | null;
  referrer: string | null;
}

export interface WebFormSubmitResult {
  submissionId: number;
  message: string;
  redirectUrl: string | null;
}
