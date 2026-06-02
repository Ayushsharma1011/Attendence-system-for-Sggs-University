import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

function realValue(value: string | undefined) {
  return value && !value.includes("[PROJECT_REF]") && !value.startsWith("your-") ? value : undefined;
}

export const isSupabaseConfigured = Boolean(realValue(supabaseUrl) && realValue(serviceRoleKey));

export const supabaseAdmin = isSupabaseConfigured
  ? createClient(supabaseUrl!, serviceRoleKey!, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })
  : null;
