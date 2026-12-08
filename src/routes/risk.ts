import { Router } from "express";
import { z } from "zod";
import { BUDGETS, CURRENCY_FOCUS, RISK_QUESTIONS, scoreRisk } from "../data/risk";
import { collections, newId } from "../db/mongo";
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
  const { risk } = await collections();
  await risk.updateOne(
    { userId },
    {
      $set: {
        answers: body.answers,
        score,
        percent,
        profile,
        monthlyBudget: body.monthlyBudget,
        currencyFocus: body.currencyFocus,
        updatedAt: new Date(),
      },
      $setOnInsert: { _id: newId() },
    },
    { upsert: true },
  );
  res.json({ risk: await getRiskProfile(userId) });
});

/**
 * Starting a retake clears the current profile. Until the learner finishes the
 * questions again they count as not onboarded and are sent back to onboarding.
 */
riskRouter.delete("/", async (_req, res) => {
  const { risk } = await collections();
  await risk.deleteOne({ userId: userIdOf(res) });
  res.json({ ok: true });
});
