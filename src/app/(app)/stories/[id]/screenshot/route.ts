import { requireUser } from "@/lib/auth";
import { IMAGE_TYPES, type ImageExtension } from "@/lib/images";
import { SCREENSHOTS } from "@/lib/screenshots";
import { isUuid } from "@/lib/uuid";

/**
 * The screenshot of a live story. Both steps run as the logged-in person, so the
 * database decides: the client who owns the story and admins, nobody else.
 */
export async function GET(_: Request, { params }: RouteContext<"/stories/[id]/screenshot">) {
  const { supabase } = await requireUser();
  const { id } = await params;
  const missing = new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!isUuid(id)) return missing;

  const { data: story } = await supabase.from("stories").select("screenshot_path").eq("id", id).maybeSingle();
  if (!story?.screenshot_path) return missing;
  const { data: file, error } = await supabase.storage.from(SCREENSHOTS).download(story.screenshot_path);
  if (error) {
    console.error("Could not open a screenshot", error.message);
    return missing;
  }
  return new Response(file, {
    headers: {
      "Content-Type": IMAGE_TYPES[story.screenshot_path.split(".").at(-1) as ImageExtension],
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
    },
  });
}
