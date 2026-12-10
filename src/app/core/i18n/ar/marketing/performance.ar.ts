import { TranslationDict } from '../../i18n.types';

/** `marketing.performance.*` */
const performance: TranslationDict = {
  title: 'أداء الحملات',
  subtitle: 'المصروف ← العملاء ← المشترين لكل حملة في الفترة، مع التنبيهات وسرعة تواصل المبيعات',
  spend: 'المصروف',
  transferred: 'اتحوّلوا للمبيعات',
  toSales: 'للمبيعات',
  alertsOnly: 'اللي عليها تنبيهات بس',
  alertsTitle: 'التنبيهات',
  critical: 'حرجة',
  warning: 'تحذير',
  emptyTitle: 'مفيش حملات في الفترة دي',
  emptyMessage: 'غيّر الفترة أو الفلاتر',
  alertCodes: {
    NoLeads: 'مفيش عملاء',
    LowConversion: 'تحويل ضعيف',
    HighCostPerLead: 'العميل غالي',
    HighCostPerBuyer: 'المشتري غالي',
    OverBudget: 'عدّت الميزانية',
    EndingSoon: 'قرّبت تخلص',
  },
  alerts: {
    NoLeads: 'شغالة بقالها {value} يوم ومجابتش ولا عميل',
    LowConversion: 'نسبة التحويل {value}% أقل من {threshold}%',
    HighCostPerLead: 'تكلفة العميل {value} أعلى من الحد ({threshold})',
    HighCostPerBuyer: 'تكلفة المشتري {value} أعلى من الحد ({threshold})',
    OverBudget: 'المصروف {value} عدّى الميزانية {threshold}',
    EndingSoon: 'فاضل {value} يوم وتخلص',
  },
};

export default performance;
