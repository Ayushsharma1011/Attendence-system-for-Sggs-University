import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { query } from "../db.js";
import type { AuthedRequest } from "../types.js";

export const studentRouter = Router();

studentRouter.use(requireAuth, requireRole("student"));

studentRouter.get("/dashboard", async (req: AuthedRequest, res) => {
  const student = await query<{
    id: string;
    name: string;
    roll_number: string;
    class_name: string;
  }>(
    `select s.id, u.name, s.roll_number, c.class_name
     from students s
     join users u on u.id = s.user_id
     join classes c on c.id = s.class_id
     where u.id = $1`,
    [req.user?.id]
  );

  const row = student.rows[0];
  if (!row) return res.status(404).json({ message: "Student profile not found" });

  const stats = await query<{ total: string; present: string }>(
    `select count(*)::int as total,
      count(*) filter (where status in ('present', 'late'))::int as present
     from attendance where student_id = $1`,
    [row.id]
  );
  const today = await query<{ status: string; punch_in: string; punch_out: string }>(
    "select status, punch_in, punch_out from attendance where student_id = $1 and attendance_date = current_date",
    [row.id]
  );

  const total = Number(stats.rows[0]?.total ?? 0);
  const present = Number(stats.rows[0]?.present ?? 0);
  res.json({
    student: row,
    attendancePercentage: total ? Math.round((present / total) * 100) : 0,
    todayStatus: today.rows[0] ?? { status: "absent", punch_in: null, punch_out: null }
  });
});
