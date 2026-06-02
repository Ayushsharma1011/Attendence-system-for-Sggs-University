import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { daysAgoIso, db, todayIso } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import type { AuthedRequest } from "../types.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("admin"));

adminRouter.get("/summary", async (_req, res) => {
  const [students, classes, present] = await Promise.all([
    db().from("students").select("id", { count: "exact", head: true }),
    db().from("classes").select("id", { count: "exact", head: true }),
    db()
      .from("attendance")
      .select("id", { count: "exact", head: true })
      .eq("attendance_date", todayIso())
      .in("status", ["present", "late"])
  ]);
  res.json({
    students: students.count ?? 0,
    classes: classes.count ?? 0,
    presentToday: present.count ?? 0
  });
});

adminRouter.get("/classes", async (_req, res) => {
  const { data, error } = await db().from("classes").select("id, class_name").order("class_name");
  if (error) throw error;
  res.json(data);
});

adminRouter.post("/classes", async (req: AuthedRequest, res) => {
  const parsed = z.object({ className: z.string().min(2) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Class name is required" });
  const { data, error } = await db()
    .from("classes")
    .insert({ class_name: parsed.data.className })
    .select("id, class_name")
    .single();
  if (error) throw error;
  await audit(req.user!.id, "class_created", parsed.data, req.ip);
  res.status(201).json(data);
});

adminRouter.get("/students", async (_req, res) => {
  const { data, error } = await db()
    .from("students")
    .select("id, roll_number, registration_number, mobile, email, users(name), classes(class_name)")
    .order("roll_number");
  if (error) throw error;

  res.json(data.map((student) => {
    const user = Array.isArray(student.users) ? student.users[0] : student.users;
    const cls = Array.isArray(student.classes) ? student.classes[0] : student.classes;
    return {
      id: student.id,
      name: user?.name,
      roll_number: student.roll_number,
      registration_number: student.registration_number,
      class_name: cls?.class_name,
      mobile: student.mobile,
      email: student.email
    };
  }));
});

adminRouter.post("/students", async (req: AuthedRequest, res) => {
  const parsed = z.object({
    name: z.string().min(2),
    rollNumber: z.string().min(2),
    registrationNumber: z.string().min(2),
    classId: z.string().uuid(),
    mobile: z.string().min(8),
    email: z.string().email(),
    password: z.string().min(8)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid student payload" });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const { data: user, error: userError } = await db()
    .from("users")
    .insert({ role: "student", name: parsed.data.name, email: parsed.data.email, password_hash: passwordHash })
    .select("id")
    .single();
  if (userError) throw userError;

  const { data: student, error: studentError } = await db()
    .from("students")
    .insert({
      user_id: user.id,
      roll_number: parsed.data.rollNumber,
      registration_number: parsed.data.registrationNumber,
      class_id: parsed.data.classId,
      mobile: parsed.data.mobile,
      email: parsed.data.email
    })
    .select("id")
    .single();
  if (studentError) throw studentError;

  await audit(req.user!.id, "student_created", { studentId: student.id }, req.ip);
  res.status(201).json(student);
});

adminRouter.get("/attendance", async (req, res) => {
  let request = db()
    .from("attendance")
    .select(`
      attendance_date, punch_in, punch_out, total_hours, status,
      network_verification_status, device_identifier, ip_address,
      students(roll_number, users(name), classes(id, class_name))
    `)
    .order("attendance_date", { ascending: false });

  if (req.query.date) request = request.eq("attendance_date", String(req.query.date));
  const { data, error } = await request;
  if (error) throw error;

  const classId = req.query.classId ? String(req.query.classId) : null;
  res.json(data
    .filter((record) => {
      const student = Array.isArray(record.students) ? record.students[0] : record.students;
      const cls = Array.isArray(student?.classes) ? student?.classes[0] : student?.classes;
      return !classId || cls?.id === classId;
    })
    .map((record) => {
      const student = Array.isArray(record.students) ? record.students[0] : record.students;
      const user = Array.isArray(student?.users) ? student?.users[0] : student?.users;
      const cls = Array.isArray(student?.classes) ? student?.classes[0] : student?.classes;
      return {
        name: user?.name,
        roll_number: student?.roll_number,
        class_name: cls?.class_name,
        attendance_date: record.attendance_date,
        punch_in: record.punch_in,
        punch_out: record.punch_out,
        total_hours: record.total_hours,
        status: record.status,
        network_verification_status: record.network_verification_status,
        device_identifier: record.device_identifier,
        ip_address: record.ip_address
      };
    }));
});

adminRouter.get("/reports", async (req, res) => {
  const range = String(req.query.range ?? "monthly");
  const days = range === "daily" ? 1 : range === "weekly" ? 7 : range === "semester" ? 180 : 30;
  const { data, error } = await db()
    .from("attendance")
    .select("attendance_date, status, students(classes(class_name))")
    .gte("attendance_date", daysAgoIso(days))
    .order("attendance_date", { ascending: false });
  if (error) throw error;

  const grouped = new Map<string, { attendance_date: string; class_name: string; marked: number; late: number }>();
  for (const record of data) {
    const student = Array.isArray(record.students) ? record.students[0] : record.students;
    const cls = Array.isArray(student?.classes) ? student?.classes[0] : student?.classes;
    const className = cls?.class_name ?? "Unknown";
    const key = `${record.attendance_date}:${className}`;
    const current = grouped.get(key) ?? { attendance_date: record.attendance_date, class_name: className, marked: 0, late: 0 };
    current.marked += 1;
    if (record.status === "late") current.late += 1;
    grouped.set(key, current);
  }

  res.json(Array.from(grouped.values()));
});

adminRouter.get("/settings", async (_req, res) => {
  const { data, error } = await db().from("settings").select("*").eq("id", 1).single();
  if (error) throw error;
  res.json(data);
});

adminRouter.put("/settings", async (req: AuthedRequest, res) => {
  const parsed = z.object({
    geofenceLat: z.number(),
    geofenceLong: z.number(),
    radiusMeters: z.number().int().min(10).max(1000),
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
    punchOutEnd: z.string()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid settings payload" });

  const s = parsed.data;
  const { data, error } = await db()
    .from("settings")
    .update({
      geofence_lat: s.geofenceLat,
      geofence_long: s.geofenceLong,
      radius_meters: s.radiusMeters,
      allowed_ip_ranges: s.allowedIpRanges,
      vpn_endpoints: s.vpnEndpoints,
      gateway_identifiers: s.gatewayIdentifiers,
      security_settings: s.securitySettings,
      punch_in_start: s.punchInStart,
      punch_in_end: s.punchInEnd,
      punch_out_start: s.punchOutStart,
      punch_out_end: s.punchOutEnd,
      updated_at: new Date().toISOString()
    })
    .eq("id", 1)
    .select("*")
    .single();
  if (error) throw error;
  await audit(req.user!.id, "settings_updated", s, req.ip);
  res.json(data);
});
