import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { ASSETS, MARKET } from "../data/market";
import { lessons as lessonSeeds } from "../data/lessons";
import type { UserDoc } from "../db/models";
import { collections, newId } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { requireAdmin, userIdOf } from "../middleware/auth";
import { deleteAccount } from "../services/accounts";
import { audit } from "../services/audit";
import { DEFAULT_TIMEZONE, dayKey, viewStreak } from "../services/daily";
import { reset as resetWallet } from "../services/practice";
import { RISK_PROFILES, type RiskProfileKey } from "../data/risk";
import { DEFAULT_SETTINGS, getSettings, saveSettings } from "../services/settings";
import { FORMATS } from "../types/content";

/**
 * The admin panel API. Every route needs an admin (role "admin" or an email in ADMIN_EMAILS),
 * and every change is written to the activity log.
 */
export const adminRouter = Router();
adminRouter.use(requireAdmin);

const DAY = 24 * 60 * 60 * 1000;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isEnvAdmin = (u: Pick<UserDoc, "email">) => config.adminEmails.includes(u.email.toLowerCase());

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

adminRouter.get("/overview", async (_req, res) => {
  const c = await collections();
  const now = Date.now();
  const since30 = new Date(now - 30 * DAY);
  const since7 = new Date(now - 7 * DAY);

  const [
    users,
    newUsers7,
    newUsers30,
    active7,
    suspended,
    onboarded,
    recentUsers,
    lessons,
    completions,
    progressDocs,
    trades,
    wallets,
    reviews,
    unreadFeedback,
    completedEvents,
    dailyToday,
    reminderDevices,
    topStreaks,
  ] = await Promise.all([
    c.users.countDocuments({}),
    c.users.countDocuments({ createdAt: { $gte: since7 } }),
    c.users.countDocuments({ createdAt: { $gte: since30 } }),
    c.users.countDocuments({ lastSeenAt: { $gte: since7 } }),
    c.users.countDocuments({ suspended: true }),
    c.risk.countDocuments({}),
    c.users.find({ createdAt: { $gte: since30 } }, { projection: { createdAt: 1 } }).toArray(),
    c.lessons.find({}, { projection: { content: 0 } }).sort({ position: 1 }).toArray(),
    c.progress.countDocuments({ completed: true }),
    c.progress.find({ completed: true }, { projection: { lessonId: 1, quizScore: 1 } }).toArray(),
    c.trades.countDocuments({}),
    c.wallets.countDocuments({}),
    c.feedback.find({ kind: "review" }, { projection: { rating: 1 } }).toArray(),
    c.feedback.countDocuments({ status: "new" }),
    c.events.find({ action: "completed" }, { projection: { format: 1 } }).toArray(),
    c.daily.countDocuments({ day: dayKey(DEFAULT_TIMEZONE) }),
    c.push.countDocuments({}),
    c.streaks.find({}).sort({ current: -1 }).limit(20).toArray(),
  ]);
  // Streaks that are still alive (done today or yesterday), longest first.
  const today = dayKey(DEFAULT_TIMEZONE);
  const leaderIds = topStreaks.map((s) => s._id);
  const leaderUsers = await c.users.find({ _id: { $in: leaderIds } }, { projection: { name: 1 } }).toArray();
  const names = new Map(leaderUsers.map((u) => [u._id, u.name]));
  const streakLeaders = topStreaks
    .map((s) => ({ userId: s._id, name: names.get(s._id) ?? "Deleted user", current: viewStreak(s, today).current, longest: s.longest }))
    .filter((s) => s.current > 0)
    .slice(0, 5);

  // Sign-ups per day for the last 30 days (oldest first).
  const signups = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(now - (29 - i) * DAY);
    const key = day.toISOString().slice(0, 10);
    return { date: key, count: 0 };
  });
  const index = new Map(signups.map((s, i) => [s.date, i]));
  for (const u of recentUsers) {
    const i = index.get(new Date(u.createdAt).toISOString().slice(0, 10));
    if (i !== undefined) signups[i].count += 1;
  }

  const perLesson = new Map<string, number>();
  const scores: number[] = [];
  for (const p of progressDocs) {
    perLesson.set(p.lessonId, (perLesson.get(p.lessonId) ?? 0) + 1);
    if (typeof p.quizScore === "number") scores.push(p.quizScore);
  }
  const formats = FORMATS.map((f) => ({ format: f, completed: completedEvents.filter((e) => e.format === f).length }));
  const ratings = reviews.map((r) => r.rating ?? 0).filter(Boolean);

  res.json({
    users: { total: users, new7: newUsers7, new30: newUsers30, active7, suspended, onboarded },
    learning: {
      lessons: lessons.length,
      published: lessons.filter((l) => l.published !== false).length,
      completions,
      averageQuiz: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
      perLesson: lessons.map((l) => ({
        slug: l.slug,
        title: l.title,
        published: l.published !== false,
        completed: perLesson.get(l._id) ?? 0,
      })),
      formats,
    },
    practice: { wallets, trades },
    daily: { doneToday: dailyToday, reminderDevices, streakLeaders },
    feedback: {
      unread: unreadFeedback,
      ratings: ratings.length,
      average: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
    },
    signups,
  });
});

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

function listUser(u: UserDoc) {
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    createdAt: u.createdAt,
    lastSeenAt: u.lastSeenAt ?? null,
    isAdmin: u.role === "admin" || isEnvAdmin(u),
    adminFromEnv: isEnvAdmin(u),
    suspended: Boolean(u.suspended),
    suspendedReason: u.suspendedReason ?? null,
  };
}

adminRouter.get("/users", async (req, res) => {
  const q = z
    .object({
      q: z.string().trim().max(100).optional(),
      filter: z.enum(["all", "admins", "suspended", "new"]).optional(),
      page: z.coerce.number().int().min(1).optional(),
    })
    .parse(req.query);
  const pageSize = 25;
  const page = q.page ?? 1;
  const filter: Record<string, unknown> = {};
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }
  if (q.filter === "suspended") filter.suspended = true;
  if (q.filter === "new") filter.createdAt = { $gte: new Date(Date.now() - 7 * DAY) };
  if (q.filter === "admins") {
    filter.$and = [{ $or: [{ role: "admin" }, { email: { $in: config.adminEmails } }] }];
  }
  const { users } = await collections();
  const [items, total] = await Promise.all([
    users
      .find(filter, { projection: { passwordHash: 0 } })
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    users.countDocuments(filter),
  ]);
  res.json({ users: items.map((u) => listUser(u as UserDoc)), total, page, pageSize });
});

async function findUser(id: string) {
  const { users } = await collections();
  const user = await users.findOne({ _id: id });
  if (!user) throw new HttpError(404, "User not found.");
  return user;
}

adminRouter.get("/users/:id", async (req, res) => {
  const user = await findUser(String(req.params.id));
  const c = await collections();
  const userId = user._id;
  const [pref, risk, progress, lessons, wallet, pin, feedback, events] = await Promise.all([
    c.preferences.findOne({ userId }),
    c.risk.findOne({ userId }),
    c.progress.find({ userId }).toArray(),
    c.lessons.find({}, { projection: { title: 1, slug: 1, position: 1 } }).sort({ position: 1 }).toArray(),
    c.wallets.findOne({ userId }),
    c.pins.findOne({ userId }),
    c.feedback.find({ userId }).sort({ createdAt: -1 }).limit(20).toArray(),
    c.events.countDocuments({ userId }),
  ]);
  const [holdings, trades] = wallet
    ? await Promise.all([
        c.holdings.find({ walletId: wallet._id }).toArray(),
        c.trades.find({ walletId: wallet._id }).sort({ createdAt: -1 }).limit(15).toArray(),
      ])
    : [[], []];
  const tradeCount = wallet ? await c.trades.countDocuments({ walletId: wallet._id }) : 0;
  const byLesson = new Map(progress.map((p) => [p.lessonId, p]));

  res.json({
    user: listUser(user),
    preference: pref ? { formats: pref.formats, experience: pref.experience, goal: pref.goal } : null,
    risk: risk
      ? { profile: risk.profile, label: RISK_PROFILES[risk.profile as RiskProfileKey]?.label ?? risk.profile, percent: risk.percent }
      : null,
    lessons: lessons.map((l) => ({
      slug: l.slug,
      title: l.title,
      completed: byLesson.get(l._id)?.completed ?? false,
      quizScore: byLesson.get(l._id)?.quizScore ?? null,
    })),
    formatEvents: events,
    wallet: wallet
      ? {
          ngnBalance: wallet.ngnBalance,
          usdBalance: wallet.usdBalance,
          simDay: wallet.simDay,
          createdAt: wallet.createdAt,
          holdings: holdings
            .filter((h) => h.quantity > 1e-9)
            .map((h) => ({ symbol: h.symbol, quantity: h.quantity, avgCost: h.avgCost })),
          tradeCount,
          recentTrades: trades.map(({ _id, ...t }) => ({ id: _id, ...t })),
        }
      : null,
    pin: pin ? { set: true, lockedUntil: pin.lockedUntil, failedAttempts: pin.failedAttempts } : { set: false },
    feedback: feedback.map(({ _id, ...f }) => ({ id: _id, ...f })),
  });
});

adminRouter.patch("/users/:id", async (req, res) => {
  const body = z
    .object({
      role: z.enum(["user", "admin"]).optional(),
      suspended: z.boolean().optional(),
      suspendedReason: z.string().trim().max(200).optional().nullable(),
    })
    .parse(req.body);
  const user = await findUser(String(req.params.id));
  const me = userIdOf(res);

  if (user._id === me && (body.suspended || body.role === "user")) {
    throw new HttpError(400, "You can't suspend yourself or remove your own admin access.");
  }
  if (isEnvAdmin(user) && (body.suspended || body.role === "user")) {
    throw new HttpError(400, "This admin is set in ADMIN_EMAILS on the server. Remove them there first.");
  }

  const set: Partial<UserDoc> = {};
  if (body.role) set.role = body.role;
  if (body.suspended !== undefined) {
    set.suspended = body.suspended;
    set.suspendedReason = body.suspended ? (body.suspendedReason ?? null) : null;
  }
  const { users } = await collections();
  await users.updateOne({ _id: user._id }, { $set: set });
  await audit(
    res,
    body.role ? (body.role === "admin" ? "user.make_admin" : "user.remove_admin") : body.suspended ? "user.suspend" : "user.unsuspend",
    `${user.name} <${user.email}>`,
    { ...body },
  );
  res.json({ user: listUser({ ...user, ...set }) });
});

adminRouter.post("/users/:id/reset-wallet", async (req, res) => {
  const user = await findUser(String(req.params.id));
  await resetWallet(user._id, { force: true });
  await audit(res, "user.reset_wallet", `${user.name} <${user.email}>`, null);
  res.json({ ok: true });
});

adminRouter.post("/users/:id/clear-pin", async (req, res) => {
  const user = await findUser(String(req.params.id));
  const { pins } = await collections();
  await pins.deleteMany({ userId: user._id });
  await audit(res, "user.clear_pin", `${user.name} <${user.email}>`, null);
  res.json({ ok: true });
});

adminRouter.post("/users/:id/clear-progress", async (req, res) => {
  const user = await findUser(String(req.params.id));
  const c = await collections();
  await Promise.all([c.progress.deleteMany({ userId: user._id }), c.events.deleteMany({ userId: user._id })]);
  await audit(res, "user.clear_progress", `${user.name} <${user.email}>`, null);
  res.json({ ok: true });
});

adminRouter.delete("/users/:id", async (req, res) => {
  const { confirmEmail } = z.object({ confirmEmail: z.string() }).parse(req.body ?? {});
  const user = await findUser(String(req.params.id));
  if (user._id === userIdOf(res)) throw new HttpError(400, "Delete your own account from your profile page.");
  if (isEnvAdmin(user)) throw new HttpError(400, "This admin is set in ADMIN_EMAILS on the server. Remove them there first.");
  if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
    throw new HttpError(400, "Type the user's email exactly to confirm.");
  }
  await deleteAccount(user._id);
  await audit(res, "user.delete", `${user.name} <${user.email}>`, null);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Lessons                                                             */
/* ------------------------------------------------------------------ */

const tone = z.enum(["neutral", "good", "bad"]).optional();
const step = z.object({ label: z.string().min(1), value: z.string().optional(), note: z.string().optional(), tone });
const contentSchema = z.object({
  read: z.array(z.object({ heading: z.string().min(1), body: z.string().min(1) })).min(1, "Add at least one reading section"),
  visual: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("flow"), title: z.string().min(1), steps: z.array(step).min(1) }),
    z.object({
      kind: z.literal("compare"),
      title: z.string().min(1),
      left: z.object({ title: z.string().min(1), steps: z.array(step).min(1) }),
      right: z.object({ title: z.string().min(1), steps: z.array(step).min(1) }),
    }),
    z.object({
      kind: z.literal("bars"),
      title: z.string().min(1),
      unit: z.string(),
      bars: z.array(z.object({ label: z.string().min(1), amount: z.number(), tone, note: z.string().optional() })).min(1),
    }),
  ]),
  story: z.object({
    videoUrl: z.string().url().nullable(),
    scenes: z.array(z.object({ caption: z.string().min(1), big: z.string().optional(), sub: z.string().optional() })).min(1),
  }),
  quiz: z
    .array(
      z
        .object({
          question: z.string().min(1, "Every question needs text"),
          options: z.array(z.string().min(1, "Options can't be empty")).min(2, "Each question needs at least 2 options").max(6),
          answer: z.number().int().min(0),
          explanation: z.string().min(1, "Explain the right answer"),
        })
        .refine((q) => q.answer < q.options.length, "The correct answer must be one of the options"),
    )
    .min(1, "Add at least one quiz question"),
  practice: z.object({
    prompt: z.string().min(1),
    focus: z.enum(["convert", "buy", "advance", "portfolio"]),
    symbol: z.string().optional(),
  }),
});

const lessonSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes only (e.g. what-is-a-bond)"),
  title: z.string().trim().min(3).max(120),
  summary: z.string().trim().min(5).max(300),
  minutes: z.number().int().min(1).max(60),
  level: z.enum(["beginner", "intermediate"]),
  published: z.boolean().optional(),
  content: contentSchema,
});

adminRouter.get("/lessons", async (_req, res) => {
  const { lessons, progress } = await collections();
  const [all, done] = await Promise.all([
    lessons.find({}, { projection: { content: 0 } }).sort({ position: 1 }).toArray(),
    progress.find({ completed: true }, { projection: { lessonId: 1 } }).toArray(),
  ]);
  const counts = new Map<string, number>();
  for (const p of done) counts.set(p.lessonId, (counts.get(p.lessonId) ?? 0) + 1);
  const seedSlugs = new Set(lessonSeeds.map((l) => l.slug));
  res.json({
    lessons: all.map((l) => ({
      slug: l.slug,
      position: l.position,
      title: l.title,
      summary: l.summary,
      minutes: l.minutes,
      level: l.level,
      published: l.published !== false,
      updatedAt: l.updatedAt ?? null,
      completions: counts.get(l._id) ?? 0,
      hasOriginal: seedSlugs.has(l.slug),
    })),
  });
});

adminRouter.get("/lessons/:slug", async (req, res) => {
  const { lessons } = await collections();
  const lesson = await lessons.findOne({ slug: String(req.params.slug) });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  const { _id, ...rest } = lesson;
  res.json({
    lesson: { id: _id, ...rest, published: lesson.published !== false },
    hasOriginal: lessonSeeds.some((l) => l.slug === lesson.slug),
    assets: ASSETS.map((a) => ({ symbol: a.symbol, name: a.name })),
  });
});

adminRouter.post("/lessons", async (req, res) => {
  const body = lessonSchema.parse(req.body);
  const { lessons } = await collections();
  if (await lessons.findOne({ slug: body.slug })) throw new HttpError(409, "A lesson with this web address already exists.");
  const last = await lessons.find({}).sort({ position: -1 }).limit(1).toArray();
  await lessons.insertOne({
    _id: newId(),
    ...body,
    // New lessons start hidden unless the admin chose to publish straight away.
    published: body.published ?? false,
    position: (last[0]?.position ?? 0) + 1,
    updatedAt: new Date(),
  });
  await audit(res, "lesson.create", body.title, { slug: body.slug });
  res.status(201).json({ ok: true, slug: body.slug });
});

adminRouter.put("/lessons/:slug", async (req, res) => {
  const slug = String(req.params.slug);
  const body = lessonSchema.parse(req.body);
  const { lessons } = await collections();
  const existing = await lessons.findOne({ slug });
  if (!existing) throw new HttpError(404, "Lesson not found.");
  if (body.slug !== slug && (await lessons.findOne({ slug: body.slug }))) {
    throw new HttpError(409, "Another lesson already uses that web address.");
  }
  await lessons.updateOne(
    { _id: existing._id },
    { $set: { ...body, published: body.published ?? existing.published !== false, updatedAt: new Date() } },
  );
  await audit(res, "lesson.update", body.title, { slug: body.slug, ...(body.slug !== slug ? { renamedFrom: slug } : {}) });
  res.json({ ok: true, slug: body.slug });
});

adminRouter.patch("/lessons/:slug/publish", async (req, res) => {
  const { published } = z.object({ published: z.boolean() }).parse(req.body);
  const { lessons } = await collections();
  const lesson = await lessons.findOne({ slug: String(req.params.slug) });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  await lessons.updateOne({ _id: lesson._id }, { $set: { published, updatedAt: new Date() } });
  await audit(res, published ? "lesson.publish" : "lesson.unpublish", lesson.title, { slug: lesson.slug });
  res.json({ ok: true });
});

adminRouter.post("/lessons/reorder", async (req, res) => {
  const { slugs } = z.object({ slugs: z.array(z.string()).min(1) }).parse(req.body);
  const { lessons } = await collections();
  const all = await lessons.find({}, { projection: { slug: 1 } }).toArray();
  if (all.length !== slugs.length || !all.every((l) => slugs.includes(l.slug))) {
    throw new HttpError(400, "The lesson list changed. Refresh and try again.");
  }
  await Promise.all(slugs.map((slug, i) => lessons.updateOne({ slug }, { $set: { position: i + 1 } })));
  await audit(res, "lesson.reorder", null, { order: slugs });
  res.json({ ok: true });
});

adminRouter.post("/lessons/:slug/restore", async (req, res) => {
  const seed = lessonSeeds.find((l) => l.slug === String(req.params.slug));
  if (!seed) throw new HttpError(404, "This lesson was created in the admin panel, so there's no original to restore.");
  const { lessons } = await collections();
  await lessons.updateOne(
    { slug: seed.slug },
    {
      $set: {
        title: seed.title,
        summary: seed.summary,
        minutes: seed.minutes,
        level: seed.level,
        content: seed.content,
        updatedAt: new Date(),
      },
    },
  );
  await audit(res, "lesson.restore", seed.title, { slug: seed.slug });
  res.json({ ok: true });
});

adminRouter.delete("/lessons/:slug", async (req, res) => {
  const c = await collections();
  const lesson = await c.lessons.findOne({ slug: String(req.params.slug) });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  await Promise.all([
    c.lessons.deleteOne({ _id: lesson._id }),
    c.progress.deleteMany({ lessonId: lesson._id }),
    c.events.deleteMany({ lessonId: lesson._id }),
  ]);
  await audit(res, "lesson.delete", lesson.title, { slug: lesson.slug });
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

const settingsSchema = z
  .object({
    signupsOpen: z.boolean(),
    guestModeEnabled: z.boolean(),
    freeLessons: z.number().int().min(0).max(50),
    startingNgn: z.number().min(0).max(1e9),
    startingUsd: z.number().min(0).max(1e7),
    tradeFee: z.number().min(0).max(0.2),
    hiddenSymbols: z.array(z.string()).refine((s) => s.every((x) => ASSETS.some((a) => a.symbol === x)), "Unknown company"),
    announcement: z.object({
      active: z.boolean(),
      text: z.string().trim().max(280),
      tone: z.enum(["info", "success", "warning"]),
      link: z.string().trim().max(300).nullable(),
    }),
    maintenance: z.object({ active: z.boolean(), message: z.string().trim().max(280) }),
  })
  .partial();

adminRouter.get("/settings", async (_req, res) => {
  res.json({
    settings: await getSettings(),
    defaults: DEFAULT_SETTINGS,
    assets: ASSETS.map((a) => ({ symbol: a.symbol, name: a.name, market: a.market, sector: a.sector })),
    officialRate: MARKET.officialRate,
  });
});

adminRouter.put("/settings", async (req, res) => {
  const patch = settingsSchema.parse(req.body);
  const admin = res.locals.user as UserDoc;
  const before = await getSettings();
  const saved = await saveSettings(patch, admin.name);
  const changed = Object.keys(patch).filter(
    (k) => JSON.stringify(before[k as keyof typeof before]) !== JSON.stringify(saved[k as keyof typeof saved]),
  );
  if (changed.length) await audit(res, "settings.update", null, Object.fromEntries(changed.map((k) => [k, saved[k as keyof typeof saved]])));
  res.json({ settings: saved });
});

/* ------------------------------------------------------------------ */
/* Activity log                                                        */
/* ------------------------------------------------------------------ */

adminRouter.get("/activity", async (req, res) => {
  const page = z.coerce.number().int().min(1).optional().parse(req.query.page) ?? 1;
  const { audit: log } = await collections();
  const items = await log
    .find({})
    .sort({ createdAt: -1 })
    .skip((page - 1) * 50)
    .limit(50)
    .toArray();
  res.json({ items: items.map(({ _id, ...a }) => ({ id: _id, ...a })), page });
});
