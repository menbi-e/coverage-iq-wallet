import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AmountRow } from "@/components/amount-row";
import { ButtonLink } from "@/components/button";
import { Disclosure } from "@/components/disclosure";
import { ActionForm, Notice } from "@/components/form";
import { OutsideLink, StoryDetails } from "@/components/story-details";
import { StatusTag } from "@/components/story-list";
import { StorySteps } from "@/components/story-steps";
import { TextLink } from "@/components/text-link";
import { requireClient } from "@/lib/auth";
import { formatAed } from "@/lib/money";
import { quoteStory, whatHappensNext, type Story } from "@/lib/stories";
import { getStoryOptions } from "@/lib/story-options";
import { isUuid } from "@/lib/uuid";
import { askForRefund, cancelStory, deleteDraft, keepCredit } from "../actions";

export const metadata: Metadata = { title: "Your story" };

type Supabase = Awaited<ReturnType<typeof requireClient>>["supabase"];

export default async function StoryPage({ params }: PageProps<"/stories/[id]">) {
  const { supabase, profile } = await requireClient();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: story, error } = await supabase
    .from("stories")
    .select("*")
    .eq("id", id)
    .eq("company_id", profile.company.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load story: ${error.message}`);
  if (!story) notFound();

  return (
    <div className="flex flex-col gap-12">
      <div>
        <TextLink href="/stories">All my stories</TextLink>
        <h1 className="mt-4 text-4xl break-words sm:text-5xl">{story.title}</h1>
        <p className="mt-4 flex flex-wrap items-center gap-4 text-lg">
          <StatusTag story={story} />
          {story.publication_name}
        </p>
      </div>

      <section>
        <h2 className="text-2xl">What happens next</h2>
        <p className="mt-3 max-w-2xl text-lg">{whatHappensNext(story)}</p>
        {story.live_url && <OutsideLink href={story.live_url}>Read your story</OutsideLink>}
      </section>

      {story.status === "draft" && <DraftActions story={story} supabase={supabase} />}
      {story.ended_by === "outlet" && <AfterNotPublished story={story} supabase={supabase} />}
      {story.status !== "draft" && <StorySteps story={story} />}
      <StoryDetails story={story} />

      {story.status === "requested" && (
        <section className="max-w-md">
          <Disclosure label="Cancel this request">
            <ActionForm
              action={cancelStory}
              submitLabel={`Yes, cancel and return ${formatAed(story.charge_fils ?? 0)}`}
              pendingLabel="Cancelling..."
            >
              <input type="hidden" name="story_id" value={story.id} />
            </ActionForm>
          </Disclosure>
        </section>
      )}
    </div>
  );
}

async function DraftActions({ story, supabase }: { story: Story; supabase: Supabase }) {
  const { wallet, terms, publications } = await getStoryOptions(supabase);
  const publication = publications.find((item) => item.id === story.publication_id);
  const charge = publication && quoteStory(publication.price_fils, terms.discount_bps).chargeFils;
  const shortfall = charge ? charge - wallet.ready_fils : 0;

  return (
    <section className="flex max-w-2xl flex-col gap-6">
      {!publication && (
        <Notice tone="warning">
          The publication you chose isn&apos;t available any more. Finish the draft with another one.
        </Notice>
      )}
      {publication && charge && shortfall > 0 && (
        <Notice tone="warning">
          {publication.name} costs {formatAed(charge)} and you have {formatAed(wallet.ready_fils)}{" "}
          ready to spend. You need {formatAed(shortfall)} more.
        </Notice>
      )}
      <div className="flex flex-col gap-4 sm:flex-row">
        {shortfall > 0 && <ButtonLink href="/topup">Top up</ButtonLink>}
        <ButtonLink
          href={`/stories/new?draft=${story.id}`}
          variant={shortfall > 0 ? "outline" : "primary"}
        >
          {shortfall > 0 ? "Change this draft" : "Finish this request"}
        </ButtonLink>
      </div>
      <div className="max-w-md">
        <Disclosure label="Delete this draft">
          <ActionForm action={deleteDraft} submitLabel="Yes, delete it" pendingLabel="Deleting...">
            <input type="hidden" name="story_id" value={story.id} />
          </ActionForm>
        </Disclosure>
      </div>
    </section>
  );
}

async function AfterNotPublished({ story, supabase }: { story: Story; supabase: Supabase }) {
  if (story.next_choice === "another_outlet")
    return <Notice tone="info">You chose another outlet for this story.</Notice>;
  if (story.next_choice === "keep_credit")
    return <Notice tone="info">You kept your credit. It&apos;s ready to spend on any story.</Notice>;

  if (story.next_choice === "refund") {
    const { data: request, error } = await supabase
      .from("refund_requests")
      .select("*, cash_refunds(id, total_fils, status)")
      .eq("story_id", story.id)
      .single();
    if (error) throw new Error(`Could not load refund request: ${error.message}`);
    const sent = request.cash_refunds.filter(({ status }) => status !== "failed");
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="info">
          {request.status === "open" &&
            `You asked for a refund of ${formatAed(request.paid_fils)}. The agency will answer here. Until then the credit stays in your wallet.`}
          {request.status === "approved" && `The agency approved your refund: ${request.note}`}
          {request.status === "declined" &&
            `The agency declined your refund request: ${request.note} The credit is still yours to spend.`}
          {request.status === "handled" && `The agency answered your refund request: ${request.note}`}
        </Notice>
        {sent.length > 0 && (
          <dl>
            {sent.map(({ id, total_fils, status }) => (
              <AmountRow
                key={id}
                label={status === "paid" ? "Sent to your card, with VAT" : "Being sent to your card, with VAT"}
                value={formatAed(total_fils)}
              />
            ))}
          </dl>
        )}
      </div>
    );
  }

  // The release shows how much of the credit was paid and how much was bonus.
  const { data: release, error } = await supabase
    .from("transactions")
    .select("paid_fils, bonus_fils")
    .eq("hold_id", story.hold_id ?? "")
    .eq("type", "release")
    .single();
  if (error) throw new Error(`Could not load released credit: ${error.message}`);
  const hidden = <input type="hidden" name="story_id" value={story.id} />;

  return (
    <section>
      <h2 className="text-2xl">Choose what to do next</h2>
      <div className="mt-6 grid gap-px border border-line bg-line md:grid-cols-3">
        <Choice title="Pick another outlet" text="Send the same story somewhere else.">
          <ButtonLink href={`/stories/new?from=${story.id}`} className="w-full">
            Pick another outlet
          </ButtonLink>
        </Choice>
        <Choice title="Keep the credit" text="It's already back in your balance for any story.">
          <ActionForm
            action={keepCredit}
            submitLabel="Keep the credit"
            pendingLabel="Saving..."
            submitVariant="outline"
          >
            {hidden}
          </ActionForm>
        </Choice>
        {release.paid_fils > 0 && (
          <Choice
            title="Ask for a refund"
            text={`Ask the agency to pay back ${formatAed(release.paid_fils)}.${
              release.bonus_fils > 0 ? " Bonus credit can't be paid out." : ""
            }`}
          >
            <ActionForm
              action={askForRefund}
              submitLabel="Ask for a refund"
              pendingLabel="Sending..."
              submitVariant="outline"
            >
              {hidden}
            </ActionForm>
          </Choice>
        )}
      </div>
    </section>
  );
}

function Choice({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 bg-paper p-6">
      <h3 className="text-xl">{title}</h3>
      <p className="text-muted">{text}</p>
      <div className="mt-auto pt-3">{children}</div>
    </div>
  );
}
