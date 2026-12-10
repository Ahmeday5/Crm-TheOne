import { TranslationDict } from '../../i18n.types';

/** `marketing.assistant.*` */
const assistant: TranslationDict = {
  title: 'AI assistant',
  subtitle: "Write posts, captions and hashtags — or get ideas and analysis for a campaign from its real numbers",
  quota: '{{n}} left today',
  templateBadge: 'Templates',
  templateNote: 'No AI provider is configured on the server, so results come from built-in templates — review and edit before publishing.',
  campaign: 'Campaign',
  pickCampaign: 'Pick a campaign',
  promptLabel: 'What about?',
  noteLabel: 'Extra note (optional)',
  placeholders: {
    Post: 'e.g. Launching our ERP for small factories, 20% off this month',
    Caption: 'e.g. Photo of our support team helping a customer',
    Hashtags: 'e.g. CRM system for companies',
    CampaignIdeas: 'e.g. Ramadan campaign for mobile apps',
    CampaignAnalysis: 'e.g. Focus on cost per lead',
  },
  service: 'Service',
  noService: 'No specific service',
  platform: 'Platform',
  tone: 'Tone',
  length: 'Length',
  language: 'Language',
  variants: 'Variants',
  generate: 'Write',
  generating: 'Writing…',
  sourceAi: 'AI',
  sourceTemplate: 'Template',
  variant: 'Variant {{n}}',
  copy: 'Copy',
  copied: 'Copied',
  useInPost: 'Use in a post',
  untitled: 'Post from the assistant',
  postCreated: 'Post created',
  history: 'Earlier results',
  emptyTitle: 'Ready to help',
  emptyMessage: 'Pick what you need, describe the idea, and the result shows up here.',
  reasons: {
    campaign_required: 'Pick the campaign to analyse',
    prompt_length: 'Describe the idea (3–2000 characters)',
    ai_rate_limited: "You've reached today's limit — try again tomorrow",
  },
};

export default assistant;
