import type { Metadata } from "next";
import { Notice } from "@/components/form";
import { ReviewForm, TextField } from "@/components/review-form";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { formatPercent } from "@/lib/money";
import { NUDGE_KINDS, NUDGES } from "@/lib/nudges";
import { RULE_GROUPS, ruleInput, worstCaseBps, worstCaseWarning } from "@/lib/rules";
import { saveRules } from "./actions";

export const metadata: Metadata = { title: "Rules" };

export default async function RulesPage({ searchParams }: PageProps<"/admin/rules">) {
  const { supabase } = await requireAdmin();
  const [{ saved }, { data: rules, error }, nudges] = await Promise.all([
    searchParams,
    supabase.from("settings").select("*").single(),
    supabase.from("nudge_messages").select("*"),
  ]);
  if (nudges.error) throw new Error(`Could not load reminders: ${nudges.error.message}`);
  if (error) throw new Error(`Could not load rules: ${error.message}`);
  const warning = worstCaseWarning(rules);

  return (
    <div className="flex flex-col gap-10">
      {saved && <Notice tone="success">Saved. It counts from now on.</Notice>}
      <div>
        <h1 className="text-4xl sm:text-5xl">Rules</h1>
        <p className="mt-4 max-w-xl text-muted">
          Money changes only count for new top-ups and new requests. Credit and stories that already exist
          keep their amounts.
        </p>
      </div>
      <section className="max-w-xl border border-line bg-white p-6">
        <h2 className="text-lg">Worst case total discount</h2>
        <p className="mt-2 font-heading text-4xl font-semibold">{formatPercent(worstCaseBps(rules))}</p>
        <p className="mt-2 text-sm text-muted">
          The most you give away on one top-up: its bonus, the invite rewards of both sides if it is a first
          one, and the highest discount allowed. We warn you above 20%.
        </p>
        {warning && (
          <div className="mt-4">
            <Notice tone="warning">{warning}</Notice>
          </div>
        )}
      </section>
      {/* A new key after each change loads the new values. */}
      <ReviewForm key={rules.version} action={saveRules} submitLabel="Preview the effect">
        <input type="hidden" name="version" value={rules.version} />
        {RULE_GROUPS.map((group) => (
          <fieldset key={group.title} className="mb-6 min-w-0 border-t border-line pt-6">
            <legend className="float-left mb-4 w-full font-heading text-2xl font-semibold tracking-tight">
              {group.title}
            </legend>
            <div className="clear-both grid gap-6 sm:grid-cols-2 sm:items-end">
              {group.rules.map(({ key, label, unit }) => (
                <TextField
                  key={key}
                  name={key}
                  label={label}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={12}
                  defaultValue={ruleInput(rules[key], unit)}
                />
              ))}
            </div>
            {group.note && <p className="mt-4 text-sm text-muted">{group.note}</p>}
          </fieldset>
        ))}
        <TextField name="reason" label="Reason for the change" maxLength={500} />
      </ReviewForm>
      <section className="max-w-xl border-t border-line pt-10">
        <h2 className="text-2xl">Reminder messages</h2>
        <p className="mt-2 text-muted">
          Clients see them in the app and by email. The same one is sent at most once in 7 days, and only
          while it is true.
        </p>
        <ul className="mt-6 border-t border-line">
          {NUDGE_KINDS.map((kind) => {
            const nudge = nudges.data.find((item) => item.kind === kind);
            return (
              nudge && (
                <li key={kind} className="border-b border-line py-4">
                  <TextLink href={`/admin/rules/nudges/${kind}`}>{NUDGES[kind].name}</TextLink>
                  <p className="break-words">{nudge.is_on ? nudge.body : "Switched off"}</p>
                </li>
              )
            );
          })}
        </ul>
      </section>
    </div>
  );
}
