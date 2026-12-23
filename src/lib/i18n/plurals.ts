type Plural = { one: string; other: string };

/** Whole sentences that change with a number. The Arabic ones are in ./ar-plurals.ts. */
export const EN_PLURALS = {
  press_releases: { one: "{n} press release", other: "{n} press releases" },
  bios: { one: "{n} bio", other: "{n} bios" },
  free_digital: { one: "{n} free digital feature", other: "{n} free digital features" },
  free_business: { one: "{n} free business feature", other: "{n} free business features" },
  free_placements: { one: "a free feature placement", other: "{n} free feature placements" },
  volume_discount: {
    one: "{percent} off because you requested {from} or more stories in {n} days",
    other: "{percent} off because you requested {from} or more stories in {n} days",
  },
  pitching_days: {
    one: "We're talking to {outlet}. It usually takes about {n} days from your request.",
    other: "We're talking to {outlet}. It usually takes about {n} days from your request.",
  },
  launch_days: {
    one: "Usually takes about {n} day, so you can plan it around your launch.",
    other: "Usually takes about {n} days, so you can plan it around your launch.",
  },
  usually_days: { one: "Usually about {n} days", other: "Usually about {n} days" },
  about_days: { one: "About {n} days", other: "About {n} days" },
  usually_takes: { one: "Usually takes about {n} days.", other: "Usually takes about {n} days." },
  days_and_clock: { one: "{n} day {clock}", other: "{n} days {clock}" },
  valid_months: { one: "Your credit is valid for {n} months.", other: "Your credit is valid for {n} months." },
  each_topup_months: { one: "Each top-up is valid for {n} month.", other: "Each top-up is valid for {n} months." },
  publications_match: { one: "{n} publication matches.", other: "{n} publications match." },
  // The number itself stands above these three.
  tier_1_stories: { one: "Tier 1 national story", other: "Tier 1 national stories" },
  business_stories: { one: "Business or trade story", other: "Business or trade stories" },
  digital_stories: { one: "Digital story", other: "Digital stories" },
  new_count: { one: "{n} new", other: "{n} new" },
  unread: { one: "{n} unread", other: "{n} unread" },
  picked: { one: "{n} picked", other: "{n} picked" },
  compare_publications: { one: "Compare {n} publications", other: "Compare {n} publications" },
  stories_requested: { one: "{n} story is requested.", other: "{n} stories are requested." },
  mixes: { one: "{n} mix for you", other: "{n} mixes for you" },
  request_all: { one: "Request this story", other: "Request all {n} stories" },
  stories_live: { one: "{n} stories live", other: "{n} stories live" },
  you_have_live: { one: "You have {n} live stories.", other: "You have {n} live stories." },
  get_live: { one: "Get {n} stories live. You have {now}.", other: "Get {n} stories live. You have {now}." },
  months_in_a_row: { one: "{n} month in a row", other: "{n} months in a row" },
  best_streak: {
    one: "Your best is {n} month in a row with a live story.",
    other: "Your best is {n} months in a row with a live story.",
  },
  get_streak: {
    one: "Have a live story {n} month in a row. Your best so far is {best}.",
    other: "Have a live story {n} months in a row. Your best so far is {best}.",
  },
  streak_running: {
    one: "{n} month in a row with a live story. Get one live every month to keep it going.",
    other: "{n} months in a row with a live story. Get one live every month to keep it going.",
  },
  home_not_published: {
    one: "{n} story didn't get published. Open My stories and choose what to do next.",
    other: "{n} stories didn't get published. Open My stories and choose what to do next.",
  },
  home_drafts: {
    one: "You have {n} draft waiting in My stories.",
    other: "You have {n} drafts waiting in My stories.",
  },
  covers_publications: {
    one: "Your {ready} covers a story in {n} of our {all} publications.",
    other: "Your {ready} covers a story in {n} of our {all} publications.",
  },
  can_afford: {
    one: "You can afford {n} of our {all} publications with {ready}.",
    other: "You can afford {n} of our {all} publications with {ready}.",
  },
  next_discount: {
    one: "Request {n} story now, and the next one gets {percent} off.",
    other: "Request {n} stories now, and the next one gets {percent} off.",
  },
  stories_not_published: {
    one: "{n} story didn't get published. Open it and choose what to do next.",
    other: "{n} stories didn't get published. Open it and choose what to do next.",
  },
  stories_drafts: {
    one: "{n} draft is not sent yet. Open one to finish it.",
    other: "{n} drafts are not sent yet. Open one to finish it.",
  },
  stories_running: {
    one: "{n} story on the way, with {held} on hold. It is only charged when a story is live.",
    other: "{n} stories on the way, with {held} on hold. It is only charged when a story is live.",
  },
  stories_live_only: {
    one: "You have {n} story live and none on the way.",
    other: "You have {n} stories live and none on the way.",
  },
  nothing_expires: {
    one: "None of your credit expires in the next {n} days.",
    other: "None of your credit expires in the next {n} days.",
  },
  guide_unread: {
    one: "You have {n} unread. The newest one is on top.",
    other: "You have {n} unread. The newest one is on top.",
  },
  welcome_steps: {
    one: "Welcome. {n} steps to your first story.",
    other: "Welcome. {n} steps to your first story.",
  },
} as const satisfies Record<string, Plural>;

export type PluralKey = keyof typeof EN_PLURALS;
