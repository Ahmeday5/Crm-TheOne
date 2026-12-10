import { TranslationFile } from '../i18n.types';

const dailyReports: TranslationFile<'dailyReports'> = {
  dailyReports: {
    title: 'Daily reports',
    subtitle: 'Submit your daily report on tasks and achievements',
    welcomeTitle: 'Daily reports',
    welcomeSubtitle: 'Welcome! Here is what is happening today.',
    new: 'New report',
    hours: 'h',

    kpi: {
      total: 'Total reports',
      submitted: 'Submitted',
      reviewed: 'Reviewed',
      avgHours: 'Avg. work hours',
    },

    filters: {
      search: 'Search',
      searchPlaceholder: 'Search reports...',
      month: 'Month',
      year: 'Year',
      scope: 'Scope',
      employee: 'Employee',
      allEmployees: 'All employees',
      allReports: 'All employees',
      mine: 'My reports',
      period: 'Period',
      from: 'From',
      to: 'To',
      clear: 'Clear filters',
      activeRange: 'Showing',
      invalidRange: 'Start date must be before end date',
      presets: {
        thisMonth: 'This month',
        lastMonth: 'Last month',
        last3Months: 'Last 3 months',
        thisYear: 'This year',
        custom: 'Custom range',
      },
    },

    empty: {
      title: 'No reports for this month',
      hint: 'Start by adding your first daily report',
    },

    card: {
      projects: 'Projects',
      details: 'Details',
      edit: 'Edit',
      delete: 'Delete',
    },

    export: {
      projects: 'Projects',
      id: 'ID',
      employee: 'Employee',
      reportDate: 'Report date',
      workHours: 'Work hours',
      summary: 'Completed tasks',
      createdAt: 'Created at',
    },

    create: {
      sectionProjects: 'Projects',
      projectsPlaceholder: 'Pick the projects you worked on today',
      projectsSearch: 'Search projects…',
      projectsEmpty: 'No active projects',
      projectsSelectAll: 'Select all',
      projectsClear: 'Clear',
      projectsSelected: 'selected',
      projectsHint: 'Helps management see where the time went.',
      projectsLoadFailed: "Couldn't load projects.",
      title: 'Add daily report',
      editTitle: 'Edit daily report',
      submit: 'Submit report',
      editSubmit: 'Save changes',
      cancel: 'Cancel',
      sectionMeta: 'Basic information',
      sectionWork: 'Work details',
      sectionExtra: 'Additional notes',
      reportDate: 'Report date',
      workHours: 'Work hours',
      completedTasks: 'Completed tasks',
      completedTasksPlaceholder: 'What did you finish today?',
      tasksInProgress: 'Tasks in progress',
      tasksInProgressPlaceholder: 'What are you still working on?',
      plannedTasks: 'Planned tasks',
      plannedTasksPlaceholder: 'What are you planning to start next?',
      challenges: 'Challenges',
      challengesPlaceholder: 'Did you run into any blockers?',
      additionalNotes: 'Additional notes',
      additionalNotesPlaceholder: 'Anything else you would like to share...',
    },

    details: {
      projects: 'Projects worked on',
      title: 'Daily report details',
      notFound: 'Report not found',
      createdAt: 'Created at',
      updatedAt: 'Last updated',
    },

    messages: {
      created: 'Report submitted successfully',
      updated: 'Report updated successfully',
      deleted: 'Report deleted',
      loadFailed: 'Failed to load reports',
    },

    deleteDialog: {
      title: 'Delete report',
      message: 'Are you sure you want to delete this report? This action cannot be undone.',
      confirm: 'Delete',
      cancel: 'Cancel',
    },
  },
};

export default dailyReports;
