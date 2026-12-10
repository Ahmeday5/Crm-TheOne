import { TranslationDict } from '../../i18n.types';

/** `marketing.salesAnalysis.*` */
const salesAnalysis: TranslationDict = {
  title: 'Sales analysis',
  subtitle: 'Leads marketing handed to sales in the period: who bought, who did not, and why',
  source: 'Source',
  allSources: 'All sources',
  campaign: 'Campaign',
  allCampaigns: 'All campaigns',
  total: 'Handed to sales',
  buyers: 'Bought',
  notBuyers: "Didn't buy",
  inProgress: 'Still open',
  conversion: 'Conversion',
  reasonsTitle: "Why didn't they buy?",
  reasonsHint: 'Click a reason to see its customers',
  noReasons: 'Nobody declined in this period',
  bySource: 'By source',
  empty: 'No leads were handed over in this period',
  customersTitle: 'Closed customers',
  outcome: 'Outcome',
  outcomes: { Closed: 'All', Buyer: 'Bought', NotBuyer: "Didn't buy" },
  searchPlaceholder: 'Search by name, phone or campaign',
  reason: 'Reason',
  allReasons: 'All reasons',
  customer: 'Customer',
  salesPerson: 'Sales rep',
  closedAt: 'Closed',
  noCustomers: 'No customers',
  noCustomersHint: 'No customer was closed (bought or declined) in this period yet',
};

export default salesAnalysis;
