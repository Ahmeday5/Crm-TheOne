import { TranslationDict } from '../../i18n.types';

/** `marketing.settings.*` */
const settings: TranslationDict = {
  title: 'Marketing settings',
  subtitle: 'Thresholds that drive performance alerts, budget warnings and automation',
  readOnly: 'You can’t change settings — view only.',
  invalid: 'Value is out of the allowed range',
  noLimit: 'No limit',
  sections: { budget: 'Budget', alerts: 'Performance alerts', automation: 'Automation' },
  fields: {
    budgetWarningPercent: 'Warn me when spend reaches',
    campaignEndingSoonDays: 'Campaign "ending soon" when within',
    noLeadsAfterDays: 'Campaign with no leads after',
    lowConversionPercent: 'Low conversion below',
    maxCostPerLead: 'Max cost per lead',
    maxCostPerBuyer: 'Max cost per buyer',
    automationRunTime: 'Daily automation run time',
  },
  hints: {
    budgetWarningPercent: 'Share of the month or campaign budget (1–100).',
    currency: 'From company settings — not editable here.',
    automationRunTime: 'Cairo time.',
  },
};

export default settings;
