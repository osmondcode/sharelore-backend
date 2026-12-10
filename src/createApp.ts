import cors from "cors";
import express from "express";
import { config } from "./config";
import { getDb } from "./db/mongo";
import { errorHandler, notFound } from "./lib/errors";
import { authRouter } from "./routes/auth";
import { dailyRouter } from "./routes/daily";
import { feedbackRouter } from "./routes/feedback";
import { cronRouter, pushRouter } from "./routes/push";
import { lessonsRouter } from "./routes/lessons";
import { practiceRouter } from "./routes/practice";
import { preferencesRouter } from "./routes/preferences";
import { previewRouter } from "./routes/preview";
import { riskRouter } from "./routes/risk";
import { adminRouter } from "./routes/admin";
import { maintenanceGate } from "./middleware/auth";
import { getSettings, publicSettings } from "./services/settings";

export function createApp() {
  const app = express();

  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", async (_req, res) => {
    try {
      await getDb();
      res.json({ ok: true, service: "sharelore-api", database: "connected" });
    } catch (err) {
      res.status(503).json({ ok: false, service: "sharelore-api", database: (err as Error).message });
    }
  });

  // Make sure the database is connected before any API route runs (first request on a cold start).
  app.use("/api", async (_req, _res, next) => {
    await getDb();
    next();
  });

  // Public app settings: announcement banner, maintenance, sign-ups and guest mode switches.
  app.get("/api/settings", async (_req, res) => {
    res.json(publicSettings(await getSettings()));
  });

  // The scheduled reminder job sits before the maintenance gate; it skips sending by itself while the app is closed.
  app.use("/api/cron", cronRouter);
  app.use("/api", maintenanceGate);
  app.use("/api/admin", adminRouter);
  app.use("/api/preview", previewRouter);
  app.use("/api/feedback", feedbackRouter);
  app.use("/api/daily", dailyRouter);
  app.use("/api/push", pushRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/preferences", preferencesRouter);
  app.use("/api/lessons", lessonsRouter);
  app.use("/api/practice", practiceRouter);
  app.use("/api/risk", riskRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
