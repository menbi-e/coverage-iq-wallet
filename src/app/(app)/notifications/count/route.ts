import { requireClient } from "@/lib/auth";
import { countUnread } from "@/lib/notifications";

export async function GET() {
  const { supabase } = await requireClient();
  return Response.json(
    { unread: await countUnread(supabase) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
