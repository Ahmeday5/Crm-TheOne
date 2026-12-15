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
  detailTitle: 'Task details',
  files: 'Files',
  replies: 'Replies & delivery',
  noReplies: 'No replies yet — write a reply or attach the requested file.',
  replyPlaceholder: 'Write your reply or delivery note…',
  sendReply: 'Send',
  replySent: 'Your reply was sent',
  deliveryBadge: 'Delivery',
  delivery: {
    title: 'Deliver task',
    hint: 'You can add a note and the requested files with the delivery (optional).',
    notePlaceholder: 'Delivery note…',
    confirm: 'Confirm',
  },
  form: {
    newTitle: 'New task',
    editTitle: 'Edit task',
    selfOnly: 'You can only create tasks for yourself',
  },
};

export default tasks;
