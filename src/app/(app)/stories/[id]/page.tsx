import { notFound } from "next/navigation";
import { AmountRow } from "@/components/amount-row";
import { ButtonLink } from "@/components/button";
import { Disclosure } from "@/components/disclosure";
import { ActionForm, Notice } from "@/components/form";
import { ReviewForm } from "@/components/review-form";
import { OutsideLink, StoryDetails } from "@/components/story-details";
import { StatusTag } from "@/components/story-list";
import { StoryResults } from "@/components/story-results";
import { StorySteps } from "@/components/story-steps";
import { TextLink } from "@/components/text-link";
import { Sila } from "@/components/sila";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { betterDiscount, quoteStory, whatHappensNext, type Story } from "@/lib/stories";
import { checkPromo, getStoryOptions } from "@/lib/story-options";
import { isUuid } from "@/lib/uuid";
import { askForRefund, cancelStory, deleteDraft, keepCredit } from "../actions";

export const generateMetadata = pageTitle("Your story");

type Supabase = Awaited<ReturnType<typeof requireClient>>["supabase"];

export default async function StoryPage({ params }: PageProps<"/stories/[id]">) {
  const t = await getT();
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
        <TextLink href="/stories">{t("All my stories")}</TextLink>
        <h1 className="mt-4 text-4xl break-words sm:text-5xl"><bdi>{story.title}</bdi></h1>
        <p className="mt-4 flex flex-wrap items-center gap-4 text-lg">
          <StatusTag story={story} />
          {story.publication_name}
        </p>
      </div>

      <Sila page="story" />
      <section>
        <h2 className="text-2xl">{t("What happens next")}</h2>
        <p className="mt-3 max-w-2xl text-lg">{whatHappensNext(story, t)}</p>
        {story.live_url && <OutsideLink href={story.live_url}>{t("Read your story")}</OutsideLink>}
      </section>

      {story.status === "draft" && <DraftActions story={story} supabase={supabase} />}
      {story.ended_by === "outlet" && <AfterNotPublished story={story} supabase={supabase} />}
      {story.status !== "draft" && <StorySteps story={story} />}
      <StoryResults story={story} />
      <StoryDetails story={story} />

      {story.status === "requested" && (
        <section className="max-w-md">
          <Disclosure label={t("Cancel this request")}>
            <ActionForm
              action={cancelStory}
              submitLabel={
                story.charge_fils ? t("Yes, cancel and return {amount}", { amount: t.aed(story.charge_fils) }) : t("Yes, cancel it")
              }
              pendingLabel={t("Cancelling...")}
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
  const t = await getT();
  const [{ wallet, terms, publications }, promo] = await Promise.all([
    getStoryOptions(supabase, story.company_id),
    story.promo_code ? checkPromo(supabase, story.promo_code, t) : null,
  ]);
  const { bps } = betterDiscount(terms.discount_bps, promo?.bps ?? 0);
  const publication = publications.find((item) => item.id === story.publication_id);
  const charge = publication && quoteStory(publication.price_fils, bps).chargeFils;
  const shortfall = charge ? charge - wallet.ready_fils : 0;

  return (
    <section className="flex max-w-2xl flex-col gap-6">
      {!publication && (
        <Notice tone="warning">
          {t("The publication you chose isn't available any more. Finish the draft with another one.")}
        </Notice>
      )}
      {publication && charge && shortfall > 0 && (
        <Notice tone="warning">
          {t("{outlet} costs {charge} and you have {ready} ready to spend. You need {missing} more.", {
            outlet: publication.name,
            charge: t.aed(charge),
            ready: t.aed(wallet.ready_fils),
            missing: t.aed(shortfall),
          })}
        </Notice>
      )}
      <div className="flex flex-col gap-4 sm:flex-row">
        {shortfall > 0 && <ButtonLink href="/topup">{t("Top up")}</ButtonLink>}
        <ButtonLink
          href={`/stories/new?draft=${story.id}`}
          variant={shortfall > 0 ? "outline" : "primary"}
        >
          {shortfall > 0 ? t("Change this draft") : t("Finish this request")}
        </ButtonLink>
      </div>
      <div className="max-w-md">
        <Disclosure label={t("Delete this draft")}>
          <ActionForm action={deleteDraft} submitLabel={t("Yes, delete it")} pendingLabel={t("Deleting...")}>
            <input type="hidden" name="story_id" value={story.id} />
          </ActionForm>
        </Disclosure>
      </div>
    </section>
  );
}

async function AfterNotPublished({ story, supabase }: { story: Story; supabase: Supabase }) {
  const t = await getT();
  if (story.next_choice === "another_outlet")
    return <Notice tone="info">{t("You chose another publication for this story.")}</Notice>;
  if (story.next_choice === "keep_credit")
    return (
      <Notice tone="info">
        {story.hold_id
          ? t("You kept your credit. It's ready to spend on any story.")
          : t("You kept your free feature for later.")}
      </Notice>
    );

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
            t(
              "You asked for a refund of {amount}. The agency will answer here. Until then the credit stays in your wallet.",
              { amount: t.aed(request.paid_fils) },
            )}
          {request.status === "approved" && t("The agency approved your refund: {note}", { note: request.note ?? "" })}
          {request.status === "declined" &&
            t("The agency declined your refund request: {note} The credit is still yours to spend.", {
              note: request.note ?? "",
            })}
          {request.status === "handled" && t("The agency answered your refund request: {note}", { note: request.note ?? "" })}
        </Notice>
        {sent.length > 0 && (
          <dl>
            {sent.map(({ id, total_fils, status }) => (
              <AmountRow
                key={id}
                label={status === "paid" ? t("Sent to your card, with VAT") : t("Being sent to your card, with VAT")}
                value={t.aed(total_fils)}
              />
            ))}
          </dl>
        )}
      </div>
    );
  }

  // The release shows how much of the credit was paid and how much was bonus.
  // A free feature has none, because it never held any.
  const { data: release, error } = story.hold_id
    ? await supabase
        .from("transactions")
        .select("paid_fils, bonus_fils")
        .eq("hold_id", story.hold_id)
        .eq("type", "release")
        .single()
    : { data: { paid_fils: 0, bonus_fils: 0 }, error: null };
  if (error) throw new Error(`Could not load released credit: ${error.message}`);
  const hidden = <input type="hidden" name="story_id" value={story.id} />;

  return (
    <section>
      <h2 className="text-2xl">{t("Choose what to do next")}</h2>
      <div className="mt-6 grid gap-px border border-line bg-line md:grid-cols-3">
        <Choice title={t("Pick another publication")} text={t("Send the same story somewhere else.")}>
          <ButtonLink href={`/stories/new?from=${story.id}`} className="w-full">
            {t("Pick another publication")}
          </ButtonLink>
        </Choice>
        <Choice
          title={story.hold_id ? t("Keep the credit") : t("Keep it for later")}
          text={
            story.hold_id
              ? t("It's already back in your balance for any story.")
              : t("You can use your free feature for another story any time.")
          }
        >
          <ActionForm
            action={keepCredit}
            submitLabel={story.hold_id ? t("Keep the credit") : t("Keep it for later")}
            pendingLabel={t("Saving...")}
            submitVariant="outline"
          >
            {hidden}
          </ActionForm>
        </Choice>
        {release.paid_fils > 0 && (
          <Choice
            title={t("Ask for a refund")}
            text={[
              t("Ask the agency to pay back {amount}.", { amount: t.aed(release.paid_fils) }),
              release.bonus_fils > 0 && t("Bonus credit can't be paid out."),
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <ReviewForm action={askForRefund} submitLabel={t("Ask for a refund")} submitVariant="outline">
              {hidden}
            </ReviewForm>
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
