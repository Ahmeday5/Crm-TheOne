import { TranslationDict } from '../../i18n.types';

/** `marketing.performance.*` */
const performance: TranslationDict = {
  title: 'Campaign performance',
  subtitle: 'Spend → leads → buyers per campaign for the period, with alerts and sales first-contact speed',
  spend: 'Spend',
  transferred: 'Sent to sales',
  toSales: 'to sales',
  alertsOnly: 'Only with alerts',
  alertsTitle: 'Alerts',
  critical: 'Critical',
  warning: 'Warning',
  emptyTitle: 'No campaigns in this period',
  emptyMessage: 'Change the period or the filters',
  alertCodes: {
    NoLeads: 'No leads',
    LowConversion: 'Low conversion',
    HighCostPerLead: 'Costly leads',
    HighCostPerBuyer: 'Costly buyers',
    OverBudget: 'Over budget',
    EndingSoon: 'Ending soon',
  },
  alerts: {
    NoLeads: 'Running for {value} days with no leads',
    LowConversion: 'Conversion {value}% is below {threshold}%',
    HighCostPerLead: 'Cost per lead {value} is above the limit ({threshold})',
    HighCostPerBuyer: 'Cost per buyer {value} is above the limit ({threshold})',
    OverBudget: 'Spend {value} exceeded the budget {threshold}',
    EndingSoon: 'Ends in {value} days',
  },
};

export default performance;
