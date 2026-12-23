import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { isNudgeKind, NUDGES } from "@/lib/nudges";
import { NudgeForm } from "./nudge-form";

export const metadata: Metadata = { title: "Reminder message" };

export default async function NudgePage({ params }: PageProps<"/admin/rules/nudges/[kind]">) {
  const { supabase } = await requireAdmin();
  const { kind } = await params;
  if (!isNudgeKind(kind)) notFound();
  const { data: nudge, error } = await supabase.from("nudge_messages").select("*").eq("kind", kind).single();
  if (error) throw new Error(`Could not load reminder: ${error.message}`);

  return (
    <div className="flex flex-col gap-10">
      <div>
        <TextLink href="/admin/rules">Rules</TextLink>
        <h1 className="mt-4 text-4xl sm:text-5xl">{NUDGES[kind].name}</h1>
        <p className="mt-4 max-w-xl text-muted">
          You choose when clients get this on the Rules page, under &quot;When to remind clients&quot;.
        </p>
      </div>
      <NudgeForm nudge={nudge} />
    </div>
  );
}
