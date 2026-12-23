import type { Publication } from "@/lib/stories";
import { aed } from "./rules";

/** Our first 15 publications: name, type, price in AED, days, sectors, markets, languages. */
const LIST: [string, Publication["tier"], number, number, string[], string[], string[]][] = [
  ["The National", "tier_1", 7500, 14, ["Business", "Government", "Technology", "Energy", "Culture"], ["UAE"], ["English"]],
  ["Arab News", "tier_1", 7000, 14, ["Business", "Government", "Energy", "Culture"], ["KSA"], ["English"]],
  ["Gulf News", "tier_1", 7000, 12, ["Business", "Property", "Retail", "Education", "Lifestyle"], ["UAE"], ["English"]],
  ["Khaleej Times", "tier_1", 6500, 12, ["Business", "Property", "Finance", "Education", "Lifestyle"], ["UAE"], ["English"]],
  ["Al Bayan", "tier_1", 6000, 14, ["Government", "Business", "Finance", "Culture"], ["UAE"], ["Arabic"]],
  ["Arabian Business", "business", 4500, 10, ["Business", "Finance", "Property", "Technology"], ["UAE", "KSA"], ["English"]],
  ["Argaam", "business", 4000, 7, ["Finance", "Business", "Energy"], ["KSA"], ["Arabic", "English"]],
  ["Entrepreneur Middle East", "business", 4000, 14, ["Startups", "Business", "Technology"], ["UAE", "KSA"], ["English"]],
  ["Gulf Business", "business", 4000, 10, ["Business", "Finance", "Energy", "Technology"], ["UAE", "KSA"], ["English"]],
  ["Campaign Middle East", "business", 3500, 7, ["Marketing", "Media"], ["UAE", "KSA"], ["English"]],
  ["Caterer Middle East", "business", 3000, 10, ["Hospitality", "Food and drink"], ["UAE", "KSA"], ["English"]],
  ["Savoir Flair", "digital", 2600, 7, ["Fashion", "Beauty", "Lifestyle"], ["UAE", "KSA"], ["English"]],
  ["Wamda", "digital", 2500, 7, ["Startups", "Technology", "Finance"], ["UAE", "KSA"], ["English"]],
  ["What's On", "digital", 2200, 5, ["Events", "Food and drink", "Hospitality", "Lifestyle"], ["UAE"], ["English"]],
  ["Lovin Dubai", "digital", 2000, 3, ["Lifestyle", "Food and drink", "Events"], ["UAE"], ["English"]],
];

export const PUBLICATIONS = LIST.map(([name, tier, price, turnaround_days, sectors, markets, languages], index) => ({
  id: `p${index + 1}`, name, tier, price_fils: aed(price), turnaround_days, sectors, markets, languages, is_active: true,
})) as Publication[];
