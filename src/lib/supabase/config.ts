const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

/** Null until the Supabase settings are filled in, so the build never needs them. */
export const supabaseConfig =
  url && URL.canParse(url) && publishableKey ? { url, publishableKey } : null;
