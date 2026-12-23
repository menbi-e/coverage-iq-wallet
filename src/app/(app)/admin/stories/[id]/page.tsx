import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Disclosure } from "@/components/disclosure";
import { ActionForm, Notice } from "@/components/form";
import { ImageField } from "@/components/image-field";
import { ReviewForm, TextField } from "@/components/review-form";
import { OutsideLink, StoryDetails } from "@/components/story-details";
import { StatusTag } from "@/components/story-list";
import { StoryResults } from "@/components/story-results";
import { StorySteps } from "@/components/story-steps";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { formatAed, plainAed } from "@/lib/money";
import { REFUND_STATUS } from "@/lib/refunds";
import type { Story } from "@/lib/stories";
import { isUuid } from "@/lib/uuid";
import { closeStory, moveForward, refundStory, saveResults } from "../actions";

export const metadata: Metadata = { title: "Story" };

export default async function AdminStoryPage({ params, searchParams }: PageProps<"/admin/stories/[id]">) {
  const { supabase } = await requireAdmin();
  const [{ id }, { saved, results }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();

  const [{ data: story, error }, refund] = await Promise.all([
    supabase.from("stories").select("*, company:companies!inner(name)").eq("id", id).maybeSingle(),
    supabase.from("refund_requests").select("*").eq("story_id", id).maybeSingle(),
  ]);
  if (error) throw new Error(`Could not load story: ${error.message}`);
  if (refund.error) throw new Error(`Could not load refund request: ${refund.error.message}`);
  if (!story) notFound();

  const { data: contact } = await supabase
    .from("profiles")
    .select("full_name, email")
    .eq("company_id", story.company_id)
    .limit(1)
    .maybeSingle();
  const left = (story.charge_fils ?? 0) - story.refunded_fils;

  return (
    <div className="flex flex-col gap-12">
      {saved && <Notice tone="success">Saved. The client has been notified.</Notice>}
      {results && <Notice tone="success">Results saved. The client sees them on their story page.</Notice>}
      <div>
        <TextLink href="/admin/stories">All stories</TextLink>
        <h1 className="mt-4 text-4xl break-words sm:text-5xl">{story.title}</h1>
        <p className="mt-4 flex flex-wrap items-center gap-4 text-lg">
          <StatusTag story={story} />
          {story.publication_name}
        </p>
        <p className="mt-2 break-words text-muted">
          {[contact?.full_name, contact?.email].filter(Boolean).join(", ")}
        </p>
        <p>
          <TextLink href={`/admin/clients/${story.company_id}`}>{story.company.name}</TextLink>
        </p>
        {story.logged_by_agency && <p className="text-sm text-muted">Logged by the agency</p>}
        {story.live_url && <OutsideLink href={story.live_url}>Open the live story</OutsideLink>}
      </div>

      {refund.data && (
        <section>
          <h2 className="text-2xl">Cash refund request</h2>
          <p className="mt-3 text-muted">{REFUND_STATUS[refund.data.status]}</p>
          <TextLink href={`/admin/refunds/${refund.data.id}`}>
            {refund.data.status === "open" ? "Answer this request" : "See the request"}
          </TextLink>
        </section>
      )}

      <StorySteps story={story} />
      {/* A new key per step clears the old form and its messages. */}
      <AdminActions key={story.status} story={story} />
      <StoryDetails story={story} />
      <StoryResults story={story} />
      {story.status === "live" && (
        <section className="max-w-xl">
          <Disclosure label={story.reach_estimate || story.screenshot_path ? "Change the results" : "Add results"}>
            {/* A new key after each change loads the new values. */}
            <ReviewForm
              key={`${story.reach_estimate} ${story.reach_source} ${story.screenshot_path}`}
              action={saveResults}
              submitLabel="Save results"
            >
              <input type="hidden" name="story_id" value={story.id} />
              <TextField
                name="reach"
                label="Estimated reach (optional)"
                inputMode="numeric"
                autoComplete="off"
                maxLength={13}
                defaultValue={story.reach_estimate?.toLocaleString("en-US")}
                hint="How many people probably saw it, like 120,000. Clients see it marked as estimated."
              />
              <TextField
                name="reach_source"
                label="Where the number comes from"
                maxLength={200}
                defaultValue={story.reach_source ?? undefined}
                hint="For example: Similarweb, November 2026."
              />
              <ImageField
                name="screenshot"
                label={story.screenshot_path ? "New screenshot (optional)" : "Screenshot (optional)"}
                hint="PNG, JPG or WebP, up to 4 MB. Only this client and admins can open it."
              />
              {story.screenshot_path && (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
                  <input type="checkbox" name="remove_screenshot" value="1" className="size-5 accent-accent" />
                  Remove the screenshot
                </label>
              )}
            </ReviewForm>
          </Disclosure>
        </section>
      )}
      {story.status === "live" && left > 0 && (
        <section className="max-w-xl">
          <Disclosure label="Refund this story">
            {/* A new key after each refund clears the form. */}
            <ReviewForm key={left} action={refundStory} submitLabel="Check the refund">
              <input type="hidden" name="story_id" value={story.id} />
              <input type="hidden" name="refund_id" value={randomUUID()} />
              <TextField
                name="amount"
                label="Amount to give back (AED)"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={plainAed(left).replace(/\.00$/, "")}
                hint={`Up to ${formatAed(left)}. It goes back to the client's balance, not to their card.`}
              />
              <TextField name="reason" label="Reason (the client sees this)" maxLength={500} />
            </ReviewForm>
          </Disclosure>
        </section>
      )}
    </div>
  );
}

function AdminActions({ story }: { story: Story }) {
  const amount = formatAed(story.charge_fils ?? 0);
  if (!["requested", "pitching", "secured"].includes(story.status)) return null;

  const hidden = (values: Record<string, string>) =>
    Object.entries({ id: story.id, ...values }).map(([name, value]) => (
      <input key={name} type="hidden" name={name} value={value} />
    ));

  return (
    <section className="flex max-w-xl flex-col gap-4">
      <h2 className="mb-2 text-2xl">Next step</h2>
      {story.status === "requested" && (
        <ActionForm action={moveForward} submitLabel="Start pitching" pendingLabel="Saving...">
          {hidden({ to: "pitching" })}
        </ActionForm>
      )}
      {story.status === "pitching" && (
        <ActionForm action={moveForward} submitLabel="Mark as secured" pendingLabel="Saving...">
          {hidden({ to: "secured" })}
        </ActionForm>
      )}
      {story.status === "secured" && (
        <ActionForm
          action={moveForward}
          submitLabel={`Mark as live and charge ${amount}`}
          pendingLabel="Saving..."
          fields={[
            {
              name: "live_url",
              label: "Link to the live story",
              type: "url",
              inputMode: "url",
              maxLength: 500,
              hint: "Starts with https://",
            },
          ]}
        >
          {hidden({ to: "live" })}
        </ActionForm>
      )}
      {story.status !== "requested" && (
        <Disclosure label="The publication didn't publish it">
          <ActionForm
            action={closeStory}
            submitLabel={`Return ${amount} to the client`}
            pendingLabel="Saving..."
            submitVariant="outline"
            fields={[{ name: "reason", label: "Reason (the client sees this)", maxLength: 500 }]}
          >
            {hidden({ ended_by: "outlet" })}
          </ActionForm>
        </Disclosure>
      )}
      <Disclosure label="Cancel this story">
        <ActionForm
          action={closeStory}
          submitLabel={`Cancel and return ${amount}`}
          pendingLabel="Saving..."
          submitVariant="outline"
          fields={[{ name: "reason", label: "Reason (the client sees this)", maxLength: 500 }]}
        >
          {hidden({ ended_by: "agency" })}
        </ActionForm>
      </Disclosure>
    </section>
  );
}
