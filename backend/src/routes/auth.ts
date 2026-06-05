import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "../db.js";
import { audit } from "../services/audit.js";
import { signToken } from "../middleware/auth.js";
import { supabaseAdmin, supabaseAuth } from "../supabase.js";
import { getDeviceId } from "../services/networkSecurity.js";

export const authRouter = Router();

async function verifyAndRegisterLoginDevice(userId: string, role: string, deviceId: string | null): Promise<{ ok: boolean; message?: string }> {
  if (role !== "student") return { ok: true };

  // Fetch settings to check if device restrictions are enabled
  const { data: settings } = await db()
    .from("settings")
    .select("security_settings")
    .eq("id", 1)
    .single();
  const deviceRestrictions = (settings?.security_settings as any)?.deviceRestrictions;
  if (!deviceRestrictions) return { ok: true };

  if (!deviceId) {
    return { ok: false, message: "Attendance/Login cannot be processed from an unverified device." };
  }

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
    // Block the student user account
    await db()
      .from("users")
      .update({ is_blocked: true })
      .eq("id", userId);

    // Get student details (roll number & mobile) for logging
    const { data: studentInfo } = await db()
      .from("students")
      .select("roll_number, mobile")
      .eq("user_id", userId)
      .maybeSingle();

    await audit(userId, "proxy_attempt_blocked", {
      reason: "Device already bound to another student",
      deviceId,
      rollNumber: studentInfo?.roll_number,
      mobile: studentInfo?.mobile
    });

    return { ok: false, message: "Your account has been blocked for attempting proxy attendance. Please contact the administration." };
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
    return { ok: false, message: "You have already logged in from another device. Please contact administration to reset your device." };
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
    .select("id, role, name, email, password_hash, is_blocked")
    .ilike("email", normalized)
    .maybeSingle();

  const { data: rollStudent } = emailUser
    ? { data: null }
    : await db()
        .from("students")
        .select("users(id, role, name, email, password_hash, is_blocked)")
        .ilike("roll_number", normalized)
        .maybeSingle();

  const joinedUser = rollStudent?.users;
  const user = emailUser ?? (Array.isArray(joinedUser) ? joinedUser[0] : joinedUser);

  if (user && user.is_blocked) {
    return res.status(403).json({ message: "Your account has been blocked for attempting proxy attendance. Please contact the administration." });
  }

  if (user && await bcrypt.compare(password, user.password_hash)) {
    const profile = { id: user.id, role: user.role as "admin" | "student", name: user.name, email: user.email };
    
    const deviceId = getDeviceId(req);
    const deviceCheck = await verifyAndRegisterLoginDevice(user.id, user.role, deviceId);
    if (!deviceCheck.ok) {
      return res.status(403).json({ message: deviceCheck.message });
    }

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

    const deviceId = getDeviceId(req);
    const deviceCheck = await verifyAndRegisterLoginDevice(emailUser.id, emailUser.role, deviceId);
    if (!deviceCheck.ok) {
      return res.status(403).json({ message: deviceCheck.message });
    }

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
    .select("id, role, name, email, is_blocked")
    .single();

  if (profileError) throw profileError;

  if (appUser && appUser.is_blocked) {
    return res.status(403).json({ message: "Your account has been blocked for attempting proxy attendance. Please contact the administration." });
  }

  const profile = { id: appUser.id, role: appUser.role as "admin" | "student", name: appUser.name, email: appUser.email };

  const deviceId = getDeviceId(req);
  const deviceCheck = await verifyAndRegisterLoginDevice(appUser.id, appUser.role, deviceId);
  if (!deviceCheck.ok) {
    return res.status(403).json({ message: deviceCheck.message });
  }

  await audit(appUser.id, "login", { role: appUser.role, provider: "supabase_auth" }, req.ip);
  res.json({ token: signToken(profile), user: profile });
});

authRouter.post("/student/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid signup payload" });

  const { name, password, course, classSection } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  const rollNumber = parsed.data.rollNumber.toLowerCase();
  const deviceId = getDeviceId(req);
  const { data: settings } = await db()
    .from("settings")
    .select("security_settings")
    .eq("id", 1)
    .single();
  const deviceRestrictions = (settings?.security_settings as any)?.deviceRestrictions;

  if (deviceRestrictions) {
    if (!deviceId) {
      return res.status(403).json({ message: "Signup cannot be completed from an unverified device." });
    }
    const { data: otherUser, error: otherUserError } = await db()
      .from("device_sessions")
      .select("user_id")
      .eq("device_id", deviceId)
      .is("revoked_at", null)
      .limit(1)
      .maybeSingle();
    if (otherUserError) throw otherUserError;
    if (otherUser) {
      return res.status(403).json({ message: "This device is already associated with another student account." });
    }
  }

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

  if (deviceId && deviceRestrictions) {
    const { error: upsertError } = await db()
      .from("device_sessions")
      .upsert({ user_id: appUser.id, device_id: deviceId, last_seen_at: new Date().toISOString(), revoked_at: null }, {
        onConflict: "user_id,device_id"
      });
    if (upsertError) throw upsertError;
  }

  await audit(appUser.id, "student_signup", { course, classSection, rollNumber }, req.ip);
  res.status(201).json({ token: signToken(profile), user: profile, rollNumber });
});
