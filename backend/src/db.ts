import { supabaseAdmin, isSupabaseConfigured } from "./supabase.js";

export { isSupabaseConfigured as isDatabaseConfigured };

export function db() {
  if (!supabaseAdmin) {
    throw new Error("Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.");
  }

  return supabaseAdmin;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function daysAgoIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}
