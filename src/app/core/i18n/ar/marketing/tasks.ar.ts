import { TranslationDict } from '../../i18n.types';

/** `marketing.tasks.*` */
const tasks: TranslationDict = {
  title: 'المهام',
  subtitle: 'كل شغل فريق التسويق في مكان واحد — اسحب المهمة بين الأعمدة عشان تغيّر حالتها',
  new: 'مهمة جديدة',
  searchPlaceholder: 'ابحث في المهام…',
  changeStatus: 'غيّر الحالة',
  markDone: 'خلّصت',
  emptyColumn: 'مفيش مهام هنا',
  moreInList: '+{n} كمان — افتح عرض القائمة',
  emptyTitle: 'مفيش مهام',
  emptyMessage: 'ابدأ بإضافة أول مهمة للفريق.',
  kpi: {
    open: 'مفتوحة',
    inProgress: 'شغالين عليها',
    overdue: 'متأخرة',
    dueToday: 'مطلوبة النهارده',
    completedThisMonth: 'خلصت الشهر ده',
  },
  filters: {
    allTypes: 'كل الأنواع',
    allPriorities: 'كل الأولويات',
    allAssignees: 'كل الفريق',
    allProjects: 'كل المشاريع',
    allStatuses: 'كل الحالات',
  },
  sort: {
    DueAsc: 'الأقرب تسليمًا',
    Newest: 'الأحدث',
    PriorityDesc: 'الأعلى أولوية',
    UpdatedDesc: 'آخر تعديل',
  },
  view: { label: 'طريقة العرض', board: 'لوحة', list: 'قائمة' },
  form: {
    newTitle: 'مهمة جديدة',
    editTitle: 'تعديل المهمة',
    selfOnly: 'تقدر تعمل مهام لنفسك بس',
  },
};

export default tasks;
