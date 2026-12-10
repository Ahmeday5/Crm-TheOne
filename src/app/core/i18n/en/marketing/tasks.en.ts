import { TranslationDict } from '../../i18n.types';

/** `marketing.tasks.*` */
const tasks: TranslationDict = {
  title: 'Tasks',
  subtitle: 'All marketing work in one place — drag a task between columns to change its status',
  new: 'New task',
  searchPlaceholder: 'Search tasks…',
  changeStatus: 'Change status',
  markDone: 'Mark done',
  emptyColumn: 'No tasks here',
  moreInList: '+{n} more — open the list view',
  emptyTitle: 'No tasks',
  emptyMessage: 'Start by adding the team’s first task.',
  kpi: {
    open: 'Open',
    inProgress: 'In progress',
    overdue: 'Overdue',
    dueToday: 'Due today',
    completedThisMonth: 'Done this month',
  },
  filters: {
    allTypes: 'All types',
    allPriorities: 'All priorities',
    allAssignees: 'Whole team',
    allProjects: 'All projects',
    allStatuses: 'All statuses',
  },
  sort: {
    DueAsc: 'Due soonest',
    Newest: 'Newest',
    PriorityDesc: 'Highest priority',
    UpdatedDesc: 'Recently updated',
  },
  view: { label: 'View', board: 'Board', list: 'List' },
  form: {
    newTitle: 'New task',
    editTitle: 'Edit task',
    selfOnly: 'You can only create tasks for yourself',
  },
};

export default tasks;
