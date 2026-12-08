import { Router } from "express";
import { z } from "zod";
import { ASSETS, MARKET } from "../data/market";
import { collections } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { companyView } from "../services/company";
import { fxAt, priceSeries } from "../services/simulation";
import { FORMATS, type LessonContent } from "../types/content";

/**
 * Guest preview: no account needed. Guests can open the first lessons, take their quizzes
 * (graded but not saved) and browse the practice market. Trading, saved progress, adaptive
 * format ordering and the rest of the lessons need an account.
 */
export const previewRouter = Router();

/** How many lessons guests can open before they're asked to sign up. */
export const FREE_LESSONS = 2;
/** Every guest sees the same simulated market. */
const GUEST_SEED = "sharelore-guest-preview";
const PASS_MARK = 60;

async function findFreeLesson(slug: string) {
  const { lessons } = await collections();
  const lesson = await lessons.findOne({ slug });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  if (lesson.position > FREE_LESSONS) {
    throw new HttpError(403, "Create a free account to open this lesson.");
  }
  return { ...lesson, content: lesson.content as LessonContent };
}

previewRouter.get("/lessons", async (_req, res) => {
  const { lessons } = await collections();
  const all = await lessons.find({}, { projection: { content: 0 } }).sort({ position: 1 }).toArray();
  res.json({
    freeLessons: FREE_LESSONS,
    lessons: all.map((l) => ({
      slug: l.slug,
      order: l.position,
      title: l.title,
      summary: l.summary,
      minutes: l.minutes,
      level: l.level,
      completed: false,
      quizScore: null,
      locked: l.position > FREE_LESSONS,
    })),
  });
});

previewRouter.get("/lessons/:slug", async (req, res) => {
  const lesson = await findFreeLesson(req.params.slug);
  const { lessons } = await collections();
  const siblings = await lessons
    .find({}, { projection: { slug: 1, title: 1, position: 1, _id: 0 } })
    .sort({ position: 1 })
    .toArray();
  const index = siblings.findIndex((s) => s.slug === lesson.slug);
  const link = (s: (typeof siblings)[number] | undefined) =>
    s ? { slug: s.slug, title: s.title, locked: s.position > FREE_LESSONS } : null;

  res.json({
    lesson: {
      slug: lesson.slug,
      order: lesson.position,
      title: lesson.title,
      summary: lesson.summary,
      minutes: lesson.minutes,
      level: lesson.level,
      content: {
        ...lesson.content,
        quiz: lesson.content.quiz.map(({ question, options }) => ({ question, options })),
      },
    },
    // Guests get the standard order; the adaptive order needs an account to learn from.
    formatOrder: [...FORMATS],
    progress: { completed: false, quizScore: null },
    prev: link(siblings[index - 1]),
    next: link(siblings[index + 1]),
  });
});

/** Graded like the real quiz, but nothing is saved. */
previewRouter.post("/lessons/:slug/quiz", async (req, res) => {
  const lesson = await findFreeLesson(req.params.slug);
  const { quiz } = lesson.content;
  const { answers } = z.object({ answers: z.array(z.number().int().min(0)) }).parse(req.body);
  if (answers.length !== quiz.length) throw new HttpError(400, `Answer all ${quiz.length} questions.`);
  const results = quiz.map((q, i) => ({ correct: answers[i] === q.answer, answer: q.answer, explanation: q.explanation }));
  const score = Math.round((results.filter((r) => r.correct).length / quiz.length) * 100);
  res.json({ score, passed: score >= PASS_MARK, passMark: PASS_MARK, results, completed: false });
});

/** The practice market as a guest sees it: live-looking prices, no wallet. */
previewRouter.get("/market", (_req, res) => {
  const fx = fxAt(GUEST_SEED, 0);
  res.json({
    fx,
    startingNgn: MARKET.startingNgn,
    startingUsd: MARKET.startingUsd,
    tradeFee: MARKET.tradeFee,
    assets: ASSETS.map((a) => {
      const series = priceSeries(a, GUEST_SEED, -30, 0);
      const price = series[series.length - 1].price;
      const monthAgo = series[0].price;
      return {
        symbol: a.symbol,
        name: a.name,
        exchange: a.exchange,
        market: a.market,
        currency: a.currency,
        sector: a.sector,
        description: a.description,
        price,
        changePct: ((price - monthAgo) / monthAgo) * 100,
        dividendYield: a.dividendYield,
      };
    }),
  });
});

previewRouter.get("/companies/:symbol", (req, res) => {
  res.json({ ...companyView(req.params.symbol, GUEST_SEED, 0), position: null, trades: [] });
});
