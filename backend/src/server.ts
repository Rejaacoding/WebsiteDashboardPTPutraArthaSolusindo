import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import pino from "pino";
import { swaggerSpec } from "./config/swagger";
import { supabase } from "./config/supabase";
import { authenticateToken, type AuthRequest } from "./middlewares/auth.middleware";
import authRoutes from "./routes/auth.routes";
import scheduleRoutes from "./routes/schedule.routes";
import reportRoutes from "./routes/report.routes";
import claimRoutes from "./routes/claim.routes";
import dashboardRoutes from "./routes/dashboard.routes";
import storageRoutes from "./routes/storage.routes";

dotenv.config();

const logger = pino({
  level: process.env.VITEST ? "silent" : process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.password",
      "*.password_hash",
      "*.current_password",
      "*.new_password",
      "*.token",
    ],
    censor: "[REDACTED]",
  },
});

const app = express();
const PORT = process.env.PORT || 5000;

app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

const defaultOrigins = [
  "https://kantorptpas.vercel.app",
  "https://dashboard-ptpas.vercel.app",
  "http://localhost:5173",
];

const envOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter((origin) => Boolean(origin) && origin !== "*");

const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const cleanOrigin = origin.replace(/\/$/, "");
    if (allowedOrigins.includes(cleanOrigin)) {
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

const jsonDefaultParser = express.json({ limit: "1mb" });
const jsonAvatarParser = express.json({ limit: "2mb" });
const jsonStorageUploadParser = express.json({ limit: "4.5mb" });

app.use((req, res, next) => {
  if (req.method === "POST") {
    const cleanPath = req.path.replace(/\/+$/, "");
    if (cleanPath === "/api/storage/upload") {
      void authenticateToken(req as AuthRequest, res, (err?: unknown) => {
        if (err) {
          next(err);
          return;
        }
        jsonStorageUploadParser(req, res, next);
      });
      return;
    }
    if (cleanPath === "/api/auth/avatar") {
      void authenticateToken(req as AuthRequest, res, (err?: unknown) => {
        if (err) {
          next(err);
          return;
        }
        jsonAvatarParser(req, res, next);
      });
      return;
    }
  }
  jsonDefaultParser(req, res, next);
});

app.use((req, res, next) => {
  const start = Date.now();
  const requestId =
    (req.headers["x-request-id"] as string)?.trim() || crypto.randomUUID();
  res.setHeader("X-Request-Id", requestId);

  res.on("finish", () => {
    const durationMs = Date.now() - start;
    const entry = {
      request_id: requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      duration_ms: durationMs,
    };

    if (res.statusCode >= 500) {
      logger.error(entry, "http_request_error");
    } else if (res.statusCode >= 400) {
      logger.warn(entry, "http_request_warn");
    } else {
      logger.info(entry, "http_request");
    }
  });
  next();
});

const swaggerEnabled =
  process.env.ENABLE_SWAGGER === "true" &&
  process.env.NODE_ENV !== "production" &&
  process.env.VERCEL_ENV !== "production";

app.all("/", (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.status(405).json({ message: "Method Not Allowed." });
    return;
  }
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
    logger.error({ event: "health_db_disconnected", error: error.message }, "Database tidak terhubung");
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
app.use("/api/leaves", (_req, res) => {
  res.status(410).json({ message: "Modul cuti saat ini ditunda dan tidak aktif." });
});
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/storage", storageRoutes);

if (process.env.VERCEL !== "1") {
  app.listen(PORT, () => {
    logger.info({ port: PORT, swagger_enabled: swaggerEnabled }, "Backend berjalan");
  });
}

export default app;
