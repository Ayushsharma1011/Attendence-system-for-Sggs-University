import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "../db.js";
import { audit } from "../services/audit.js";
import { signToken } from "../middleware/auth.js";
import { supabaseAdmin, supabaseAuth } from "../supabase.js";

export const authRouter = Router();

const loginSchema = z.object({
  identifier: z.string().min(2),
  password: z.string().min(6)
});

const courseSchema = z.enum([
  "Full Stack",
  "Digital Marketing",
  "Data Science",
  "AI ML",
  "Graphic Design"
]);

const signupSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().trim().email(),
  rollNumber: z.string().trim().min(2).max(30),
  password: z.string().min(6),
  course: courseSchema,
  classSection: z.string().trim().max(40).optional()
});

function className(course: z.infer<typeof courseSchema>, classSection?: string) {
  return classSection ? `${course} - ${classSection}` : course;
}

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid login payload" });

  const { identifier, password } = parsed.data;
  const normalized = identifier.toLowerCase();
  const { data: emailUser } = await db()
    .from("users")
    .select("id, role, name, email, password_hash")
    .ilike("email", normalized)
    .maybeSingle();

  const { data: rollStudent } = emailUser
    ? { data: null }
    : await db()
        .from("students")
        .select("users(id, role, name, email, password_hash)")
        .ilike("roll_number", normalized)
        .maybeSingle();

  const joinedUser = rollStudent?.users;
  const user = emailUser ?? (Array.isArray(joinedUser) ? joinedUser[0] : joinedUser);

  if (user && await bcrypt.compare(password, user.password_hash)) {
    const profile = { id: user.id, role: user.role as "admin" | "student", name: user.name, email: user.email };
    await audit(user.id, user.role === "admin" ? "admin_login" : "login", { role: user.role, provider: "app" }, req.ip);
    return res.json({ token: signToken(profile), user: profile });
  }

  if (!normalized.includes("@") || !supabaseAuth) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const { data: authData, error: authError } = await supabaseAuth.auth.signInWithPassword({
    email: normalized,
    password
  });

  if (authError || !authData.user?.email) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const authUser = authData.user;
  const authEmail = authUser.email;
  if (!authEmail) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  if (emailUser) {
    const profile = { id: emailUser.id, role: emailUser.role as "admin" | "student", name: emailUser.name, email: emailUser.email };
    await audit(emailUser.id, emailUser.role === "admin" ? "admin_login" : "login", { role: emailUser.role, provider: "supabase_auth" }, req.ip);
    return res.json({ token: signToken(profile), user: profile });
  }

  const metadata = authUser.user_metadata ?? {};
  const metadataRole = metadata.role === "admin" || metadata.role === "student" ? metadata.role : undefined;
  const role = metadataRole ?? "student";
  const name = String(metadata.name ?? metadata.full_name ?? authEmail.split("@")[0]);

  const { data: appUser, error: profileError } = await db()
    .from("users")
    .upsert({
      id: authUser.id,
      role,
      name,
      email: authEmail,
      password_hash: "supabase-auth"
    }, { onConflict: "email" })
    .select("id, role, name, email")
    .single();

  if (profileError) throw profileError;

  const profile = { id: appUser.id, role: appUser.role as "admin" | "student", name: appUser.name, email: appUser.email };
  await audit(appUser.id, "login", { role: appUser.role, provider: "supabase_auth" }, req.ip);
  res.json({ token: signToken(profile), user: profile });
});

authRouter.post("/student/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid signup payload" });

  const { name, password, course, classSection } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  const rollNumber = parsed.data.rollNumber.toLowerCase();
  const { data: existingUser } = await db().from("users").select("id").ilike("email", email).maybeSingle();
  if (existingUser) return res.status(409).json({ message: "An account with this email already exists." });

  const { data: existingRoll } = await db().from("students").select("id").ilike("roll_number", rollNumber).maybeSingle();
  if (existingRoll) return res.status(409).json({ message: "An account with this roll number already exists." });

  let authUserId: string | undefined;
  if (supabaseAdmin) {
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name, role: "student", course, classSection: classSection ?? null, rollNumber }
    });

    if (authError && !authError.message.toLowerCase().includes("already")) {
      return res.status(400).json({ message: authError.message });
    }

    authUserId = authData.user?.id;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const { data: appUser, error: userError } = await db()
    .from("users")
    .insert({
      ...(authUserId ? { id: authUserId } : {}),
      role: "student",
      name,
      email,
      password_hash: passwordHash
    })
    .select("id, role, name, email")
    .single();

  if (userError) {
    if (userError.code === "23505") return res.status(409).json({ message: "An account with this email already exists." });
    throw userError;
  }

  const { data: cls, error: classError } = await db()
    .from("classes")
    .upsert({ class_name: className(course, classSection) }, { onConflict: "class_name" })
    .select("id")
    .single();
  if (classError) throw classError;

  const { error: studentError } = await db().from("students").insert({
    user_id: appUser.id,
    roll_number: rollNumber,
    registration_number: `SGGS-${rollNumber}`,
    class_id: cls.id,
    mobile: "",
    email
  });

  if (studentError) throw studentError;

  const profile = { id: appUser.id, role: "student" as const, name: appUser.name, email: appUser.email };
  await audit(appUser.id, "student_signup", { course, classSection, rollNumber }, req.ip);
  res.status(201).json({ token: signToken(profile), user: profile, rollNumber });
});
