import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { collections } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { requireAuth, userIdOf } from "../middleware/auth";
import { dayKey, timezoneOf, viewStreak } from "../services/daily";
import { pushConfigured, reminderFor, sendDailyReminders, sendTo, subscriptionId } from "../services/push";

/** Daily reminder notifications (Web Push). */
export const pushRouter = Router();

/** The public key browsers need to subscribe. */
pushRouter.get("/key", (_req, res) => {
  res.json({ publicKey: pushConfigured() ? config.vapid.publicKey : null });
});

const subscriptionSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(500), auth: z.string().min(5).max(200) }),
});

pushRouter.get("/status", requireAuth, async (_req, res) => {
  const { push, users } = await collections();
  const userId = userIdOf(res);
  const [devices, user] = await Promise.all([push.countDocuments({ userId }), users.findOne({ _id: userId })]);
  res.json({ configured: pushConfigured(), devices, enabled: user?.reminders?.enabled !== false && devices > 0 });
});

pushRouter.post("/subscribe", requireAuth, async (req, res) => {
  if (!pushConfigured()) throw new HttpError(503, "Reminders aren't switched on for Sharelore yet.");
  const sub = subscriptionSchema.parse(req.body?.subscription);
  const userId = userIdOf(res);
  const { push, users } = await collections();
  await push.updateOne(
    { _id: subscriptionId(sub.endpoint) },
    {
      $set: { userId, endpoint: sub.endpoint, keys: sub.keys, userAgent: req.header("user-agent")?.slice(0, 200) ?? null },
      $setOnInsert: { _id: subscriptionId(sub.endpoint), createdAt: new Date(), lastReminderDay: null },
    },
    { upsert: true },
  );
  await users.updateOne({ _id: userId }, { $set: { reminders: { enabled: true } } });
  res.status(201).json({ ok: true });
});

/** Turn reminders off for this device (or all devices if no endpoint is given). */
pushRouter.post("/unsubscribe", requireAuth, async (req, res) => {
  const userId = userIdOf(res);
  const endpoint = z.string().optional().parse(req.body?.endpoint);
  const { push, users } = await collections();
  if (endpoint) await push.deleteOne({ _id: subscriptionId(endpoint), userId });
  else await push.deleteMany({ userId });
  if (!(await push.countDocuments({ userId }))) {
    await users.updateOne({ _id: userId }, { $set: { reminders: { enabled: false } } });
  }
  res.json({ ok: true });
});

/** Sends the learner's own reminder to their devices right now, so they can see it works. */
pushRouter.post("/test", requireAuth, async (_req, res) => {
  const userId = userIdOf(res);
  const { push, streaks, users } = await collections();
  const [subs, user, streak] = await Promise.all([
    push.find({ userId }).toArray(),
    users.findOne({ _id: userId }),
    streaks.findOne({ _id: userId }),
  ]);
  if (!subs.length) throw new HttpError(400, "Turn on reminders on this device first.");
  const message = reminderFor(viewStreak(streak, dayKey(timezoneOf(user))));
  const outcomes = await Promise.all(subs.map((s) => sendTo(s, { ...message, tag: "test" })));
  res.json({ sent: outcomes.filter((o) => o === "sent").length });
});

/**
 * Called by Vercel Cron once a day (see vercel.json). Vercel sends
 * `Authorization: Bearer <CRON_SECRET>`; anything else is refused.
 */
export const cronRouter = Router();
cronRouter.get("/daily-reminder", async (req, res) => {
  if (!config.cronSecret || req.header("authorization") !== `Bearer ${config.cronSecret}`) {
    throw new HttpError(401, "Not allowed.");
  }
  if (!pushConfigured()) {
    res.json({ ok: false, reason: "VAPID keys are not set" });
    return;
  }
  res.json({ ok: true, ...(await sendDailyReminders()) });
});
