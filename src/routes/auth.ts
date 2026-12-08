import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client";
import { learningPreferences, users } from "../db/schema";
import { HttpError } from "../lib/errors";
import { requireAuth, signToken, userIdOf } from "../middleware/auth";
import { parseFormats } from "../services/adaptive";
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
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new HttpError(401, "Account not found.");
  const [pref] = await db.select().from(learningPreferences).where(eq(learningPreferences.userId, userId));
  const risk = await getRiskProfile(userId);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    // Onboarding covers both how they learn and their risk comfort.
    onboarded: Boolean(pref && risk),
    risk: risk ? { profile: risk.profile, label: risk.label, percent: risk.percent } : null,
    preference: pref
      ? { formats: parseFormats(pref.formats), experience: pref.experience, goal: pref.goal }
      : null,
  };
}

authRouter.post("/signup", async (req, res) => {
  const body = signupSchema.parse(req.body);
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email));
  if (exists) throw new HttpError(409, "An account with this email already exists.");

  const [user] = await db
    .insert(users)
    .values({ name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 10) })
    .returning({ id: users.id });
  res.status(201).json({ token: signToken(user.id), user: await publicUser(user.id) });
});

authRouter.post("/login", async (req, res) => {
  const body = loginSchema.parse(req.body);
  const [user] = await db.select().from(users).where(eq(users.email, body.email));
  const ok = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
  if (!user || !ok) throw new HttpError(401, "Email or password is incorrect.");
  res.json({ token: signToken(user.id), user: await publicUser(user.id) });
});

authRouter.get("/me", requireAuth, async (_req, res) => {
  res.json({ user: await publicUser(userIdOf(res)) });
});
