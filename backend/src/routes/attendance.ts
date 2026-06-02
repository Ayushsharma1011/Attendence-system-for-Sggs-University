import { Router } from "express";
import { z } from "zod";
import { daysAgoIso, db, todayIso } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { isInsideGeofence } from "../services/geofence.js";
import { audit } from "../services/audit.js";
import { getDeviceId, verifyNetwork } from "../services/networkSecurity.js";
import type { AuthedRequest } from "../types.js";

export const attendanceRouter = Router();

const punchSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(5000).optional()
});

async function getStudentId(userId: string) {
  const { data } = await db().from("students").select("id").eq("user_id", userId).maybeSingle();
  return data?.id;
}

async function validateAttendanceRequest(req: AuthedRequest, latitude: number, longitude: number) {
  const { data: row } = await db()
    .from("settings")
    .select("geofence_lat, geofence_long, radius_meters, allowed_ip_ranges, vpn_endpoints, gateway_identifiers, security_settings")
    .eq("id", 1)
    .single();

  if (!row) {
    return { ok: false as const, message: "Attendance settings are not configured." };
  }

  const security = row.security_settings as {
    vpnDetection: boolean;
    proxyDetection: boolean;
    deviceRestrictions: boolean;
    duplicateControls: boolean;
  };
  const inside = isInsideGeofence(
    latitude,
    longitude,
    Number(row.geofence_lat),
    Number(row.geofence_long),
    row.radius_meters
  );

  if (!inside) {
    return {
      ok: false as const,
      message: "Attendance cannot be marked. You are outside the college campus."
    };
  }

  const network = verifyNetwork(req, {
    allowedIpRanges: row.allowed_ip_ranges as string[],
    vpnEndpoints: row.vpn_endpoints as string[],
    gatewayIdentifiers: row.gateway_identifiers as string[],
    security
  });

  if (!network.ok) {
    return { ok: false as const, message: network.reason ?? "Please connect to the authorized college network.", network };
  }

  const deviceId = getDeviceId(req);
  if (security.deviceRestrictions && !deviceId) {
    return { ok: false as const, message: "Attendance cannot be marked from an unverified device.", network };
  }

  return { ok: true as const, network, deviceId, security };
}

async function validateDeviceSession(userId: string, deviceId: string | null, enabled: boolean) {
  if (!enabled || !deviceId) return true;

  const { data: existing } = await db()
    .from("device_sessions")
    .select("device_id")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("last_seen_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing && existing.device_id !== deviceId) return false;

  await db()
    .from("device_sessions")
    .upsert({ user_id: userId, device_id: deviceId, last_seen_at: new Date().toISOString(), revoked_at: null }, {
      onConflict: "user_id,device_id"
    });
  return true;
}

function attendanceStatus() {
  return new Date().toTimeString().slice(0, 5) > "09:30" ? "late" : "present";
}

attendanceRouter.use(requireAuth);

attendanceRouter.post("/punch-in", requireRole("student"), async (req: AuthedRequest, res) => {
  const parsed = punchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid location data" });

  const { latitude, longitude, accuracy } = parsed.data;
  const validation = await validateAttendanceRequest(req, latitude, longitude);
  if (!validation.ok) {
    await audit(req.user!.id, "attendance_rejected", { reason: validation.message, latitude, longitude }, req.ip);
    return res.status(403).json({ message: validation.message });
  }

  const validSession = await validateDeviceSession(req.user!.id, validation.deviceId, validation.security.deviceRestrictions);
  if (!validSession) {
    await audit(req.user!.id, "attendance_rejected", { reason: "multiple_device_session", latitude, longitude }, req.ip);
    return res.status(403).json({ message: "Attendance cannot be marked from multiple devices at the same time." });
  }

  const studentId = await getStudentId(req.user!.id);
  if (!studentId) return res.status(404).json({ message: "Student profile not found" });

  const { error } = await db().from("attendance").insert({
    student_id: studentId,
    attendance_date: todayIso(),
    punch_in: new Date().toISOString(),
    latitude,
    longitude,
    network_verification_status: validation.network.status,
    device_identifier: validation.deviceId,
    ip_address: validation.network.ipAddress,
    status: attendanceStatus(),
    fraud_flags: { flags: validation.network.fraudFlags, accuracy }
  });

  if (error?.code === "23505") return res.status(409).json({ message: "Attendance already punched in today." });
  if (error) throw error;
  await audit(req.user!.id, "punch_in", { latitude, longitude, deviceId: validation.deviceId, network: validation.network }, req.ip);
  res.status(201).json({ message: "Punch In Success" });
});

attendanceRouter.post("/punch-out", requireRole("student"), async (req: AuthedRequest, res) => {
  const parsed = punchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid location data" });

  const { latitude, longitude, accuracy } = parsed.data;
  const validation = await validateAttendanceRequest(req, latitude, longitude);
  if (!validation.ok) {
    await audit(req.user!.id, "attendance_rejected", { reason: validation.message, latitude, longitude }, req.ip);
    return res.status(403).json({ message: validation.message });
  }

  const validSession = await validateDeviceSession(req.user!.id, validation.deviceId, validation.security.deviceRestrictions);
  if (!validSession) {
    await audit(req.user!.id, "attendance_rejected", { reason: "multiple_device_session", latitude, longitude }, req.ip);
    return res.status(403).json({ message: "Attendance cannot be marked from multiple devices at the same time." });
  }

  const studentId = await getStudentId(req.user!.id);
  const { data: active } = await db()
    .from("attendance")
    .select("id, punch_in")
    .eq("student_id", studentId)
    .eq("attendance_date", todayIso())
    .not("punch_in", "is", null)
    .is("punch_out", null)
    .maybeSingle();

  if (!active) return res.status(409).json({ message: "Punch out requires an active punch in." });

  const punchOut = new Date();
  const totalHours = Math.round(((punchOut.getTime() - new Date(active.punch_in).getTime()) / 3600000) * 100) / 100;
  const { error } = await db()
    .from("attendance")
    .update({
      punch_out: punchOut.toISOString(),
      total_hours: totalHours,
      latitude,
      longitude,
      network_verification_status: validation.network.status,
      device_identifier: validation.deviceId,
      ip_address: validation.network.ipAddress,
      fraud_flags: { flags: validation.network.fraudFlags, accuracy }
    })
    .eq("id", active.id);

  if (error) throw error;
  await audit(req.user!.id, "punch_out", { latitude, longitude, deviceId: validation.deviceId, network: validation.network }, req.ip);
  res.json({ message: "Punch Out Success" });
});

attendanceRouter.get("/history", requireRole("student"), async (req: AuthedRequest, res) => {
  const range = String(req.query.range ?? "monthly");
  const days = range === "daily" ? 1 : range === "weekly" ? 7 : 30;
  const studentId = await getStudentId(req.user!.id);
  const { data: records, error } = await db()
    .from("attendance")
    .select("attendance_date, punch_in, punch_out, total_hours, status, network_verification_status")
    .eq("student_id", studentId)
    .gte("attendance_date", daysAgoIso(days))
    .order("attendance_date", { ascending: false });

  if (error) throw error;
  res.json(records);
});
