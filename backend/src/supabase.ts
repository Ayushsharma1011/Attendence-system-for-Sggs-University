import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env"), override: true });

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY;

function realValue(value: string | undefined) {
  return value && !value.includes("[PROJECT_REF]") && !value.startsWith("your-") ? value : undefined;
}

export const isSupabaseConfigured = Boolean(realValue(supabaseUrl) && realValue(serviceRoleKey));
export const isSupabasePublicConfigured = Boolean(realValue(supabaseUrl) && realValue(anonKey));

export function getSupabasePublicConfig() {
  return {
    supabaseUrl: realValue(supabaseUrl) ?? null,
    supabaseAnonKey: realValue(anonKey) ?? null,
    configured: isSupabasePublicConfigured
  };
}

export const supabaseAdmin = isSupabaseConfigured
  ? createClient(supabaseUrl!, serviceRoleKey!, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })
  : null;

export const supabaseAuth = isSupabasePublicConfigured
  ? createClient(supabaseUrl!, anonKey!, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })
  : null;
