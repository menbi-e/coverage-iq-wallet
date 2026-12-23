import type { Phrase, T } from "../i18n";
import { FILS_PER_AED, includedText, quoteTopup, topupAmountProblem, type MoneyRules } from "../money";
import { GOALS, suggestMixes, type GoalKey } from "../planner";
import { canUseFreeFeature, readyFeatures, REWARD_TIERS, rewardProgress, tierPerks, type Reward } from "../rewards";
import { quoteStory, statusLabel, TIERS, whatHappensNext, type Publication, type Story } from "../stories";
import { EXAMPLES, QUESTIONS, type Answer, type Question } from "./questions";
import { simplify } from "./text";
import { understand, type Context } from "./understand";

/** Only what this client may see. Loaded again for every question (./data.ts). */
export type SilaData = {
  companyName: string;
  wallet: { ready_fils: number; held_fils: number; is_first_topup: boolean };
  /** The credit that ends first, also when that is months away. */
  nextExpiry: { fils: number; date: string } | null;
  rules: MoneyRules;
  included: { press_releases_left: number; bios_left: number };
  discounts: number[];
  rewards: Reward[];
  publications: Publication[];
  stories: Story[];
  offers: { code: string; title: string; percent_bps: number; ends_at: string }[];
  invites: { joined: number; own_invite: string | null };
  thisMonth: string;
};

const NO_FILTERS = { tier: null, sector: null, market: null, language: null, maxFils: null, canAfford: false };

export function answer(question: string, data: SilaData, context: Context | null, t: T): Answer {
  const asked = understand(question, { ...data, context });
  const { wallet, rules, rewards, stories } = data;
  const ready = t.aed(wallet.ready_fils);
  const ask = (...topics: Question[]) => topics.map((topic) => t(QUESTIONS[topic]));
  const link = (label: string, href: string) => ({ label, href });
  const topup = (fils?: number) => link(t("Top up"), fils ? `/topup?amount=${fils / FILS_PER_AED}` : "/topup");
  const reply = (lines: (string | false | null | undefined)[], more: Partial<Answer> = {}): Answer => ({
    lines: lines.filter((line): line is string => Boolean(line)),
    steps: [],
    links: [],
    choices: [],
    context: null,
    isUnsure: false,
    ...more,
  });
  const storyLink = (story: Story) =>
    story.status === "draft"
      ? link(t("Finish the draft: {title}", { title: story.title }), `/stories/new?draft=${story.id}`)
      : link(t("Open the story: {title}", { title: story.title }), `/stories/${story.id}`);
  const outletOf = (story: Story) =>
    story.publication_name ?? data.publications.find(({ id }) => id === story.publication_id)?.name ?? t("the publication");
  const toChoose = stories.filter((story) => story.ended_by === "outlet" && !story.next_choice);

  switch (asked.topic) {
    case "greet":
      return reply([t("Hi, I'm Sila. Ask me about your wallet, your stories or where to be featured.")], {
        choices: EXAMPLES.map((phrase) => t(phrase)),
      });
    case "thanks":
      return reply([t("You're welcome. Ask me anything else about your wallet or your stories.")]);
    case "help":
      return reply(
        [t("I can explain your wallet, your stories, publications, plans, rewards and refunds, and open the right page for you.")],
        { choices: ask("balance", "status", "request", "find") },
      );
    case "who":
      return reply(
        [
          t("I'm Sila, the guide in this app, not a person. I follow fixed rules and use the real numbers from your account."),
          t("I never pay, request or cancel anything. You always do the last step."),
        ],
        { choices: ask("balance", "status", "find", "plan") },
      );
    case "rules":
      return reply(
        [
          t("I can't do that. I follow fixed rules, and I only see your own account."),
          t("I never pay, request or cancel anything. You always do the last step."),
        ],
        { choices: ask("balance", "status", "request") },
      );
    case "others":
      return reply([t("I can only see your own account, never another company's.")], {
        choices: ask("balance", "status", "statement"),
      });

    case "balance":
      return reply(
        [
          t("You have {ready} ready to spend.", { ready }),
          wallet.held_fils > 0 &&
            t("Another {held} is on hold for your stories. It is only charged when a story is live.", { held: t.aed(wallet.held_fils) }),
          t("Your credit stays yours until your story is live."),
        ],
        {
          links: wallet.ready_fils > 0 ? [link(t("See my wallet"), "/home")] : [topup()],
          choices: wallet.ready_fils > 0 ? ask("find", "expiry", "topup") : ask("topup", "how"),
        },
      );
    case "hold": {
      const running = stories.filter(({ status, charge_fils }) => ["requested", "pitching", "secured"].includes(status) && charge_fils);
      return wallet.held_fils > 0
        ? reply(
            [
              t("{held} is on hold.", { held: t.aed(wallet.held_fils) }),
              ...running.slice(0, 3).map((story) => `${t.aed(story.charge_fils!)}: ${t("{title} in {outlet}", { title: story.title, outlet: outletOf(story) })}`),
              t("It is only charged when a story is live. If it isn't published, the full amount is yours again."),
            ],
            { links: [link(t("See my stories"), "/stories")], choices: ask("status", "how") },
          )
        : reply([t("Nothing is on hold now."), t("When you request a story, its price goes on hold. It is only charged when the story is live.")], {
            choices: ask("balance", "request"),
          });
    }
    case "how":
      return reply([t("We charge your credit only when your story is live, with a link to it.")], {
        steps: [
          t("Top up your wallet."),
          t("Request a story. Its price goes on hold."),
          t("When your story is live, the amount on hold is charged. If it isn't published, you get all of it back."),
        ],
        choices: ask("topup", "request", "not_published"),
      });
    case "meaning":
      return reply(
        [
          `${t("Requested")}: ${t("we have your request. You can still cancel it.")}`,
          `${t("Pitching")}: ${t("we are talking to the publication.")}`,
          `${t("Secured")}: ${t("the publication agreed to run your story.")}`,
          `${t("Live")}: ${t("your story is published. Only now is it charged.")}`,
        ],
        { choices: ask("status", "hold", "how") },
      );
    case "privacy":
      return reply([t("Other clients can never see your account. Only you and your agency can."), t("I don't keep what you ask me.")], {
        choices: ask("account", "password"),
      });
    case "edit": {
      const drafts = aboutNamed(stories.filter(({ status }) => status === "draft"));
      return reply(
        [
          t("You can change a draft until you send it. To change a story you already sent, please contact your agency."),
          !drafts.length && t("You have no drafts now."),
        ],
        { links: drafts.length ? drafts.slice(0, 3).map(storyLink) : [link(t("See my stories"), "/stories")], choices: ask("status", "cancel") },
      );
    }
    case "status":
      return aboutStories();
    case "duration": {
      const [outlet] = asked.publications;
      const fastest = [...data.publications].sort((a, b) => a.turnaround_days - b.turnaround_days)[0];
      const chosen = outlet ?? fastest;
      if (!chosen) return reply([t("There are no publications to choose from now. Please contact your agency.")], { choices: ask("balance", "how") });
      return reply(
        [
          outlet
            ? `${outlet.name}: ${t.n("usually_takes", outlet.turnaround_days)}`
            : `${t("The fastest is {outlet}.", { outlet: fastest.name })} ${t.n("usually_takes", fastest.turnaround_days)}`,
          t("Editors decide if and when they publish, so I can't promise a date."),
        ],
        {
          links: [link(t("Request a story in {outlet}", { outlet: chosen.name }), `/stories/new?publication=${chosen.id}`)],
          choices: ask("status", "how"),
        },
      );
    }
    case "guarantee":
      return reply(
        [
          t("Nobody can promise that. Editors always decide what they publish."),
          t("What is certain: if your story isn't published, the full amount on hold is yours again."),
        ],
        { choices: ask("not_published", "how", "find") },
      );

    case "request":
      return aboutRequest();
    case "compare":
      return asked.publications.length > 1
        ? comparePublications(asked.publications)
        : reply([t("Tick 2 or 3 publications on the page, then press Compare to see them side by side.")], {
            links: [link(t("See publications"), "/publications")],
            choices: ask("find", "request"),
          });
    case "find":
      return aboutPublications();
    case "plan":
      return aboutPlan();
    case "topup":
      return aboutTopup();
    case "vat":
      return reply(
        [
          t("You pay {percent} VAT when you top up, on the amount you pay for. There is no VAT on bonus credit or on stories.", {
            percent: t.percent(rules.vat_bps),
          }),
          t("Your receipt shows it."),
        ],
        { links: [link(t("See my transactions"), "/transactions")], choices: ask("topup", "statement") },
      );
    case "included": {
      const left = includedText(data.included.press_releases_left, data.included.bios_left, t);
      return reply(
        [
          left ? t("You have {items} left from your top-ups.", { items: left }) : t("You have no press releases or bios left."),
          t("You get them with every full {amount} in a top-up. Choose one when you request a story.", { amount: t.aed(rules.included_every_fils) }),
        ],
        { links: left ? [link(t("Request a story"), "/stories/new")] : [topup()], choices: ask("request", "topup") },
      );
    }

    case "rewards": {
      const { current, next, missing } = rewardProgress(rewards);
      const free = readyFeatures(rewards, t);
      return reply(
        [
          current ? t("You are on the {tier} tier.", { tier: t(REWARD_TIERS[current.tier]) }) : t("You have no tier yet."),
          next && t("Spend another {amount} to reach {tier}.", { amount: t.aed(missing), tier: t(REWARD_TIERS[next.tier]) }),
          next && tierPerks(next, t).length > 0 && t("It gives you: {items}.", { items: t.list(tierPerks(next, t)) }),
          free.length ? t("Ready to use: {features}.", { features: t.list(free.map(({ name }) => name)) }) : t("You have no free feature ready now."),
        ],
        {
          links: [
            link(t("See my rewards"), "/rewards"),
            ...(free.length ? [link(t("Use my free feature"), "/stories/new?free=1")] : []),
          ],
          choices: ask("discounts", "invite", "find"),
        },
      );
    }
    case "discounts": {
      if (asked.code)
        return reply([t("I can fill in the code {code} for you. The page tells you if it works and what you pay.", { code: asked.code })], {
          links: [link(t("Use the code {code}", { code: asked.code }), `/stories/new?code=${encodeURIComponent(asked.code)}`)],
          choices: ask("discounts", "find"),
        });
      const first = data.discounts.findIndex((bps) => bps > 0);
      const [offer] = data.offers;
      return reply(
        [
          first === 0 && t("Your next story gets {percent} off, because you requested several.", { percent: t.percent(data.discounts[0]) }),
          first > 0 && t.n("next_discount", first, { percent: t.percent(data.discounts[first]) }),
          offer &&
            t("Offer for you: {percent} off with the code {code}, until {date}.", {
              percent: t.percent(offer.percent_bps), code: offer.code, date: t.dateTime(offer.ends_at),
            }),
          first < 0 && !offer && t("There is no discount for you at the moment."),
          t("Only the better discount counts, never two together."),
        ],
        {
          links: offer
            ? [link(t("Use the code {code}", { code: offer.code }), `/stories/new?code=${encodeURIComponent(offer.code)}`)]
            : [link(t("See publications"), "/publications")],
          choices: ask("rewards", "topup", "find"),
        },
      );
    }
    case "invite": {
      if (rules.referral_reward_fils <= 0)
        return reply([t("There are no invite rewards at the moment.")], { choices: ask("rewards", "discounts") });
      const amounts = { min: t.aed(rules.referral_min_topup_fils), reward: t.aed(rules.referral_reward_fils) };
      return reply(
        [
          t(
            rules.referral_max_per_year > 0
              ? "When a new client signs up with your link and their first top-up is {min} or more, you both get {reward} of bonus credit."
              : "When a new client signs up with your link and their first top-up is {min} or more, they get {reward} of bonus credit.",
            amounts,
          ),
          t("Signed up with your link so far: {count}.", { count: data.invites.joined }),
        ],
        {
          steps: [t("Open the Rewards page."), t("Copy your personal link."), t("Send it to the other company.")],
          links: [link(t("Get my invite link"), "/rewards#invite")],
          choices: ask("rewards", "discounts"),
        },
      );
    }

    case "refund":
    case "not_published": {
      const isAll = asked.topic === "refund" && asked.wantsAll;
      return reply(
        [
          asked.topic === "refund" &&
            t(isAll ? "I can't refund anything for you, and there is no refund for everything at once." : "I can't refund anything for you, but I can show you how it works."),
          asked.topic === "not_published" && t("If a publication doesn't publish your story, the full amount on hold is yours again at once."),
          t("Then you choose on the story's page: try another publication, keep the credit, or ask for a refund."),
          t("Only paid credit that is unused and not on hold can be paid back. Unused bonus from that top-up is then removed."),
          toChoose.length > 0
            ? t.n("stories_not_published", toChoose.length)
            : asked.topic === "refund" && t("You have no story waiting for this choice. For any other refund, please contact your agency."),
        ],
        {
          links: toChoose.length ? toChoose.slice(0, 3).map(storyLink) : [link(t("See my stories"), "/stories")],
          choices: asked.topic === "refund" ? ask("balance", "not_published", "expiry") : ask("status", "refund"),
        },
      );
    }
    case "cancel": {
      const open = aboutNamed(stories.filter(({ status }) => status === "requested"));
      const isStarted = stories.some(({ status }) => status === "pitching" || status === "secured");
      return reply(
        [
          t("I can't cancel anything for you. You do the last step yourself."),
          open.length
            ? t("You can cancel a request until we start working on it. The full amount is then yours again.")
            : t("You have no request that can still be cancelled here."),
          isStarted && t("We've already started on your other stories. To stop one, please contact your agency."),
        ],
        {
          steps: open.length ? [t("Open the story."), t("Press Cancel this request, and confirm.")] : [],
          links: open.length ? open.slice(0, 3).map(storyLink) : [link(t("See my stories"), "/stories")],
          choices: ask("status", "hold"),
        },
      );
    }
    case "expiry":
      return reply(
        [
          t.n("each_topup_months", rules.credit_valid_months),
          data.nextExpiry
            ? t("The first to expire is {amount}, on {date}.", { amount: t.aed(data.nextExpiry.fils), date: t.date(data.nextExpiry.date) })
            : t("You have no unused credit that can expire."),
          t("Credit on hold doesn't expire while it is on hold. We always use your oldest credit first."),
        ],
        { links: [link(t("See publications"), "/publications")], choices: ask("find", "plan", "balance") },
      );
    case "statement": {
      if (asked.month && asked.month > data.thisMonth)
        return reply([t("{month} hasn't started yet, so there is no statement for it.", { month: t.month(asked.month) })], {
          links: [link(t("Open my statement"), "/transactions/statement")],
        });
      return reply([t("Your statement shows everything in and out of your wallet, month by month. You can download it as a PDF.")], {
        links: [
          asked.month
            ? link(t("Open the statement for {month}", { month: t.month(asked.month) }), `/transactions/statement?month=${asked.month}`)
            : link(t("Open my statement"), "/transactions/statement"),
        ],
        choices: ask("balance", "expiry"),
      });
    }
    case "transactions":
      return reply([t("Every top-up, hold and charge is on the Transactions page. You can also download the list.")], {
        links: [link(t("See my transactions"), "/transactions")],
        choices: ask("statement", "balance"),
      });
    case "receipt":
      return reply([t("Every top-up has a receipt with VAT. Open a top-up on the Transactions page to see it.")], {
        links: [link(t("See my top-ups"), "/transactions?type=topup")],
        choices: ask("statement", "topup"),
      });
    case "payment_problem":
      return reply(
        [
          t("Your credit is added as soon as the payment is confirmed. You then see it on the Transactions page."),
          t("If a payment didn't go through, nothing is added and you can try again. If you paid and it isn't there after a few minutes, please contact your agency."),
        ],
        { links: [link(t("See my top-ups"), "/transactions?type=topup"), topup()], choices: ask("balance", "topup") },
      );
    case "account":
      return reply([t("You can change your name, company name and emails on the Account page.")], {
        links: [link(t("Open my account"), "/account")],
        choices: ask("password", "statement"),
      });
    case "emails":
      return reply([t("You can choose which emails you get on the Account page. Receipts and refunds are always sent.")], {
        links: [link(t("Choose my emails"), "/account#emails")],
      });
    case "turn_off":
      return reply([t("You can turn me off at the bottom of the Account page. Everything else keeps working.")], {
        links: [link(t("Open my account"), "/account#guide")],
      });
    case "close_account":
      return reply([t("I can't close or delete accounts. Please contact your agency.")], { choices: ask("account", "refund") });
    case "password":
      return reply([t("Never tell anyone your password, also not me. You can choose a new one here.")], {
        links: [link(t("Set a new password"), "/set-password")],
        choices: ask("account"),
      });
    case "language":
      return reply([t("Press the language in the menu at the top of the page to switch between English and Arabic.")]);
    case "notifications":
      return reply([t("All news about your stories and your credit is on the Notifications page.")], {
        links: [link(t("See my notifications"), "/notifications")],
        choices: ask("status"),
      });
    case "human":
      return reply([t("For anything I can't answer, please contact your agency. I can still help you find the right page.")], {
        choices: ask("status", "refund", "topup"),
      });
    case null: {
      const near = asked.hints.filter((topic): topic is Question => topic in QUESTIONS);
      const choices = [...new Set<Question>([...near, "balance", "status", "find", "request"])].slice(0, 4);
      return reply([t(near.length ? "I'm not sure what you mean. Is it one of these?" : "I'm not sure I understood that. I can help with these:")], {
        choices: ask(...choices),
        // Keeps the last subject, so one unclear word doesn't end it.
        context,
        isUnsure: true,
      });
    }
  }

  /** Stories in the publications or with the title they named, or all when they named none. */
  function aboutNamed(list: Story[]): Story[] {
    if (asked.publications.length)
      return list.filter((story) => asked.publications.some(({ id }) => id === story.publication_id));
    const words = new Set(asked.words);
    const byTitle = list.filter(({ title }) => {
      const parts = [...new Set(simplify(title).filter((word) => word.length > 3))];
      return parts.length > 1 && parts.filter((part) => words.has(part)).length >= Math.max(2, Math.ceil(parts.length * 0.6));
    });
    return byTitle.length ? byTitle : list;
  }

  function aboutStories(): Answer {
    if (!stories.length)
      return reply([t("You have no stories yet.")], {
        links: [link(t("See publications"), "/publications")],
        choices: ask("request", "plan"),
      });
    const found = aboutNamed(stories);
    if (!found.length) {
      const [outlet] = asked.publications;
      return reply([t("You have no story in {outlet}.", { outlet: outlet.name })], {
        links: [
          link(t("See my stories"), "/stories"),
          link(t("Request a story in {outlet}", { outlet: outlet.name }), `/stories/new?publication=${outlet.id}`),
        ],
        choices: ask("status"),
      });
    }
    if (found.length === 1) {
      const [story] = found;
      const isWaiting = toChoose.includes(story);
      return reply(
        [
          `${t("{title} in {outlet}", { title: story.title, outlet: outletOf(story) })}: ${t(statusLabel(story))}`,
          isWaiting
            ? `${t("{outlet} didn't publish this story.", { outlet: outletOf(story) })} ${t("Open it and choose what to do next.")}`
            : whatHappensNext(story, t),
        ],
        { links: [storyLink(story)], choices: ask(isWaiting ? "not_published" : "how", "balance") },
      );
    }
    const count = (...statuses: Story["status"][]) => found.filter(({ status }) => statuses.includes(status)).length;
    const line = (label: Phrase, number: number) => number > 0 && `${t(label)}: ${t.number(number)}`;
    const moving = found.filter(({ status }) => ["requested", "pitching", "secured"].includes(status));
    const waiting = found.filter((story) => toChoose.includes(story));
    const wanted = [...waiting, ...moving, ...found.filter(({ status }) => status === "draft")];
    return reply(
      [
        line("Live", count("live")),
        line("Secured", count("secured")),
        line("Pitching", count("pitching")),
        line("Requested", count("requested")),
        line("Draft", count("draft")),
        waiting.length > 0 && t.n("stories_not_published", waiting.length),
      ],
      {
        links: [...wanted.slice(0, 3).map(storyLink), link(t("See my stories"), "/stories")],
        choices: ask("hold", "request"),
      },
    );
  }

  function priceOf(publication: Publication) {
    return quoteStory(publication.price_fils, data.discounts[0] ?? 0);
  }

  function aboutRequest(): Answer {
    const steps = [t("Write a title and a few words about your story."), t("Check the price and confirm.")];
    if (asked.unlisted)
      return reply([t("I can't find “{name}” on our list of publications.", { name: asked.unlisted }), t("Your agency can tell you if it is possible.")], {
        links: [link(t("See publications"), "/publications")],
        choices: ask("find", "plan"),
      });
    if (asked.publications.length > 1) return comparePublications(asked.publications);
    const [outlet] = asked.publications;
    if (!outlet)
      return reply([t("Its price goes on hold. It is only charged when your story is live.")], {
        steps: [t("Choose a publication."), ...steps],
        links: [link(t("See publications"), "/publications")],
        choices: [...ask("find", "plan"), t("Find publications under 5,000 AED")],
      });

    const { chargeFils, discountFils } = priceOf(outlet);
    const missing = chargeFils - wallet.ready_fils;
    const canBeFree = canUseFreeFeature(rewards, outlet);
    const form = `/stories/new?publication=${outlet.id}`;
    const label = t("Request a story in {outlet}", { outlet: outlet.name });
    const price = [
      `${outlet.name}: ${t.aed(chargeFils)}`,
      discountFils > 0 && t("Your {percent} discount is already taken off.", { percent: t.percent(data.discounts[0]) }),
      canBeFree && t("You can use your free feature for this one. It then costs 0 AED."),
    ];
    const decide = t("Editors decide what they publish. If they don't publish it, the full amount is yours again.");
    if (missing > 0 && !canBeFree)
      return reply(
        [...price, t("You have {ready} ready to spend. You need {missing} more.", { ready, missing: t.aed(missing) }), decide],
        {
          links: [topup(topupFor(missing)), link(t("Save it as a draft first"), form)],
          choices: ask("find", "topup"),
        },
      );
    return reply([...price, decide], {
      steps: [t("Open the form. The publication is already chosen."), ...steps],
      links: [link(label, canBeFree ? `${form}&free=1` : form)],
      choices: ask("how", "find"),
    });
  }

  /** The smallest top-up we accept that covers the shortfall, in whole AED. */
  function topupFor(missingFils: number): number | undefined {
    const least = wallet.is_first_topup ? rules.first_topup_min_fils : rules.topup_min_fils;
    const fils = Math.max(Math.ceil(missingFils / FILS_PER_AED) * FILS_PER_AED, least);
    return fils <= rules.topup_max_fils && fils % FILS_PER_AED === 0 ? fils : undefined;
  }

  function comparePublications(list: Publication[]): Answer {
    const shown = list.slice(0, 3);
    return reply(shown.map((item) => `${item.name}: ${t.aed(priceOf(item).chargeFils)}. ${t.n("usually_takes", item.turnaround_days)}`), {
      links: [link(t("See them side by side"), `/publications/compare?${shown.map(({ id }) => `id=${id}`).join("&")}`)],
      choices: ask("find", "request"),
    });
  }

  function aboutPublications(): Answer {
    const { tier, sector, market, language, canAfford, sort, missing } = asked;
    const maxFils = asked.maxFils;
    const missingName = missing.sector ?? missing.market;
    const cost = (item: Publication) => priceOf(item).chargeFils;
    const wide = data.publications.filter(
      (item) =>
        (!tier || item.tier === tier) &&
        (!sector || item.sectors.includes(sector)) &&
        (!market || item.markets.includes(market)) &&
        (!language || item.languages.includes(language)),
    );
    const found = wide.filter((item) => (maxFils === null || cost(item) <= maxFils) && (!canAfford || cost(item) <= wallet.ready_fils));
    const byPrice = (list: Publication[]) => [...list].sort((a, b) => cost(a) - cost(b) || a.name.localeCompare(b.name));
    const order =
      sort === "fast" ? [...found].sort((a, b) => a.turnaround_days - b.turnaround_days || cost(a) - cost(b)) : byPrice(found);

    const page = (more: { withPrice: boolean }) => {
      const query = new URLSearchParams();
      if (tier) query.set("tier", tier);
      if (sector) query.set("sector", sector);
      if (market) query.set("market", market);
      if (language) query.set("language", language);
      if (more.withPrice && maxFils !== null) query.set("max", String(maxFils / FILS_PER_AED));
      if (more.withPrice && canAfford) query.set("afford", "1");
      return query.size ? `/publications?${query}` : "/publications";
    };
    const context: Context = { topic: "find", goal: null, tier, sector, market, language, maxFils, canAfford };
    const looked = t.list(
      [
        tier && t(TIERS[tier]),
        sector && t.seed(sector),
        market && t.seed(market),
        language && t.seed(language),
        maxFils !== null && t("up to {amount}", { amount: t.aed(maxFils) }),
        canAfford && t("within your balance"),
      ].filter((item): item is string => Boolean(item)),
    );
    const notes = [
      missingName && t("No publication on our list is for {name}, so I left that out.", { name: t.seed(missingName) }),
      asked.isMinimum && t("I can only look for a highest price, so I left the lowest price out."),
    ];

    if (!found.length) {
      const [cheapest] = byPrice(wide);
      return reply(
        [
          ...notes,
          t("Nothing on our list matches: {filters}.", { filters: looked }),
          cheapest && t("The lowest price without that limit is {amount}, at {outlet}.", { amount: t.aed(cost(cheapest)), outlet: cheapest.name }),
        ],
        {
          links: [cheapest ? link(t("Show these publications"), page({ withPrice: false })) : link(t("See publications"), "/publications")],
          choices: canAfford ? ask("topup", "plan") : ask("find", "plan"),
          context,
        },
      );
    }
    return reply(
      [
        ...notes,
        `${t.n("publications_match", found.length)}${looked ? ` ${t("I looked for: {filters}.", { filters: looked })}` : ""}`,
        ...order.slice(0, 3).map((item) =>
          sort === "fast" ? `${item.name}: ${t.aed(cost(item))}. ${t.n("usually_takes", item.turnaround_days)}` : `${item.name}: ${t.aed(cost(item))}`,
        ),
        t("Editors always decide what they publish."),
      ],
      {
        links: [
          link(t("Show these publications"), page({ withPrice: true })),
          ...(sort ? [link(t("Request a story in {outlet}", { outlet: order[0].name }), `/stories/new?publication=${order[0].id}`)] : []),
        ],
        choices: ask("plan", "request"),
        context,
      },
    );
  }

  function aboutPlan(): Answer {
    if (wallet.ready_fils <= 0)
      return reply([t("A plan uses the credit you have ready to spend. You have none at the moment.")], {
        links: [topup()],
        choices: ask("topup", "how"),
      });
    const { goal, sector } = asked;
    const budgetFils = asked.amountFils;
    const context: Context = { ...NO_FILTERS, topic: "plan", goal, sector, maxFils: budgetFils };
    if (!goal)
      return reply([t("What is your goal? Choose one, and I'll look for publications that fit.")], {
        choices: Object.values(GOALS).map(({ label }) => t(label)),
        context,
      });
    const most = Math.floor(wallet.ready_fils / FILS_PER_AED) * FILS_PER_AED;
    const goalLine = t("Your goal: {goal}.", { goal: t(GOALS[goal].label) });
    if (budgetFils === null || budgetFils > wallet.ready_fils)
      return reply(
        [
          goalLine,
          budgetFils === null
            ? t("What is your budget? Type an amount, like 10,000. It can be up to {ready}.", { ready })
            : t("Your budget can be up to {amount}, what you have ready to spend.", { amount: ready }),
        ],
        {
          choices: most > 0 ? [t("My budget is {amount}", { amount: t.aed(most) })] : [],
          links: budgetFils === null ? [] : [topup(topupFor(budgetFils - wallet.ready_fils))],
          context: { ...context, maxFils: null },
        },
      );

    const { mixes, ignoredSector } = suggestMixes(data.publications, { goal, sector: sector ?? "", budgetFils }, data.discounts);
    const query = new URLSearchParams({ goal, sector: sector ?? "", budget: String(budgetFils / FILS_PER_AED) });
    const open = `/planner?${query}`;
    if (!mixes.length)
      return reply([goalLine, t("Nothing fits a budget of {amount}. Try a higher budget or another goal.", { amount: t.aed(budgetFils) })], {
        links: [link(t("Open the planner"), open)],
        choices: Object.entries(GOALS).filter(([key]) => key !== goal).slice(0, 3).map(([, { label }]) => t(label)),
        context,
      });
    return reply(
      [
        goalLine,
        sector && !ignoredSector && t("Your sector: {sector}.", { sector: t.seed(sector) }),
        ignoredSector && t("No publication for this goal covers {sector}, so the sector is left out here.", { sector: t.seed(sector!) }),
        t("Up to {amount}, {outlets} fit best.", {
          amount: t.aed(budgetFils), outlets: t.list(mixes[0].publications.map(({ name }) => name)),
        }),
        t("You can change the mix, write your stories, and send them yourself."),
      ],
      { links: [link(t("Open this plan"), open)], choices: ask("discounts", "how"), context },
    );
  }

  function aboutTopup(): Answer {
    const isFirst = wallet.is_first_topup;
    const fils = asked.amountFils;
    if (fils !== null) {
      const problem = topupAmountProblem(fils % FILS_PER_AED ? null : fils, rules, isFirst, t);
      if (problem) return reply([problem], { links: [topup()], choices: ask("topup", "balance") });
      const quote = quoteTopup(fils, rules);
      const items = includedText(quote.pressReleases, quote.bios, t);
      return reply(
        [
          t("For {amount} you pay {total} with VAT, and get {credit} of credit.", {
            amount: t.aed(fils), total: t.aed(quote.totalFils), credit: t.aed(quote.creditFils + quote.bonusFils),
          }),
          quote.bonusFils > 0 && t("{amount} of it is bonus.", { amount: t.aed(quote.bonusFils) }),
          items && t("It includes {items}.", { items }),
          t("I can fill in the amount, but only you can pay."),
        ],
        { links: [link(t("Top up {amount}", { amount: t.aed(fils) }), `/topup?amount=${fils / FILS_PER_AED}`)], choices: ask("expiry", "how") },
      );
    }
    const bonuses = [
      { from: rules.bonus_1_from_fils, bps: rules.bonus_1_bps },
      { from: rules.bonus_2_from_fils, bps: rules.bonus_2_bps },
    ].filter(({ bps }) => bps > 0);
    return reply(
      [
        isFirst
          ? t("Your first top-up starts at {amount}.", { amount: t.aed(rules.first_topup_min_fils) })
          : t("You can top up from {amount}.", { amount: t.aed(rules.topup_min_fils) }),
        ...bonuses.map(({ from, bps }) => t("From {amount} you get {percent} bonus credit.", { amount: t.aed(from), percent: t.percent(bps) })),
      ],
      {
        steps: [t("Choose an amount."), t("Check the total with {percent} VAT.", { percent: t.percent(rules.vat_bps) }), t("Pay by card on Stripe's secure page.")],
        links: [topup()],
        choices: ask("expiry", "how", "balance"),
      },
    );
  }
}

const TIER_KEYS = Object.keys(TIERS);
/** What the browser sends back about the last question. Anything unexpected is dropped. */
export function readContext(value: unknown, publications: Publication[]): Context | null {
  if (typeof value !== "object" || value === null) return null;
  const given = value as Record<string, unknown>;
  if (given.topic !== "find" && given.topic !== "plan" && given.topic !== "topup") return null;
  const known = (field: "sectors" | "markets" | "languages", item: unknown) =>
    typeof item === "string" && publications.some((publication) => publication[field].includes(item)) ? item : null;
  return {
    topic: given.topic,
    goal: typeof given.goal === "string" && Object.hasOwn(GOALS, given.goal) ? (given.goal as GoalKey) : null,
    tier: typeof given.tier === "string" && TIER_KEYS.includes(given.tier) ? (given.tier as Publication["tier"]) : null,
    sector: known("sectors", given.sector),
    market: known("markets", given.market),
    language: known("languages", given.language),
    maxFils: Number.isSafeInteger(given.maxFils) && Number(given.maxFils) > 0 ? Number(given.maxFils) : null,
    canAfford: given.canAfford === true,
  };
}
