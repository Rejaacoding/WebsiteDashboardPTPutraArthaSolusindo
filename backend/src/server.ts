import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger";
import { supabase } from "./config/supabase";
import authRoutes from "./routes/auth.routes";
import scheduleRoutes from "./routes/schedule.routes";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.disable("x-powered-by");

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

// Restrict cross-origin requests to explicit frontend domains
const configuredOrigins = (
  process.env.ALLOWED_ORIGINS ||
  "https://pas-dashboard-pink.vercel.app,http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const cleanOrigin = origin.replace(/\/$/, "");
    if (configuredOrigins.includes("*") || configuredOrigins.includes(cleanOrigin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
};

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

// Mitigate brute-force login attempts per client IP within a 15-minute window
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

app.use("/api/auth/login", (req, res, next) => {
  if (req.method !== "POST") return next();
  const ip =
    (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
    req.ip ||
    "unknown";
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const record = loginAttempts.get(ip);

  if (!record || now > record.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return next();
  }

  if (record.count >= 15) {
    res.status(429).json({
      message: "Terlalu banyak percobaan login. Silakan coba kembali dalam 15 menit.",
    });
    return;
  }

  record.count += 1;
  next();
});

app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`
    );
  });
  next();
});

const swaggerEnabled = process.env.ENABLE_SWAGGER !== "false";

app.get("/", (_req, res) => {
  if (swaggerEnabled) {
    res.redirect("/api-docs");
    return;
  }
  res.json({ status: "ok", service: "PTPutraArthaSolusindo API" });
});

if (swaggerEnabled) {
  const swaggerCdnBase = "https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14";

  app.get("/api-docs.json", (_req, res) => {
    res.json(swaggerSpec);
  });

  app.use(
    "/api-docs",
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      customCssUrl: `${swaggerCdnBase}/swagger-ui.min.css`,
      customJs: [
        `${swaggerCdnBase}/swagger-ui-bundle.min.js`,
        `${swaggerCdnBase}/swagger-ui-standalone-preset.min.js`,
      ],
    })
  );
}

app.get("/api/health", async (_req, res) => {
  const { error } = await supabase.from("profiles").select("id").limit(1);

  if (error) {
    res.status(503).json({
      status: "degraded",
      database: "disconnected",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  res.json({
    status: "ok",
    service: "Dasboard Manajemen PTPutraArthaSolusindo API",
    database: "connected",
    uptime_seconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/schedules", scheduleRoutes);

if (process.env.VERCEL !== "1") {
  app.listen(PORT, () => {
    console.log(`Backend berjalan di http://localhost:${PORT}`);
    if (swaggerEnabled) {
      console.log(`Dokumentasi Swagger tersedia di http://localhost:${PORT}/api-docs`);
    }
  });
}

export default app;