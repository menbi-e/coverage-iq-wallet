import Form from "next/form";
import { Button, ButtonLink } from "@/components/button";
import { CompareCheckbox, ComparePicker } from "@/components/compare-picker";
import { INPUT } from "@/components/input-style";
import { Sila } from "@/components/sila";
import { westernDigits } from "@/lib/i18n";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { FILS_PER_AED, parseWholeAed } from "@/lib/money";
import { isTier, quoteStory, TIERS } from "@/lib/stories";
import { getStoryOptions } from "@/lib/story-options";

export const generateMetadata = pageTitle("Publications");

const text = (value: string | string[] | undefined) =>
  typeof value === "string" ? value.trim().slice(0, 200) : "";

export default async function PublicationsPage({ searchParams }: PageProps<"/publications">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const [{ wallet, terms, publications }, params] = await Promise.all([
    getStoryOptions(supabase, profile.company.id),
    searchParams,
  ]);

  const search = text(params.q);
  const tier = isTier(params.tier) ? params.tier : "";
  const sector = text(params.sector);
  const market = text(params.market);
  const language = text(params.language);
  const maxFils = parseWholeAed(westernDigits(text(params.max)));
  const affordable = params.afford === "1";
  const isFiltered = Boolean(search || tier || sector || market || language || maxFils || affordable);

  const priced = publications.map((publication) => ({
    ...publication,
    ...quoteStory(publication.price_fils, terms.discount_bps),
  }));
  const shown = priced.filter(
    (item) =>
      [item.name, item.audience, t.seed(item.audience), ...item.sectors, ...item.sectors.map(t.seed)].some((words) =>
        words.toLowerCase().includes(search.toLowerCase()),
      ) &&
      (!tier || item.tier === tier) &&
      (!sector || item.sectors.includes(sector)) &&
      (!market || item.markets.includes(market)) &&
      (!language || item.languages.includes(language)) &&
      (!maxFils || item.chargeFils <= maxFils) &&
      (!affordable || item.chargeFils <= wallet.ready_fils),
  );

  const choices = (field: "sectors" | "markets" | "languages") =>
    [...new Set(publications.flatMap((publication) => publication[field]))].sort();
  const lists = [
    { name: "sector", label: t("Sector"), value: sector, options: choices("sectors") },
    { name: "market", label: t("Market"), value: market, options: choices("markets") },
    { name: "language", label: t("Language"), value: language, options: choices("languages") },
  ];

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-4xl sm:text-5xl">{t("Publications")}</h1>
        <p className="mt-4 text-muted">{t("You have {ready} ready to spend.", { ready: t.aed(wallet.ready_fils) })}</p>
        <p className="mt-1 text-sm text-muted">
          {t("Sample prices. Editors always decide what they publish.")}
        </p>
      </div>

      <Sila page="publications" />
      <Form
        key={JSON.stringify([search, tier, sector, market, language, maxFils, affordable])}
        action="/publications"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
      >
        <label className="flex flex-col gap-2 font-semibold">
          {t("Search")}
          <input type="search" name="q" defaultValue={search} maxLength={200} className={INPUT} />
        </label>
        <label className="flex flex-col gap-2 font-semibold">
          {t("Type")}
          <select name="tier" defaultValue={tier} className={INPUT}>
            <option value="">{t("All")}</option>
            {Object.entries(TIERS).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        {lists.map(({ name, label, value, options }) => (
          <label key={name} className="flex flex-col gap-2 font-semibold">
            {label}
            <select name={name} defaultValue={value} className={INPUT}>
              <option value="">{t("All")}</option>
              {options.map((option) => (
                <option key={option} value={option}>
                  {t.seed(option)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="flex flex-col gap-2 font-semibold">
          {t("Highest price (AED)")}
          <input
            name="max"
            inputMode="numeric"
            autoComplete="off"
            maxLength={12}
            defaultValue={maxFils ? maxFils / FILS_PER_AED : ""}
            className={INPUT}
          />
        </label>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 self-end font-semibold lg:col-span-2">
          <input type="checkbox" name="afford" value="1" defaultChecked={affordable} className="size-5 accent-accent" />
          {t("I can afford this")}
        </label>
        <div className="flex flex-col gap-4 sm:col-span-2 sm:flex-row lg:justify-end">
          {isFiltered && (
            <ButtonLink href="/publications" variant="outline">
              {t("Show all")}
            </ButtonLink>
          )}
          <Button type="submit">{t("Show")}</Button>
        </div>
      </Form>

      {shown.length > 0 ? (
        <ComparePicker>
          <ul className="grid gap-px border border-line bg-line md:grid-cols-2">
            {shown.map((item) => (
              <li key={item.id} className="flex flex-col gap-4 bg-paper p-6 sm:p-8">
                <div className="flex items-start justify-between gap-6">
                  <div className="min-w-0">
                    <h2 className="text-2xl">{item.name}</h2>
                    <p className="text-sm text-muted">{t(TIERS[item.tier])}</p>
                  </div>
                  <p className="shrink-0 text-end font-heading text-xl font-semibold">
                    {t.aed(item.chargeFils)}
                    {item.discountFils > 0 && (
                      <s className="block text-sm font-normal text-muted">{t.aed(item.priceFils)}</s>
                    )}
                  </p>
                </div>
                <p>{t.seed(item.audience)}</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted">{t("Sectors")}</dt>
                  <dd>{t.list(item.sectors.map(t.seed))}</dd>
                  <dt className="text-muted">{t("Market")}</dt>
                  <dd>{t.list(item.markets.map(t.seed))}</dd>
                  <dt className="text-muted">{t("Language")}</dt>
                  <dd>{t.list(item.languages.map(t.seed))}</dd>
                  <dt className="text-muted">{t("Time")}</dt>
                  <dd>{t.n("usually_days", item.turnaround_days)}</dd>
                </dl>
                <div className="mt-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <ButtonLink
                    href={`/stories/new?publication=${item.id}`}
                    aria-label={t("Request a story in {outlet}", { outlet: item.name })}
                  >
                    {t("Request a story")}
                  </ButtonLink>
                  <CompareCheckbox id={item.id} name={item.name} />
                </div>
              </li>
            ))}
          </ul>
        </ComparePicker>
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">{t("No publications found")}</h2>
          <p className="mt-4 max-w-xl text-muted">
            {affordable
              ? t("Nothing matches with your balance. Try fewer filters, or top up to see more.")
              : t("Nothing matches. Try fewer filters or a shorter word.")}
          </p>
          {affordable && (
            <ButtonLink href="/topup" className="mt-8 w-full sm:w-auto">
              {t("Top up")}
            </ButtonLink>
          )}
        </section>
      )}
    </div>
  );
}
