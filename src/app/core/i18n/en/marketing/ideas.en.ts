import { TranslationDict } from '../../i18n.types';

/** `marketing.ideas.*` */
const ideas: TranslationDict = {
  title: 'Ideas bank',
  subtitle: 'Anyone in the company can suggest and vote — marketing reviews and turns the best into work',
  new: 'Suggest an idea',
  newTitle: 'New idea',
  editTitle: 'Edit idea',
  created: 'Idea saved — thank you!',
  reviewed: 'Review saved',
  converted: 'Idea converted to a task',
  searchPlaceholder: 'Search ideas…',
  allCategories: 'All categories',
  mine: 'My ideas only',
  sortVotes: 'Most voted',
  sortNewest: 'Newest',
  emptyTitle: 'No ideas',
  emptyMessage: 'Be the first to suggest one!',
  descriptionPlaceholder: 'Explain the idea: what it is, why it will work, what it needs…',
  vote: 'Vote for this idea',
  unvote: 'Remove your vote',
  approve: 'Approve',
  markReview: 'Under review',
  reject: 'Reject',
  convert: 'Convert to task',
  convertTitle: 'Convert idea to a task',
  convertHint: 'A marketing task linked to this idea is created and the idea becomes “Converted”.',
  rejectNeedsNote: 'Write the rejection reason',
  convertedTo: { Task: 'Converted to task', Campaign: 'Converted to campaign' },
  review: { Approved: 'Approve idea', UnderReview: 'Move to review', Rejected: 'Reject idea' },
  kpi: { total: 'All ideas', pending: 'Awaiting review', approved: 'Approved', converted: 'Turned into work' },
};

export default ideas;
