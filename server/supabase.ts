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
