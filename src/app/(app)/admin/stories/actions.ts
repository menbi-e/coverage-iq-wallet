"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { redirect } from "next/navigation";
import { adminAction, BROKEN, checkReason, finish, NO_KEY } from "@/lib/admin-actions";
import { getClientCredit } from "@/lib/client-credit";
import { checkLink, collectErrors, readText, type FormState } from "@/lib/form";
import { IMAGE_TYPES, imageExtension, MAX_IMAGE_BYTES } from "@/lib/images";
import { EN } from "@/lib/i18n";
import { formatAed, parseAed } from "@/lib/money";
import { discountWhy, isStatus, quoteStory, STATUS_LABELS, storyProblem } from "@/lib/stories";
import { createServiceClient } from "@/lib/supabase/service";
import { SCREENSHOTS } from "@/lib/screenshots";
import { isUuid } from "@/lib/uuid";

type Db = NonNullable<ReturnType<typeof createServiceClient>>;

/** Checks the admin and the id, runs one change, and refreshes every page. */
async function run(
  formData: FormData,
  change: (db: Db, adminId: string, id: string) => PromiseLike<{ error: { message: string } | null }>,
  success: string,
): Promise<FormState> {
  const { profile } = await requireAdmin();
  const id = readText(formData, "id");
  if (!isUuid(id)) return { error: "Something went wrong. Please reload the page and try again." };
  const db = createServiceClient();
  if (!db) return { error: "SUPABASE_SECRET_KEY is not set in Vercel, so changes can't be saved." };

  const { error } = await change(db, profile.id, id);
  revalidatePath("/", "layout");
  return error ? { error: storyProblem(error.message) } : { success };
}

/** `to` is the step the button named, so clicking twice can't skip a step. */
export async function moveForward(_: FormState, formData: FormData): Promise<FormState> {
  const to = readText(formData, "to");
  const liveUrl = readText(formData, "live_url");
  if (to === "live") {
    const problem = checkLink(liveUrl, { httpsOnly: true });
    if (problem) return { fieldErrors: { live_url: problem }, values: { live_url: liveUrl } };
  }
  return run(
    formData,
    (db, adminId, id) =>
      db.rpc("advance_story", {
        p_admin_id: adminId,
        p_story_id: id,
        p_to: to,
        p_live_url: to === "live" ? liveUrl : null,
      }),
    "Saved. The client has been notified.",
  );
}

export async function closeStory(_: FormState, formData: FormData): Promise<FormState> {
  const reason = readText(formData, "reason");
  if (!reason) return { fieldErrors: { reason: "Please write a reason." } };
  return run(
    formData,
    (db, adminId, id) =>
      db.rpc("close_story", {
        p_admin_id: adminId,
        p_story_id: id,
        p_ended_by: readText(formData, "ended_by"),
        p_reason: reason.slice(0, 500),
      }),
    "Saved. The full amount went back to the client.",
  );
}

export async function refundStory(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, db, isConfirmed, expected } = await adminAction(formData);
  const storyId = readText(formData, "story_id");
  const refundId = readText(formData, "refund_id");
  if (!isUuid(storyId) || !isUuid(refundId)) return BROKEN;
  if (!db) return NO_KEY;

  const { data: story, error } = await supabase.from("stories").select("*").eq("id", storyId).maybeSingle();
  if (error || !story?.hold_id || !story.charge_fils) return BROKEN;
  const left = story.charge_fils - story.refunded_fils;
  const amount = parseAed(readText(formData, "amount"));
  const reason = readText(formData, "reason");
  const fieldErrors = collectErrors({
    amount: !amount
      ? "Please enter an amount in AED."
      : amount > left && !isConfirmed
        ? `The most you can refund is ${formatAed(left)}.`
        : undefined,
    reason: checkReason(reason),
  });
  if (fieldErrors || !amount) return { fieldErrors: fieldErrors ?? {} };

  if (!isConfirmed) {
    const [entries, credit] = await Promise.all([
      supabase
        .from("transactions")
        .select("type, paid_fils, bonus_fils")
        .eq("hold_id", story.hold_id)
        .in("type", ["deduct", "refund"]),
      getClientCredit(supabase, story.company_id),
    ]);
    if (entries.error) return BROKEN;
    // The same sharing as in the database: in proportion to what is left.
    const paidLeft = entries.data.reduce(
      (sum, entry) => sum + (entry.type === "deduct" ? entry.paid_fils : -entry.paid_fils),
      0,
    );
    const paid = Math.floor((paidLeft * amount) / left);
    return {
      review: {
        title: "Check the refund",
        lines: [
          ["Charged, after earlier refunds", formatAed(left)],
          ["Goes back to the client", formatAed(amount)],
          ["As paid credit", formatAed(paid)],
          ["As bonus credit", formatAed(amount - paid)],
          ["Client's ready to spend after", formatAed(credit.ready + amount)],
          ["Still charged after", formatAed(left - amount)],
        ],
        warnings: ["The client is notified and sees your reason. This can't be undone."],
        confirm: `Refund ${formatAed(amount)}`,
        expected: String(left),
      },
    };
  }

  const problem = finish(
    (
      await db.rpc("refund_story", {
        p_admin_id: adminId,
        p_refund_id: refundId,
        p_story_id: storyId,
        p_amount_fils: amount,
        p_expected_left_fils: Number(expected),
        p_reason: reason,
      })
    ).error,
  );
  if (problem) return problem;
  redirect(`/admin/stories/${storyId}?saved=1`);
}

export async function logPlacement(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, db, isConfirmed, expected } = await adminAction(formData);
  const storyId = readText(formData, "story_id");
  if (!isUuid(storyId)) return BROKEN;
  if (!db) return NO_KEY;

  const companyId = readText(formData, "company_id");
  const publicationId = readText(formData, "publication_id");
  const title = readText(formData, "title");
  const description = readText(formData, "description").replaceAll("\r\n", "\n");
  const included = readText(formData, "included_item");
  const price = parseAed(readText(formData, "price"));
  const priceReason = readText(formData, "price_reason");
  const status = readText(formData, "status");
  const liveUrl = readText(formData, "live_url");

  const { data: publication } = isUuid(publicationId)
    ? await supabase.from("publications").select("*").eq("id", publicationId).eq("is_active", true).maybeSingle()
    : { data: null };
  const fieldErrors = collectErrors({
    company_id: isUuid(companyId) ? undefined : "Please choose a client.",
    publication_id: publication ? undefined : "Please choose a publication.",
    title: !title ? "Please enter a title." : title.length > 100 ? "Please use 100 characters or fewer." : undefined,
    description: !description
      ? "Please describe the story in a few words."
      : description.length > 1000
        ? "Please use 1,000 characters or fewer."
        : undefined,
    price: price ? undefined : "Please enter a price in AED.",
    price_reason:
      publication && price && price !== publication.price_fils
        ? checkReason(priceReason, `The normal price is ${formatAed(publication.price_fils)}. Please say why this one is different.`)
        : undefined,
    live_url: status === "live" ? checkLink(liveUrl, { httpsOnly: true }) : undefined,
  });
  if (fieldErrors) return { fieldErrors };
  if (!publication || !price || !isStatus(status)) return BROKEN;

  if (!isConfirmed) {
    const [credit, terms, rules, company] = await Promise.all([
      getClientCredit(supabase, companyId),
      supabase.rpc("client_story_terms", { p_company_id: companyId }).single(),
      supabase.from("settings").select("*").single(),
      supabase.from("companies").select("name").eq("id", companyId).single(),
    ]);
    if (terms.error || rules.error || company.error) return BROKEN;
    if (
      (included === "press_release" && terms.data.press_releases_left < 1) ||
      (included === "bio" && terms.data.bios_left < 1)
    )
      return { fieldErrors: { included_item: "This client has none of those left." } };
    const quote = quoteStory(price, terms.data.discount_bps);
    const isLive = status === "live";
    if (credit.ready < quote.chargeFils)
      return {
        error: `This costs ${formatAed(quote.chargeFils)} and ${company.data.name} has ${formatAed(credit.ready)} ready to spend. They need ${formatAed(quote.chargeFils - credit.ready)} more. Nothing was saved.`,
      };
    return {
      review: {
        title: "Check the story",
        lines: [
          ["Client", company.data.name],
          ["Publication", publication.name],
          ["Status", STATUS_LABELS[status]],
          ["Price", formatAed(price)],
          ["Discount", quote.discountFils ? `- ${formatAed(quote.discountFils)}` : "None"],
          [isLive ? "Charged now" : "Put on hold now", formatAed(quote.chargeFils)],
          ["Ready to spend after", formatAed(credit.ready - quote.chargeFils)],
        ],
        warnings: [
          ...(quote.discountFils ? [`${discountWhy(terms.data.discount_bps, rules.data, EN).replace("you", "they")}.`] : []),
          isLive
            ? "The credit is charged right away, and the client is notified."
            : "The client is notified. Nothing is charged until the story is live.",
        ],
        confirm: isLive ? `Charge ${formatAed(quote.chargeFils)}` : `Hold ${formatAed(quote.chargeFils)}`,
        expected: String(quote.chargeFils),
      },
    };
  }

  const { data: id, error } = await db.rpc("log_story", {
    p_admin_id: adminId,
    p_story_id: storyId,
    p_company_id: companyId,
    p_publication_id: publicationId,
    p_title: title,
    p_description: description,
    p_included_item: included === "press_release" || included === "bio" ? included : null,
    p_price_fils: price,
    p_price_reason: priceReason || null,
    p_status: status,
    p_live_url: status === "live" ? liveUrl : null,
    p_expected_charge_fils: Number(expected),
  });
  const problem = finish(error);
  if (problem) return problem;
  redirect(`/admin/stories/${id}?saved=1`);
}

/** The estimated reach and the screenshot of a live story. */
export async function saveResults(_: FormState, formData: FormData): Promise<FormState> {
  const { adminId, db } = await adminAction(formData);
  const storyId = readText(formData, "story_id");
  if (!isUuid(storyId)) return BROKEN;
  if (!db) return NO_KEY;

  const reachText = readText(formData, "reach").replace(/[,\s]/g, "");
  const reach = /^\d{1,10}$/.test(reachText) ? Number(reachText) : null;
  const source = readText(formData, "reach_source");
  const file = formData.get("screenshot");
  const bytes = file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
  const extension = bytes && imageExtension(bytes);
  const fieldErrors = collectErrors({
    reach:
      reachText && (!reach || reach > 1_000_000_000)
        ? "Please enter a whole number, like 120,000."
        : !reachText && source
          ? "Please enter the number too, or empty both boxes."
          : undefined,
    reach_source:
      reachText && !source
        ? "Please say where the number comes from."
        : source.length > 200
          ? "Please use 200 characters or fewer."
          : undefined,
    screenshot: !bytes
      ? undefined
      : bytes.length > MAX_IMAGE_BYTES
        ? "This image is larger than 4 MB. Please use a smaller one."
        : !extension
          ? "This isn't a PNG, JPG or WebP image. Please choose another file."
          : undefined,
  });
  if (fieldErrors) return { fieldErrors };

  const files = db.storage.from(SCREENSHOTS);
  let path: string | null = null;
  if (bytes && extension) {
    path = `${storyId}/${randomUUID()}.${extension}`;
    const { error } = await files.upload(path, bytes, { contentType: IMAGE_TYPES[extension] });
    if (error) {
      console.error("Could not store a screenshot", error.message);
      return { error: "The screenshot could not be stored, so nothing was changed. Please try again." };
    }
  }
  const { data: oldPath, error } = await db.rpc("save_story_results", {
    p_admin_id: adminId,
    p_story_id: storyId,
    p_reach: reach,
    p_source: source || null,
    p_screenshot_path: path,
    p_remove_screenshot: !path && readText(formData, "remove_screenshot") === "1",
  });
  // The file that nothing points to any more: the new one after an error, else the old one.
  const unused = error ? path : oldPath;
  if (unused) {
    const removed = await files.remove([unused]);
    if (removed.error) console.error("Could not delete a screenshot", removed.error.message);
  }
  const problem = finish(error);
  if (problem) return problem;
  redirect(`/admin/stories/${storyId}?results=1`);
}
