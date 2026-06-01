import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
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
  const result = await query<{ id: string }>("select id from students where user_id = $1", [userId]);
  return result.rows[0]?.id;
}

async function validateAttendanceRequest(req: AuthedRequest, latitude: number, longitude: number) {
  const settings = await query<{
    geofence_lat: string;
    geofence_long: string;
    radius_meters: number;
    allowed_ip_ranges: string[];
    vpn_endpoints: string[];
    gateway_identifiers: string[];
    security_settings: {
      vpnDetection: boolean;
      proxyDetection: boolean;
      deviceRestrictions: boolean;
      duplicateControls: boolean;
    };
  }>(`select geofence_lat, geofence_long, radius_meters, allowed_ip_ranges, vpn_endpoints,
      gateway_identifiers, security_settings from settings where id = 1`);
  const row = settings.rows[0];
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
    allowedIpRanges: row.allowed_ip_ranges,
    vpnEndpoints: row.vpn_endpoints,
    gatewayIdentifiers: row.gateway_identifiers,
    security: row.security_settings
  });

  if (!network.ok) {
    return { ok: false as const, message: network.reason ?? "Please connect to the authorized college network.", network };
  }

  const deviceId = getDeviceId(req);
  if (row.security_settings.deviceRestrictions && !deviceId) {
    return { ok: false as const, message: "Attendance cannot be marked from an unverified device.", network };
  }

  return { ok: true as const, network, deviceId, security: row.security_settings };
}

async function validateDeviceSession(userId: string, deviceId: string | null, enabled: boolean) {
  if (!enabled || !deviceId) return true;

  const existing = await query<{ device_id: string }>(
    "select device_id from device_sessions where user_id = $1 and revoked_at is null order by last_seen_at desc limit 1",
    [userId]
  );

  if (existing.rows[0] && existing.rows[0].device_id !== deviceId) return false;

  await query(
    `insert into device_sessions (user_id, device_id, last_seen_at)
     values ($1, $2, now())
     on conflict (user_id, device_id) do update set last_seen_at = now(), revoked_at = null`,
    [userId, deviceId]
  );
  return true;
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

  const inserted = await query(
    `insert into attendance (
       student_id, punch_in, latitude, longitude, network_verification_status,
       device_identifier, ip_address, status, fraud_flags
     )
     values ($1, now(), $2, $3, $4, $5, $6, case when now()::time > '09:30' then 'late' else 'present' end, $7)
     on conflict (student_id, attendance_date) do nothing
     returning id`,
    [
      studentId,
      latitude,
      longitude,
      validation.network.status,
      validation.deviceId,
      validation.network.ipAddress,
      JSON.stringify({ flags: validation.network.fraudFlags, accuracy })
    ]
  );

  if (!inserted.rowCount) return res.status(409).json({ message: "Attendance already punched in today." });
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
  const updated = await query(
    `update attendance
     set punch_out = now(),
         total_hours = round(extract(epoch from (now() - punch_in)) / 3600, 2),
         latitude = $2,
         longitude = $3,
         network_verification_status = $4,
         device_identifier = $5,
         ip_address = $6,
         fraud_flags = $7
     where student_id = $1 and attendance_date = current_date and punch_in is not null and punch_out is null
     returning id`,
    [
      studentId,
      latitude,
      longitude,
      validation.network.status,
      validation.deviceId,
      validation.network.ipAddress,
      JSON.stringify({ flags: validation.network.fraudFlags, accuracy })
    ]
  );

  if (!updated.rowCount) return res.status(409).json({ message: "Punch out requires an active punch in." });
  await audit(req.user!.id, "punch_out", { latitude, longitude, deviceId: validation.deviceId, network: validation.network }, req.ip);
  res.json({ message: "Punch Out Success" });
});

attendanceRouter.get("/history", requireRole("student"), async (req: AuthedRequest, res) => {
  const range = String(req.query.range ?? "monthly");
  const interval = range === "daily" ? "1 day" : range === "weekly" ? "7 days" : "30 days";
  const studentId = await getStudentId(req.user!.id);
  const records = await query(
    `select attendance_date, punch_in, punch_out, total_hours, status, network_verification_status
     from attendance
     where student_id = $1 and attendance_date >= current_date - $2::interval
     order by attendance_date desc`,
    [studentId, interval]
  );
  res.json(records.rows);
});
