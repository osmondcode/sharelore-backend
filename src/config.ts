import "dotenv/config";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing environment variable ${name}. Copy .env.example to .env.`);
  return value;
}

const isProd = process.env.NODE_ENV === "production";

export const config = {
  port: Number(process.env.PORT ?? 4747),
  databaseUrl: process.env.DATABASE_URL ?? "file:sharelore.db",
  databaseAuthToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  // A dev-only fallback keeps first run easy; production must set its own.
  jwtSecret: required("JWT_SECRET", isProd ? undefined : "dev-only-secret-change-me"),
  jwtExpiresIn: "7d" as const,
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:5747")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
};
