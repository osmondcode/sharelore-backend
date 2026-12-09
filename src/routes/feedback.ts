import { Router } from "express";
import { z } from "zod";
import type { FeedbackDoc } from "../db/models";
import { collections, newId } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { optionalAuth, requireAdmin, requireAuth, userIdOf } from "../middleware/auth";
import { audit } from "../services/audit";

/**
 * Ratings, reviews, suggestions and problem reports.
 *  - Signed-in users can rate (1–5) with an optional review; one review each, editable.
 *  - Signed-in users can also send suggestions and report problems. Guests can't send feedback.
 *  - Emails listed in ADMIN_EMAILS can read everything at GET /api/feedback/admin.
 */
export const feedbackRouter = Router();

const message = z.string().trim().max(2000, "Keep it under 2,000 characters");
const page = z.string().max(200).optional();

const reviewSchema = z.object({
  kind: z.literal("review"),
  rating: z.number().int().min(1, "Pick a star rating").max(5),
  message: message.optional().default(""),
  page,
});
const ideaSchema = z.object({
  kind: z.enum(["suggestion", "problem"]),
  message: message.min(5, "Tell us a little more (at least 5 characters)"),
  category: z.string().trim().max(40).optional(),
  email: z.email("Enter a valid email, or leave it empty").optional().or(z.literal("")),
  page,
});

feedbackRouter.post("/", optionalAuth, async (req, res) => {
  const userId = (res.locals.userId as string | undefined) ?? null;
  const { feedback, users } = await collections();
  const user = userId ? await users.findOne({ _id: userId }) : null;
  const now = new Date();

  // Ratings, ideas and problem reports all need an account (keeps out spam and fake reviews).
  if (!user) throw new HttpError(401, "Create a free account or log in to send feedback.");

  if (req.body?.kind === "review") {
    const body = reviewSchema.parse(req.body);
    await feedback.updateOne(
      { userId: user._id, kind: "review" },
      {
        $set: {
          rating: body.rating,
          message: body.message,
          page: body.page ?? null,
          name: user.name,
          email: user.email,
          status: "new",
          updatedAt: now,
        },
        $setOnInsert: { _id: newId(), kind: "review", userId: user._id, category: null, createdAt: now },
      },
      { upsert: true },
    );
    res.status(201).json({ ok: true });
    return;
  }

  const body = ideaSchema.parse(req.body);
  const doc: FeedbackDoc = {
    _id: newId(),
    kind: body.kind,
    userId: user._id,
    name: user.name,
    email: user.email,
    rating: null,
    message: body.message,
    category: body.category || null,
    page: body.page ?? null,
    status: "new",
    createdAt: now,
    updatedAt: now,
  };
  await feedback.insertOne(doc);
  res.status(201).json({ ok: true });
});

/** The signed-in user's own rating and review, to show or edit. */
feedbackRouter.get("/mine", requireAuth, async (_req, res) => {
  const { feedback } = await collections();
  const review = await feedback.findOne({ userId: userIdOf(res), kind: "review" });
  res.json({
    review: review ? { rating: review.rating, message: review.message, updatedAt: review.updatedAt } : null,
  });
});

/** Everything sent in, newest first, plus rating stats. */
feedbackRouter.get("/admin", requireAdmin, async (req, res) => {
  const kind = z.enum(["review", "suggestion", "problem"]).optional().parse(req.query.kind || undefined);
  const { feedback } = await collections();
  const [items, reviews] = await Promise.all([
    feedback
      .find(kind ? { kind } : {})
      .sort({ createdAt: -1 })
      .limit(300)
      .toArray(),
    feedback.find({ kind: "review" }, { projection: { rating: 1 } }).toArray(),
  ]);
  const ratings = reviews.map((r) => r.rating ?? 0).filter((r) => r > 0);
  const counts = await Promise.all(
    (["review", "suggestion", "problem"] as const).map(async (k) => [k, await feedback.countDocuments({ kind: k })]),
  );
  res.json({
    stats: {
      average: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      ratings: ratings.length,
      distribution: [1, 2, 3, 4, 5].map((star) => ratings.filter((r) => r === star).length),
      counts: Object.fromEntries(counts),
      unread: await feedback.countDocuments({ status: "new" }),
    },
    items: items.map(({ _id, ...rest }) => ({ id: _id, ...rest })),
  });
});

feedbackRouter.patch("/admin/:id", requireAdmin, async (req, res) => {
  const { status } = z.object({ status: z.enum(["new", "seen", "done"]) }).parse(req.body);
  const { feedback } = await collections();
  const result = await feedback.updateOne({ _id: String(req.params.id) }, { $set: { status, updatedAt: new Date() } });
  if (!result.matchedCount) throw new HttpError(404, "Feedback not found.");
  await audit(res, "feedback.status", String(req.params.id), { status });
  res.json({ ok: true });
});

feedbackRouter.delete("/admin/:id", requireAdmin, async (req, res) => {
  const { feedback } = await collections();
  const result = await feedback.deleteOne({ _id: String(req.params.id) });
  if (!result.deletedCount) throw new HttpError(404, "Feedback not found.");
  await audit(res, "feedback.delete", String(req.params.id), null);
  res.json({ ok: true });
});
