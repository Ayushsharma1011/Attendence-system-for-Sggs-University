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
import { errorMessage, serializeError } from "./utils/http.js";

process.on("unhandledRejection", (reason) => {
  console.error("UNHANDLED REJECTION:", serializeError(reason));
});

process.on("uncaughtException", (error) => {
  console.error("UNCAUGHT EXCEPTION:", serializeError(error));
});

const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigin = process.env.CORS_ORIGIN ?? "http://localhost:5173";

app.set("trust proxy", process.env.TRUST_PROXY === "true");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (origin === allowedOrigin) return callback(null, true);

    try {
      const url = new URL(origin);
      if ((url.hostname === "localhost" || url.hostname === "127.0.0.1") && url.protocol.startsWith("http")) {
        return callback(null, true);
      }
    } catch {
      // Fall through to the CORS rejection below.
    }

    return callback(new Error("Not allowed by CORS"));
  }
}));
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
  console.error("EXPRESS ERROR:", serializeError(err));
  res.status(500).json({
    success: false,
    message: errorMessage(err),
    error: serializeError(err)
  });
});

app.listen(port, () => {
  console.log(`SGGS attendance API running on http://localhost:${port}`);
});
