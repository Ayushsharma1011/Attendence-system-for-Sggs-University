import { query } from "../db.js";

export async function audit(userId: string | undefined, action: string, metadata = {}, ip?: string) {
  await query(
    "insert into audit_logs (user_id, action, metadata, ip_address) values ($1, $2, $3, $4)",
    [userId ?? null, action, metadata, ip ?? null]
  );
}
