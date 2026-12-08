import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client";
import { learningPreferences } from "../db/schema";
import { requireAuth, userIdOf } from "../middleware/auth";
import { parseFormats, rankFormats } from "../services/adaptive";
import { FORMATS } from "../types/content";

export const preferencesRouter = Router();
preferencesRouter.use(requireAuth);

const preferenceSchema = z.object({
  formats: z
    .array(z.enum(FORMATS))
    .min(1, "Pick at least one way you like to learn")
    .refine((list) => new Set(list).size === list.length, "Each format can only appear once"),
  experience: z.enum(["new", "some", "experienced"]).default("new"),
  goal: z.enum(["learn", "first-investment", "grow-savings", "teach-others"]).default("learn"),
});

preferencesRouter.get("/", async (_req, res) => {
  const userId = userIdOf(res);
  const [pref] = await db.select().from(learningPreferences).where(eq(learningPreferences.userId, userId));
  res.json({
    preference: pref
      ? { formats: parseFormats(pref.formats), experience: pref.experience, goal: pref.goal }
      : null,
    ranking: await rankFormats(userId),
  });
});

preferencesRouter.put("/", async (req, res) => {
  const userId = userIdOf(res);
  const body = preferenceSchema.parse(req.body);
  const data = {
    formats: JSON.stringify(body.formats),
    experience: body.experience,
    goal: body.goal,
    updatedAt: new Date(),
  };
  await db
    .insert(learningPreferences)
    .values({ userId, ...data })
    .onConflictDoUpdate({ target: learningPreferences.userId, set: data });
  res.json({ preference: body, ranking: await rankFormats(userId) });
});
