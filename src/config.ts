import "dotenv/config";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing environment variable ${name}. Copy .env.example to .env.`);
  return value;
}

const isProd = process.env.NODE_ENV === "production";

export const config = {
  port: Number(process.env.PORT ?? 4747),
  /** MongoDB Atlas connection string, e.g. mongodb+srv://user:pass@cluster0.xxxx.mongodb.net */
  mongoUri: process.env.MONGODB_URI ?? "",
  mongoDb: process.env.MONGODB_DB ?? "sharelore",
  // A dev-only fallback keeps first run easy; production must set its own.
  jwtSecret: required("JWT_SECRET", isProd ? undefined : "dev-only-secret-change-me"),
  jwtExpiresIn: "7d" as const,
  /** Comma-separated emails that can read feedback at /admin/feedback */
  adminEmails: (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:5747")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
};
