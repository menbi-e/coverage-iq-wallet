import type { Phrase } from "../i18n";
import type { Context, Topic } from "./understand";

export type Answer = {
  lines: string[];
  steps: string[];
  links: { label: string; href: string }[];
  /** Questions to press. Pressing one asks it. */
  choices: string[];
  context: Context | null;
  isUnsure: boolean;
};

/** One question per topic. Each one is understood by the rules, which a test checks. */
export const QUESTIONS = {
  balance: "What is my balance?",
  hold: "What is on hold?",
  status: "Where are my stories?",
  request: "How do I request a story?",
  find: "Which publications can I afford?",
  plan: "Plan a campaign",
  topup: "How do I top up?",
  rewards: "What are my rewards?",
  discounts: "Which discounts do I get?",
  refund: "How do refunds work?",
  not_published: "What if my story isn't published?",
  cancel: "How do I cancel a request?",
  expiry: "When does my credit expire?",
  statement: "Show my statement",
  how: "When am I charged?",
  invite: "How do I invite another company?",
  account: "How do I change my account details?",
  password: "How do I change my password?",
} as const satisfies Partial<Record<Topic, Phrase>>;
export type Question = keyof typeof QUESTIONS;

/** Shown when the panel opens. */
export const EXAMPLES: Phrase[] = [QUESTIONS.balance, QUESTIONS.status, "Find publications under 5,000 AED", QUESTIONS.plan];
