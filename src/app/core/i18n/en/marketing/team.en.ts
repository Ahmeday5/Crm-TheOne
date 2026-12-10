import { TranslationDict } from '../../i18n.types';

/** `marketing.team.*` */
const team: TranslationDict = {
  title: 'Marketing team',
  subtitle: 'Each member’s month: tasks, on-time delivery, published posts and rating',
  members: 'Members',
  emptyTitle: 'No marketing team members',
  emptyMessage: 'Every user with the Marketing role shows up here automatically.',
  notRated: 'Not rated yet',
  rate: 'Rate',
  editRating: 'Edit rating',
  rated: 'Rating saved',
  rateTitle: 'Rate {name}',
  history: 'Rating history',
  historyTitle: '{name}’s ratings — {year}',
  noHistory: 'No ratings this year',
  monthLabel: 'Month {month} / {year}',
  changeTitle: 'Change job title',
  kpi: {
    monthTasks: 'Month tasks',
    completed: 'Completed',
    completionRate: 'Completion rate',
    overdue: 'Overdue now',
    posts: 'Posts published',
  },
  sort: { completion: 'Completion', overdue: 'Overdue', name: 'Name' },
  cols: {
    member: 'Member',
    tasks: 'Tasks',
    completion: 'Completion',
    overdue: 'Overdue',
    onTime: 'On time',
    posts: 'Posts',
    rating: 'Rating',
  },
};

export default team;
