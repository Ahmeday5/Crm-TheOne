import { TranslationDict } from '../../i18n.types';

/** `marketing.settings.*` */
const settings: TranslationDict = {
  title: 'إعدادات التسويق',
  subtitle: 'الحدود اللي بتشغّل تنبيهات الأداء والميزانية والأتمتة',
  readOnly: 'معندكش صلاحية تعديل الإعدادات — بتشوفها بس.',
  invalid: 'القيمة مش في المدى المسموح',
  noLimit: 'من غير حد',
  sections: { budget: 'الميزانية', alerts: 'تنبيهات الأداء', automation: 'الأتمتة' },
  fields: {
    budgetWarningPercent: 'نبّهني لما المصروف يوصل',
    campaignEndingSoonDays: 'الحملة "قربت تخلص" قبلها بـ',
    noLeadsAfterDays: 'حملة من غير عملاء بعد',
    lowConversionPercent: 'نسبة تحويل منخفضة أقل من',
    maxCostPerLead: 'أقصى تكلفة للعميل المحتمل',
    maxCostPerBuyer: 'أقصى تكلفة للمشتري',
    automationRunTime: 'ميعاد تشغيل الأتمتة اليومية',
  },
  hints: {
    budgetWarningPercent: 'نسبة من ميزانية الشهر أو الحملة (1–100).',
    currency: 'من إعدادات الشركة — مبتتغيرش من هنا.',
    automationRunTime: 'بتوقيت القاهرة.',
  },
};

export default settings;
