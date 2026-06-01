import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "../db.js";
import { audit } from "../services/audit.js";
import { signToken } from "../middleware/auth.js";

export const authRouter = Router();

const loginSchema = z.object({
  identifier: z.string().min(2),
  password: z.string().min(6)
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid login payload" });

  const { identifier, password } = parsed.data;
  const result = await query<{
    id: string;
    role: "admin" | "student";
    name: string;
    email: string;
    password_hash: string;
  }>(
    `select u.id, u.role, u.name, u.email, u.password_hash
     from users u
     left join students s on s.user_id = u.id
     where lower(u.email) = lower($1) or lower(s.roll_number) = lower($1)
     limit 1`,
    [identifier]
  );

  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const profile = { id: user.id, role: user.role, name: user.name, email: user.email };
  await audit(user.id, "login", { role: user.role }, req.ip);
  res.json({ token: signToken(profile), user: profile });
});
