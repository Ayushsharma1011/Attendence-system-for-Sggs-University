import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { db, todayIso } from "../db.js";
import type { AuthedRequest } from "../types.js";

export const studentRouter = Router();

studentRouter.use(requireAuth, requireRole("student"));

studentRouter.get("/dashboard", async (req: AuthedRequest, res) => {
  const { data: student } = await db()
    .from("students")
    .select("id, roll_number, users(name), classes(class_name)")
    .eq("user_id", req.user?.id)
    .maybeSingle();

  if (!student) return res.status(404).json({ message: "Student profile not found" });

  const user = Array.isArray(student.users) ? student.users[0] : student.users;
  const cls = Array.isArray(student.classes) ? student.classes[0] : student.classes;
  const row = {
    id: student.id,
    name: user?.name,
    roll_number: student.roll_number,
    class_name: cls?.class_name
  };

  const { data: attendanceRows } = await db()
    .from("attendance")
    .select("status")
    .eq("student_id", row.id);
  const { data: today } = await db()
    .from("attendance")
    .select("status, punch_in, punch_out")
    .eq("student_id", row.id)
    .eq("attendance_date", todayIso())
    .maybeSingle();

  const total = attendanceRows?.length ?? 0;
  const present = attendanceRows?.filter((entry) => entry.status === "present" || entry.status === "late").length ?? 0;
  res.json({
    student: row,
    attendancePercentage: total ? Math.round((present / total) * 100) : 0,
    todayStatus: today ?? { status: "absent", punch_in: null, punch_out: null }
  });
});
