import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { authRouter } from "./routes/auth.js";
import { studentRouter } from "./routes/student.js";
import { attendanceRouter } from "./routes/attendance.js";
import { adminRouter } from "./routes/admin.js";
import { isDatabaseConfigured } from "./db.js";
import { getSupabasePublicConfig, isSupabaseConfigured } from "./supabase.js";

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.set("trust proxy", process.env.TRUST_PROXY === "true");
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 120 }));

app.get("/health", (_req, res) => res.json({
  ok: true,
  service: "sggs-attendance-api",
  databaseConfigured: isDatabaseConfigured,
  supabaseConfigured: isSupabaseConfigured
}));
app.get("/api/config/public", (_req, res) => res.json({
  supabase: getSupabasePublicConfig()
}));
app.use("/api/auth", authRouter);
app.use("/api/student", studentRouter);
app.use("/api/attendance", attendanceRouter);
app.use("/api/admin", adminRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
});

app.listen(port, () => {
  console.log(`SGGS attendance API running on http://localhost:${port}`);
});
