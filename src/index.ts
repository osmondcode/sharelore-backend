import { createApp } from "./app";
import { config } from "./config";
import { bootstrapDatabase, closeDatabase } from "./db/client";

async function main() {
  await bootstrapDatabase();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`Sharelore API running on http://localhost:${config.port}`);
  });
  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `Port ${config.port} is already used by another app. Stop that app, or set a different PORT in backend/.env ` +
          `(and the matching proxy target in frontend/vite.config.ts).`,
      );
    } else {
      console.error(err);
    }
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Failed to start the API:", err);
  process.exit(1);
});
