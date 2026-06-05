import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { daysAgoIso, db, todayIso } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import type { AuthedRequest } from "../types.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("admin"));

const studentSchema = z.object({
  name: z.string().trim().min(2),
  rollNumber: z.string().trim().min(2),
  registrationNumber: z.string().trim().min(2),
  email: z.string().trim().email(),
  mobile: z.string().trim().min(5),
  course: z.string().trim().min(2),
  semester: z.string().trim().min(1),
  profilePhotoUrl: z.string().trim().url().optional().or(z.literal("")),
  password: z.string().min(8).optional()
});

const attendanceSchema = z.object({
  studentId: z.string().uuid(),
  attendanceSession: z.enum(["morning", "afternoon"]).default("morning"),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  punchIn: z.string().datetime().nullable().optional(),
  punchOut: z.string().datetime().nullable().optional(),
  status: z.enum(["present", "absent", "late"]),
  deviceIdentifier: z.string().optional(),
  ipAddress: z.string().optional(),
  networkVerificationStatus: z.enum(["verified", "rejected"]).default("verified"),
  verificationMethod: z.enum(["NETWORK_IP", "GPS_LOCATION", "NETWORK_AND_GPS"]).default("NETWORK_AND_GPS")
});

function className(course: string, semester: string) {
  return `${course} - Semester ${semester}`;
}

function rowStudent(record: any) {
  const student = Array.isArray(record.students) ? record.students[0] : record.students;
  const user = Array.isArray(student?.users) ? student.users[0] : student?.users;
  const cls = Array.isArray(student?.classes) ? student.classes[0] : student?.classes;
  return { student, user, cls };
}

function calculateHours(punchIn?: string | null, punchOut?: string | null) {
  if (!punchIn || !punchOut) return null;
  return Math.round(((new Date(punchOut).getTime() - new Date(punchIn).getTime()) / 3600000) * 100) / 100;
}

async function upsertClass(course: string, semester: string) {
  const { data, error } = await db()
    .from("classes")
    .upsert({ class_name: className(course, semester) }, { onConflict: "class_name" })
    .select("id, class_name")
    .single();
  if (error) throw error;
  return data;
}

async function attendanceRows(from = daysAgoIso(30), to = todayIso()) {
  const { data, error } = await db()
    .from("attendance")
    .select(`
      id, student_id, student_name, roll_number, public_ip, public_ipv4, attendance_date,
      attendance_session, punch_in, punch_out, total_hours, status, latitude, longitude, distance_from_college,
      verification_method, network_verification_status, device_identifier, ip_address, created_at,
      students(id, roll_number, registration_number, course, semester, mobile, email, profile_photo_url, users(name), classes(id, class_name))
    `)
    .gte("attendance_date", from)
    .lte("attendance_date", to)
    .order("attendance_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as any[];
}

function serializeAttendance(record: any) {
  const { student, user, cls } = rowStudent(record);
  return {
    id: record.id,
    studentId: student?.id,
    name: record.student_name ?? user?.name ?? "Unknown",
    roll_number: record.roll_number ?? student?.roll_number,
    registration_number: student?.registration_number,
    class_name: cls?.class_name,
    course: student?.course,
    semester: student?.semester,
    attendance_date: record.attendance_date,
    attendance_session: record.attendance_session,
    punch_in: record.punch_in,
    punch_out: record.punch_out,
    total_hours: record.total_hours,
    status: record.status,
    public_ip: record.public_ip ?? record.public_ipv4 ?? record.ip_address,
    public_ipv4: record.public_ipv4 ?? record.public_ip ?? record.ip_address,
    latitude: record.latitude,
    longitude: record.longitude,
    distance_from_college: record.distance_from_college,
    verification_method: record.verification_method,
    network_verification_status: record.network_verification_status,
    device_identifier: record.device_identifier,
    ip_address: record.ip_address,
    created_at: record.created_at
  };
}

adminRouter.get("/dashboard", async (_req, res) => {
  const today = todayIso();
  const [students, totalAttendance, todayRecords, activeDevices] = await Promise.all([
    db().from("students").select("id", { count: "exact", head: true }),
    db().from("attendance").select("id", { count: "exact", head: true }),
    db().from("attendance").select("id, status").eq("attendance_date", today),
    db().from("attendance").select("device_identifier", { count: "exact", head: false }).eq("attendance_date", today).not("device_identifier", "is", null)
  ]);

  const totalStudents = students.count ?? 0;
  const presentToday = todayRecords.data?.filter((item) => item.status === "present" || item.status === "late").length ?? 0;
  const absentToday = Math.max(totalStudents - presentToday, 0);
  const attendancePercentage = totalStudents ? Math.round((presentToday / totalStudents) * 100) : 0;
  const devices = new Set((activeDevices.data ?? []).map((item) => item.device_identifier).filter(Boolean));
  const recent = (await attendanceRows(daysAgoIso(7), today)).map(serializeAttendance);

  const dailyMap = new Map<string, { date: string; present: number; absent: number; late: number }>();
  for (let index = 13; index >= 0; index -= 1) {
    const date = daysAgoIso(index);
    dailyMap.set(date, { date, present: 0, absent: 0, late: 0 });
  }
  for (const record of recent) {
    const bucket = dailyMap.get(record.attendance_date);
    if (!bucket) continue;
    if (record.status === "late") bucket.late += 1;
    if (record.status === "present") bucket.present += 1;
  }
  for (const bucket of dailyMap.values()) {
    bucket.absent = Math.max(totalStudents - bucket.present - bucket.late, 0);
  }

  const classWise = new Map<string, { className: string; present: number; total: number }>();
  for (const record of recent) {
    const key = record.class_name ?? "Unknown";
    const bucket = classWise.get(key) ?? { className: key, present: 0, total: 0 };
    bucket.total += 1;
    if (record.status === "present" || record.status === "late") bucket.present += 1;
    classWise.set(key, bucket);
  }

  res.json({
    cards: {
      totalStudents,
      presentToday,
      absentToday,
      totalAttendanceRecords: totalAttendance.count ?? 0,
      attendancePercentage,
      activeDevicesToday: devices.size
    },
    charts: {
      daily: Array.from(dailyMap.values()),
      monthly: monthlyStats(recent),
      trend: studentTrend(recent),
      classWise: Array.from(classWise.values()).map((item) => ({
        ...item,
        percentage: item.total ? Math.round((item.present / item.total) * 100) : 0
      }))
    },
    feed: recent.slice(0, 8)
  });
});

adminRouter.get("/classes", async (_req, res) => {
  const { data, error } = await db().from("classes").select("id, class_name").order("class_name");
  if (error) throw error;
  res.json(data);
});

adminRouter.get("/students", async (req, res) => {
  const search = String(req.query.search ?? "").trim().toLowerCase();
  const classNameFilter = String(req.query.className ?? "").trim();
  const semester = String(req.query.semester ?? "").trim();
  const { data, error } = await db()
    .from("students")
    .select("id, user_id, roll_number, registration_number, course, semester, profile_photo_url, mobile, email, users(name, is_blocked), classes(id, class_name)")
    .order("roll_number");
  if (error) throw error;

  res.json((data as any[])
    .map((student) => {
      const user = Array.isArray(student.users) ? student.users[0] : student.users;
      const cls = Array.isArray(student.classes) ? student.classes[0] : student.classes;
      return {
        id: student.id,
        userId: student.user_id,
        name: user?.name,
        isBlocked: user?.is_blocked,
        rollNumber: student.roll_number,
        registrationNumber: student.registration_number,
        classId: cls?.id,
        className: cls?.class_name,
        course: student.course,
        semester: student.semester,
        profilePhotoUrl: student.profile_photo_url,
        mobile: student.mobile,
        email: student.email
      };
    })
    .filter((student) => {
      const haystack = `${student.name} ${student.rollNumber} ${student.registrationNumber}`.toLowerCase();
      return (!search || haystack.includes(search))
        && (!classNameFilter || student.className === classNameFilter)
        && (!semester || student.semester === semester);
    }));
});

adminRouter.post("/students", async (req: AuthedRequest, res) => {
  const parsed = studentSchema.required({ password: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid student payload" });
  const input = parsed.data;
  const cls = await upsertClass(input.course, input.semester);
  const passwordHash = await bcrypt.hash(input.password, 12);

  const { data: user, error: userError } = await db()
    .from("users")
    .insert({ role: "student", name: input.name, email: input.email.toLowerCase(), password_hash: passwordHash })
    .select("id")
    .single();
  if (userError) throw userError;

  const { data: student, error: studentError } = await db()
    .from("students")
    .insert({
      user_id: user.id,
      roll_number: input.rollNumber.toLowerCase(),
      registration_number: input.registrationNumber,
      class_id: cls.id,
      course: input.course,
      semester: input.semester,
      profile_photo_url: input.profilePhotoUrl || null,
      mobile: input.mobile,
      email: input.email.toLowerCase()
    })
    .select("id")
    .single();
  if (studentError) throw studentError;

  await audit(req.user!.id, "student_added", { studentId: student.id, rollNumber: input.rollNumber }, req.ip);
  res.status(201).json(student);
});

adminRouter.put("/students/:id", async (req: AuthedRequest, res) => {
  const parsed = studentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid student payload" });
  const input = parsed.data;
  const cls = await upsertClass(input.course, input.semester);

  const { data: existing, error: existingError } = await db().from("students").select("user_id").eq("id", req.params.id).single();
  if (existingError) throw existingError;

  const userUpdate: Record<string, string> = { name: input.name, email: input.email.toLowerCase() };
  if (input.password) userUpdate.password_hash = await bcrypt.hash(input.password, 12);
  const { error: userError } = await db().from("users").update(userUpdate).eq("id", existing.user_id);
  if (userError) throw userError;

  const { data, error } = await db()
    .from("students")
    .update({
      roll_number: input.rollNumber.toLowerCase(),
      registration_number: input.registrationNumber,
      class_id: cls.id,
      course: input.course,
      semester: input.semester,
      profile_photo_url: input.profilePhotoUrl || null,
      mobile: input.mobile,
      email: input.email.toLowerCase()
    })
    .eq("id", req.params.id)
    .select("id")
    .single();
  if (error) throw error;

  await audit(req.user!.id, "student_edited", { studentId: req.params.id }, req.ip);
  res.json(data);
});

adminRouter.delete("/students/:id", async (req: AuthedRequest, res) => {
  const { data: existing, error: existingError } = await db().from("students").select("user_id, roll_number").eq("id", req.params.id).single();
  if (existingError) throw existingError;
  const { error } = await db().from("users").delete().eq("id", existing.user_id);
  if (error) throw error;
  await audit(req.user!.id, "student_deleted", { studentId: req.params.id, rollNumber: existing.roll_number }, req.ip);
  res.status(204).send();
});

adminRouter.get("/attendance", async (req, res) => {
  const from = String(req.query.from ?? daysAgoIso(String(req.query.range) === "weekly" ? 7 : String(req.query.range) === "daily" ? 1 : 30));
  const to = String(req.query.to ?? todayIso());
  const studentId = req.query.studentId ? String(req.query.studentId) : null;
  const rows = (await attendanceRows(from, to)).filter((record) => !studentId || record.student_id === studentId);
  res.json(rows.map(serializeAttendance));
});

adminRouter.post("/attendance", async (req: AuthedRequest, res) => {
  const parsed = attendanceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid attendance payload" });
  const input = parsed.data;
  const { data: student, error: studentError } = await db()
    .from("students")
    .select("id, roll_number, users(name)")
    .eq("id", input.studentId)
    .single();
  if (studentError) throw studentError;
  const user = Array.isArray(student.users) ? student.users[0] : student.users;
  const { data, error } = await db()
    .from("attendance")
    .upsert({
      student_id: input.studentId,
      student_name: user?.name ?? "Unknown",
      roll_number: student.roll_number,
      attendance_session: input.attendanceSession,
      attendance_date: input.attendanceDate,
      punch_in: input.punchIn ?? null,
      punch_out: input.punchOut ?? null,
      total_hours: calculateHours(input.punchIn, input.punchOut),
      public_ip: input.ipAddress ?? req.ip,
      public_ipv4: input.ipAddress ?? req.ip,
      latitude: 30.6430,
      longitude: 76.3976,
      distance_from_college: 0,
      verification_method: input.verificationMethod,
      network_verification_status: input.networkVerificationStatus,
      device_identifier: input.deviceIdentifier ?? "manual-admin",
      ip_address: input.ipAddress ?? req.ip,
      status: input.status,
      fraud_flags: { source: "manual_admin" }
    }, { onConflict: "student_id,attendance_date,attendance_session" })
    .select("id")
    .single();
  if (error) throw error;
  await audit(req.user!.id, "attendance_modified", { attendanceId: data.id, studentId: input.studentId }, req.ip);
  res.status(201).json(data);
});

adminRouter.put("/attendance/:id", async (req: AuthedRequest, res) => {
  const parsed = attendanceSchema.omit({ studentId: true }).partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid attendance payload" });
  const input = parsed.data;
  const { data: existing, error: existingError } = await db().from("attendance").select("punch_in, punch_out").eq("id", req.params.id).single();
  if (existingError) throw existingError;
  const punchIn = input.punchIn === undefined ? existing.punch_in : input.punchIn;
  const punchOut = input.punchOut === undefined ? existing.punch_out : input.punchOut;

  const { data, error } = await db()
    .from("attendance")
    .update({
      ...(input.attendanceDate ? { attendance_date: input.attendanceDate } : {}),
      ...(input.attendanceSession ? { attendance_session: input.attendanceSession } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.networkVerificationStatus ? { network_verification_status: input.networkVerificationStatus } : {}),
      ...(input.verificationMethod ? { verification_method: input.verificationMethod } : {}),
      ...(input.deviceIdentifier !== undefined ? { device_identifier: input.deviceIdentifier } : {}),
      ...(input.ipAddress !== undefined ? { ip_address: input.ipAddress } : {}),
      punch_in: punchIn,
      punch_out: punchOut,
      total_hours: calculateHours(punchIn, punchOut)
    })
    .eq("id", req.params.id)
    .select("id")
    .single();
  if (error) throw error;
  await audit(req.user!.id, "attendance_modified", { attendanceId: req.params.id }, req.ip);
  res.json(data);
});

adminRouter.delete("/attendance/:id", async (req: AuthedRequest, res) => {
  const { error } = await db().from("attendance").delete().eq("id", req.params.id);
  if (error) throw error;
  await audit(req.user!.id, "attendance_deleted", { attendanceId: req.params.id }, req.ip);
  res.status(204).send();
});

adminRouter.get("/attendance/export", async (req, res) => {
  const rows = (await attendanceRows(String(req.query.from ?? daysAgoIso(30)), String(req.query.to ?? todayIso()))).map(serializeAttendance);
  const format = String(req.query.format ?? "csv");
  const header = ["Name", "Roll Number", "Session", "Date", "Punch In", "Punch Out", "Status", "Verification Method", "Public IP", "Latitude", "Longitude", "Distance From College", "Device", "Network"];
  const csv = [header, ...rows.map((row) => [
    row.name, row.roll_number, row.attendance_session, row.attendance_date, row.punch_in ?? "", row.punch_out ?? "",
    row.status, row.verification_method ?? "", row.public_ip ?? row.public_ipv4 ?? "", row.latitude ?? "", row.longitude ?? "", row.distance_from_college ?? "",
    row.device_identifier ?? "", row.network_verification_status
  ])].map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  res.header("Content-Disposition", `attachment; filename=attendance.${format === "excel" ? "xlsx.csv" : format}`);
  res.type(format === "pdf" ? "text/plain" : "text/csv").send(csv);
});

adminRouter.get("/analytics", async (_req, res) => {
  const rows = (await attendanceRows(daysAgoIso(180), todayIso())).map(serializeAttendance);
  const byStudent = studentTrend(rows);
  res.json({
    lowestAttendance: [...byStudent].sort((a, b) => a.percentage - b.percentage).slice(0, 5),
    highestAttendance: [...byStudent].sort((a, b) => b.percentage - a.percentage).slice(0, 5),
    defaulters: byStudent.filter((item) => item.percentage < 75),
    byMonth: monthlyStats(rows),
    bySemester: semesterStats(rows),
    heatmap: heatmap(rows)
  });
});

adminRouter.get("/activity-logs", async (_req, res) => {
  const [activity, failed] = await Promise.all([
    db()
      .from("audit_logs")
      .select("id, action, metadata, ip_address, created_at, users(name, email)")
      .order("created_at", { ascending: false })
      .limit(100),
    db()
      .from("failed_attendance_logs")
      .select("id, student_name, public_ip, latitude, longitude, failure_reason, created_at")
      .order("created_at", { ascending: false })
      .limit(50)
  ]);
  if (activity.error) throw activity.error;
  if (failed.error) throw failed.error;

  res.json([...(activity.data as any[]).map((log) => ({
    id: log.id,
    action: log.action,
    metadata: log.metadata,
    ipAddress: log.ip_address,
    createdAt: log.created_at,
    user: Array.isArray(log.users) ? log.users[0] : log.users
  })), ...(failed.data as any[]).map((log) => ({
    id: log.id,
    action: "failed_attendance",
    metadata: {
      studentName: log.student_name,
      publicIp: log.public_ip,
      latitude: log.latitude,
      longitude: log.longitude,
      reason: log.failure_reason
    },
    ipAddress: log.public_ip,
    createdAt: log.created_at,
    user: { name: log.student_name, email: null }
  }))].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
});

adminRouter.get("/settings", async (_req, res) => {
  const { data, error } = await db().from("settings").select("*").eq("id", 1).single();
  if (error) throw error;
  res.json(data);
});

adminRouter.put("/settings", async (req: AuthedRequest, res) => {
  const parsed = z.object({
    approvedPublicIp: z.string().ip({ version: "v4" }),
    approvedPublicIps: z.array(z.string().ip({ version: "v4" })).min(1),
    geofenceLat: z.number(),
    geofenceLong: z.number(),
    radiusMeters: z.number().int().min(10).max(1000),
    exactLocationEnabled: z.boolean(),
    exactGeofenceLat: z.number(),
    exactGeofenceLong: z.number(),
    exactRadiusMeters: z.number().int().min(1).max(1000),
    allowedIpRanges: z.array(z.string().min(2)),
    vpnEndpoints: z.array(z.string().min(2)),
    gatewayIdentifiers: z.array(z.string().min(2)),
    securitySettings: z.object({
      vpnDetection: z.boolean(),
      proxyDetection: z.boolean(),
      deviceRestrictions: z.boolean(),
      duplicateControls: z.boolean()
    }),
    punchInStart: z.string(),
    punchInEnd: z.string(),
    punchOutStart: z.string(),
    punchOutEnd: z.string(),
    morningPunchInStart: z.string(),
    morningPunchInEnd: z.string(),
    morningPunchOutStart: z.string(),
    morningPunchOutEnd: z.string(),
    afternoonPunchInStart: z.string(),
    afternoonPunchInEnd: z.string(),
    afternoonPunchOutStart: z.string(),
    afternoonPunchOutEnd: z.string()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid settings payload" });

  const s = parsed.data;
  const { data, error } = await db()
    .from("settings")
    .update({
      approved_public_ip: s.approvedPublicIp,
      approved_public_ips: s.approvedPublicIps,
      geofence_lat: s.geofenceLat,
      geofence_long: s.geofenceLong,
      radius_meters: s.radiusMeters,
      exact_location_enabled: s.exactLocationEnabled,
      exact_geofence_lat: s.exactGeofenceLat,
      exact_geofence_long: s.exactGeofenceLong,
      exact_radius_meters: s.exactRadiusMeters,
      allowed_ip_ranges: s.allowedIpRanges,
      vpn_endpoints: s.vpnEndpoints,
      gateway_identifiers: s.gatewayIdentifiers,
      security_settings: s.securitySettings,
      punch_in_start: s.punchInStart,
      punch_in_end: s.punchInEnd,
      punch_out_start: s.punchOutStart,
      punch_out_end: s.punchOutEnd,
      morning_punch_in_start: s.morningPunchInStart,
      morning_punch_in_end: s.morningPunchInEnd,
      morning_punch_out_start: s.morningPunchOutStart,
      morning_punch_out_end: s.morningPunchOutEnd,
      afternoon_punch_in_start: s.afternoonPunchInStart,
      afternoon_punch_in_end: s.afternoonPunchInEnd,
      afternoon_punch_out_start: s.afternoonPunchOutStart,
      afternoon_punch_out_end: s.afternoonPunchOutEnd,
      updated_at: new Date().toISOString()
    })
    .eq("id", 1)
    .select("*")
    .single();
  if (error) throw error;
  await audit(req.user!.id, "settings_updated", s, req.ip);
  res.json(data);
});

adminRouter.post("/students/:id/reset-device", async (req: AuthedRequest, res) => {
  const studentId = req.params.id;
  const { data: student, error: studentError } = await db()
    .from("students")
    .select("user_id, roll_number")
    .eq("id", studentId)
    .single();

  if (studentError || !student) {
    return res.status(404).json({ message: "Student not found" });
  }

  const { error: resetError } = await db()
    .from("device_sessions")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", student.user_id)
    .is("revoked_at", null);

  if (resetError) throw resetError;

  // Unblock the student in users table
  const { error: unblockError } = await db()
    .from("users")
    .update({ is_blocked: false })
    .eq("id", student.user_id);

  if (unblockError) throw unblockError;

  await audit(req.user!.id, "student_device_reset", { studentId, rollNumber: student.roll_number, message: "Reset device and unblocked student account" }, req.ip);
  res.json({ message: "Device session reset and account unblocked successfully." });
});

function monthlyStats(rows: any[]) {
  const grouped = new Map<string, { month: string; present: number; absent: number; late: number; total: number }>();
  for (const row of rows) {
    const month = String(row.attendance_date).slice(0, 7);
    const bucket = grouped.get(month) ?? { month, present: 0, absent: 0, late: 0, total: 0 };
    bucket.total += 1;
    if (row.status === "present") bucket.present += 1;
    if (row.status === "late") bucket.late += 1;
    if (row.status === "absent") bucket.absent += 1;
    grouped.set(month, bucket);
  }
  return Array.from(grouped.values()).sort((a, b) => a.month.localeCompare(b.month));
}

function studentTrend(rows: any[]) {
  const grouped = new Map<string, { studentId: string; name: string; rollNumber: string; present: number; total: number; percentage: number }>();
  for (const row of rows) {
    const key = row.studentId ?? row.student_id ?? row.roll_number;
    const bucket = grouped.get(key) ?? { studentId: key, name: row.name, rollNumber: row.roll_number, present: 0, total: 0, percentage: 0 };
    bucket.total += 1;
    if (row.status === "present" || row.status === "late") bucket.present += 1;
    bucket.percentage = bucket.total ? Math.round((bucket.present / bucket.total) * 100) : 0;
    grouped.set(key, bucket);
  }
  return Array.from(grouped.values()).sort((a, b) => b.total - a.total);
}

function semesterStats(rows: any[]) {
  const grouped = new Map<string, { semester: string; present: number; total: number; percentage: number }>();
  for (const row of rows) {
    const key = row.semester ?? "Unknown";
    const bucket = grouped.get(key) ?? { semester: key, present: 0, total: 0, percentage: 0 };
    bucket.total += 1;
    if (row.status === "present" || row.status === "late") bucket.present += 1;
    bucket.percentage = Math.round((bucket.present / bucket.total) * 100);
    grouped.set(key, bucket);
  }
  return Array.from(grouped.values());
}

function heatmap(rows: any[]) {
  const grouped = new Map<string, { date: string; count: number }>();
  for (const row of rows) {
    const bucket = grouped.get(row.attendance_date) ?? { date: row.attendance_date, count: 0 };
    if (row.status === "present" || row.status === "late") bucket.count += 1;
    grouped.set(row.attendance_date, bucket);
  }
  return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date));
}
