import { AiGenerateInput, AiGenerateResult, AiLength, AiTone, CampaignHubRow, ContentLanguage, SocialPlatform } from '../models';

/**
 * §27 fallback — when the server has no AI provider (`ai/status.available =
 * false`, or a 503 `ai_unavailable`) the assistant still produces useful,
 * clearly-labelled drafts from these templates (`source: 'Template'`).
 * Deterministic for the same input + variant index, varied across variants.
 */

export interface TemplateContext {
  serviceName?: string | null;
  campaign?: CampaignHubRow | null;
}

type Lang = 'ar' | 'arEg' | 'en';

const HOOKS: Record<Lang, Record<AiTone, string[]>> = {
  arEg: {
    Professional: ['عايز تنظّم شغلك وتوفّر وقتك؟', 'خلّي شغلك ماشي بنظام واضح.', 'الحل اللي شركتك محتاجاه دلوقتي.'],
    Friendly: ['تعالى نقولك على حاجة هتريّحك 😊', 'إحنا عارفين إن اليوم مليان… عشان كده عملنالك ده.', 'خليها علينا المرة دي!'],
    Enthusiastic: ['🚀 جديد ومختلف ومستنيك!', '🔥 فرصة متتفوّتش!', '✨ اللحظة اللي كنت مستنيها جت!'],
    Formal: ['يسعدنا أن نقدّم لكم', 'نعلن لعملائنا الكرام عن', 'بكل فخر نقدّم'],
    Humorous: ['لو شغلك بقى زي زحمة الدائري… إحنا عندنا الحل 😅', 'كفاية ورق وأقلام ضايعة 😂', 'متقلقش، مش هنطلب منك تقرا كتالوج 100 صفحة 😄'],
  },
  ar: {
    Professional: ['هل تبحث عن طريقة أذكى لإدارة أعمالك؟', 'نظّم أعمالك بكفاءة أعلى.', 'الحل الذي تحتاجه شركتك الآن.'],
    Friendly: ['دعنا نخبرك بشيء سيسهّل يومك 😊', 'نعلم أن يومك مزدحم… لذلك صممنا هذا لك.', 'اترك الأمر لنا هذه المرة!'],
    Enthusiastic: ['🚀 جديد ومختلف وينتظرك!', '🔥 فرصة لا تُفوَّت!', '✨ اللحظة التي انتظرتها وصلت!'],
    Formal: ['يسعدنا أن نقدّم لكم', 'نعلن لعملائنا الكرام عن', 'بكل فخر نقدّم'],
    Humorous: ['إذا أصبحت أعمالك مثل زحمة الطريق… فلدينا الحل 😅', 'وداعًا للأوراق الضائعة 😂', 'لا تقلق، لن نطلب منك قراءة دليل من 100 صفحة 😄'],
  },
  en: {
    Professional: ['Looking for a smarter way to run your business?', 'Bring order and clarity to your work.', 'The solution your company needs right now.'],
    Friendly: ["Here's something that will make your day easier 😊", 'We know your day is packed — so we built this for you.', 'Let us handle this one!'],
    Enthusiastic: ['🚀 New, different and waiting for you!', "🔥 An offer you don't want to miss!", "✨ The moment you've been waiting for is here!"],
    Formal: ['We are pleased to introduce', 'We are proud to announce', 'It is our pleasure to present'],
    Humorous: ['If your workflow feels like rush-hour traffic… we have the fix 😅', 'Say goodbye to lost paperwork 😂', "Relax — no 100-page manual required 😄"],
  },
};

const BENEFITS: Record<Lang, string[]> = {
  arEg: ['✅ توفير وقت ومجهود', '✅ متابعة كل حاجة من مكان واحد', '✅ تقارير واضحة تساعدك تاخد قرار', '✅ دعم فني قريب منك', '✅ تجربة سهلة من أول يوم'],
  ar: ['✅ توفير الوقت والجهد', '✅ متابعة كل شيء من مكان واحد', '✅ تقارير واضحة تدعم قراراتك', '✅ دعم فني متواصل', '✅ تجربة سهلة من اليوم الأول'],
  en: ['✅ Save time and effort', '✅ Track everything in one place', '✅ Clear reports for better decisions', '✅ Responsive support', '✅ Easy from day one'],
};

const CTAS: Record<Lang, string[]> = {
  arEg: ['📩 ابعتلنا رسالة دلوقتي وهنرد عليك فورًا', '📞 كلّمنا واحجز ديمو مجاني', '👇 سجّل بياناتك وإحنا هنكلّمك'],
  ar: ['📩 راسلنا الآن وسنرد عليك فورًا', '📞 تواصل معنا واحجز عرضًا تجريبيًا مجانيًا', '👇 سجّل بياناتك وسنتواصل معك'],
  en: ['📩 Message us now — we reply fast', '📞 Call us and book a free demo', "👇 Leave your details and we'll reach out"],
};

const PLATFORM_TAGS: Partial<Record<SocialPlatform, string[]>> = {
  Instagram: ['#explore', '#instabusiness', '#reels'],
  TikTok: ['#fyp', '#tiktokbusiness', '#foryou'],
  LinkedIn: ['#business', '#productivity', '#leadership'],
  X: ['#tech', '#startup'],
  Facebook: ['#مصر', '#بيزنس'],
};

const GENERIC_TAGS: Record<Lang, string[]> = {
  arEg: ['#مصر', '#بيزنس', '#شركات', '#تكنولوجيا', '#نجاح', '#إدارة', '#تسويق', '#ريادة_أعمال', '#حلول_ذكية', '#تطوير'],
  ar: ['#أعمال', '#شركات', '#تقنية', '#نجاح', '#إدارة', '#تسويق', '#ريادة_أعمال', '#حلول_ذكية', '#تطوير', '#تحول_رقمي'],
  en: ['#business', '#smallbusiness', '#technology', '#success', '#management', '#marketing', '#entrepreneur', '#innovation', '#growth', '#digital'],
};

function lang(l: ContentLanguage): Lang {
  return l === 'en' ? 'en' : l === 'ar' ? 'ar' : 'arEg';
}

function pick<T>(list: readonly T[], seed: number): T {
  return list[((seed % list.length) + list.length) % list.length];
}

function hash(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function benefitCount(length: AiLength): number {
  return length === 'Short' ? 0 : length === 'Medium' ? 3 : 5;
}

/** Turns words of the topic into hashtags (`#خدمة_ERP`). */
function topicTags(topic: string): string[] {
  return topic
    .split(/[\s,،.]+/)
    .map((w) => w.replace(/[^\p{L}\p{N}_]/gu, ''))
    .filter((w) => w.length > 2)
    .slice(0, 4)
    .map((w) => `#${w}`);
}

function hashtags(input: AiGenerateInput, ctx: TemplateContext, count: number, seed: number): string[] {
  const l = lang(input.language);
  const pool = [
    ...topicTags(input.prompt),
    ...(ctx.serviceName ? topicTags(ctx.serviceName) : []),
    ...(input.platform ? (PLATFORM_TAGS[input.platform] ?? []) : []),
    ...GENERIC_TAGS[l],
  ];
  const unique = [...new Set(pool)];
  // rotate by seed so variants differ but stay relevant (topic tags first)
  const head = unique.slice(0, 3);
  const rest = unique.slice(3);
  const rotated = [...rest.slice(seed % Math.max(rest.length, 1)), ...rest.slice(0, seed % Math.max(rest.length, 1))];
  return [...head, ...rotated].slice(0, count);
}

function post(input: AiGenerateInput, ctx: TemplateContext, v: number): { text: string; hashtags: string[] } {
  const l = lang(input.language);
  const seed = hash(input.prompt) + v;
  const subject = [input.prompt.trim(), ctx.serviceName].filter(Boolean).join(' — ');
  const benefits = [...BENEFITS[l]].sort((a, b) => hash(a + seed) - hash(b + seed)).slice(0, benefitCount(input.length));
  const lines = [pick(HOOKS[l][input.tone], seed), '', subject];
  if (benefits.length) lines.push('', ...benefits);
  lines.push('', pick(CTAS[l], seed + 1));
  return { text: lines.join('\n'), hashtags: hashtags(input, ctx, input.length === 'Short' ? 3 : 5, seed) };
}

function caption(input: AiGenerateInput, ctx: TemplateContext, v: number): { text: string; hashtags: string[] } {
  const l = lang(input.language);
  const seed = hash(input.prompt) + v;
  const hook = pick(HOOKS[l][input.tone], seed);
  return { text: `${hook} ${input.prompt.trim()}${ctx.serviceName ? ` — ${ctx.serviceName}` : ''}`.trim(), hashtags: hashtags(input, ctx, 3, seed) };
}

function ideas(input: AiGenerateInput, ctx: TemplateContext, v: number): { text: string; hashtags: string[] } {
  const l = lang(input.language);
  const topic = input.prompt.trim() || ctx.serviceName || '';
  const sets: Record<Lang, string[][]> = {
    arEg: [
      ['فيديو قصير "قبل وبعد" يوضح الفرق', 'بوست أسئلة شائعة (FAQ) على شكل كاروسيل', 'شهادة عميل حقيقي بالفيديو', 'عرض لفترة محدودة مع عدّاد', 'لايف أسئلة وأجوبة مع حد من الفريق'],
      ['سلسلة "يوم في حياة عميلنا"', 'مقارنة بسيطة: الطريقة القديمة × الجديدة', 'مسابقة بجايزة ديمو مجاني', 'إنفوجرافيك بأرقام ونتايج', 'بوست "غلطات شائعة" وإزاي تتجنبها'],
    ],
    ar: [
      ['فيديو قصير "قبل وبعد" يوضح الفرق', 'منشور أسئلة شائعة على شكل كاروسيل', 'شهادة عميل حقيقي بالفيديو', 'عرض لفترة محدودة مع عدّاد تنازلي', 'بث مباشر للأسئلة والأجوبة'],
      ['سلسلة "يوم في حياة عميلنا"', 'مقارنة: الطريقة التقليدية × الجديدة', 'مسابقة بجائزة عرض تجريبي مجاني', 'إنفوجرافيك بالأرقام والنتائج', 'منشور "أخطاء شائعة" وكيف تتجنبها'],
    ],
    en: [
      ['Short before/after video', 'FAQ carousel post', 'Real customer video testimonial', 'Limited-time offer with a countdown', 'Live Q&A with the team'],
      ['"A day in our customer\'s life" series', 'Simple comparison: old way vs new way', 'Giveaway with a free demo prize', 'Results infographic', '"Common mistakes" post and how to avoid them'],
    ],
  };
  const head = { arEg: `## أفكار حملة: ${topic}`, ar: `## أفكار حملة: ${topic}`, en: `## Campaign ideas: ${topic}` }[l];
  const plan = {
    arEg: ['', '### الخطة', '1. أسبوع تعريف: محتوى يشد الانتباه ويعرّف بالمشكلة', '2. أسبوع إقناع: نتايج وشهادات عملاء', '3. أسبوع قرار: عرض واضح + دعوة للتواصل'],
    ar: ['', '### الخطة', '1. أسبوع التعريف: محتوى يجذب الانتباه ويعرّف بالمشكلة', '2. أسبوع الإقناع: نتائج وشهادات العملاء', '3. أسبوع القرار: عرض واضح ودعوة للتواصل'],
    en: ['', '### Plan', '1. Awareness week: attention-grabbing content about the problem', '2. Consideration week: results and testimonials', '3. Decision week: a clear offer and call to action'],
  }[l];
  const list = pick(sets[l], v).map((x, i) => `${i + 1}. ${x}`);
  return { text: [head, '', ...list, ...plan].join('\n'), hashtags: [] };
}

function analysis(input: AiGenerateInput, ctx: TemplateContext): { text: string; hashtags: string[] } {
  const l = lang(input.language);
  const c = ctx.campaign;
  if (!c) return { text: '', hashtags: [] };
  const conv = c.customersCount ? Math.round((c.buyersCount / c.customersCount) * 1000) / 10 : 0;
  const cpl = c.customersCount ? Math.round(c.spent / c.customersCount) : null;
  const cpb = c.buyersCount ? Math.round(c.spent / c.buyersCount) : null;
  const ar = l !== 'en';
  const out: string[] = [];
  out.push(ar ? `## تحليل حملة: ${c.name}` : `## Campaign analysis: ${c.name}`, '');
  out.push(
    ar
      ? `- الصرف: ${c.spent.toLocaleString('ar-EG')} من ${c.budget.toLocaleString('ar-EG')} (${Math.round(c.spentPercentage)}%)`
      : `- Spend: ${c.spent.toLocaleString('en-US')} of ${c.budget.toLocaleString('en-US')} (${Math.round(c.spentPercentage)}%)`,
    ar ? `- العملاء: ${c.customersCount} — المشترين: ${c.buyersCount} (تحويل ${conv}%)` : `- Leads: ${c.customersCount} — buyers: ${c.buyersCount} (${conv}% conversion)`,
  );
  if (cpl !== null) out.push(ar ? `- تكلفة العميل: ${cpl.toLocaleString('ar-EG')}` : `- Cost per lead: ${cpl.toLocaleString('en-US')}`);
  if (cpb !== null) out.push(ar ? `- تكلفة المشتري: ${cpb.toLocaleString('ar-EG')}` : `- Cost per buyer: ${cpb.toLocaleString('en-US')}`);
  out.push('', ar ? '### التوصيات' : '### Recommendations');
  const recs: string[] = [];
  if (!c.customersCount) recs.push(ar ? 'الحملة مجابتش عملاء لسه: راجع الاستهداف والكرييتف وجرّب جمهور أوسع.' : 'No leads yet: review targeting and creative, try a broader audience.');
  else if (conv < 5) recs.push(ar ? 'التحويل ضعيف: راجع سرعة رد المبيعات وجودة العملاء، وضيّق الاستهداف.' : 'Low conversion: check sales response time and lead quality, narrow targeting.');
  else recs.push(ar ? 'التحويل كويس: فكّر تزوّد الميزانية على نفس الجمهور.' : 'Healthy conversion: consider scaling the budget on the same audience.');
  if (c.spentPercentage > 90 && c.daysRemaining > 3) recs.push(ar ? 'الميزانية قربت تخلص والحملة لسه قدامها وقت: قلّل الصرف اليومي أو زوّد الميزانية.' : 'Budget nearly spent with days left: lower daily spend or add budget.');
  if (c.spentPercentage < 40 && c.daysRemaining <= 3) recs.push(ar ? 'فيه ميزانية مش متصرفة والحملة قربت تخلص: زوّد الصرف أو مدّ المدة.' : 'Unspent budget near the end: increase spend or extend the dates.');
  recs.push(ar ? 'جرّب نسختين من الإعلان (A/B) وقارن تكلفة العميل لكل نسخة.' : 'Run an A/B test of two creatives and compare cost per lead.');
  out.push(...recs.map((r) => `- ${r}`));
  if (input.prompt.trim()) out.push('', ar ? `> ملاحظتك: ${input.prompt.trim()}` : `> Your note: ${input.prompt.trim()}`);
  return { text: out.join('\n'), hashtags: [] };
}

export function generateFromTemplate(input: AiGenerateInput, ctx: TemplateContext = {}): AiGenerateResult {
  const count = Math.min(Math.max(Math.round(input.variants) || 1, 1), 3);
  const make = (v: number) => {
    switch (input.kind) {
      case 'Post':
        return post(input, ctx, v);
      case 'Caption':
        return caption(input, ctx, v);
      case 'Hashtags':
        return { text: '', hashtags: hashtags(input, ctx, 15, hash(input.prompt) + v * 3) };
      case 'CampaignIdeas':
        return ideas(input, ctx, v);
      default:
        return analysis(input, ctx);
    }
  };
  const variants = input.kind === 'CampaignAnalysis' ? [make(0)] : Array.from({ length: count }, (_, v) => make(v));
  return { kind: input.kind, source: 'Template', variants, model: null, generatedAt: new Date().toISOString() };
}
