import { TranslationFile } from '../i18n.types';

const dailyReports: TranslationFile<'dailyReports'> = {
  dailyReports: {
    title: 'التقارير اليومية',
    subtitle: 'قم برفع تقريرك اليومي عن أعمالك وإنجازاتك',
    welcomeTitle: 'التقارير اليومية',
    welcomeSubtitle: 'مرحباً بك! إليك ما يحدث اليوم.',
    new: 'تقرير جديد',
    hours: 'ساعة',

    kpi: {
      total: 'إجمالي التقارير',
      submitted: 'التقارير المرسلة',
      reviewed: 'تمت المراجعة',
      avgHours: 'متوسط ساعات العمل',
    },

    filters: {
      search: 'بحث',
      searchPlaceholder: 'ابحث عن تقرير...',
      month: 'الشهر',
      year: 'السنة',
      scope: 'النطاق',
      employee: 'الموظف',
      allEmployees: 'كل الموظفين',
      allReports: 'جميع الموظفين',
      mine: 'تقاريري فقط',
      period: 'الفترة الزمنية',
      from: 'من تاريخ',
      to: 'إلى تاريخ',
      clear: 'مسح الفلاتر',
      activeRange: 'الفترة المعروضة',
      invalidRange: 'تاريخ البداية يجب أن يسبق تاريخ النهاية',
      presets: {
        thisMonth: 'هذا الشهر',
        lastMonth: 'الشهر الماضي',
        last3Months: 'آخر 3 أشهر',
        thisYear: 'هذا العام',
        custom: 'فترة مخصصة',
      },
    },

    empty: {
      title: 'لا توجد تقارير لهذا الشهر',
      hint: 'ابدأ بإضافة تقريرك اليومي الأول',
    },

    card: {
      projects: 'المشاريع',
      details: 'التفاصيل',
      edit: 'تعديل',
      delete: 'حذف',
    },

    export: {
      projects: 'المشاريع',
      id: 'المعرّف',
      employee: 'الموظف',
      reportDate: 'تاريخ التقرير',
      workHours: 'ساعات العمل',
      summary: 'المهام المنجزة',
      createdAt: 'تاريخ الإنشاء',
    },

    create: {
      sectionProjects: 'المشاريع',
      projectsPlaceholder: 'اختار المشاريع اللي اشتغلت عليها النهارده',
      projectsSearch: 'ابحث عن مشروع…',
      projectsEmpty: 'مفيش مشاريع نشطة',
      projectsSelectAll: 'اختيار الكل',
      projectsClear: 'مسح',
      projectsSelected: 'مشروع',
      projectsHint: 'بيساعد الإدارة تعرف الوقت راح على أنهي مشروع.',
      projectsLoadFailed: 'تعذّر تحميل المشاريع.',
      title: 'إضافة تقرير يومي',
      editTitle: 'تعديل التقرير اليومي',
      submit: 'إرسال التقرير',
      editSubmit: 'حفظ التعديلات',
      cancel: 'إلغاء',
      sectionMeta: 'البيانات الأساسية',
      sectionWork: 'تفاصيل العمل',
      sectionExtra: 'ملاحظات إضافية',
      reportDate: 'تاريخ التقرير',
      workHours: 'ساعات العمل',
      completedTasks: 'المهام المُنجزة',
      completedTasksPlaceholder: 'اكتب المهام التي تم إنجازها اليوم...',
      tasksInProgress: 'مهام قيد التنفيذ',
      tasksInProgressPlaceholder: 'المهام التي لا تزال جارية...',
      plannedTasks: 'مهام مخطط لها',
      plannedTasksPlaceholder: 'المهام المخطط البدء بها قريباً...',
      challenges: 'التحديات / المعوقات',
      challengesPlaceholder: 'هل واجهت أي صعوبات؟',
      additionalNotes: 'ملاحظات إضافية',
      additionalNotesPlaceholder: 'أي ملاحظات أخرى تريد إضافتها...',
    },

    details: {
      projects: 'المشاريع اللي اشتغلت عليها',
      title: 'تفاصيل التقرير اليومي',
      notFound: 'لم يتم العثور على التقرير',
      createdAt: 'تاريخ الإنشاء',
      updatedAt: 'آخر تعديل',
    },

    messages: {
      created: 'تم إرسال التقرير بنجاح',
      updated: 'تم تحديث التقرير بنجاح',
      deleted: 'تم حذف التقرير',
      loadFailed: 'تعذر تحميل التقارير',
    },

    deleteDialog: {
      title: 'حذف التقرير',
      message: 'هل أنت متأكد من حذف هذا التقرير؟ لا يمكن التراجع عن هذا الإجراء.',
      confirm: 'حذف',
      cancel: 'إلغاء',
    },
  },
};

export default dailyReports;
