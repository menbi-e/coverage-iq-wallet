import { AR } from "./ar";
import { AR_PLURALS } from "./ar-plurals";
import { makeTranslator } from "./index";
import { AR_SEED } from "./seed";

export const ARABIC = makeTranslator({ phrases: AR, plurals: AR_PLURALS, seed: AR_SEED });
