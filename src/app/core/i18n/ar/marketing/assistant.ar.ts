import { TranslationDict } from '../../i18n.types';

/** `marketing.assistant.*` */
const assistant: TranslationDict = {
  title: 'المساعد الذكي',
  subtitle: 'اكتب بوستات وكابشنز وهاشتاجات، أو خد أفكار وتحليل لحملة من أرقامها الحقيقية',
  quota: 'فاضل {{n}} النهارده',
  templateBadge: 'قوالب جاهزة',
  templateNote: 'الذكاء الاصطناعي مش متظبط على السيرفر دلوقتي، فالنتايج بتطلع من قوالب جاهزة — راجعها وعدّل عليها قبل ما تنشر.',
  campaign: 'الحملة',
  pickCampaign: 'اختار حملة',
  promptLabel: 'عن إيه؟',
  noteLabel: 'ملاحظة إضافية (اختياري)',
  placeholders: {
    Post: 'مثال: إطلاق خدمة ERP للمصانع الصغيرة بخصم 20% الشهر ده',
    Caption: 'مثال: صورة لفريق الدعم الفني وهو بيساعد عميل',
    Hashtags: 'مثال: نظام إدارة علاقات العملاء للشركات',
    CampaignIdeas: 'مثال: حملة رمضان لخدمة تطبيقات الموبايل',
    CampaignAnalysis: 'مثال: ركّز على تكلفة العميل',
  },
  service: 'الخدمة',
  noService: 'من غير خدمة محددة',
  platform: 'المنصة',
  tone: 'الأسلوب',
  length: 'الطول',
  language: 'اللغة',
  variants: 'عدد النسخ',
  generate: 'اكتب',
  generating: 'بيكتب…',
  sourceAi: 'ذكاء اصطناعي',
  sourceTemplate: 'قالب جاهز',
  variant: 'نسخة {{n}}',
  copy: 'نسخ',
  copied: 'اتنسخ',
  useInPost: 'استخدمه في بوست',
  untitled: 'بوست من المساعد',
  postCreated: 'البوست اتعمل',
  history: 'اللي اتكتب قبل كده',
  emptyTitle: 'جاهز يساعدك',
  emptyMessage: 'اختار نوع الطلب واكتب الفكرة، والنتيجة هتظهر هنا.',
  reasons: {
    campaign_required: 'اختار الحملة اللي عايز تحللها',
    prompt_length: 'اكتب الفكرة (من 3 لـ 2000 حرف)',
    ai_rate_limited: 'خلصت عدد المرات المسموح بيها النهارده، جرّب بكرة',
  },
};

export default assistant;
