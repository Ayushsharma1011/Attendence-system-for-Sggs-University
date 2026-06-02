import pg from "pg";
import type { QueryResultRow } from "pg";

function realValue(value: string | undefined) {
  return value && !value.includes("[PROJECT_REF]") && !value.includes("[PASSWORD]") ? value : undefined;
}

const connectionString = realValue(process.env.DATABASE_URL) ?? realValue(process.env.SUPABASE_DB_URL);

export const isDatabaseConfigured = Boolean(connectionString);

export const pool = new pg.Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false }
});

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
  const result = await pool.query<T>(text, params);
  return result;
}
