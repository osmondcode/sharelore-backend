import { createHash } from "node:crypto";
import webpush from "web-push";
import { config } from "../config";
import type { PushSubDoc } from "../db/models";
import { collections } from "../db/mongo";
import { dayKey, timezoneOf, viewStreak } from "./daily";
import { getSettings } from "./settings";

export const pushConfigured = () => Boolean(config.vapid.publicKey && config.vapid.privateKey);

let ready = false;
function setup() {
  if (ready || !pushConfigured()) return;
  webpush.setVapidDetails(config.vapid.subject, config.vapid.publicKey, config.vapid.privateKey);
  ready = true;
}

export const subscriptionId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);

export type PushMessage = { title: string; body: string; url?: string; tag?: string };

/** Sends to one device. Removes devices the push service says are gone (unsubscribed or expired). */
export async function sendTo(sub: PushSubDoc, message: PushMessage) {
  setup();
  if (!ready) throw new Error("Push notifications aren't configured (VAPID keys missing).");
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: sub.keys },
      JSON.stringify({ icon: "/icons/icon-192.png", badge: "/icons/badge-72.png", ...message }),
      { TTL: 6 * 60 * 60, urgency: "normal" },
    );
    return "sent" as const;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      const { push } = await collections();
      await push.deleteOne({ _id: sub._id });
      return "removed" as const;
    }
    console.error("[push] send failed", status, (err as Error).message);
    return "failed" as const;
  }
}

/** Reminder text that fits where the learner is with their streak. */
export function reminderFor(streak: ReturnType<typeof viewStreak>): PushMessage {
  if (streak.atRisk) {
    const toTier = streak.daysToNextTier;
    return {
      title: `🔥 Keep your ${streak.current}-day streak alive`,
      body:
        toTier <= 3
          ? `Just ${toTier} more day${toTier === 1 ? "" : "s"} until your flame changes colour. Today's quiz takes 2 minutes.`
          : "Your streak ends at midnight. Today's 5-question quiz takes about 2 minutes.",
      url: "/daily",
      tag: "daily-reminder",
    };
  }
  return {
    title: "Today's quiz is ready",
    body: "5 quick questions on investing. Start a streak and watch your flame grow 🔥",
    url: "/daily",
    tag: "daily-reminder",
  };
}

/**
 * Runs once a day (Vercel cron). Reminds everyone with notifications on who hasn't done
 * today's quiz yet, at most once per day per device.
 */
export async function sendDailyReminders() {
  const c = await collections();
  const subs = await c.push.find({}).toArray();
  const stats = { devices: subs.length, sent: 0, skipped: 0, removed: 0, failed: 0, maintenance: false };
  // Don't send people to an app that's closed for maintenance.
  if ((await getSettings()).maintenance.active) return { ...stats, maintenance: true, skipped: subs.length };
  if (!subs.length) return stats;

  const userIds = [...new Set(subs.map((s) => s.userId))];
  const [users, streaks] = await Promise.all([
    c.users.find({ _id: { $in: userIds } }).toArray(),
    c.streaks.find({ _id: { $in: userIds } }).toArray(),
  ]);
  const userById = new Map(users.map((u) => [u._id, u]));
  const streakById = new Map(streaks.map((s) => [s._id, s]));

  // Send in small batches so one slow push service doesn't hold everything up.
  const queue = [...subs];
  async function worker() {
    for (let sub = queue.shift(); sub; sub = queue.shift()) {
      const user = userById.get(sub.userId);
      if (!user || user.suspended || user.reminders?.enabled === false) {
        stats.skipped++;
        continue;
      }
      const today = dayKey(timezoneOf(user));
      const streak = viewStreak(streakById.get(user._id) ?? null, today);
      if (streak.doneToday || sub.lastReminderDay === today) {
        stats.skipped++;
        continue;
      }
      const outcome = await sendTo(sub, reminderFor(streak));
      if (outcome === "sent") {
        stats.sent++;
        await c.push.updateOne({ _id: sub._id }, { $set: { lastReminderDay: today } });
      } else if (outcome === "removed") stats.removed++;
      else stats.failed++;
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  return stats;
}
