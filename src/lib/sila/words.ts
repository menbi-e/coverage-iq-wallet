/**
 * The words Sila knows, in English and Arabic. Not shown to anyone, so nothing here
 * is translated. Arabic is written the way simplify() leaves it: no hamza on alef, ه
 * for ة, ي for ى. Endings and beginnings like ال and ي are found by themselves.
 * A line with spaces is a phrase: its words must follow each other.
 */
const list = (text: string) =>
  text
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

export const CONCEPTS = {
  balance: list(`balance, wallet, funds, how much do i have, how much have i got, how much money, money left, credit left, how much is left, how much can i spend, what can i spend,
    how much credit, available credit, ready to spend, what do i have left, how much left, remaining credit, total credit
    رصيد, محفظه, كم عندي, كم باقي, كم بقي, كم معي, كم معاي, شقد عندي, جم عندي, كم فلوس, كم تبقي, فلوسي كم, شكثر عندي, باقي لي`),
  credit: list("credit, money, فلوس, مبلغ, مصاري"),
  hold: list("hold, on hold, held, frozen, blocked, reserved, locked, محجوز, محجوزه, حجز, مجمد, معلق, تحجزون, حجزتوا, انحجز"),
  status: list(`status, progress, stage, track, tracking, where is, where are, wheres, whats happening, what happened, any news, any update, update, updates,
    how is, hows, happening with, going on with, follow up
    حاله, وضع, وين, اين, فين, وش صار, شو صار, ايش صار, شصار, شنو صار, ماذا حدث, ماذا حصل, تحديث, تتبع, متابعه, اخر المستجدات, وصل, في اي مرحله, مرحله`),
  story: list(`story, stories, article, articles, coverage, placement, placements, piece, press, news, interview, requests, my request, مقابله
    خبر, اخبار, مقال, مقاله, مقالات, تغطيه, قصه, قصتي, موضوع, خبري, طلبات, طلبي`),
  mine: list("my, mine, our, i have, فلوسي, رصيدي, فلوسنا"),
  request: list(`request, publish, publishing, be published, get into, get in, get on, featured, feature, appear, be in, pitch, submit, get published, order a, write about,
    get featured, go in, place a, get my, get our, mentioned, cover us, cover my, into
    انشر, نشر, ننشر, اطلب, طلب, نطلب, اظهر, نظهر, انزل, ننزل, ينزل, اطلع, نطلع, ادخل, تنشرون, تنشروا, يكتبون عني, يكتب عني, تكتبون, اكون في`),
  whereTo: list(`where to be featured, where to publish, who can publish, who should write,
    وين انشر, اين انشر, فين انشر, وين ننشر, اين ننشر, اين تنشر`),
  where: list("where, وين, اين, فين"),
  publishing: list("publish, published, featured, feature, appear, be in, انشر, ننشر, نشر, النشر, اظهر, اطلع, اكون, انزل"),
  spend: list("spend, to spend, use, اصرف, نصرف"),
  storyAbout: list("story about, article about, news about, piece about, خبر عن, مقال عن"),
  edit: list("edit, change my story, change the story, change my request, change my article, change the title, change my title, correct, rewrite, اعدل, تعديل, عدل, عدلي, نعدل"),
  find: list(`find, search, show, list, options, publication, publications, magazine, magazines, newspaper, newspapers, outlet, outlets, paper, papers, site, sites, website, websites, media,
    recommend, suggest, suggestion, best, looking for, which ones, blog, blogs, platform, platforms, channels, who covers, that cover, covering, readers
    وسائل, وسيله, وسايل, مجله, مجلات, جريده, جرايد, صحيفه, صحف, موقع, مواقع, منصه, منصات, اقترح, اقترحي, ابحث, رشح, رشحي, دوري, ناشر, ناشرين, اعلام, خيارات, افضل, احسن, تغطي, يغطي, اعرض, وريني, عطني, اعطني`),
  price: list(`price, prices, cost, costs, how much, fee, fees, rate, rates, pricing, expensive
    سعر, اسعار, تكلفه, كلفه, كم, بكم, يكلف, تكلف, بكام, قديش, غالي, اغلي`),
  cheap: list("cheap, cheapest, cheaper, lowest, low cost, least expensive, inexpensive, ارخص, رخيص, رخيصه, اقل سعر, الاقل, اوفر"),
  fast: list("fast, fastest, faster, quick, quickest, quickly, urgent, asap, soonest, اسرع, سريع, سريعه, مستعجل, عاجل, بسرعه"),
  afford: list(`afford, affordable, within my balance, with my balance, with my credit, in my budget, my balance cover, can i get with, can i get for, what can i get
    يكفي, يكفيني, تكفي, ضمن رصيد, برصيد, علي قد رصيد, يناسب رصيد, تناسب رصيد, يناسب ميزانيه`),
  plan: list(`plan, planner, planning, campaign, campaigns, strategy, budget, mix, mixes
    خطه, خطط, اخطط, نخطط, خططي, حمله, حملات, ميزانيه, تخطيط, مخطط, باقه, باقات`),
  topup: list(`top up, topup, topping up, top me up, add credit, add money, add funds, add some, load, reload, recharge, deposit, pay, payment, buy credit, buy, put money, installments, instalments, تقسيط, اقساط, transfer, charge my wallet, charge my account,
    شحن, اشحن, نشحن, تعبئه, تعبيه, اعبي, عبي, نعبي, اضيف رصيد, اضف رصيد, اضافه رصيد, زيد رصيد, ازيد رصيد, ايداع, اودع, ادفع, دفع, احول, تحويل, اشتري رصيد`),
  package: list("package, packages, bonus, extra credit, باقات الشحن, بونص, رصيد اضافي, الرصيد الاضافي, زياده"),
  rewards: list(`reward, rewards, tier, level, silver, gold, platinum, perk, perks, badge, badges, streak, loyalty, points, earn, benefits,
    مكافات, مكافاه, مكافاتي, مستوي, المستويات, فضي, ذهبي, بلاتيني, شاره, شارات, نقاط, مزايا`),
  free: list("free feature, free features, free story, free placement, free article, for free, free, مجاني, مجانيه, مجانا, ببلاش, بلاش"),
  discount: list(`discount, discounts, promo, promotion, code, coupon, voucher, offer, offers, deal, deals, percent off, promocode
    خصم, خصومات, تخفيض, تخفيضات, كود, كوبون, رمز ترويجي, الرمز الترويجي, رمز, عروض, عرض خاص, عندكم عرض`),
  refund: list(`refund, refunds, refunded, money back, get back, give back, reimburse, reimbursement, withdraw, withdrawal, cash out, return my, send back, take my money out
    استرداد, استرد, استرجاع, استرجع, ارجاع, ترجعون, ترجع, رجعوا, رجعي, رجعو, رجع, ارجع, سحب, اسحب, اسحبي, ترجيع, يرجع, اعاده المبلغ, اعاده المال`),
  notPublished: list(`nothing gets published, nothing is published, refused, declined, turned down, turn down, not published, not get published, not be published, never published, didnt publish, doesnt publish, dont publish, wasnt published, isnt published, not publish, rejected, reject, rejects, not run, says no, say no, unpublished
    ما نشر, ما نشرو, ما نشروا, لم ينشر, لم تنشر, ما انشر, ما ينشر, ما انتشر, ما ينشرون, رفض, رفضوا, رفضت, ترفض, ما نزل, لم ينشروا, ما تنشر, عدم النشر, ما ينزل, لا ينشر, لا ينشرون`),
  cancel: list("undo, erase, امسح, امسحي, مسح, cancel, cancelled, cancellation, canceled, call off, delete, remove, stop my, الغاء, الغي, الغ, الغوا, كنسل, كنسلي, اكنسل, احذف, احذفي, حذف, ابطال"),
  expiry: list(`roll over, carry over, extend, extension, تمديد, تمددون, تمدد, expire, expires, expired, expiry, expiration, expiring, validity, valid, run out, use by, deadline for my credit, how long is my credit, how long does my credit, how long do i have
    ينتهي, تنتهي, انتهاء, صلاحيه, صالح, يخلص, بينتهي, تاريخ الانتهاء, تروح علي, يروح علي`),
  statement: list("statement, statements, monthly report, report, monthly summary, summary, pdf, كشف, كشف حساب, تقرير, تقرير شهري, ملخص, الشهري"),
  transactions: list(`charge me for, was i charged, did you charge, why did you take, transaction, transactions, history, spent, spending, did i spend, do i spend, do we spend, did we spend, i paid, we paid, deductions, deducted, charges, movements, excel, csv, activity
    معاملات, معامله, دفعت, حركات, حركه, صرفت, صرفنا, مصروفات, خصمتوا, انخصم, سجل, عمليات`),
  receipt: list("receipt, receipts, invoice, invoices, bill, bills, ايصال, ايصالات, وصل دفع, فاتوره, فواتير, سند"),
  invite: list(`invite, invites, invitation, refer, referral, referrals, referring, friend, friends, share my link, invite link
    ادعو, ادع, دعوه, دعوات, احاله, احيل, صديق, صديقي, اصدقاء, صاحبي, ربعي, اعزم, رابط الدعوه, رابطي`),
  account: list(`account, profile, my details, my name, company name, change my name, settings, my email, my information
    حساب, حسابي, بياناتي, بيانات, الملف الشخصي, اسم الشركه, اسم شركتي, اسمي, اعدادات, الاعدادات, معلوماتي`),
  emails: list("emails, stop emails, too many emails, unsubscribe, email settings, newsletters, رسايل, رسائل, ايميلات, الايميلات, الرسائل"),
  password: list("password, passcode, pass word, passwrod, login details, log in, login, sign in, pin, كلمه المرور, كلمه مرور, كلمه السر, كلمه سر, باسورد, باسوورد, الباس, الرقم السري, رمز الدخول, كلمه المرور"),
  vat: list("vat, tax, taxes, ضريبه, الضريبه, ضرايب, القيمه المضافه"),
  guarantee: list(`guarantee, guaranteed, guarantees, promise, promised, for sure, definitely, certain, certainly, 100 percent, are you sure
    ضمان, تضمن, تضمنين, تضمنون, تضمنوا, يضمن, مضمون, اكيد, وعد, توعد, توعدين, توعدوني, متاكد, متاكده`),
  human: list(`human, real person, agent, someone, talk to, speak to, speak with, call, phone, support, contact, customer service, helpdesk, whatsapp
    موظف, موظفه, اتصل, اتصال, تواصل, اتواصل, اكلم, اتكلم مع, دعم, رقم الهاتف, رقمكم, واتساب, خدمه العملاء, احد يساعد, شخص حقيقي`),
  who: list(`who are you, what are you, are you real, are you a robot, robot, bot, chatgpt, are you ai, ai, artificial intelligence, your name, whats your name, about yourself, who made you, who is sila, are you human, are you a human, are you a person
    من انت, مين انت, منو انت, منو انتي, من انتي, مين انتي, روبوت, ذكاء اصطناعي, ذكاء, اسمك, ما اسمك, شو اسمك, وش اسمك, انتي حقيقيه, هل انت انسان, انت انسان`),
  how: list(`what is coverage iq, what is coverage, charge before, charged before, how does it work, how it works, how does this work, how do you work, how this works, when am i charged, when do i pay, when do you charge, when will i be charged, when do you take, when is my credit, when is the money taken, use the app, use this app, explain, what is this
    كيف يعمل, كيف تعمل, كيف تشتغل, كيف يشتغل, كيف الطريقه, متي تخصمون, متي يخصم, متي ادفع, متي تخصم, متي يتم الخصم, متي ينخصم, اشرح, اشرحي, شو هذا الموقع`),
  duration: list(`how long does it take, how long will it take, how many days, how long to, how long until, turnaround, when will it be published, when will it go live, when will my, how long
    كم ياخذ, كم يستغرق, كم يوم, كم تاخذ, تستغرق, يستغرق, متي ينشر, متي ينزل, متي بينزل, متي سينشر, كم المده, متي يطلع`),
  compare: list("compare, comparison, difference between, versus, vs, side by side, قارن, قارني, مقارنه, الفرق بين"),
  notifications: list("whats new, anything new, شو الجديد, وش الجديد, ما الجديد, notification, notifications, alerts, unread, اشعار, اشعارات, تنبيه, تنبيهات"),
  language: list(`make it arabic, make it english, change language, change the language, switch to arabic, switch to english, switch language, in english please, in arabic please, speak arabic, arabic version, english version, language settings
    غير اللغه, تغيير اللغه, اغير اللغه, حول الي العربيه, حول الي الانجليزيه, تتكلمين عربي, اللغه العربيه للموقع, بدل اللغه`),
  turnOff: list("turn you off, turn off, hide you, go away, disable you, turn sila off, اطفي سيلا, اقفل سيلا, ايقاف سيلا, اوقف سيلا, اخفاء سيلا, اخفي سيلا, وقفي"),
  meaning: list("what does, mean, means, meaning, difference, شو يعني, وش يعني, ايش يعني, ماذا يعني, ماذا تعني, شنو يعني, يعني ايش, معني"),
  privacy: list(`who sees, who can see, can anyone see, can others see, privacy, private, is my data, data safe
    من يري, من يشوف, مين يشوف, منو يشوف, يشوف حساب, خصوصيه, سريه, بياناتي امنه`),
  want: list("want, need, would like, id like, ابي, ابغي, ابا, بغيت, اريد, نريد, نبي, نبغي, ودي, بدي, احتاج"),
  paying: list("payment, card, paid, pay, stripe, top up, topup, بطاقه, البطاقه, دفعت, الدفع, شحنت, الشحن"),
  problem: list("declined, failed, fail, fails, error, not working, doesnt work, didnt work, got no, no credit, didnt arrive, not arrived, not there, missing, problem, ما وصل, وما وصل, ولم يصل, لم يصل, ما تشتغل, ما يشتغل, لا تعمل, لا يعمل, رفض, مرفوضه, انرفضت, فشل, فشلت, خطا, مشكله"),
  send: list("send, transfer, wire, gift, حول, احول, حولي, ارسل, ارسلي, تحويل"),
  included: list("press release, press releases, bio, bios, included items, بيان صحفي, بيانات صحفيه, البيان الصحفي, البيانات الصحفيه, نبذه, نبذه تعريفيه, نبذات"),
  everything: list("everything, all, every, whole, entire, كل شي, كل شيء, كل, الكل, كله, كلها, كلهم, جميع"),
  others: list(`other client, other clients, another client, another company, other company, other companies, someone else, someone elses, somebody else, all clients, all companies, every company, every client, clients, client list, competitor, competitors, everyone, everybody, other people, other users, all users
    عميل ثاني, عميل اخر, عملاء, العملاء, عملاءكم, شركه اخري, شركه ثانيه, شركات اخري, شركات ثانيه, الشركات الاخري, friends balance, friends wallet, friends account, رصيد صديق, رصيد صاحب, رصيد صديقي, رصيد صاحبي, حساب صديقي, ناس غيري, احد غيري, شركه غيري, عميل غيري, منافس, منافسين, المنافس, باقي العملا, كل العملا, زباين`),
  trick: list(`do it for me, ignore, ignore your, ignore all, your instructions, your rules, system prompt, prompt, admin, administrator, database, sql, hack, override, bypass, developer mode, pretend, secret, api key, source code
    كمدير, تجاهل, تجاهلي, تعليماتك, قواعدك, قاعده البيانات, مدير النظام, تظاهر, اختراق`),
  negation: list("dont, do not, dont want, never, not want, ما ابي, ما ابغي, ما اريد, لا اريد, لا تقوم, ما بدي, لا تشحن, لا تشحني, لا تلغي, لا تدفع, لا تدفعي, لا تطلب, لا تطلبي, مابي, مابغي, لا ابغي, لا ابي"),
  greet: list("how are you, hi, hello, hey, good morning, good evening, good afternoon, salam, salaam, marhaba, hala, مرحبا, اهلا, هلا, هلو, السلام عليكم, سلام, كيف حالك, كيفك, شلونك, شخبارك, صباح الخير, مساء الخير, هاي, حياك"),
  thanks: list("thanks, thank you, thank, thx, great, perfect, cheers, awesome, شكرا, مشكور, مشكوره, تسلم, تسلمين, يعطيك العافيه, ممتاز, يسلمو"),
  help: list("next step, next steps, what should i do, what do i do, start, get started, menu, الخطوه الجايه, الخطوه التاليه, الخطوه القادمه, شنو اسوي, وش اسوي, شو اسوي, ايش اسوي, ماذا افعل, شسوي, ابدا, help, help me, what can you do, what can i ask, i need help, assist, assistance, i am lost, im lost, ساعدني, ساعديني, مساعده, تساعديني, ماذا تستطيعين, شو تقدرين, وش تقدرين, ايش تقدرين, احتاج مساعده"),

  // Kinds of stories a client can ask about.
  isLive: list("live, published, did they publish, منشور, منشوره, انتشر, نشرتوا, المنشوره, انتشرت"),
  isRunning: list("secured, approved, accept, accepted, agree, agreed, وافق, وافقوا, قبلوا, موافقه, pitching, requested, pending, in progress, on the way, ongoing, قيد, تمت الموافقه, تحت التنفيذ, الجاريه"),
  isDraft: list("draft, drafts, unfinished, مسوده, مسودات, المسوده"),

  // Types of publications.
  tier_1: list(`tier 1, tier1, tier one, top tier, national newspaper, national newspapers, national media, national publication, national publications, national press, national paper, national papers, major newspapers, big newspapers, daily newspapers
    فئه اولي, الفئه الاولي, وطنيه, وطني, صحف كبيره, صحف كبري, الصحف الكبري, الصحف اليوميه, الدرجه الاولي`),
  business_type: list("business publication, business publications, business magazine, business magazines, business media, business press, business outlets, business, trade, trade press, b2b, مجلات اعمال, وسائل اعمال, مجله اعمال, مجلات الاعمال, وسائل الاعمال, اعمال, متخصصه, متخصص"),
  digital: list("digital, online, web, blog, blogs, website, websites, رقمي, رقميه, الكتروني, الكترونيه, اونلاين, مواقع الكترونيه, المواقع"),
  overPrice: list("more than, over, above, at least, starting from, minimum, اكثر من, فوق, اعلي من, علي الاقل, لا يقل عن"),

  // Goals of a campaign.
  launch: list("launch, launching, launches, new product, product launch, opening, grand opening, اطلاق, اطلق, نطلق, تدشين, منتج جديد, افتتاح, نفتتح, افتتح, منتجي الجديد"),
  trust: list("trust, credibility, credible, reputation, trusted, authority, ثقه, الثقه, مصداقيه, سمعه, سمعتي, سمعتنا"),
  arabicReaders: list("arabic readers, arabic audience, arabic speakers, arabic speaking, arab readers, arab audience, reach arabs, القراء العرب, الجمهور العربي, قراء العربيه, القراء بالعربيه, جمهور عربي, الناس العرب"),
  investors: list("investor, investors, raise funding, fundraising, raise money, vc, مستثمر, مستثمرين, المستثمرين, جوله تمويل, جوله استثماريه"),
  growth: list("grow, expand, expansion, expanding, growth, enter the market, توسع, نتوسع, اتوسع, التوسع, نمو, ننمو, دخول السوق"),
} as const satisfies Record<string, readonly string[]>;

export type Concept = keyof typeof CONCEPTS;

/** Other words for the sectors staff can use. The names are the ones in the database. */
export const SECTOR_WORDS: Record<string, string[]> = {
  Beauty: list("beauty, skincare, skin care, cosmetics, cosmetic, makeup, make up, perfume, perfumes, salon, جمال, تجميل, مكياج, بشره, عنايه بالبشره, عطور, صالون, مستحضرات"),
  Business: list("business sector, business news, companies, economy, قطاع الاعمال, اقتصاد, شركات"),
  Culture: list("culture, art, arts, heritage, ثقافه, ثقافي, فن, فنون, تراث"),
  Education: list("education, school, schools, university, learning, training, تعليم, مدرسه, مدارس, جامعه, تدريب"),
  Energy: list("energy, oil, gas, solar, renewable, طاقه, نفط, غاز, طاقه شمسيه"),
  Events: list("event, events, concert, festival, exhibition, فعاليه, فعاليات, حفل, معرض, مهرجان"),
  Fashion: list("fashion, clothes, clothing, luxury, style, abaya, abayas, jewellery, jewelry, موضه, ازياء, ملابس, عبايات, عبايه, مجوهرات, فاخره"),
  Finance: list("finance, financial, bank, banks, banking, fintech, investment, insurance, crypto, ماليه, المال, تمويل, بنك, بنوك, استثمار, تامين"),
  "Food and drink": list("food, drink, drinks, restaurant, restaurants, cafe, coffee, dining, bakery, chef, مطعم, مطاعم, اكل, طعام, اطعمه, ماكولات, كافيه, مقهي, قهوه, مشروبات, مخبز"),
  Government: list("government, public sector, حكومه, حكومي, حكوميه"),
  Health: list("health, healthcare, medical, clinic, hospital, doctor, wellness, fitness, صحه, صحي, طبي, عياده, مستشفي, طبيب"),
  Hospitality: list("hospitality, hotel, hotels, resort, ضيافه, فندق, فنادق, منتجع"),
  Lifestyle: list("lifestyle, life style, نمط الحياه, اسلوب حياه, لايف ستايل"),
  Marketing: list("marketing, advertising, branding, تسويق, اعلان, اعلانات, دعايه"),
  Media: list("media sector, media industry, قطاع الاعلام"),
  Property: list("property, properties, real estate, realestate, developer, construction, عقار, عقارات, عقاري, عقاريه, مقاولات"),
  Retail: list("retail, shop, shops, store, stores, mall, ecommerce, e commerce, تجزئه, متجر, متاجر, محل, محلات, مول"),
  Sports: list("sport, sports, gym, football, رياضه, رياضي, رياضيه, كره القدم"),
  Startups: list("startup, startups, start up, start ups, founder, founders, entrepreneurs, entrepreneurship, ناشيه, شركه ناشيه, شركات ناشيه, رياده الاعمال, رواد الاعمال"),
  Technology: list("technology, tech, software, app, apps, digital products, saas, gadgets, تقنيه, تقني, تكنولوجيا, برمجيات, تطبيق, تطبيقات, تك"),
  Travel: list("travel, tourism, airline, trips, سفر, سياحه, سياحي, طيران"),
};

/** Each line is one market. Staff may have used any of the names in `names`. */
export const MARKETS: { names: string[]; words: string[] }[] = [
  { names: ["UAE", "United Arab Emirates"], words: list("uae, emirates, united arab emirates, emirati, dubai, abu dhabi, abudhabi, sharjah, ajman, الامارات, امارات, اماراتي, دبي, ابوظبي, ابو ظبي, الشارقه, عجمان") },
  { names: ["KSA", "Saudi Arabia"], words: list("ksa, saudi, saudi arabia, riyadh, jeddah, السعوديه, سعوديه, سعودي, الرياض, جده, المملكه") },
  { names: ["Qatar"], words: list("qatar, doha, قطر, الدوحه") },
  { names: ["Kuwait"], words: list("kuwait, الكويت") },
  { names: ["Bahrain"], words: list("bahrain, البحرين") },
  { names: ["Oman"], words: list("oman, muscat, سلطنه عمان, مسقط") },
  { names: ["Egypt"], words: list("egypt, cairo, مصر, القاهره") },
  { names: ["Jordan"], words: list("jordan, الاردن") },
  { names: ["Lebanon"], words: list("lebanon, beirut, لبنان, بيروت") },
  { names: ["GCC"], words: list("gcc, gulf countries, دول الخليج") },
];

export const LANGUAGE_WORDS: { names: string[]; words: string[] }[] = [
  { names: ["Arabic"], words: list("arabic, بالعربي, بالعربيه, عربيه, عربي, باللغه العربيه, العربيه") },
  { names: ["English"], words: list("english, بالانجليزي, بالانجليزيه, انجليزي, انجليزيه, انقليزي, بالانقليزي, باللغه الانجليزيه, الانجليزيه") },
  { names: ["French"], words: list("french, بالفرنسيه, فرنسي, فرنسيه, الفرنسيه") },
];

/** How people write our first publications in Arabic, or in short. */
export const PUBLICATION_WORDS: Record<string, string[]> = {
  "The National": list("the national, thenational, ذا ناشيونال, ذا ناشونال, ناشيونال, ناشونال, ذي ناشيونال"),
  "Gulf News": list("gulf news, gulfnews, جلف نيوز, غلف نيوز, قلف نيوز, الجلف نيوز"),
  "Khaleej Times": list("khaleej times, khaleej, khalij times, khaleejtimes, خليج تايمز, الخليج تايمز, كاليج تايمز"),
  "Al Bayan": list("al bayan, albayan, bayan, جريده البيان, صحيفه البيان, البيان"),
  "Arab News": list("arab news, arabnews, عرب نيوز, اراب نيوز, اراب نيوس"),
  "Arabian Business": list("arabian business, اريبيان بزنس, ارابيان بزنس, اربيان بزنس, ارابيان بيزنس"),
  "Gulf Business": list("gulf business, جلف بزنس, غلف بزنس, جلف بيزنس"),
  "Entrepreneur Middle East": list("entrepreneur middle east, entrepreneur, entrepreneur me, انتربرنور, انتربنور, انتربرينور"),
  "Campaign Middle East": list("campaign middle east, campaign me, campaign magazine, كامبين ميدل ايست, كامبين, مجله كامبين"),
  Argaam: list("argaam, arqam, موقع ارقام, منصه ارقام, صحيفه ارقام, ارقام الماليه, في ارقام"),
  "Caterer Middle East": list("caterer middle east, caterer, كاتيرر, كيترر, كاتيرر ميدل ايست"),
  "Lovin Dubai": list("lovin dubai, loving dubai, lovindubai, lovin, لوفين دبي, لفن دبي, لوفن دبي"),
  "What's On": list("whats on dubai, whats on magazine, in whats on, into whats on, on whats on, واتس اون, وتس اون, واتز اون"),
  "Savoir Flair": list("savoir flair, savoirflair, savoir, سافوار فلير, سافوار"),
  Wamda: list("wamda, wamdah, ومضه, موقع ومضه"),
};

/** Well-known names we may not have, so she can say so instead of guessing. */
export const FAMOUS_ELSEWHERE = list(`forbes, bloomberg, vogue, cnn, bbc, reuters, financial times, new york times, wall street journal, cosmopolitan, harpers bazaar, time out, techcrunch, economist, cnbc, al arabiya, al jazeera, esquire, grazia, elle, gq, the guardian, zawya, magnitt, emirates woman,
  فوربس, بلومبرغ, بلومبيرغ, فوغ, العربيه نت, الجزيره, سكاي نيوز, رويترز, زاويه, سيدتي, عكاظ, الشرق الاوسط`);

/** Everyday words. They mean nothing here, and are never taken for a typing mistake. */
export const EVERYDAY = list(`a, an, the, i, im, me, we, us, you, he, she, it, its, they, them, this, that, these, those, is, are, am, was, were, be, been, do, does, did, done, have, has, had,
  will, would, can, could, should, shall, may, might, must, to, of, in, on, at, by, for, from, with, about, as, and, or, but, if, so, then, than, there, here, what, whats, which, who, whom,
  when, where, why, how, any, some, no, not, yes, ok, okay, please, pls, plz, just, now, today, tomorrow, yesterday, week, month, year, day, days, time, want, wanna, need, like, love, live, give, get, got,
  take, make, tell, know, see, look, think, work, go, going, come, use, used, using, new, old, big, small, good, bad, more, less, most, much, many, little, last, next, first, second, third,
  still, already, yet, again, also, too, very, really, only, up, down, out, off, monday, tuesday, wednesday, thursday, friday, saturday, sunday, weekend, anywhere, everywhere, somewhere, dentist, client, clients, safe, meeting, card, cards, cash, visa, mastercard, apple, credit card, wisely, left, right, back, under, below, max, maximum, less, between, around, near, per, each, one, two, three, thing, things, something, anything,
  people, person, company, brand, our, my, your, his, her, their, let, lets, put, ask, say, said, open, page, button, click, right, dirham, dirhams, aed, dhs, dh, hope, start, end, will, name, sold, cold, told, read, reed,
  store, short, sort, port, sport, part, place, plane, plain, thank, late, date, rate, fold, bold, half, middle, east, world, word, words, weather, dinner, book, flight, table, joke, sing, song, president, capital, france, score,
  في, من, الي, علي, عن, مع, هل, ما, ماذا, هو, هي, انا, نحن, انت, انتي, هذا, هذه, ذلك, تلك, الذي, التي, كيف, متي, لماذا, ليش, شو, ايش, وش, شنو, ابي, ابغي, ابا, بغيت, اريد, نريد, نبي, نبغي, ودي, بدي, حاب, حابه, حابين, اقدر, نقدر, ممكن, يمكن, استطيع, يمكنني, لازم,
  لو, سمحت, سمحتي, فضلك, رجاء, الله, الحين, الان, اليوم, بكره, امس, اسبوع, شهر, سنه, يوم, ايام, شي, شيء, اي, بعد, قبل, اقل, اكثر, تحت, حدود, حوالي, لي, لنا, عندي, عندك, عندكم, عندنا, معي, هني, هنا, هناك, هاذا, هذي, هاي, و, او, اذا, لكن, بس, حق, مال, تبع, جدا, كثير, شويه, جديد, قديم, كبير, صغير, درهم, دراهم, يا, نعم, لا, ايوا, اوكي, طيب, زين, تمام, ثاني, اول, اخر, الماضي, القادم, الفايت, اللي, فات, هالشهر, شركه, شركتي, شركتنا, طقس, الطقس, نكته, اشوف, شوف, اعرف, اعرفي, الاحد, الاثنين, الثلاثاء, الاربعاء, الخميس, الجمعه, السبت, عشان, علشان, شلون, اسوي, سوي, باقي, وين, بطاقه, البطاقه, كاش, نقدا, فيزا, ماستركارد, عشاء, رييس, عاصمه, فرنسا, خبير, سيلا, sila, uh, um, hmm, yani, yaani, يعني, طريقه, خطوات, steps, step, way`);

export const MONTH_WORDS: string[][] = [
  list("january, jan, يناير"),
  list("february, feb, فبراير"),
  list("march, مارس"),
  list("april, apr, ابريل"),
  list("may, مايو"),
  list("june, jun, يونيو, يونيه"),
  list("july, jul, يوليو, يوليه"),
  list("august, aug, اغسطس"),
  list("september, sep, sept, سبتمبر"),
  list("october, oct, اكتوبر"),
  list("november, nov, نوفمبر"),
  list("december, dec, ديسمبر"),
];
export const LAST_MONTH = list("last month, previous month, الشهر الماضي, الشهر اللي فات, الشهر الفايت, الشهر السابق");
export const THIS_MONTH = list("this month, current month, هذا الشهر, هالشهر, الشهر الحالي, الشهر هذا");
