import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { collections, newId } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { requireAuth, signToken, userIdOf } from "../middleware/auth";
import { cleanFormats } from "../services/adaptive";
import { getRiskProfile } from "../services/risk";

export const authRouter = Router();

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email"));

const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  email,
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
});

const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

async function publicUser(userId: string) {
  const { users, preferences } = await collections();
  const user = await users.findOne({ _id: userId });
  if (!user) throw new HttpError(401, "Account not found.");
  const [pref, risk] = await Promise.all([preferences.findOne({ userId }), getRiskProfile(userId)]);
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    isAdmin: config.adminEmails.includes(user.email.toLowerCase()),
    // Onboarding covers both how they learn and their risk comfort.
    onboarded: Boolean(pref && risk),
    risk: risk ? { profile: risk.profile, label: risk.label, percent: risk.percent } : null,
    preference: pref ? { formats: cleanFormats(pref.formats), experience: pref.experience, goal: pref.goal } : null,
  };
}

authRouter.post("/signup", async (req, res) => {
  const body = signupSchema.parse(req.body);
  const { users } = await collections();
  const id = newId();
  try {
    await users.insertOne({
      _id: id,
      name: body.name,
      email: body.email,
      passwordHash: await bcrypt.hash(body.password, 10),
      createdAt: new Date(),
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new HttpError(409, "An account with this email already exists.");
    throw err;
  }
  res.status(201).json({ token: signToken(id), user: await publicUser(id) });
});

authRouter.post("/login", async (req, res) => {
  const body = loginSchema.parse(req.body);
  const { users } = await collections();
  const user = await users.findOne({ email: body.email });
  const ok = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
  if (!user || !ok) throw new HttpError(401, "Email or password is incorrect.");
  res.json({ token: signToken(user._id), user: await publicUser(user._id) });
});

authRouter.get("/me", requireAuth, async (_req, res) => {
  res.json({ user: await publicUser(userIdOf(res)) });
});

/**
 * Permanently deletes the account and everything linked to it.
 * Needs the password and the typed phrase "delete my account".
 */
authRouter.delete("/me", requireAuth, async (req, res) => {
  const body = z.object({ password: z.string().min(1, "Enter your password"), confirmText: z.string() }).parse(req.body);
  if (body.confirmText.trim().toLowerCase() !== "delete my account") {
    throw new HttpError(400, 'Type "delete my account" to confirm.');
  }
  const userId = userIdOf(res);
  const c = await collections();
  const user = await c.users.findOne({ _id: userId });
  if (!user) throw new HttpError(404, "Account not found.");
  if (!(await bcrypt.compare(body.password, user.passwordHash))) throw new HttpError(403, "That password is incorrect.");

  const wallet = await c.wallets.findOne({ userId });
  if (wallet) {
    await c.trades.deleteMany({ walletId: wallet._id });
    await c.holdings.deleteMany({ walletId: wallet._id });
    await c.wallets.deleteOne({ _id: wallet._id });
  }
  await Promise.all([
    c.preferences.deleteMany({ userId }),
    c.progress.deleteMany({ userId }),
    c.events.deleteMany({ userId }),
    c.risk.deleteMany({ userId }),
    c.pins.deleteMany({ userId }),
    c.feedback.deleteMany({ userId }),
  ]);
  await c.users.deleteOne({ _id: userId });
  res.json({ ok: true });
});
