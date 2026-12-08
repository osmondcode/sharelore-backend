import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "Not found" });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: err.issues[0]?.message ?? "Invalid request",
      issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  // Database unreachable (wrong MONGODB_URI, Atlas IP access list, cluster paused): say so plainly in the logs.
  if (err instanceof Error && (err.name.startsWith("Mongo") || err.message.includes("MONGODB_URI"))) {
    console.error(`[database] ${err.name}: ${err.message}`);
    res.status(503).json({ error: "Our database is unavailable right now. Please try again in a minute." });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side." });
};
