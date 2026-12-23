import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Disclosure } from "@/components/disclosure";
import { ActionForm, Notice } from "@/components/form";
import { OutsideLink, StoryDetails } from "@/components/story-details";
import { StatusTag } from "@/components/story-list";
import { StorySteps } from "@/components/story-steps";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { formatAed } from "@/lib/money";
import type { Story } from "@/lib/stories";
import { isUuid } from "@/lib/uuid";
import { answerRefund, closeStory, moveForward } from "../actions";

export const metadata: Metadata = { title: "Story" };

export default async function AdminStoryPage({ params }: PageProps<"/admin/stories/[id]">) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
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
    .eq("id", story.created_by)
    .maybeSingle();

  return (
    <div className="flex flex-col gap-12">
      <div>
        <TextLink href="/admin/stories">All stories</TextLink>
        <h1 className="mt-4 text-4xl break-words sm:text-5xl">{story.title}</h1>
        <p className="mt-4 flex flex-wrap items-center gap-4 text-lg">
          <StatusTag story={story} />
          {story.publication_name}
        </p>
        <p className="mt-2 break-words text-muted">
          {[story.company.name, contact?.full_name, contact?.email].filter(Boolean).join(", ")}
        </p>
        {story.live_url && <OutsideLink href={story.live_url}>Open the live story</OutsideLink>}
      </div>

      {refund.data?.status === "open" && (
        <section className="max-w-xl border border-accent bg-white p-6 sm:p-8">
          <h2 className="text-2xl">Refund request</h2>
          <p className="mt-3">
            The client asked for {formatAed(refund.data.paid_fils)} back. That is the paid part. The
            credit is still in their wallet.
          </p>
          <p className="mt-2 mb-6 text-muted">
            Answering closes the request and tells the client. It doesn&apos;t move any money.
          </p>
          <ActionForm
            action={answerRefund}
            submitLabel="Send answer"
            pendingLabel="Sending..."
            fields={[{ name: "note", label: "Your answer to the client", maxLength: 500 }]}
          >
            <input type="hidden" name="id" value={refund.data.id} />
          </ActionForm>
        </section>
      )}
      {refund.data?.status === "handled" && (
        <Notice tone="info">Refund request answered: {refund.data.note}</Notice>
      )}

      <StorySteps story={story} />
      {/* A new key per step clears the old form and its messages. */}
      <AdminActions key={story.status} story={story} />
      <StoryDetails story={story} />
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
        <Disclosure label="Outlet didn't publish">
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
