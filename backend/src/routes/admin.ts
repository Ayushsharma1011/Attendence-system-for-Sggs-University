import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import type { AuthedRequest } from "../types.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("admin"));

adminRouter.get("/summary", async (_req, res) => {
  const [students, classes, present] = await Promise.all([
    query<{ count: number }>("select count(*)::int as count from students"),
    query<{ count: number }>("select count(*)::int as count from classes"),
    query<{ count: number }>("select count(*)::int as count from attendance where attendance_date = current_date and status in ('present', 'late')")
  ]);
  res.json({
    students: students.rows[0].count,
    classes: classes.rows[0].count,
    presentToday: present.rows[0].count
  });
});

adminRouter.get("/classes", async (_req, res) => {
  const result = await query("select id, class_name from classes order by class_name");
  res.json(result.rows);
});

adminRouter.post("/classes", async (req: AuthedRequest, res) => {
  const parsed = z.object({ className: z.string().min(2) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Class name is required" });
  const result = await query("insert into classes (class_name) values ($1) returning id, class_name", [parsed.data.className]);
  await audit(req.user!.id, "class_created", parsed.data, req.ip);
  res.status(201).json(result.rows[0]);
});

adminRouter.get("/students", async (_req, res) => {
  const result = await query(
    `select s.id, u.name, s.roll_number, s.registration_number, c.class_name, s.mobile, s.email
     from students s
     join users u on u.id = s.user_id
     join classes c on c.id = s.class_id
     order by c.class_name, s.roll_number`
  );
  res.json(result.rows);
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
  const user = await query<{ id: string }>(
    "insert into users (role, name, email, password_hash) values ('student', $1, $2, $3) returning id",
    [parsed.data.name, parsed.data.email, passwordHash]
  );
  const student = await query(
    `insert into students (user_id, roll_number, registration_number, class_id, mobile, email)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [user.rows[0].id, parsed.data.rollNumber, parsed.data.registrationNumber, parsed.data.classId, parsed.data.mobile, parsed.data.email]
  );
  await audit(req.user!.id, "student_created", { studentId: student.rows[0].id }, req.ip);
  res.status(201).json(student.rows[0]);
});

adminRouter.get("/attendance", async (req, res) => {
  const result = await query(
    `select u.name, s.roll_number, c.class_name, a.attendance_date, a.punch_in, a.punch_out,
      a.total_hours, a.status, a.network_verification_status, a.device_identifier, a.ip_address
     from attendance a
     join students s on s.id = a.student_id
     join users u on u.id = s.user_id
     join classes c on c.id = s.class_id
     where ($1::date is null or a.attendance_date = $1::date)
       and ($2::uuid is null or c.id = $2::uuid)
     order by a.attendance_date desc, u.name`,
    [req.query.date || null, req.query.classId || null]
  );
  res.json(result.rows);
});

adminRouter.get("/reports", async (req, res) => {
  const range = String(req.query.range ?? "monthly");
  const interval = range === "daily" ? "1 day" : range === "weekly" ? "7 days" : range === "semester" ? "180 days" : "30 days";
  const result = await query(
    `select a.attendance_date, c.class_name, count(*)::int as marked,
      count(*) filter (where a.status = 'late')::int as late
     from attendance a
     join students s on s.id = a.student_id
     join classes c on c.id = s.class_id
     where a.attendance_date >= current_date - $1::interval
     group by a.attendance_date, c.class_name
     order by a.attendance_date desc`,
    [interval]
  );
  res.json(result.rows);
});

adminRouter.get("/settings", async (_req, res) => {
  const result = await query("select * from settings where id = 1");
  res.json(result.rows[0]);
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
  const result = await query(
    `update settings set geofence_lat = $1, geofence_long = $2, radius_meters = $3,
      allowed_ip_ranges = $4, vpn_endpoints = $5, gateway_identifiers = $6, security_settings = $7,
      punch_in_start = $8, punch_in_end = $9, punch_out_start = $10, punch_out_end = $11, updated_at = now()
     where id = 1 returning *`,
    [
      s.geofenceLat,
      s.geofenceLong,
      s.radiusMeters,
      JSON.stringify(s.allowedIpRanges),
      JSON.stringify(s.vpnEndpoints),
      JSON.stringify(s.gatewayIdentifiers),
      JSON.stringify(s.securitySettings),
      s.punchInStart,
      s.punchInEnd,
      s.punchOutStart,
      s.punchOutEnd
    ]
  );
  await audit(req.user!.id, "settings_updated", s, req.ip);
  res.json(result.rows[0]);
});
