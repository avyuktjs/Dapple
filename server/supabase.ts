import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;
if (URL && KEY) {
  client = createClient(URL, KEY, { auth: { persistSession: false } });
}

export function getSupabase(): SupabaseClient | null {
  return client;
}

export const supabaseEnabled = !!client;

if (client) {
  // Surface a missing schema in the server log instead of silently losing writes.
  void client
    .from("playlists")
    .select("id")
    .limit(1)
    .then(({ error }) => {
      if (error) {
        console.error(`[db] Supabase configured but not ready: ${error.message}. Run supabase/schema.sql.`);
      } else {
        console.log("[db] Supabase connected");
      }
    });
} else {
  console.log("[db] Supabase not configured; using local SQLite (data/sonora.db)");
}
