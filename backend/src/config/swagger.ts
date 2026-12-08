import path from "path";
import swaggerJsdoc from "swagger-jsdoc";

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "API Dasboard Manajemen PTPutraArthaSolusindo",
      version: "1.0.0",
      description: "Dokumentasi REST API operasional internal PT Putra Artha Solusindo (Fase 1 & Fase 2).",
    },
    servers: [
      {
        url: "https://pas-dashboard-backend.vercel.app",
        description: "Production Server (Vercel)",
      },
      {
        url: "http://localhost:5000",
        description: "Local Development Server",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
    },
  },
  apis: [
    path.resolve(__dirname, "../routes/*.ts"),
    path.resolve(__dirname, "../routes/*.js"),
    path.join(process.cwd(), "src/routes/*.ts"),
  ],
};

export const swaggerSpec = swaggerJsdoc(options);