import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { UserDoc } from "../db/models";
import { collections, newId } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { requireAuth, userIdOf } from "../middleware/auth";
import { DAILY_QUESTIONS, TIER_DAYS, dayKey, questionsFor, recordDay, timezoneOf, validTimezone, viewStreak } from "../services/daily";

/**
 * The daily quiz: 5 short questions a day, the same for everyone on the same date.
 * Finishing it (any score) keeps the learner's streak going.
 */
export const dailyRouter = Router();
dailyRouter.use(requireAuth);

/** Uses the device's time zone (sent as X-Timezone) and remembers it for reminders. */
async function todayFor(req: Request, res: Response) {
  const user = res.locals.user as UserDoc;
  const fromDevice = validTimezone(req.header("x-timezone"));
  if (fromDevice && fromDevice !== user.timezone) {
    const { users } = await collections();
    await users.updateOne({ _id: user._id }, { $set: { timezone: fromDevice } });
    user.timezone = fromDevice;
  }
  const tz = timezoneOf(user);
  return { tz, today: dayKey(tz) };
}

dailyRouter.get("/", async (req, res) => {
  const userId = userIdOf(res);
  const { today } = await todayFor(req, res);
  const { streaks, daily } = await collections();
  const [streak, attempt, questions] = await Promise.all([
    streaks.findOne({ _id: userId }),
    daily.findOne({ userId, day: today }),
    questionsFor(today),
  ]);
  res.json({
    day: today,
    streak: viewStreak(streak, today),
    tierDays: TIER_DAYS,
    // Answers are only included once today's quiz is done.
    questions: questions.map(({ answer, explanation, ...q }) => (attempt ? { ...q, answer, explanation } : q)),
    result: attempt ? { score: attempt.score, correct: attempt.correct, total: attempt.total } : null,
  });
});

/** Just the streak, for the header flame. */
dailyRouter.get("/streak", async (req, res) => {
  const { today } = await todayFor(req, res);
  const { streaks } = await collections();
  res.json({ streak: viewStreak(await streaks.findOne({ _id: userIdOf(res) }), today), tierDays: TIER_DAYS });
});

dailyRouter.post("/submit", async (req, res) => {
  const userId = userIdOf(res);
  const { answers } = z.object({ answers: z.array(z.number().int().min(0)).length(DAILY_QUESTIONS) }).parse(req.body);
  const { today } = await todayFor(req, res);
  const { daily, streaks } = await collections();

  const questions = await questionsFor(today);
  const results = questions.map((q, i) => ({ correct: answers[i] === q.answer, answer: q.answer, explanation: q.explanation }));
  const correct = results.filter((r) => r.correct).length;
  const score = Math.round((correct / questions.length) * 100);

  const before = viewStreak(await streaks.findOne({ _id: userId }), today);
  const alreadyDone = new HttpError(409, "You've already done today's quiz. Come back tomorrow for a new one!");
  if (await daily.findOne({ userId, day: today })) throw alreadyDone;
  try {
    await daily.insertOne({ _id: newId(), userId, day: today, score, correct, total: questions.length, createdAt: new Date() });
  } catch (err) {
    // Two taps at once: the other request already saved today's attempt.
    if ((err as { code?: number }).code === 11000) throw alreadyDone;
    throw err;
  }

  const { doc } = await recordDay(userId, today);
  const after = viewStreak(doc, today);
  res.json({
    score,
    correct,
    total: questions.length,
    results,
    streak: after,
    // A new flame colour unlocks every TIER_DAYS days in a row.
    newTier: after.tier > before.tier,
    newRecord: after.current > before.longest && after.current > 1,
  });
});
