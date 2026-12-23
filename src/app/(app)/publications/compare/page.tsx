import Form from "next/form";
import { Button, ButtonLink } from "@/components/button";
import { INPUT } from "@/components/input-style";
import { TextLink } from "@/components/text-link";
import { Sila } from "@/components/sila";
import type { Phrase } from "@/lib/i18n";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { MAX_COMPARED, MIN_COMPARED } from "@/lib/compare";
import { quoteStory, TIERS } from "@/lib/stories";
import { getStoryOptions } from "@/lib/story-options";

export const generateMetadata = pageTitle("Compare publications");

const SLOTS: Phrase[] = ["First", "Second", "Third (optional)"];

export default async function ComparePage({ searchParams }: PageProps<"/publications/compare">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const [{ terms, publications }, { id }] = await Promise.all([
    getStoryOptions(supabase, profile.company.id),
    searchParams,
  ]);
  const picked = [...new Set([id].flat())]
    .flatMap((wanted) => publications.find((item) => item.id === wanted) ?? [])
    .slice(0, MAX_COMPARED)
    .map((item) => ({ ...item, ...quoteStory(item.price_fils, terms.discount_bps) }));

  const rows: [Phrase, (item: (typeof picked)[number]) => React.ReactNode][] = [
    [
      "Your price",
      (item) => (
        <>
          <span className="font-heading text-lg font-semibold sm:text-2xl">{t.aed(item.chargeFils)}</span>
          {item.discountFils > 0 && (
            <s className="block text-sm text-muted">{t.aed(item.priceFils)}</s>
          )}
        </>
      ),
    ],
    ["Type", (item) => t(TIERS[item.tier])],
    ["Usual time", (item) => t.n("about_days", item.turnaround_days)],
    ["Audience", (item) => t.seed(item.audience)],
    ["Markets", (item) => t.list(item.markets.map(t.seed))],
    ["Languages", (item) => t.list(item.languages.map(t.seed))],
  ];

  return (
    <div className="flex flex-col gap-10">
      <div>
        <TextLink href="/publications">{t("All publications")}</TextLink>
        <h1 className="mt-4 text-4xl sm:text-5xl">{t("Compare publications")}</h1>
        <p className="mt-4 text-sm text-muted">{t("Sample prices. Editors always decide what they publish.")}</p>
      </div>

      <Sila page="compare" />
      {picked.length >= MIN_COMPARED ? (
        <table className="w-full table-fixed border-collapse ltr:text-left rtl:text-right text-sm sm:text-base">
          <caption className="sr-only">{t("Publications side by side")}</caption>
          <thead>
            <tr className="align-top">
              {picked.map((item) => (
                <th key={item.id} scope="col" className="px-2 pb-4 first:ps-0 last:pe-0 sm:px-4">
                  <h2 className="text-sm wrap-break-word tracking-tight sm:text-2xl">{item.name}</h2>
                </th>
              ))}
            </tr>
          </thead>
          {/* Each label has its own line, so three columns fit on a phone. */}
          {rows.map(([label, value]) => (
            <tbody key={label} className="border-t border-line">
              <tr>
                <th scope="rowgroup" colSpan={picked.length} className="pt-4 text-sm font-semibold text-muted">
                  {t(label)}
                </th>
              </tr>
              <tr className="align-top">
                {picked.map((item) => (
                  <td key={item.id} className="px-2 pt-1 pb-4 wrap-break-word first:ps-0 last:pe-0 sm:px-4">
                    {value(item)}
                  </td>
                ))}
              </tr>
            </tbody>
          ))}
          <tfoot className="border-t border-line">
            <tr>
              {picked.map((item) => (
                <td key={item.id} className="px-2 pt-6 first:ps-0 last:pe-0 sm:px-4">
                  <ButtonLink
                    href={`/stories/new?publication=${item.id}`}
                    aria-label={t("Request a story in {outlet}", { outlet: item.name })}
                    className="w-full max-sm:px-2"
                  >
                    {t("Request")}
                  </ButtonLink>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      ) : (
        <p className="border border-line p-6">{t("Choose 2 or 3 publications below to see them side by side.")}</p>
      )}

      <section className="border-t border-line pt-10">
        <h2 className="text-2xl">{t("Choose what to compare")}</h2>
        <Form
          key={picked.map((item) => item.id).join()}
          action="/publications/compare"
          className="mt-6 grid gap-4 sm:grid-cols-3"
        >
          {SLOTS.map((label, index) => (
            <label key={label} className="flex min-w-0 flex-col gap-2 font-semibold">
              {t(label)}
              <select name="id" defaultValue={picked[index]?.id ?? ""} className={INPUT}>
                <option value="">{t("None")}</option>
                {publications.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <Button type="submit" className="sm:col-span-3 sm:justify-self-start">
            {t("Compare")}
          </Button>
        </Form>
      </section>
    </div>
  );
}
