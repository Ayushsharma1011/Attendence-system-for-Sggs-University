import { db } from "../db.js";

export async function audit(userId: string | undefined, action: string, metadata = {}, ip?: string) {
  const { error } = await db().from("audit_logs").insert({
    user_id: userId ?? null,
    action,
    metadata,
    ip_address: ip ?? null
  });
  if (error) {
    console.error("[audit] write failed", error);
  }
}
