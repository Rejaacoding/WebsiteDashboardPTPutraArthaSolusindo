import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { swaggerSpec } from "./config/swagger";
import { supabase } from "./config/supabase";
import authRoutes from "./routes/auth.routes";
import scheduleRoutes from "./routes/schedule.routes";
import reportRoutes from "./routes/report.routes";
import claimRoutes from "./routes/claim.routes";
import leaveRoutes from "./routes/leave.routes";
import dashboardRoutes from "./routes/dashboard.routes";
import storageRoutes from "./routes/storage.routes";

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

const defaultOrigins = [
  "https://kantorptpas.vercel.app", "https://dashboard-ptpas.vercel.app",
  "http://localhost:5173",
];

const envOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const cleanOrigin = origin.replace(/\/$/, "");
    if (allowedOrigins.includes("*") || allowedOrigins.includes(cleanOrigin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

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
  const swaggerHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>API Dasboard Manajemen PTPutraArthaSolusindo</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui.min.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-bundle.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-standalone-preset.min.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: "/api-docs.json",
        dom_id: "#swagger-ui",
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: "StandaloneLayout"
      });
    };
  </script>
</body>
</html>`;

  app.get("/api-docs.json", (_req, res) => {
    res.json(swaggerSpec);
  });

  app.get(["/api-docs", "/api-docs/"], (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(swaggerHtml);
  });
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
app.use("/api/reports", reportRoutes);
app.use("/api/claims", claimRoutes);
app.use("/api/leaves", leaveRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/storage", storageRoutes);

if (process.env.VERCEL !== "1") {
  app.listen(PORT, () => {
    console.log(`Backend berjalan di http://localhost:${PORT}`);
    if (swaggerEnabled) {
      console.log(`Dokumentasi Swagger tersedia di http://localhost:${PORT}/api-docs`);
    }
  });
}

export default app;