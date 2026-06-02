const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

function realValue(value: string | undefined) {
  return value && !value.includes("[PROJECT_REF]") && !value.startsWith("your-") ? value : undefined;
}

export const isSupabaseFrontendConfigured = Boolean(realValue(supabaseUrl) && realValue(supabaseAnonKey));
