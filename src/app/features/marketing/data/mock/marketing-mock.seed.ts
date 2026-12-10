import { addDays, addMonths, cairoTimeToIso, cairoToday, monthOf } from '../../../../core/utils/cairo-time.util';
import { AUTOMATION_KEYS, Attachment, ExpenseCategory } from '../../models/common.models';
import { DEFAULT_LEAD_FORM_APPEARANCE } from '../../utils/lead-form.defaults';
import {
  AutomationRecord,
  BudgetRecord,
  CategoryRecord,
  ContentRecord,
  ConversationRecord,
  ExpenseRecord,
  IdeaRecord,
  IntegrationRecord,
  LeadFormRecord,
  MarketingMockState,
  MessageRecord,
  MockUser,
  ProjectRecord,
  RatingRecord,
  RequestRecord,
  SocialAccountRecord,
  SubmissionRecord,
  TaskRecord,
} from './marketing-mock.records';

/** Bump to re-seed every browser after a breaking change to the mock shape. */
export const MOCK_STATE_VERSION = 1;

// ─── time helpers (relative to "today" in Cairo) ───

const today = cairoToday();
/** Cairo `day` + `hh:mm` → UTC ISO. */
function at(dayOffset: number, hhmm = '10:00'): string {
  const [h, m] = hhmm.split(':').map(Number);
  return cairoTimeToIso(addDays(today, dayOffset), h * 60 + m);
}
function day(offset: number): string {
  return addDays(today, offset);
}
/** End of a Cairo day — how the contract stores date-only due dates. */
function endOf(offset: number): string {
  return cairoTimeToIso(addDays(today, offset), 23 * 60 + 59, 59);
}

// ─── people ───

const TEAM: MockUser[] = [
  { id: 'mock-mkt-1', fullName: 'منى عادل', imageUrl: null, role: 'Marketing', title: 'ContentCreator' },
  { id: 'mock-mkt-2', fullName: 'كريم سامي', imageUrl: null, role: 'Marketing', title: 'Designer' },
  { id: 'mock-mkt-3', fullName: 'ياسمين فؤاد', imageUrl: null, role: 'Marketing', title: 'SocialMediaManager' },
  { id: 'mock-mkt-4', fullName: 'عمر حسن', imageUrl: null, role: 'Marketing', title: 'MarketingStaff' },
  { id: 'mock-mkt-5', fullName: 'هبة رشاد', imageUrl: null, role: 'Marketing', title: 'MarketingManager' },
];
const OTHERS: MockUser[] = [
  { id: 'mock-sales-1', fullName: 'سارة محمود', imageUrl: null, role: 'Sales', title: null },
  { id: 'mock-sales-2', fullName: 'أحمد طارق', imageUrl: null, role: 'Sales', title: null },
  { id: 'mock-support-1', fullName: 'مصطفى علي', imageUrl: null, role: 'Support', title: null },
];

function media(id: number, fileName: string, kind: Attachment['kind'], url: string): Attachment {
  const isImage = kind === 'Image';
  return {
    id,
    fileName,
    url,
    contentType: isImage ? 'image/png' : kind === 'Video' ? 'video/mp4' : 'application/pdf',
    kind,
    sizeBytes: isImage ? 240_000 : kind === 'Video' ? 18_400_000 : 520_000,
    width: isImage ? 1080 : null,
    height: isImage ? 1080 : null,
    durationSeconds: kind === 'Video' ? 42 : null,
    thumbnailUrl: null,
    uploadedBy: null,
    uploadedAt: at(-20),
  };
}

export function seedMarketingMock(me: MockUser): MarketingMockState {
  const meId = me.id;
  const users = [...TEAM, ...OTHERS];
  if (!users.some((u) => u.id === meId)) users.unshift(me);
  const manager = me.role === 'Marketing' ? meId : 'mock-mkt-5';

  const mediaRows: Attachment[] = [
    media(1, 'erp-carousel-1.png', 'Image', 'https://placehold.co/1080x1080/0066cc/ffffff/png?text=ERP+1'),
    media(2, 'erp-carousel-2.png', 'Image', 'https://placehold.co/1080x1080/0b5bb5/ffffff/png?text=ERP+2'),
    media(3, 'promo-reel.mp4', 'Video', 'https://placehold.co/1080x1920/111827/ffffff/png?text=Reel'),
    media(4, 'brief.pdf', 'Document', 'https://placehold.co/600x800/f3f4f6/111827/png?text=Brief'),
    media(5, 'receipt-meta.pdf', 'Document', 'https://placehold.co/600x800/f3f4f6/111827/png?text=Receipt'),
  ];

  const categories: CategoryRecord[] = [
    { id: 1, name: 'إطلاق خدمات', color: '#0066CC' },
    { id: 2, name: 'نصائح وتعليم', color: '#16A34A' },
    { id: 3, name: 'آراء العملاء', color: '#D97706' },
    { id: 4, name: 'عروض', color: '#DC2626' },
  ];

  const socialAccounts: SocialAccountRecord[] = [
    social(1, 'Facebook', 'TheOne Egypt', '@theone.eg', 25_400, 3.4, 22),
    social(2, 'Instagram', 'theone.eg', '@theone.eg', 18_900, 5.1, 30),
    social(3, 'LinkedIn', 'TheOne Systems', 'theone-systems', 6_200, 2.2, 8),
    social(4, 'TikTok', 'theone.eg', '@theone.eg', 9_700, 7.8, 12),
    social(5, 'YouTube', 'TheOne Academy', '@theoneacademy', 2_300, 4.0, 3),
  ];

  const content: ContentRecord[] = [
    post(1, 'بوست إطلاق خدمة الـ ERP', 'Carousel', 'InReview', ['Facebook', 'Instagram'], [1, 2], 1, 'mock-mkt-1', 'mock-mkt-2', at(3, '16:00'), null, [1, 2]),
    post(2, 'ريلز: 3 مشاكل بيحلها السيستم', 'Reel', 'Approved', ['Instagram', 'TikTok'], [2, 4], 2, 'mock-mkt-3', 'mock-mkt-2', at(5, '19:00'), null, [3]),
    post(3, 'قصة نجاح مصنع الأمل', 'ImagePost', 'Scheduled', ['Facebook', 'LinkedIn'], [1, 3], 3, 'mock-mkt-1', null, at(1, '12:00'), null, []),
    post(4, 'عرض نهاية السنة', 'ImagePost', 'Draft', ['Facebook', 'Instagram'], [1, 2], 4, 'mock-mkt-3', 'mock-mkt-2', at(8, '18:00'), null, []),
    post(5, 'فيديو تعريفي بالأكاديمية', 'Video', 'InProgress', ['YouTube'], [5], 2, 'mock-mkt-4', 'mock-mkt-2', at(10, '17:00'), null, []),
    post(6, 'فكرة: مسابقة أحسن تعليق', 'Text', 'Idea', ['Facebook'], [], null, 'mock-mkt-3', null, null, null, []),
    post(7, 'نصائح اختيار برنامج محاسبة', 'Article', 'Published', ['LinkedIn'], [3], 2, 'mock-mkt-1', null, at(-4, '11:00'), at(-4, '11:00'), []),
    post(8, 'ستوري: كواليس الفريق', 'Story', 'Published', ['Instagram'], [2], null, 'mock-mkt-3', null, at(-2, '20:00'), at(-2, '20:01'), []),
    post(9, 'بوست تهنئة بالعيد', 'ImagePost', 'Scheduled', ['Facebook', 'Instagram'], [1, 2], null, 'mock-mkt-1', 'mock-mkt-2', at(-1, '09:00'), null, []),
    post(10, 'كاروسيل مقارنة الباقات', 'Carousel', 'InReview', ['Facebook', 'LinkedIn'], [1, 3], 4, 'mock-mkt-4', 'mock-mkt-2', at(6, '15:00'), null, []),
    post(11, 'لايف أسئلة وأجوبة', 'Video', 'Draft', ['Facebook'], [1], 2, 'mock-mkt-3', null, at(12, '20:00'), null, []),
    post(12, 'رأي عميل: شركة النور', 'ImagePost', 'Published', ['Facebook'], [1], 3, 'mock-mkt-1', 'mock-mkt-2', at(-9, '13:00'), at(-9, '13:00'), []),
  ];

  const projects: ProjectRecord[] = [
    {
      id: 1, name: 'إطلاق فرع الإسكندرية', description: 'حملة متكاملة لإطلاق الفرع الجديد', status: 'Active',
      goals: [ { id: 1, title: '300 عميل محتمل', isAchieved: false }, { id: 2, title: 'تغطية 5 مناطق', isAchieved: true } ],
      budget: 150_000, startDate: day(-20), endDate: day(70), managerId: manager,
      members: [ { userId: 'mock-mkt-1', role: 'محتوى' }, { userId: 'mock-mkt-2', role: 'تصميم' }, { userId: 'mock-mkt-3', role: 'سوشيال ميديا' } ],
      createdById: manager, createdAt: at(-25), updatedAt: at(-2),
      timeline: [ { id: 1, kind: 'Created', title: 'إطلاق فرع الإسكندرية', byId: manager, at: at(-25), entityId: null } ],
    },
    {
      id: 2, name: 'إعادة تصميم الهوية البصرية', description: null, status: 'Planning',
      goals: [ { id: 3, title: 'دليل هوية كامل', isAchieved: false } ],
      budget: 60_000, startDate: day(10), endDate: day(55), managerId: 'mock-mkt-2',
      members: [ { userId: 'mock-mkt-2', role: 'قائد التصميم' } ],
      createdById: manager, createdAt: at(-6), updatedAt: null,
      timeline: [ { id: 2, kind: 'Created', title: 'إعادة تصميم الهوية البصرية', byId: manager, at: at(-6), entityId: null } ],
    },
    {
      id: 3, name: 'معرض القاهرة للتكنولوجيا', description: 'المشاركة بجناح في المعرض', status: 'Completed',
      goals: [ { id: 4, title: '120 زيارة للجناح', isAchieved: true } ],
      budget: 80_000, startDate: day(-75), endDate: day(-45), managerId: manager,
      members: [ { userId: 'mock-mkt-4', role: 'تنظيم' } ],
      createdById: manager, createdAt: at(-90), updatedAt: at(-44),
      timeline: [ { id: 3, kind: 'Created', title: 'معرض القاهرة للتكنولوجيا', byId: manager, at: at(-90), entityId: null } ],
    },
  ];

  const tasks: TaskRecord[] = [
    task(1, 'تصميم كاروسيل الـ ERP', 'GraphicDesign', 'InProgress', 'High', 'mock-mkt-2', endOf(1), { projectId: 1, contentId: 1 }),
    task(2, 'كتابة نص بوست الإطلاق', 'ContentWriting', 'Completed', 'Medium', 'mock-mkt-1', endOf(-3), { projectId: 1, completedOffset: -4 }),
    task(3, 'مونتاج ريلز المشاكل', 'VideoEditing', 'InReview', 'High', 'mock-mkt-2', endOf(2), { contentId: 2 }),
    task(4, 'متابعة إعلانات فيسبوك', 'CampaignManagement', 'InProgress', 'Urgent', meId === manager ? manager : 'mock-mkt-5', endOf(0)),
    task(5, 'تقرير أداء نوفمبر', 'Reporting', 'New', 'Medium', 'mock-mkt-4', endOf(-2)),
    task(6, 'تحليل منافسين السوق المحلي', 'MarketResearch', 'New', 'Low', 'mock-mkt-4', endOf(9)),
    task(7, 'الرد على تعليقات الأسبوع', 'SocialMediaManagement', 'InProgress', 'Medium', 'mock-mkt-3', endOf(0)),
    task(8, 'تصميم بانر المعرض', 'GraphicDesign', 'Completed', 'High', 'mock-mkt-2', endOf(-50), { projectId: 3, completedOffset: -51 }),
    task(9, 'جدولة محتوى الأسبوع الجاي', 'SocialMediaManagement', 'New', 'High', 'mock-mkt-3', endOf(3)),
    task(10, 'فيديو الأكاديمية', 'VideoEditing', 'New', 'Medium', 'mock-mkt-2', endOf(8), { contentId: 5 }),
    task(11, 'مقال نصائح المحاسبة', 'ContentWriting', 'Completed', 'Medium', 'mock-mkt-1', endOf(-6), { completedOffset: -5 }),
    task(12, 'تجهيز عرض نهاية السنة', 'CampaignManagement', 'New', 'High', 'mock-mkt-5', endOf(4)),
    task(13, 'تصوير فريق العمل', 'Other', 'Cancelled', 'Low', 'mock-mkt-4', endOf(-8)),
    task(14, 'مراجعة هوية الألوان', 'GraphicDesign', 'New', 'Medium', 'mock-mkt-2', endOf(14), { projectId: 2 }),
  ];
  tasks.forEach((t) => (t.createdById = manager));

  const requests: RequestRecord[] = [
    request(1, 'تصميم بروشور الـ CRM للمعارض', 'Brochure', 'New', 'High', 'mock-sales-1', 'Sales', null, null, day(7), [4]),
    request(2, 'فيديو قصير لخدمة الدعم الفني', 'Video', 'Accepted', 'Medium', 'mock-support-1', 'Support', 'mock-mkt-2', 10, day(8), []),
    request(3, 'إعلان عن خدمة الربط مع واتساب', 'NewServiceAnnouncement', 'InProgress', 'Urgent', 'mock-sales-2', 'Sales', 'mock-mkt-1', 9, day(2), []),
    request(4, 'تصميم عرض سعر بشكل جديد', 'Design', 'Delivered', 'Low', 'mock-sales-1', 'Sales', 'mock-mkt-2', null, day(-5), []),
    request(5, 'حملة لعملاء الصعيد', 'AdCampaign', 'Rejected', 'Medium', 'mock-sales-2', 'Sales', null, null, null, []),
  ];
  if (me.role !== 'Marketing' && me.role !== 'Admin') {
    requests.push(request(6, 'محتوى لصفحة الخدمات', 'Content', 'New', 'Medium', meId, me.role, null, null, day(10), []));
  }
  requests[3].deliveryNote = 'التصميم في المرفقات';
  requests[3].deliveredAt = at(-4);
  requests[4].rejectionReason = 'الميزانية مش متاحة الشهر ده';

  const thisMonth = monthOf(today);
  const budgets: BudgetRecord[] = [-2, -1, 0].map((delta) => {
    const m = addMonths(thisMonth, delta);
    const [y, mm] = m.split('-').map(Number);
    return { year: y, month: mm, totalBudget: 100_000, categories: { Ads: 60_000, Design: 10_000, Production: 15_000, Tools: 8_000, Events: 5_000, Other: 2_000 } };
  });

  const expenses: ExpenseRecord[] = [
    expense(1, 'إعلانات فيسبوك - الأسبوع الأول', 18_000, 'Ads', day(-8), 'Approved', 'Meta'),
    expense(2, 'إعلانات جوجل', 12_500, 'Ads', day(-6), 'Approved', 'Google'),
    expense(3, 'اشتراك Canva Pro', 1_800, 'Tools', day(-12), 'Approved', 'Canva'),
    expense(4, 'جلسة تصوير منتجات', 9_000, 'Production', day(-4), 'Pending', 'استوديو لايت'),
    expense(5, 'إعلانات تيك توك', 7_500, 'Ads', day(-2), 'Pending', 'TikTok'),
    expense(6, 'طباعة بروشورات', 4_200, 'Design', day(-3), 'Rejected', 'مطبعة النور'),
    expense(7, 'إعلانات لينكدإن', 11_000, 'Ads', day(-1), 'Approved', 'LinkedIn'),
    expense(8, 'إعلانات فيسبوك - الشهر اللي فات', 52_000, 'Ads', addDays(today, -35), 'Approved', 'Meta'),
    expense(9, 'رعاية فعالية رواد الأعمال', 6_000, 'Events', addDays(today, -40), 'Approved', null),
  ];
  expenses[5].rejectionReason = 'محتاجين عرض سعر تاني';
  expenses[0].receiptId = 5;
  expenses.forEach((e) => (e.createdById = manager));

  const ideas: IdeaRecord[] = [
    idea(1, 'مسابقة على إنستجرام بجوائز اشتراكات', 'Content', 'Approved', 'mock-mkt-3', ['mock-mkt-1', 'mock-mkt-2', 'mock-mkt-4', manager]),
    idea(2, 'ويبينار شهري لأصحاب المصانع', 'Event', 'UnderReview', 'mock-mkt-1', ['mock-mkt-3', manager]),
    idea(3, 'شراكة مع جمعية رجال الأعمال', 'Partnership', 'New', 'mock-sales-1', ['mock-sales-2']),
    idea(4, 'خصم 20% لأول 50 عميل في الإسكندرية', 'Offer', 'New', 'mock-mkt-4', ['mock-mkt-1', 'mock-mkt-3', 'mock-mkt-2']),
    idea(5, 'بودكاست عن التحول الرقمي', 'Branding', 'Rejected', 'mock-mkt-2', []),
    idea(6, 'سلسلة فيديوهات "سؤال في دقيقة"', 'Content', 'New', 'mock-mkt-3', ['mock-mkt-4']),
  ];
  ideas[4].reviewNote = 'مش أولوية الربع ده';

  const ratings: RatingRecord[] = TEAM.slice(0, 4).map((u, i) => {
    const prev = addMonths(thisMonth, -1).split('-').map(Number);
    return { userId: u.id, year: prev[0], month: prev[1], stars: [5, 4, 4, 3][i], notes: i === 0 ? 'شغل ممتاز ومواعيد مظبوطة' : null, ratedById: manager, ratedAt: at(-6) };
  });

  const integrations: IntegrationRecord[] = (['Meta', 'TikTok', 'Google', 'Snapchat', 'LinkedIn', 'X'] as const).map((provider) => ({
    provider, status: 'NotConnected', connectionId: null, externalUserName: null, connectedById: null,
    connectedAt: null, expiresAt: null, scopes: [], assets: [], pendingState: null,
  }));

  const leadForms: LeadFormRecord[] = [
    {
      id: 1, name: 'فورم صفحة الهبوط - الـ ERP', description: 'الفورم الأساسي لصفحة الـ ERP', publicKey: 'lf_demoErp2026x',
      isActive: true, campaignId: null, campaignName: null, channelSourceId: null, channelSourceName: null, serviceIds: [],
      assignToSalesTeam: true,
      fields: [
        { key: 'fullName', label: 'الاسم', type: 'Text', mapTo: 'FullName', required: true, placeholder: 'اكتب اسمك', options: [], order: 1 },
        { key: 'phone', label: 'الموبايل', type: 'Phone', mapTo: 'Phone', required: true, placeholder: '01xxxxxxxxx', options: [], order: 2 },
        { key: 'company', label: 'اسم الشركة', type: 'Text', mapTo: 'CompanyName', required: false, placeholder: null, options: [], order: 3 },
        { key: 'employees', label: 'عدد الموظفين', type: 'Select', mapTo: 'Custom', required: false, placeholder: null, options: ['أقل من 10', '10–50', 'أكتر من 50'], order: 4 },
      ],
      appearance: { ...DEFAULT_LEAD_FORM_APPEARANCE, title: 'اطلب ديمو مجاني للـ ERP' },
      allowedDomains: ['theonesystemco.com'], createdById: manager, createdAt: at(-30), updatedAt: at(-10),
    },
    {
      id: 2, name: 'فورم المعرض', description: null, publicKey: 'lf_demoExpo2026y', isActive: false,
      campaignId: null, campaignName: null, channelSourceId: null, channelSourceName: null, serviceIds: [], assignToSalesTeam: false,
      fields: [
        { key: 'fullName', label: 'الاسم', type: 'Text', mapTo: 'FullName', required: true, placeholder: null, options: [], order: 1 },
        { key: 'phone', label: 'الموبايل', type: 'Phone', mapTo: 'Phone', required: true, placeholder: null, options: [], order: 2 },
      ],
      appearance: { ...DEFAULT_LEAD_FORM_APPEARANCE, title: 'سجّل بياناتك' },
      allowedDomains: [], createdById: manager, createdAt: at(-80), updatedAt: null,
    },
  ];
  const submissions: SubmissionRecord[] = Array.from({ length: 9 }, (_, i) => ({
    id: i + 1, formId: 1, submittedAt: at(-i, '14:30'),
    status: i === 3 ? 'Duplicate' : i === 6 ? 'Rejected' : 'Created',
    customerId: i === 6 ? null : 5000 + i, customerName: ['محمد علي', 'نهى سمير', 'خالد فتحي', 'محمد علي', 'رامي عزت', 'دينا حسام', 'bot', 'سلمى أحمد', 'وليد ماهر'][i],
    phone: `0100000${1000 + i}`, duplicateOfCustomerId: i === 3 ? 5000 : null,
    values: { fullName: 'عميل', phone: `0100000${1000 + i}` },
    utm: { source: i % 2 ? 'facebook' : 'google', medium: 'cpc', campaign: 'erp-dec', term: null, content: null },
    pageUrl: 'https://theonesystemco.com/erp', referrer: null,
  }));

  const { conversations, messages } = inbox();

  const automations: AutomationRecord[] = AUTOMATION_KEYS.map((key) => automation(key));

  const state: MarketingMockState = {
    version: MOCK_STATE_VERSION,
    seq: {
      media: 100, requests: 100, tasks: 100, categories: 100, content: 100, publications: 100, projects: 100,
      expenses: 100, spend: 100, ideas: 100, socialAccounts: 100, adAccounts: 100, conversations: 100, messages: 1000,
      adLaunches: 100, ads: 100, leadForms: 100, submissions: 100, automationRuns: 100, timeline: 1000, goals: 100,
      connections: 10,
    },
    users,
    settings: {
      budgetWarningPercent: 80, campaignEndingSoonDays: 3, lowConversionPercent: 5, maxCostPerLead: 250,
      maxCostPerBuyer: 2500, noLeadsAfterDays: 3, automationRunTime: '09:00', currency: 'EGP',
    },
    media: mediaRows,
    requests, tasks, categories, content, publications: [], projects, ratings, budgets, expenses, spend: [], ideas,
    socialAccounts, integrations, adAccounts: [], conversations, messages, adLaunches: [], ads: [], leadForms, submissions,
    automations, automationRuns: [], automationsLastDailyRun: null,
  };
  return state;

  // ─── row builders (closures see `manager`) ───

  function post(
    id: number, title: string, contentType: ContentRecord['contentType'], status: ContentRecord['status'],
    platforms: ContentRecord['platforms'], accountIds: number[], categoryId: number | null, ownerId: string,
    designerId: string | null, scheduledAt: string | null, publishedAt: string | null, mediaIds: number[],
  ): ContentRecord {
    return {
      id, title, idea: null, body: status === 'Idea' ? null : `${title} — نص المنشور الكامل هنا مع دعوة واضحة للتواصل.`,
      hashtags: ['#TheOne', '#تحول_رقمي'], platforms, accountIds, categoryId, contentType, status, ownerId, designerId,
      campaignId: null, campaignName: null, scheduledAt, publishedAt, mediaIds, reviewNote: null,
      approvedById: ['Approved', 'Scheduled', 'Published'].includes(status) ? manager : null,
      approvedAt: ['Approved', 'Scheduled', 'Published'].includes(status) ? at(-1) : null,
      createdById: ownerId, createdAt: at(-15 + id), updatedAt: at(-1),
      history: [ { id: id * 10, fromStatus: null, toStatus: status, byId: ownerId, note: null, at: at(-15 + id) } ],
    };
  }

  function task(
    id: number, title: string, type: TaskRecord['type'], status: TaskRecord['status'], priority: TaskRecord['priority'],
    assigneeId: string, dueDate: string | null, extra: { projectId?: number; contentId?: number; completedOffset?: number } = {},
  ): TaskRecord {
    return {
      id, title, description: null, type, status, priority, assigneeId, createdById: manager, dueDate,
      startedAt: status === 'New' ? null : at(-5), completedAt: extra.completedOffset != null ? at(extra.completedOffset, '15:00') : null,
      projectId: extra.projectId ?? null, campaignId: null, contentId: extra.contentId ?? null,
      requestId: id === 9 ? 3 : id === 10 ? 2 : null, ideaId: null, attachmentIds: [], createdAt: at(-10), updatedAt: at(-1),
    };
  }

  function request(
    id: number, title: string, type: RequestRecord['type'], status: RequestRecord['status'], priority: RequestRecord['priority'],
    requesterId: string, requesterRole: RequestRecord['requesterRole'], assigneeId: string | null, taskId: number | null,
    dueDate: string | null, attachmentIds: number[],
  ): RequestRecord {
    const year = Number(today.slice(0, 4));
    const accepted = ['Accepted', 'InProgress', 'Delivered'].includes(status);
    return {
      id, code: `MR-${year}-${String(id).padStart(4, '0')}`, title, type, description: `${title}. التفاصيل الكاملة للطلب والمطلوب بالظبط.`,
      priority, dueDate, status, requesterId, requesterRole, assigneeId, taskId, rejectionReason: null, cancellationReason: null,
      deliveryNote: null, attachmentIds, deliverableIds: [], createdAt: at(-7 + id), acceptedAt: accepted ? at(-6 + id) : null,
      deliveredAt: null, updatedAt: at(-1),
      timeline: [
        { id: id * 10, action: 'Created', byId: requesterId, note: null, at: at(-7 + id) },
        ...(accepted ? [{ id: id * 10 + 1, action: 'Accepted' as const, byId: manager, note: null, at: at(-6 + id) }] : []),
      ],
    };
  }

  function expense(
    id: number, title: string, amount: number, category: ExpenseCategory, date: string, status: ExpenseRecord['status'], vendor: string | null,
  ): ExpenseRecord {
    return {
      id, title, amount, category, date, status, campaignId: null, campaignName: null, projectId: id === 4 ? 1 : null, vendor,
      notes: null, receiptId: null, createdById: manager, createdAt: cairoTimeToIso(date, 600),
      reviewedById: status === 'Pending' ? null : manager, reviewedAt: status === 'Pending' ? null : cairoTimeToIso(date, 900),
      rejectionReason: null,
    };
  }

  function idea(id: number, title: string, category: IdeaRecord['category'], status: IdeaRecord['status'], authorId: string, voterIds: string[]): IdeaRecord {
    return {
      id, title, description: `${title} — وصف مختصر للفكرة والهدف منها.`, category, status, authorId, voterIds,
      reviewNote: null, reviewedById: ['New'].includes(status) ? null : manager, reviewedAt: status === 'New' ? null : at(-2),
      convertedTo: null, attachmentIds: [], createdAt: at(-12 + id), updatedAt: null,
    };
  }

  function automation(key: AutomationRecord['key']): AutomationRecord {
    const base = { key, isEnabled: false, schedule: { time: '09:00', dayOfWeek: null }, updatedById: null, updatedAt: null };
    switch (key) {
      case 'OverdueAlerts':
        return { ...base, isEnabled: true, config: { includeTasks: true, includePosts: true, notifyAssignee: true, notifyManagers: true } } as AutomationRecord;
      case 'BudgetAlerts':
        return { ...base, isEnabled: true, config: { warningPercent: 80 } } as AutomationRecord;
      case 'CampaignsEndingSoon':
        return { ...base, isEnabled: true, config: { daysBefore: 3 } } as AutomationRecord;
      case 'WeeklyReport':
        return { ...base, isEnabled: true, schedule: { time: '09:00', dayOfWeek: 'Sunday' }, config: { dayOfWeek: 'Sunday', recipientIds: [manager], sendAsNotification: true } } as AutomationRecord;
      case 'NotifySalesOnNewLead':
        return { ...base, schedule: { time: null, dayOfWeek: null }, config: { target: 'AllSales' } } as AutomationRecord;
      case 'AutoAssignLeads':
        return { ...base, schedule: { time: null, dayOfWeek: null }, config: { salesPersonIds: [], skipOnLeave: true, skipNotCheckedIn: false, onlyCampaignLeads: true } } as AutomationRecord;
    }
  }
}

function social(
  id: number, platform: SocialAccountRecord['platform'], name: string, handle: string, followers: number, engagementRate: number, postsLast30d: number,
): SocialAccountRecord {
  const history = Array.from({ length: 90 }, (_, i) => {
    const daysAgo = 89 - i;
    const wobble = Math.round(Math.sin(i / 5) * followers * 0.002);
    return { date: day(-daysAgo), followers: Math.round(followers * (1 - daysAgo * 0.0011)) + wobble };
  });
  return {
    id, platform, name, handle, url: null, pictureUrl: null, isConnected: false, provider: null, externalId: null,
    engagementRate, postsLast30d, history, lastSyncedAt: null, notes: null, createdAt: at(-120),
  };
}

function inbox(): { conversations: ConversationRecord[]; messages: MessageRecord[] } {
  const people = [
    { name: 'Mohamed Ali', text: 'بكام باقة الـ ERP؟', kind: 'Message' as const, account: 2, hoursAgo: 2, unread: 2 },
    { name: 'Nour Hassan', text: 'ممكن ديمو الأسبوع ده؟', kind: 'Message' as const, account: 1, hoursAgo: 5, unread: 1 },
    { name: 'Ahmed Samir', text: 'السيستم بيشتغل أوفلاين؟', kind: 'Comment' as const, account: 1, hoursAgo: 8, unread: 1 },
    { name: 'Laila Mostafa', text: 'شكرًا على الرد 🙏', kind: 'Message' as const, account: 2, hoursAgo: 30, unread: 0 },
    { name: 'Hany Adel', text: 'فين مقركم في الإسكندرية؟', kind: 'Comment' as const, account: 2, hoursAgo: 40, unread: 0 },
  ];
  const conversations: ConversationRecord[] = [];
  const messages: MessageRecord[] = [];
  let mid = 1;
  people.forEach((p, i) => {
    const id = i + 1;
    conversations.push({
      id, socialAccountId: p.account, kind: p.kind,
      participant: { externalId: `ext-${id}`, name: p.name, pictureUrl: null, profileUrl: null },
      customerId: null, customerName: null, unreadCount: p.unread,
      post: p.kind === 'Comment' ? { externalPostId: `post-${id}`, permalink: null, text: 'بوست إطلاق خدمة الـ ERP', thumbnailUrl: null } : null,
    });
    const base = Date.now() - p.hoursAgo * 3_600_000;
    if (p.unread === 0) {
      messages.push(msg(mid++, id, 'Inbound', 'السلام عليكم، عندي استفسار', base - 3_600_000));
      messages.push(msg(mid++, id, 'Outbound', 'أهلًا بحضرتك! اتفضل', base - 3_000_000));
    }
    messages.push(msg(mid++, id, 'Inbound', p.text, base));
  });
  return { conversations, messages };

  function msg(id: number, conversationId: number, direction: MessageRecord['direction'], text: string, ms: number): MessageRecord {
    return {
      id, conversationId, direction, text, attachments: [], sentById: direction === 'Outbound' ? 'mock-mkt-3' : null,
      status: 'Sent', errorMessage: null, externalId: `m_${id}`, parentMessageId: null, clientMessageId: null,
      isHidden: false, createdAt: new Date(ms).toISOString(),
    };
  }
}
