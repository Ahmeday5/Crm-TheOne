import { TranslationDict } from '../../i18n.types';

/** `marketing.team.*` */
const team: TranslationDict = {
  title: 'فريق التسويق',
  subtitle: 'أداء كل عضو في الشهر: المهام، الالتزام بالمواعيد، المنشورات، والتقييم',
  members: 'الأعضاء',
  emptyTitle: 'مفيش أعضاء في فريق التسويق',
  emptyMessage: 'أي يوزر بدور Marketing بيظهر هنا تلقائي.',
  notRated: 'لسه متقيّمش',
  rate: 'قيّم',
  editRating: 'عدّل التقييم',
  rated: 'اتحفظ التقييم',
  rateTitle: 'تقييم {name}',
  history: 'سجل التقييمات',
  historyTitle: 'تقييمات {name} — {year}',
  noHistory: 'مفيش تقييمات في السنة دي',
  monthLabel: 'شهر {month} / {year}',
  changeTitle: 'غيّر المسمى الوظيفي',
  kpi: {
    monthTasks: 'مهام الشهر',
    completed: 'خلصت',
    completionRate: 'نسبة الإنجاز',
    overdue: 'متأخرة دلوقتي',
    posts: 'منشورات اتنشرت',
  },
  sort: { completion: 'الإنجاز', overdue: 'التأخير', name: 'الاسم' },
  cols: {
    member: 'العضو',
    tasks: 'المهام',
    completion: 'الإنجاز',
    overdue: 'متأخرة',
    onTime: 'في الميعاد',
    posts: 'منشورات',
    rating: 'التقييم',
  },
};

export default team;
