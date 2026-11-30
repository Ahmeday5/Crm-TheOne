# برومبت الباك إند — الأهداف v2: إخفاء المنتهية + فلترة شهري/سنوي + إصلاح لوحة المتصدرين

> **العقد ده نهائي.** الفرونت اتبنى عليه بالحرف ومستني بس يقلب فلاج (`CONTRACT_MOCKS.goalsV2 = false`).
> أي اسم باراميتر / اسم حقل / شكل ريسبونس لازم يطلع **زي ما هو مكتوب هنا بالظبط** (camelCase في الـ JSON، والباراميترز PascalCase زي باقي `/api/Goals`).
> لو في حاجة مش قادر تنفذها زي ما هي، **قول قبل ما تغيّر** — متغيرش العقد من نفسك.

كل الريسبونسات بنفس الـ envelope المعتاد في المشروع:

```json
{ "statusCode": 200, "message": "…", "data": <payload> }
```

---

## ⚠️ قواعد الشغل (مهمة)

- **متحرقش توكنز ووقت في اختبارات كتير.** مفيش test suite جديد، مفيش seeding بيانات وهمية على الداتا بيز الحقيقية.
- التحقق المطلوب = **طلب واحد لكل حالة** من الحالات المكتوبة في آخر كل قسم (Swagger أو curl)، تتأكد إن الريسبونس شكله صح وفيه داتا، وتقف.
- متعدّلش أي endpoint تاني غير اللي مذكور هنا. متكسرش الشكل الحالي لـ `Goal` DTO.
- نفس حسابات النقاط/المكافأة/العمولة الموجودة حالياً في `Goal` DTO (`earnedPoints`, `earnedReward`, `contributors[]`) **تتعاد استخدامها** — متكتبش معادلة جديدة؛ لازم الرقم في لوحة المتصدرين يطابق الرقم اللي على كارت الهدف.

---

## تعريفات مشتركة (تُستخدم في كل الأقسام)

### `now`
اللحظة الحالية بنفس الـ "kind" اللي `StartDate` / `EndDate` متخزنين بيه. لو متخزنين UTC → `DateTime.UtcNow`. لو متخزنين بتوقيت القاهرة (wall-clock) → الوقت الحالي في `Africa/Cairo`. **لازم المقارنة تبقى بين نفس النوع.**

### حالة الهدف (Status) — بالتاريخ فقط، مالهاش علاقة بـ `IsAchieved`
| الحالة | الشرط |
|---|---|
| `Active` | `StartDate <= now && EndDate >= now` |
| `Upcoming` | `StartDate > now` |
| `Expired` | `EndDate < now` |
| `Current` | `EndDate >= now` (يعني Active + Upcoming) |
| `All` | من غير شرط |

> هدف اتحقق (`IsAchieved = true`) وتاريخه لسه ما خلصش = `Active`. هدف اتحقق وتاريخه خلص = `Expired`. الفلترة بالتحقق ليها باراميتر لوحدها (`IsAchieved`) وموجود أصلاً.

### نافذة التاريخ (Year / Month) — شهري أو سنوي، مفيش يومي
- `Year` لوحده → النافذة = `[1 يناير Year 00:00 , 1 يناير Year+1 00:00)` بتوقيت القاهرة.
- `Year` + `Month` → النافذة = `[أول الشهر 00:00 , أول الشهر اللي بعده 00:00)` بتوقيت القاهرة.
- مفيش `Year` → مفيش فلترة بالتاريخ.
- **الهدف يدخل النافذة لو مدته بتتقاطع معاها (overlap):**
  `goal.StartDate < windowEnd && goal.EndDate >= windowStart`
  (يعني هدف من 20 أكتوبر لـ 10 نوفمبر يظهر في أكتوبر وفي نوفمبر.)
- حوّل حدود النافذة لنفس "kind" التخزين قبل المقارنة (لو التخزين UTC: أول نوفمبر 00:00 القاهرة = `2026-10-31T22:00:00Z`).

### Validation (يرجع 400 برسالة عربي واضحة في `message`)
| الحالة | الرسالة |
|---|---|
| `Status` قيمة مش من الخمسة (case-insensitive مقبول: `expired` = `Expired`) | `قيمة Status غير صحيحة` |
| `Month` من غير `Year` | `لازم تحدد السنة مع الشهر` |
| `Month` خارج 1–12 | `الشهر لازم يكون من 1 لـ 12` |
| `Year` خارج 2000–2100 | `السنة غير صحيحة` |

---

## 1) `GET /api/Goals` و `GET /api/Goals/my` — باراميترز جديدة

الموجود حالياً بيفضل زي ما هو: `Search`, `Type`, `Period`, `IsAchieved`.
الجديد:

| باراميتر | النوع | الافتراضي | الوصف |
|---|---|---|---|
| `Status` | `Current \| Active \| Upcoming \| Expired \| All` | **`Current`** | **من غير ما الفرونت يبعت حاجة، الأهداف المنتهية متظهرش.** |
| `Year` | int | — | فلترة سنوية/شهرية (شوف "نافذة التاريخ") |
| `Month` | int 1–12 | — | لازم معاه `Year` |

- كل الفلاتر **AND** مع بعض.
- الصلاحيات زي ما هي: `/Goals` = Admin (كل الأهداف)، `/Goals/my` = الموظف (أهدافه الفردية + الجماعية اللي هو فيها).

### الترتيب (Order)
- `Current` / `Active` / `Upcoming`: `EndDate` تصاعدي (الأقرب للانتهاء الأول)، وبعدين `Id` تنازلي.
- `Expired`: `EndDate` تنازلي (اللي خلص قريب الأول).
- `All`: الغير منتهية الأول (`EndDate` تصاعدي) وبعدها المنتهية (`EndDate` تنازلي).

### الريسبونس
**بدون أي تغيير** — `data` = `Goal[]` بنفس الـ DTO الحالي بالظبط (مش paged، مش متغلف في object).

### أمثلة
```
GET /api/Goals                                  → الحالية بس (نشطة + قادمة)
GET /api/Goals?Status=Expired                   → المنتهية بس
GET /api/Goals?Status=All&Year=2026             → كل أهداف 2026
GET /api/Goals/my?Status=Current&Year=2026&Month=11 → أهدافي الحالية اللي بتتقاطع مع نوفمبر 2026
GET /api/Goals?Month=11                         → 400 "لازم تحدد السنة مع الشهر"
```

---

## 2) جديد: `GET /api/Goals/status-counts`

عدّادات التابات اللي فوق الأهداف (الحالية ٧ · النشطة ٥ · القادمة ٢ · المنتهية ١٢ · الكل ١٩).

- **نفس باراميترز الـ list بالظبط** (`Search`, `Type`, `Period`, `IsAchieved`, `Year`, `Month`) — **ما عدا `Status`** (لو اتبعت يتجاهل).
- **النطاق حسب الدور:** Admin → نفس مجموعة `/Goals`. أي دور تاني → نفس مجموعة `/Goals/my`.
- Roles: `Admin`, `Sales` (نفس `/Goals/my`).
- لازم كل رقم = عدد العناصر اللي `/Goals` (أو `/Goals/my`) هيرجعها بنفس الفلاتر + الـ `Status` المقابل. **استخدم نفس الـ query/predicate** مش منطق مكرر.
- مهم: الـ route ده لازم يتسجل **قبل** / أو `{id}` يبقى عليه `:int` constraint (شوف قسم 3 — نفس المشكلة).

### الريسبونس
```json
{
  "statusCode": 200,
  "message": "Success",
  "data": {
    "current": 7,
    "active": 5,
    "upcoming": 2,
    "expired": 12,
    "all": 19
  }
}
```
(`current = active + upcoming`، `all = current + expired`.)

---

## 3) `GET /api/Goals/Leaderboard` — مش شغالة: شخّصها، صلّحها، وخليها ترجع داتا

### أ) التشخيص — بالترتيب ده، واقف أول ما تلاقي السبب (متجربش كل حاجة)
1. **تعارض الـ route مع `Goals/{id}`** — السبب الأشهر: لو `[HttpGet("{id}")]` من غير `:int`، كلمة `Leaderboard` بتتمسك كـ id → 400 / 404 / "not found". الحل: `[HttpGet("{id:int}")]` على كل الـ actions اللي فيها `{id}` في `GoalsController`. (نفس الكلام لـ `status-counts`.)
2. **الـ Roles:** لازم `[Authorize(Roles = "Admin,Sales")]` — الموظف بيفتح الصفحة.
3. **استثناء 500 من EF Core:** `GroupBy` على navigation / حسابات مش قابلة للترجمة لـ SQL. الحل: فلتر الأهداف في SQL (`Where` + `Include` المساهمات والمستخدم)، اعمل `ToListAsync()`، وبعدين اجمع في الميموري.
4. **ريسبونس فاضي دايماً:** الاستعلام بيعد الأهداف المتحققة بس، أو بيفلتر بـ `AchievedAt` بين `From`/`To`، أو بيتجاهل الأهداف الجماعية. الحل هو المعادلة اللي تحت.
5. **NullReference:** هدف `AssignedTo` بتاعه اتمسح / مساهم من غير user → اتخطاه.

اكتب في رد التسليم **سطر واحد**: إيه كان السبب بالظبط.

### ب) الباراميترز
| باراميتر | النوع | الوصف |
|---|---|---|
| `GoalType` | `Individual \| Team` | اختياري |
| `Year` | int | اختياري — نافذة سنوية |
| `Month` | int 1–12 | اختياري — لازم معاه `Year` |
| `UserId` | string | **Admin بس** — لأي دور تاني يتجاهل |
| `From` / `To` | ISO datetime | **قديم — يفضل شغال للتوافق**. لو `Year` اتبعت، `Year/Month` يكسبوا و `From/To` يتجاهلوا. |

مفيش `Year` ولا `From/To` → **كل الوقت**.
**`Status` مالوش دخل هنا** — لوحة المتصدرين تاريخية، الأهداف المنتهية بتتحسب عادي.

### ج) الحساب
1. هات الأهداف اللي بتتقاطع مع النافذة (نفس قاعدة الـ overlap) + `GoalType` لو موجود. (لو `From/To`: نفس الـ overlap بيهم.)
2. لكل هدف، وزّع على الأشخاص **بنفس الأرقام اللي في الـ Goal DTO**:
   - **Individual:** الشخص = `AssignedToId`.
     `points += goal.earnedPoints` · `reward += goal.earnedReward` · `collected += goal.currentProgress` · `goalsCount += 1` · `goalsAchieved += goal.isAchieved ? 1 : 0`
   - **Team:** لكل عنصر في `contributors[]`:
     `points += c.earnedPoints` · `reward += c.earnedReward` · `collected += c.contributionValue` · `goalsCount += 1` · `goalsAchieved += goal.isAchieved ? 1 : 0`
     (اللي ما ساهمش بحاجة في هدف جماعي مش بيتحسبله الهدف ده.)
3. استبعد المستخدمين المحذوفين / الـ inactive.
4. **رجّع كل شخص عنده هدف واحد على الأقل في النافذة** — حتى لو نقاطه 0. (عشان اللوحة متطلعش فاضية في أول الشهر.)
5. الترتيب: `totalPoints` تنازلي ← `totalReward` تنازلي ← `goalsAchieved` تنازلي ← `fullName` تصاعدي.
6. `rank` = competition ranking على `totalPoints`: نفس النقاط = نفس الترتيب، واللي بعدهم يقفز (1, 1, 3).
7. **`UserId` (Admin):** احسب الترتيب الكامل الأول، **وبعدين** فلتر على الشخص — عشان `rank` يفضل ترتيبه الحقيقي مش 1.
8. الأرقام العشرية: تقريب لخانتين (`Math.Round(x, 2, MidpointRounding.AwayFromZero)`).

### د) الصلاحيات
- `Admin`: كل الموظفين، وله `UserId`.
- `Sales`: **يشوف اللوحة كاملة** (كل الموظفين) — دي لوحة تحفيز. `UserId` يتجاهل.

### هـ) الريسبونس — `data` = array مباشرة (مش `{ items }` ومش paged)
```json
{
  "statusCode": 200,
  "message": "Success",
  "data": [
    {
      "rank": 1,
      "userId": "b1c2…",
      "fullName": "أحمد علي",
      "imageUrl": "/uploads/users/ahmed.jpg",
      "totalPoints": 120.5,
      "totalReward": 1500,
      "goalsAchieved": 2,
      "goalsCount": 3,
      "totalCollected": 45000
    },
    {
      "rank": 2,
      "userId": "d4e5…",
      "fullName": "منى حسن",
      "imageUrl": null,
      "totalPoints": 80,
      "totalReward": 900,
      "goalsAchieved": 1,
      "goalsCount": 2,
      "totalCollected": 30000
    }
  ]
}
```
| الحقل | النوع | ملاحظات |
|---|---|---|
| `rank` | int | ≥ 1 |
| `userId` | string | |
| `fullName` | string | |
| `imageUrl` | string \| null | server-relative زي باقي الـ endpoints |
| `totalPoints` | number | مجموع النقاط المكتسبة (prorated) |
| `totalReward` | number | مجموع المكافأة المكتسبة (prorated) |
| `goalsAchieved` | int | عدد الأهداف المتحققة |
| `goalsCount` | int | **جديد** — عدد الأهداف اللي الشخص فيها في النافذة |
| `totalCollected` | number | **جديد** — مجموع المبالغ اللي حصّلها |

لو مفيش أي أهداف خالص في النافذة → `data: []` و 200 (مش 404).

---

## ✅ التحقق المطلوب (بس كده — وبعدها اقف)

بتوكن Admin حقيقي، على الداتا الحقيقية:

1. `GET /api/Goals` → مفيش ولا هدف `endDate` بتاعه فات.
2. `GET /api/Goals?Status=Expired` → كلهم `endDate` فات.
3. `GET /api/Goals/status-counts` → `current + expired == all`، و `current` == طول (1).
4. `GET /api/Goals?Status=All&Year=<السنة الحالية>&Month=<الشهر الحالي>` → 200.
5. `GET /api/Goals?Month=5` → 400.
6. `GET /api/Goals/Leaderboard` → 200 و **array فيه عناصر** (لو الداتا بيز فيها أهداف أصلاً — لو فاضية قول كده صراحة، متعملش seed).
7. `GET /api/Goals/Leaderboard?Year=<السنة الحالية>` → 200.
8. بتوكن Sales: `GET /api/Goals/Leaderboard` → 200 (مش 401/403).

## 📦 رد التسليم (قصير)
- سبب عطل اللوحة في سطر.
- الملفات اللي اتغيرت.
- نتيجة الـ 8 طلبات فوق (status + عدد العناصر بس، من غير لصق ريسبونسات كاملة).
- أي انحراف عن العقد (المفروض صفر).

---

## ملحق (2026-11-30) — صلاحيات لوحة المتصدرين للشريط العام

الفرونت ضاف شريط صغير ثابت فوق كل الصفحات فيه **متصدر الشهر الحالي**، وبيظهر لكل الأدوار **ما عدا Developer**.
الشريط بيكلم: `GET /api/Goals/Leaderboard?Year=<السنة>&Month=<الشهر>`

المطلوب تعديل واحد بس:
- `[Authorize(Roles = "Admin,Sales,Marketing,Support")]` على `Goals/Leaderboard` (قراءة بس، ومن غير أي تغيير في الريسبونس).
- `Marketing` و `Support` بيشوفوا اللوحة كاملة زي `Sales`، و`UserId` بيتجاهل ليهم.
- `Developer` و `Client` يفضلوا 403.

التحقق: طلب واحد بتوكن Support لـ `GET /api/Goals/Leaderboard?Year=2026&Month=11` لازم يرجع 200.
