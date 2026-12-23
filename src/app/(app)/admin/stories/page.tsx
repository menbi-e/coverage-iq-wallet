import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Button, ButtonLink } from "@/components/button";
import { INPUT } from "@/components/input-style";
import { PriorityTag, StoryList } from "@/components/story-list";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { isStatus, isTier, STATUS_LABELS, TIERS } from "@/lib/stories";

export const metadata: Metadata = { title: "Stories" };

const PAGE_SIZE = 25;

const ACTIONS = {
  new: { label: "New request. Start pitching.", since: "Requested" },
  late: { label: "Taking longer than usual. Check with the publication.", since: "Expected by" },
  refund: { label: "The client asked for a refund. Answer them.", since: "Asked" },
};

export default async function AdminStoriesPage({ searchParams }: PageProps<"/admin/stories">) {
  const { supabase } = await requireAdmin();
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  const status = isStatus(params.status) && params.status !== "draft" ? params.status : undefined;
  const tier = isTier(params.tier) ? params.tier : undefined;
  const page = Math.min(Math.max(Math.trunc(Number(params.page)) || 1, 1), 100_000);

  const [todo, list] = await Promise.all([
    supabase.rpc("stories_needing_action"),
    supabase.rpc("search_stories", {
      search,
      story_status: status,
      story_tier: tier,
      page_size: PAGE_SIZE,
      page_number: page,
    }),
  ]);
  if (todo.error) throw new Error(`Could not load actions: ${todo.error.message}`);
  if (list.error) throw new Error(`Could not load stories: ${list.error.message}`);

  const query = new URLSearchParams();
  if (search) query.set("q", search);
  if (status) query.set("status", status);
  if (tier) query.set("tier", tier);
  const pageHref = (target: number) => {
    const next = new URLSearchParams(query);
    if (target > 1) next.set("page", String(target));
    return next.size ? `/admin/stories?${next}` : "/admin/stories";
  };
  const total = list.data[0]?.total_count ?? 0;
  const hasNext = page * PAGE_SIZE < total;

  return (
    <div className="flex flex-col gap-14">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="text-4xl sm:text-5xl">Stories</h1>
        <ButtonLink href="/admin/stories/new">Log a story</ButtonLink>
      </div>

      <section>
        <h2 className="text-2xl">Needs your action{todo.data.length > 0 && ` (${todo.data.length})`}</h2>
        {todo.data.length > 0 ? (
          <ul className="mt-6 border-t border-line">
            {todo.data.map((item) => (
              <li key={`${item.action}-${item.story_id}`} className="border-b border-line">
                <Link
                  href={`/admin/stories/${item.story_id}`}
                  className="grid gap-x-6 gap-y-1 py-5 hover:bg-white md:grid-cols-2"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold break-words">{item.title}</span>
                    <span className="block break-words text-muted">
                      {item.company_name}, {item.publication_name}
                    </span>
                  </span>
                  <span className="md:text-right">
                    {item.is_priority && item.action !== "refund" && <PriorityTag />}
                    <span className="block font-semibold text-accent">{ACTIONS[item.action].label}</span>
                    <span className="block text-sm text-muted">
                      {ACTIONS[item.action].since} {formatDate(item.since)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-muted">
            Nothing is waiting for you. New requests, late stories and refund requests appear here.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-8">
        <h2 className="text-2xl">All stories</h2>
        <Form
          key={query.toString()}
          action="/admin/stories"
          className="grid gap-4 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end"
        >
          <label className="flex flex-col gap-2 font-semibold">
            Search
            <input
              type="search"
              name="q"
              defaultValue={search}
              maxLength={200}
              placeholder="Client, title or publication"
              className={INPUT}
            />
          </label>
          <label className="flex flex-col gap-2 font-semibold">
            Status
            <select name="status" defaultValue={status ?? ""} className={INPUT}>
              <option value="">All</option>
              {Object.entries(STATUS_LABELS)
                .filter(([value]) => value !== "draft")
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex flex-col gap-2 font-semibold">
            Type
            <select name="tier" defaultValue={tier ?? ""} className={INPUT}>
              <option value="">All</option>
              {Object.entries(TIERS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" className="sm:col-span-3 lg:col-span-1">
            Show
          </Button>
        </Form>

        {list.data.length > 0 ? (
          <StoryList
            basePath="/admin/stories"
            stories={list.data.map((story) => ({
              ...story,
              date: story.requested_at,
              companyName: story.company_name,
              // Only while there is still something to pitch.
              isPriority: story.is_priority && ["requested", "pitching"].includes(story.status),
            }))}
          />
        ) : (
          <div className="border border-line p-6 sm:p-10">
            <h3 className="text-2xl">{query.size || page > 1 ? "No stories found" : "No stories yet"}</h3>
            <p className="mt-4 text-muted">
              {query.size || page > 1
                ? "Nothing matches. Try fewer filters or a shorter word."
                : "When a client requests a story, it appears here."}
            </p>
          </div>
        )}

        {(query.size > 0 || page > 1 || hasNext) && (
          <nav aria-label="Story list" className="flex flex-wrap gap-4">
            {page > 1 && (
              <ButtonLink variant="outline" href={pageHref(page - 1)}>
                Previous
              </ButtonLink>
            )}
            {hasNext && (
              <ButtonLink variant="outline" href={pageHref(page + 1)}>
                Next
              </ButtonLink>
            )}
            {query.size > 0 && (
              <ButtonLink variant="outline" href="/admin/stories">
                Show all
              </ButtonLink>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
