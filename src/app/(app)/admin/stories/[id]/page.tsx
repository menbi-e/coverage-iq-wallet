import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Disclosure } from "@/components/disclosure";
import { ActionForm, Notice } from "@/components/form";
import { ReviewForm, TextField } from "@/components/review-form";
import { OutsideLink, StoryDetails } from "@/components/story-details";
import { StatusTag } from "@/components/story-list";
import { StorySteps } from "@/components/story-steps";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { formatAed, plainAed } from "@/lib/money";
import { REFUND_STATUS } from "@/lib/refunds";
import type { Story } from "@/lib/stories";
import { isUuid } from "@/lib/uuid";
import { closeStory, moveForward, refundStory } from "../actions";

export const metadata: Metadata = { title: "Story" };

export default async function AdminStoryPage({ params, searchParams }: PageProps<"/admin/stories/[id]">) {
  const { supabase } = await requireAdmin();
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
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
        <TextLink href={`/admin/clients/${story.company_id}`}>{story.company.name}</TextLink>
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
