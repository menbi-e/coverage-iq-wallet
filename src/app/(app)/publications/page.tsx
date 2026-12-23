import type { Metadata } from "next";
import Form from "next/form";
import { Button, ButtonLink } from "@/components/button";
import { CompareCheckbox, ComparePicker } from "@/components/compare-picker";
import { INPUT } from "@/components/input-style";
import { Sila } from "@/components/sila";
import { requireClient } from "@/lib/auth";
import { formatAed } from "@/lib/money";
import { isTier, quoteStory, TIERS } from "@/lib/stories";
import { getStoryOptions } from "@/lib/story-options";

export const metadata: Metadata = { title: "Publications" };

const text = (value: string | string[] | undefined) =>
  typeof value === "string" ? value.trim().slice(0, 200) : "";

export default async function PublicationsPage({ searchParams }: PageProps<"/publications">) {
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
  const affordable = params.afford === "1";
  const isFiltered = Boolean(search || tier || sector || market || language || affordable);

  const priced = publications.map((publication) => ({
    ...publication,
    ...quoteStory(publication.price_fils, terms.discount_bps),
  }));
  const shown = priced.filter(
    (item) =>
      [item.name, item.audience, ...item.sectors].some((words) =>
        words.toLowerCase().includes(search.toLowerCase()),
      ) &&
      (!tier || item.tier === tier) &&
      (!sector || item.sectors.includes(sector)) &&
      (!market || item.markets.includes(market)) &&
      (!language || item.languages.includes(language)) &&
      (!affordable || item.chargeFils <= wallet.ready_fils),
  );

  const choices = (field: "sectors" | "markets" | "languages") =>
    [...new Set(publications.flatMap((publication) => publication[field]))].sort();
  const lists = [
    { name: "sector", label: "Sector", value: sector, options: choices("sectors") },
    { name: "market", label: "Market", value: market, options: choices("markets") },
    { name: "language", label: "Language", value: language, options: choices("languages") },
  ];

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-4xl sm:text-5xl">Publications</h1>
        <p className="mt-4 text-muted">You have {formatAed(wallet.ready_fils)} ready to spend.</p>
        <p className="mt-1 text-sm text-muted">
          Sample prices. Editors always decide what they publish.
        </p>
      </div>

      <Sila page="publications" />
      <Form
        key={JSON.stringify([search, tier, sector, market, language, affordable])}
        action="/publications"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
      >
        <label className="flex flex-col gap-2 font-semibold">
          Search
          <input type="search" name="q" defaultValue={search} maxLength={200} className={INPUT} />
        </label>
        <label className="flex flex-col gap-2 font-semibold">
          Type
          <select name="tier" defaultValue={tier} className={INPUT}>
            <option value="">All</option>
            {Object.entries(TIERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {lists.map(({ name, label, value, options }) => (
          <label key={name} className="flex flex-col gap-2 font-semibold">
            {label}
            <select name={name} defaultValue={value} className={INPUT}>
              <option value="">All</option>
              {options.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
        ))}
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold lg:col-span-3">
          <input type="checkbox" name="afford" value="1" defaultChecked={affordable} className="size-5 accent-accent" />
          I can afford this
        </label>
        <div className="flex flex-col gap-4 sm:col-span-2 sm:flex-row lg:justify-end">
          {isFiltered && (
            <ButtonLink href="/publications" variant="outline">
              Show all
            </ButtonLink>
          )}
          <Button type="submit">Show</Button>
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
                    <p className="text-sm text-muted">{TIERS[item.tier]}</p>
                  </div>
                  <p className="shrink-0 text-right font-heading text-xl font-semibold">
                    {formatAed(item.chargeFils)}
                    {item.discountFils > 0 && (
                      <s className="block text-sm font-normal text-muted">{formatAed(item.priceFils)}</s>
                    )}
                  </p>
                </div>
                <p>{item.audience}</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted">Sectors</dt>
                  <dd>{item.sectors.join(", ")}</dd>
                  <dt className="text-muted">Market</dt>
                  <dd>{item.markets.join(", ")}</dd>
                  <dt className="text-muted">Language</dt>
                  <dd>{item.languages.join(", ")}</dd>
                  <dt className="text-muted">Time</dt>
                  <dd>Usually about {item.turnaround_days} days</dd>
                </dl>
                <div className="mt-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <ButtonLink
                    href={`/stories/new?publication=${item.id}`}
                    aria-label={`Request a story in ${item.name}`}
                  >
                    Request a story
                  </ButtonLink>
                  <CompareCheckbox id={item.id} name={item.name} />
                </div>
              </li>
            ))}
          </ul>
        </ComparePicker>
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">No publications found</h2>
          <p className="mt-4 max-w-xl text-muted">
            {affordable
              ? "Nothing matches with your balance. Try fewer filters, or top up to see more."
              : "Nothing matches. Try fewer filters or a shorter word."}
          </p>
          {affordable && (
            <ButtonLink href="/topup" className="mt-8 w-full sm:w-auto">
              Top up
            </ButtonLink>
          )}
        </section>
      )}
    </div>
  );
}
