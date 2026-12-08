import { Router } from "express";
import { z } from "zod";
import { collections, newId } from "../db/mongo";
import { requireAuth, userIdOf } from "../middleware/auth";
import { cleanFormats, rankFormats } from "../services/adaptive";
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
  const { preferences } = await collections();
  const pref = await preferences.findOne({ userId });
  res.json({
    preference: pref ? { formats: cleanFormats(pref.formats), experience: pref.experience, goal: pref.goal } : null,
    ranking: await rankFormats(userId),
  });
});

preferencesRouter.put("/", async (req, res) => {
  const userId = userIdOf(res);
  const body = preferenceSchema.parse(req.body);
  const { preferences } = await collections();
  await preferences.updateOne(
    { userId },
    {
      $set: { formats: body.formats, experience: body.experience, goal: body.goal, updatedAt: new Date() },
      $setOnInsert: { _id: newId() },
    },
    { upsert: true },
  );
  res.json({ preference: body, ranking: await rankFormats(userId) });
});
