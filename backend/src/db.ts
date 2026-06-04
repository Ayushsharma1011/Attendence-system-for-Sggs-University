import { supabaseAdmin, isSupabaseConfigured } from "./supabase.js";

export { isSupabaseConfigured as isDatabaseConfigured };

export function db() {
  if (!supabaseAdmin) {
    throw new Error("Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.");
  }

  return supabaseAdmin;
}

export function todayIso() {
  return dateInIndia(new Date());
}

export function daysAgoIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return dateInIndia(date);
}

export function istTimestamp(date = new Date()) {
  const offsetMs = 5.5 * 60 * 60 * 1000;
  const ist = new Date(date.getTime() + offsetMs);
  return `${ist.toISOString().slice(0, 19)}+05:30`;
}

function dateInIndia(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
