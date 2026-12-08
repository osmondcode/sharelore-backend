import { Router } from "express";
import { z } from "zod";
import { BUDGETS, CURRENCY_FOCUS, RISK_QUESTIONS, scoreRisk } from "../data/risk";
import { db } from "../db/client";
import { riskProfiles } from "../db/schema";
import { HttpError } from "../lib/errors";
import { requireAuth, userIdOf } from "../middleware/auth";
import { getRiskProfile } from "../services/risk";

export const riskRouter = Router();
riskRouter.use(requireAuth);

/** The questionnaire (points stay on the server). */
riskRouter.get("/questions", (_req, res) => {
  res.json({
    questions: RISK_QUESTIONS.map((q) => ({
      id: q.id,
      topic: q.topic,
      question: q.question,
      options: q.options.map(({ label, detail }) => ({ label, detail })),
    })),
  });
});

riskRouter.get("/", async (_req, res) => {
  res.json({ risk: await getRiskProfile(userIdOf(res)) });
});

const riskSchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)),
  monthlyBudget: z.enum(BUDGETS).default("not-sure"),
  currencyFocus: z.enum(CURRENCY_FOCUS).default("not-sure"),
});

riskRouter.put("/", async (req, res) => {
  const userId = userIdOf(res);
  const body = riskSchema.parse(req.body);
  if (body.answers.length !== RISK_QUESTIONS.length) {
    throw new HttpError(400, `Answer all ${RISK_QUESTIONS.length} questions.`);
  }
  const { score, percent, profile } = scoreRisk(body.answers);
  const data = {
    answers: JSON.stringify(body.answers),
    score,
    percent,
    profile,
    monthlyBudget: body.monthlyBudget,
    currencyFocus: body.currencyFocus,
    updatedAt: new Date(),
  };
  await db
    .insert(riskProfiles)
    .values({ userId, ...data })
    .onConflictDoUpdate({ target: riskProfiles.userId, set: data });
  res.json({ risk: await getRiskProfile(userId) });
});
