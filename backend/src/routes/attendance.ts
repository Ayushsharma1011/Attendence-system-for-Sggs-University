import { Router } from "express";
import { z } from "zod";
import { daysAgoIso, db, istTimestamp, todayIso } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { distanceMeters, isInsideGeofence } from "../services/geofence.js";
import { audit } from "../services/audit.js";
import { getDeviceId, getPublicIpv4, ipMatchesRange } from "../services/networkSecurity.js";
import type { AuthedRequest } from "../types.js";
import { asyncHandler, serializeError } from "../utils/http.js";

export const attendanceRouter = Router();

const punchSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(5000).optional()
});

type PunchAction = "punch-in" | "punch-out";

async function getStudentProfile(userId: string) {
  const { data, error } = await db()
    .from("students")
    .select("id, roll_number, users(name)")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;

  if (data) {
    const user = Array.isArray(data.users) ? data.users[0] : data.users;
    return { id: data.id, rollNumber: data.roll_number, name: user?.name ?? "Unknown" };
  }

  // Fallback: Check if user exists in users table and has role 'student'
  const { data: userRow, error: userError } = await db()
    .from("users")
    .select("name, email, role")
    .eq("id", userId)
    .maybeSingle();

  if (userError || !userRow || userRow.role !== "student") return null;

  console.info(`[attendance:getStudentProfile] Dynamically creating student profile for user ${userId} (${userRow.name})`);

  // 1. Get or create class id
  let classId: string;
  const { data: cls } = await db()
    .from("classes")
    .select("id")
    .eq("class_name", "MCA 1st Semester")
    .maybeSingle();

  if (cls) {
    classId = cls.id;
  } else {
    const { data: newCls, error: clsError } = await db()
      .from("classes")
      .insert({ class_name: "MCA 1st Semester" })
      .select("id")
      .single();
    if (clsError) throw clsError;
    classId = newCls.id;
  }

  // 2. Insert into students table
  const roll = userRow.name.toLowerCase();
  const { data: newStudent, error: insertError } = await db()
    .from("students")
    .insert({
      user_id: userId,
      roll_number: roll,
      registration_number: `SGGS-${roll}`,
      class_id: classId,
      mobile: "",
      email: userRow.email
    })
    .select("id, roll_number")
    .single();

  if (insertError) {
    console.error("[attendance:getStudentProfile] Failed to dynamically create student profile", insertError);
    return null;
  }

  return { id: newStudent.id, rollNumber: newStudent.roll_number, name: userRow.name };
}


async function validateAttendanceRequest(req: AuthedRequest, latitude: number, longitude: number) {
  const { data: row, error } = await db()
    .from("settings")
    .select("*")
    .eq("id", 1)
    .single();

  if (error) {
    console.error("[attendance:settings] failed to load settings", error);
    return { ok: false as const, failureReason: "Database Error" as const, message: `Attendance settings failed to load: ${error.message}. Run database/schema.sql in Supabase.`, publicIpv4: getPublicIpv4(req), distanceFromCollege: null };
  }

  if (!row) {
    return { ok: false as const, failureReason: "Database Error" as const, message: "Attendance settings are not configured.", publicIpv4: getPublicIpv4(req), distanceFromCollege: null };
  }

  const security = row.security_settings as {
    deviceRestrictions: boolean;
  };
  const exactLocationEnabled = Boolean(row.exact_location_enabled);
  const validationLat = exactLocationEnabled && row.exact_geofence_lat != null ? Number(row.exact_geofence_lat) : Number(row.geofence_lat);
  const validationLong = exactLocationEnabled && row.exact_geofence_long != null ? Number(row.exact_geofence_long) : Number(row.geofence_long);
  const validationRadius = exactLocationEnabled && row.exact_radius_meters != null ? Number(row.exact_radius_meters) : Number(row.radius_meters);
  const distanceFromCollege = Math.round(distanceMeters(
    latitude,
    longitude,
    validationLat,
    validationLong
  ) * 100) / 100;
  const inside = isInsideGeofence(
    latitude,
    longitude,
    validationLat,
    validationLong,
    validationRadius
  );
  const publicIpv4 = getPublicIpv4(req);
  console.info("[attendance:network] Detected IP:", publicIpv4 || "unknown");

  // Enforce connection to central LAN subnet prefix (172.16.29.x).
  // Also permit local loopback (localhost / 127.0.0.1 / ::1) for local testing.
  const isCentralLan = publicIpv4.startsWith("172.16.29.");
  const isLocalLoopback = !publicIpv4 || publicIpv4 === "127.0.0.1" || publicIpv4 === "::1";
  const networkAllowed = isCentralLan || isLocalLoopback;

  const verificationMethod = networkAllowed && inside
    ? "NETWORK_AND_GPS"
    : networkAllowed
      ? "NETWORK_IP"
      : null;

  if (!verificationMethod) {
    return {
      ok: false as const,
      failureReason: "Verification Failed" as const,
      message: `Attendance rejected. You must be connected to the campus central LAN (IP starting with 172.16.29) to punch in. Detected IP: ${publicIpv4 || "unknown"}.`,
      publicIpv4,
      distanceFromCollege
    };
  }

  const deviceId = getDeviceId(req);
  if (security.deviceRestrictions && !deviceId) {
    return {
      ok: false as const,
      failureReason: "Unverified Device" as const,
      message: "Attendance cannot be marked from an unverified device.",
      publicIpv4,
      distanceFromCollege
    };
  }

  return {
    ok: true as const,
    publicIpv4,
    distanceFromCollege,
    deviceId,
    security,
    settings: row,
    verificationMethod,
    network: { status: "verified" as const, ipAddress: publicIpv4, fraudFlags: [] as string[] }
  };
}

function currentIstTime() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date());
}

function normalizeTime(value: string) {
  return value.slice(0, 5);
}

function findSession(action: PunchAction, settings: Record<string, string>) {
  const now = currentIstTime();
  const windows = [
    {
      session: "morning" as const,
      label: "Morning",
      punchInStart: normalizeTime(settings.morning_punch_in_start),
      punchInEnd: normalizeTime(settings.morning_punch_in_end),
      punchOutStart: normalizeTime(settings.morning_punch_out_start),
      punchOutEnd: normalizeTime(settings.morning_punch_out_end)
    },
    {
      session: "afternoon" as const,
      label: "Afternoon",
      punchInStart: normalizeTime(settings.afternoon_punch_in_start),
      punchInEnd: normalizeTime(settings.afternoon_punch_in_end),
      punchOutStart: normalizeTime(settings.afternoon_punch_out_start),
      punchOutEnd: normalizeTime(settings.afternoon_punch_out_end)
    }
  ];

  for (const item of windows) {
    const start = action === "punch-in" ? item.punchInStart : item.punchOutStart;
    const end = action === "punch-in" ? item.punchInEnd : item.punchOutEnd;
    if (now >= start && now <= end) return { ok: true as const, ...item, now };
  }

  const allowed = windows
    .map((item) => action === "punch-in"
      ? `${item.label}: ${item.punchInStart}-${item.punchInEnd}`
      : `${item.label}: ${item.punchOutStart}-${item.punchOutEnd}`)
    .join(", ");
  return {
    ok: false as const,
    now,
    message: `${action === "punch-in" ? "Punch-in" : "Punch-out"} is not allowed right now (${now} IST). Allowed windows: ${allowed}.`
  };
}

async function validateDeviceSession(userId: string, deviceId: string | null, enabled: boolean): Promise<{ ok: boolean; reason?: "multiple_devices" | "device_in_use_by_other" }> {
  if (!enabled || !deviceId) return { ok: true };

  // 1. Check if this device is already associated with another student
  const { data: otherUser, error: otherUserError } = await db()
    .from("device_sessions")
    .select("user_id")
    .eq("device_id", deviceId)
    .is("revoked_at", null)
    .neq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (otherUserError) throw otherUserError;
  if (otherUser) {
    return { ok: false, reason: "device_in_use_by_other" };
  }

  // 2. Check if this user already has an active session on a different device
  const { data: existing, error: existingError } = await db()
    .from("device_sessions")
    .select("device_id")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("last_seen_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingError) throw existingError;

  if (existing && existing.device_id !== deviceId) {
    return { ok: false, reason: "multiple_devices" };
  }

  // 3. Register or update the session
  const { error: upsertError } = await db()
    .from("device_sessions")
    .upsert({ user_id: userId, device_id: deviceId, last_seen_at: new Date().toISOString(), revoked_at: null }, {
      onConflict: "user_id,device_id"
    });
  if (upsertError) throw upsertError;

  return { ok: true };
}

function attendanceStatus() {
  return "present";
}

async function logFailedAttendance(input: {
  userId?: string;
  studentId?: string | null;
  studentName?: string | null;
  publicIp?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  failureReason: string;
}) {
  try {
    const { error } = await db().from("failed_attendance_logs").insert({
      student_id: input.studentId ?? null,
      student_name: input.studentName ?? null,
      timestamp: istTimestamp(),
      public_ip: input.publicIp ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      failure_reason: input.failureReason
    });
    if (error) {
      console.error("[attendance:failed-log] write failed. Run database/schema.sql in Supabase.", error);
    }
  } catch (error) {
    console.error("[attendance:failed-log] unexpected write failure", serializeError(error));
  }
}

attendanceRouter.use(requireAuth);

attendanceRouter.post("/punch-in", requireRole("student"), asyncHandler<AuthedRequest>(async (req, res) => {
  console.info("[attendance:punch-in] request", {
    userId: req.user?.id,
    ip: req.ip,
    hasDeviceId: Boolean(req.header("x-device-id"))
  });

  // Check if user is blocked
  const { data: userRow, error: blockCheckError } = await db()
    .from("users")
    .select("is_blocked")
    .eq("id", req.user!.id)
    .maybeSingle();
  if (blockCheckError) throw blockCheckError;
  if (userRow?.is_blocked) {
    return res.status(403).json({ message: "Your account has been blocked for attempting proxy attendance. Please contact the administration." });
  }
  const parsed = punchSchema.safeParse(req.body);
  if (!parsed.success) {
    console.warn("[attendance:punch-in] invalid location payload", parsed.error.flatten());
    return res.status(400).json({ message: "Invalid location data" });
  }

  const { latitude, longitude, accuracy } = parsed.data;
  const validation = await validateAttendanceRequest(req, latitude, longitude);
  if (!validation.ok) {
    console.warn("[attendance:punch-in] validation rejected", { userId: req.user?.id, message: validation.message, latitude, longitude });
    const profile = await getStudentProfile(req.user!.id);
    await logFailedAttendance({ userId: req.user!.id, studentId: profile?.id, studentName: profile?.name, publicIp: validation.publicIpv4, latitude, longitude, failureReason: validation.failureReason ?? "Database Error" });
    await audit(req.user!.id, "attendance_rejected", { reason: validation.message, latitude, longitude, publicIpv4: validation.publicIpv4 }, req.ip);
    return res.status(403).json({ message: validation.message });
  }

  const deviceSessionResult = await validateDeviceSession(req.user!.id, validation.deviceId, validation.security.deviceRestrictions);
  if (!deviceSessionResult.ok) {
    let message = "Attendance cannot be marked from multiple devices at the same time.";
    let auditReason = deviceSessionResult.reason ?? "multiple_device_session";

    if (deviceSessionResult.reason === "device_in_use_by_other") {
      // Set user block in DB
      await db()
        .from("users")
        .update({ is_blocked: true })
        .eq("id", req.user!.id);

      message = "Your account has been blocked for attempting proxy attendance. Please contact the administration.";
      auditReason = "proxy_attempt_blocked";
    }

    console.warn("[attendance:punch-in] device session invalid", { userId: req.user?.id, deviceId: validation.deviceId, reason: deviceSessionResult.reason });
    const profile = await getStudentProfile(req.user!.id);
    
    // Get student details (mobile) to include in the audit metadata
    const { data: studentInfo } = await db()
      .from("students")
      .select("mobile")
      .eq("user_id", req.user!.id)
      .maybeSingle();

    await logFailedAttendance({ userId: req.user!.id, studentId: profile?.id, studentName: profile?.name, publicIp: validation.publicIpv4, latitude, longitude, failureReason: "Unverified Device" });
    await audit(req.user!.id, auditReason, { 
      reason: deviceSessionResult.reason === "device_in_use_by_other" ? "Device already bound to another student" : "multiple_device_session", 
      latitude, 
      longitude,
      rollNumber: profile?.rollNumber,
      mobile: studentInfo?.mobile,
      deviceId: validation.deviceId
    }, req.ip);

    return res.status(403).json({ message });
  }

  const student = await getStudentProfile(req.user!.id);
  if (!student) {
    console.warn("[attendance:punch-in] student profile missing", { userId: req.user?.id });
    await logFailedAttendance({ userId: req.user!.id, publicIp: validation.publicIpv4, latitude, longitude, failureReason: "Missing Student Profile" });
    return res.status(404).json({ message: "Student profile not found" });
  }

  const sessionResult = findSession("punch-in", validation.settings as Record<string, string>);
  let session: { session: "morning" | "afternoon"; label: string; punchInStart: string; punchInEnd: string; punchOutStart: string; punchOutEnd: string };
  if (sessionResult.ok) {
    session = {
      session: sessionResult.session,
      label: sessionResult.label,
      punchInStart: sessionResult.punchInStart,
      punchInEnd: sessionResult.punchInEnd,
      punchOutStart: sessionResult.punchOutStart,
      punchOutEnd: sessionResult.punchOutEnd
    };
  } else {
    const now = currentIstTime();
    const afternoonStart = normalizeTime(validation.settings.afternoon_punch_in_start as string);
    if (now < afternoonStart) {
      session = {
        session: "morning",
        label: "Morning",
        punchInStart: normalizeTime(validation.settings.morning_punch_in_start as string),
        punchInEnd: normalizeTime(validation.settings.morning_punch_in_end as string),
        punchOutStart: normalizeTime(validation.settings.morning_punch_out_start as string),
        punchOutEnd: normalizeTime(validation.settings.morning_punch_out_end as string)
      };
    } else {
      session = {
        session: "afternoon",
        label: "Afternoon",
        punchInStart: normalizeTime(validation.settings.afternoon_punch_in_start as string),
        punchInEnd: normalizeTime(validation.settings.afternoon_punch_in_end as string),
        punchOutStart: normalizeTime(validation.settings.afternoon_punch_out_start as string),
        punchOutEnd: normalizeTime(validation.settings.afternoon_punch_out_end as string)
      };
    }
  }

  const payload = {
    student_id: student.id,
    student_name: student.name,
    roll_number: student.rollNumber,
    attendance_session: session.session,
    attendance_date: todayIso(),
    punch_in: istTimestamp(),
    public_ip: validation.publicIpv4,
    public_ipv4: validation.publicIpv4,
    latitude,
    longitude,
    distance_from_college: validation.distanceFromCollege,
    verification_method: validation.verificationMethod,
    network_verification_status: validation.network.status,
    device_identifier: validation.deviceId,
    ip_address: validation.publicIpv4,
    status: attendanceStatus(),
    fraud_flags: { flags: validation.network.fraudFlags, accuracy }
  };
  console.log("Attendance Payload:", {
    ...payload,
    studentId: student.id,
    rollNumber: student.rollNumber,
    date: todayIso(),
    publicIp: validation.publicIpv4,
    distance: validation.distanceFromCollege,
    attendanceStatus: payload.status
  });

  let response = await db().from("attendance").insert(payload).select("id").single();
  console.log("Supabase Response:", response);
  if (response.error?.message?.includes("public_ip") || response.error?.message?.includes("verification_method")) {
    console.warn("[attendance:punch-in] attendance migration missing. Apply database/20260603_attendance_public_ip_migration.sql. Retrying with legacy columns.");
    const { public_ip: _publicIp, verification_method: _verificationMethod, ...legacyPayload } = payload;
    response = await db().from("attendance").insert(legacyPayload).select("id").single();
    console.log("Supabase Response:", response);
  }
  const { error } = response;

  if (error?.code === "23505") {
    console.warn("[attendance:punch-in] duplicate attendance", { studentId: student.id, date: todayIso(), session: session.session });
    await logFailedAttendance({ userId: req.user!.id, studentId: student.id, studentName: student.name, publicIp: validation.publicIpv4, latitude, longitude, failureReason: "Duplicate Attendance" });
    return res.status(409).json({ message: `${session.label} attendance already punched in today.` });
  }
  if (error) {
    console.error("[attendance:punch-in] database insert failed", error);
    await logFailedAttendance({ userId: req.user!.id, studentId: student.id, studentName: student.name, publicIp: validation.publicIpv4, latitude, longitude, failureReason: "Database Error" });
    return res.status(500).json({ message: `Attendance database insert failed: ${error.message}. Run database/schema.sql in Supabase.` });
  }
  await audit(req.user!.id, "punch_in", { latitude, longitude, deviceId: validation.deviceId, network: validation.network }, req.ip);
  console.info("[attendance:punch-in] success", { studentId: student.id, date: todayIso(), session: session.session, publicIpv4: validation.publicIpv4, distanceFromCollege: validation.distanceFromCollege, verificationMethod: validation.verificationMethod });
  res.status(201).json({ message: `${session.label} Punch In Success` });
}));

attendanceRouter.post("/punch-out", requireRole("student"), asyncHandler<AuthedRequest>(async (req, res) => {
  console.info("[attendance:punch-out] request", {
    userId: req.user?.id,
    ip: req.ip,
    hasDeviceId: Boolean(req.header("x-device-id"))
  });

  // Check if user is blocked
  const { data: userRow, error: blockCheckError } = await db()
    .from("users")
    .select("is_blocked")
    .eq("id", req.user!.id)
    .maybeSingle();
  if (blockCheckError) throw blockCheckError;
  if (userRow?.is_blocked) {
    return res.status(403).json({ message: "Your account has been blocked for attempting proxy attendance. Please contact the administration." });
  }
  const parsed = punchSchema.safeParse(req.body);
  if (!parsed.success) {
    console.warn("[attendance:punch-out] invalid location payload", parsed.error.flatten());
    return res.status(400).json({ message: "Invalid location data" });
  }

  const { latitude, longitude, accuracy } = parsed.data;
  const validation = await validateAttendanceRequest(req, latitude, longitude);
  if (!validation.ok) {
    console.warn("[attendance:punch-out] validation rejected", { userId: req.user?.id, message: validation.message, latitude, longitude });
    const profile = await getStudentProfile(req.user!.id);
    await logFailedAttendance({ userId: req.user!.id, studentId: profile?.id, studentName: profile?.name, publicIp: validation.publicIpv4, latitude, longitude, failureReason: validation.failureReason ?? "Database Error" });
    await audit(req.user!.id, "attendance_rejected", { reason: validation.message, latitude, longitude, publicIpv4: validation.publicIpv4 }, req.ip);
    return res.status(403).json({ message: validation.message });
  }

  const deviceSessionResult = await validateDeviceSession(req.user!.id, validation.deviceId, validation.security.deviceRestrictions);
  if (!deviceSessionResult.ok) {
    let message = "Attendance cannot be marked from multiple devices at the same time.";
    let auditReason = deviceSessionResult.reason ?? "multiple_device_session";

    if (deviceSessionResult.reason === "device_in_use_by_other") {
      // Set user block in DB
      await db()
        .from("users")
        .update({ is_blocked: true })
        .eq("id", req.user!.id);

      message = "Your account has been blocked for attempting proxy attendance. Please contact the administration.";
      auditReason = "proxy_attempt_blocked";
    }

    console.warn("[attendance:punch-out] device session invalid", { userId: req.user?.id, deviceId: validation.deviceId, reason: deviceSessionResult.reason });
    const profile = await getStudentProfile(req.user!.id);
    
    // Get student details (mobile) to include in the audit metadata
    const { data: studentInfo } = await db()
      .from("students")
      .select("mobile")
      .eq("user_id", req.user!.id)
      .maybeSingle();

    await logFailedAttendance({ userId: req.user!.id, studentId: profile?.id, studentName: profile?.name, publicIp: validation.publicIpv4, latitude, longitude, failureReason: "Unverified Device" });
    await audit(req.user!.id, auditReason, { 
      reason: deviceSessionResult.reason === "device_in_use_by_other" ? "Device already bound to another student" : "multiple_device_session", 
      latitude, 
      longitude,
      rollNumber: profile?.rollNumber,
      mobile: studentInfo?.mobile,
      deviceId: validation.deviceId
    }, req.ip);

    return res.status(403).json({ message });
  }

  const student = await getStudentProfile(req.user!.id);
  if (!student) {
    await logFailedAttendance({ userId: req.user!.id, publicIp: validation.publicIpv4, latitude, longitude, failureReason: "Missing Student Profile" });
    return res.status(404).json({ message: "Student profile not found" });
  }
  // Find active punch-in first (any session)
  const { data: activeRecords, error: activeError } = await db()
    .from("attendance")
    .select("id, punch_in, attendance_session")
    .eq("student_id", student.id)
    .eq("attendance_date", todayIso())
    .not("punch_in", "is", null)
    .is("punch_out", null);
  if (activeError) throw activeError;

  let active = null;
  if (activeRecords && activeRecords.length > 0) {
    if (activeRecords.length === 1) {
      active = activeRecords[0];
    } else {
      // Choose the session closer to current time
      const now = currentIstTime();
      const morningEnd = normalizeTime(validation.settings.morning_punch_out_end as string);
      if (now <= morningEnd) {
        active = activeRecords.find((r) => r.attendance_session === "morning") || activeRecords[0];
      } else {
        active = activeRecords.find((r) => r.attendance_session === "afternoon") || activeRecords[0];
      }
    }
  }

  if (!active) {
    console.warn("[attendance:punch-out] active punch-in missing", { studentId: student.id, date: todayIso() });
    return res.status(409).json({ message: "Punch-out requires an active punch-in today." });
  }

  // Check if current time is within allowed punch-out window for this session
  const sessionType = active.attendance_session; // "morning" | "afternoon"
  const start = sessionType === "morning"
    ? normalizeTime(validation.settings.morning_punch_out_start as string)
    : normalizeTime(validation.settings.afternoon_punch_out_start as string);
  const end = sessionType === "morning"
    ? normalizeTime(validation.settings.morning_punch_out_end as string)
    : normalizeTime(validation.settings.afternoon_punch_out_end as string);

  const now = currentIstTime();
  const inWindow = now >= start && now <= end;
  const status = inWindow ? "present" : "absent";
  const sessionLabel = sessionType === "morning" ? "Morning" : "Afternoon";

  const punchOut = new Date();
  const totalHours = Math.round(((punchOut.getTime() - new Date(active.punch_in).getTime()) / 3600000) * 100) / 100;
  const payload = {
    punch_out: istTimestamp(punchOut),
    total_hours: totalHours,
    public_ip: validation.publicIpv4,
    public_ipv4: validation.publicIpv4,
    latitude,
    longitude,
    distance_from_college: validation.distanceFromCollege,
    verification_method: validation.verificationMethod,
    network_verification_status: validation.network.status,
    device_identifier: validation.deviceId,
    ip_address: validation.publicIpv4,
    status,
    fraud_flags: { flags: validation.network.fraudFlags, accuracy }
  };
  console.log("Attendance Payload:", {
    ...payload,
    studentId: student.id,
    rollNumber: student.rollNumber,
    date: todayIso(),
    publicIp: validation.publicIpv4,
    distance: validation.distanceFromCollege,
    attendanceStatus: status
  });
  let response = await db()
    .from("attendance")
    .update(payload)
    .eq("id", active.id)
    .select("id")
    .single();
  console.log("Supabase Response:", response);
  if (response.error?.message?.includes("public_ip") || response.error?.message?.includes("verification_method")) {
    console.warn("[attendance:punch-out] attendance migration missing. Apply database/20260603_attendance_public_ip_migration.sql. Retrying with legacy columns.");
    const { public_ip: _publicIp, verification_method: _verificationMethod, ...legacyPayload } = payload;
    response = await db()
      .from("attendance")
      .update(legacyPayload)
      .eq("id", active.id)
      .select("id")
      .single();
    console.log("Supabase Response:", response);
  }
  const { error } = response;

  if (error) {
    console.error("[attendance:punch-out] database update failed", error);
    return res.status(500).json({ message: `Attendance database update failed: ${error.message}. Run database/schema.sql in Supabase.` });
  }
  await audit(req.user!.id, "punch_out", { latitude, longitude, deviceId: validation.deviceId, network: validation.network }, req.ip);
  console.info("[attendance:punch-out] success", { studentId: student.id, attendanceId: active.id, session: sessionType, totalHours, verificationMethod: validation.verificationMethod });
  res.json({ message: `${sessionLabel} Punch Out Success` });
}));

attendanceRouter.get("/history", requireRole("student"), asyncHandler<AuthedRequest>(async (req, res) => {
  const range = String(req.query.range ?? "monthly");
  const days = range === "daily" ? 1 : range === "weekly" ? 7 : 30;
  const student = await getStudentProfile(req.user!.id);
  if (!student) return res.status(404).json({ message: "Student profile not found" });
  const { data: records, error } = await db()
    .from("attendance")
    .select("attendance_session, attendance_date, punch_in, punch_out, total_hours, status, network_verification_status")
    .eq("student_id", student?.id)
    .gte("attendance_date", daysAgoIso(days))
    .order("attendance_date", { ascending: false });

  if (error) throw error;

  const { data: settings } = await db().from("settings").select("*").eq("id", 1).single();
  const resolved = (records ?? []).map((record: any) => {
    let resolvedStatus = record.status;
    if (!record.punch_out && settings) {
      const today = todayIso();
      if (record.attendance_date < today) {
        resolvedStatus = "absent";
      } else if (record.attendance_date === today) {
        const now = currentIstTime();
        const punchOutEnd = record.attendance_session === "morning"
          ? normalizeTime(settings.morning_punch_out_end as string)
          : normalizeTime(settings.afternoon_punch_out_end as string);
        if (now > punchOutEnd) {
          resolvedStatus = "absent";
        }
      }
    }
    return { ...record, status: resolvedStatus };
  });

  res.json(resolved);
}));
