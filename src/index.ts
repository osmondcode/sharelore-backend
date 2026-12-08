import express from "express";
import { createApp } from "./createApp";
import { config } from "./config";
import { closeDb, getDb } from "./db/mongo";

// Vercel picks the file that imports express as the server entry, so the import lives here.
const app: express.Express = createApp();

// Vercel imports this file and calls the app per request: it must not listen itself.
export default app;

if (!process.env.VERCEL) {
  getDb()
    .then(() => {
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
      const shutdown = () => server.close(() => closeDb().finally(() => process.exit(0)));
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err) => {
      console.error("Failed to connect to MongoDB:", err.message ?? err);
      process.exit(1);
    });
}
