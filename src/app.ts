import cors from "cors";
import express from "express";
import { config } from "./config";
import { errorHandler, notFound } from "./lib/errors";
import { authRouter } from "./routes/auth";
import { lessonsRouter } from "./routes/lessons";
import { practiceRouter } from "./routes/practice";
import { preferencesRouter } from "./routes/preferences";
import { riskRouter } from "./routes/risk";

export function createApp() {
  const app = express();

  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "sharelore-api" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/preferences", preferencesRouter);
  app.use("/api/lessons", lessonsRouter);
  app.use("/api/practice", practiceRouter);
  app.use("/api/risk", riskRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
