import { Router } from "express";
import { z } from "zod";
import { ASSETS } from "../data/market";
import { collections } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { companyView } from "../services/company";
import { fxAt, priceSeries } from "../services/simulation";
import { getSettings } from "../services/settings";
import { FORMATS, type LessonContent } from "../types/content";
import { PUBLISHED } from "./lessons";

/**
 * Guest preview: no account needed. Guests can open the first lessons, take their quizzes
 * (graded but not saved) and browse the practice market. Trading, saved progress, adaptive
 * format ordering and the rest of the lessons need an account.
 */
export const previewRouter = Router();

// Admins can switch guest mode off in the admin panel.
previewRouter.use(async (_req, _res, next) => {
  if (!(await getSettings()).guestModeEnabled) {
    throw new HttpError(403, "Create a free account to explore Sharelore.");
  }
  next();
});

/** Published lessons in order; guests may open the first `freeLessons` of them. */
async function publishedLessons() {
  const { lessons } = await collections();
  const [all, settings] = await Promise.all([
    lessons.find(PUBLISHED, { projection: { content: 0 } }).sort({ position: 1 }).toArray(),
    getSettings(),
  ]);
  return { all, free: settings.freeLessons };
}
/** Every guest sees the same simulated market. */
const GUEST_SEED = "sharelore-guest-preview";
const PASS_MARK = 60;

async function findFreeLesson(slug: string) {
  const { lessons } = await collections();
  const lesson = await lessons.findOne({ slug, ...PUBLISHED });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  const { all, free } = await publishedLessons();
  if (all.findIndex((l) => l.slug === slug) >= free) {
    throw new HttpError(403, "Create a free account to open this lesson.");
  }
  return { ...lesson, content: lesson.content as LessonContent };
}

previewRouter.get("/lessons", async (_req, res) => {
  const { all, free } = await publishedLessons();
  res.json({
    freeLessons: free,
    lessons: all.map((l, i) => ({
      slug: l.slug,
      order: i + 1,
      title: l.title,
      summary: l.summary,
      minutes: l.minutes,
      level: l.level,
      completed: false,
      quizScore: null,
      locked: i >= free,
    })),
  });
});

previewRouter.get("/lessons/:slug", async (req, res) => {
  const lesson = await findFreeLesson(req.params.slug);
  const { all: siblings, free } = await publishedLessons();
  const index = siblings.findIndex((s) => s.slug === lesson.slug);
  const link = (i: number) => {
    const s = siblings[i];
    return s ? { slug: s.slug, title: s.title, locked: i >= free } : null;
  };

  res.json({
    lesson: {
      slug: lesson.slug,
      order: index + 1,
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
    prev: link(index - 1),
    next: link(index + 1),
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
previewRouter.get("/market", async (_req, res) => {
  const fx = fxAt(GUEST_SEED, 0);
  const settings = await getSettings();
  res.json({
    fx,
    startingNgn: settings.startingNgn,
    startingUsd: settings.startingUsd,
    tradeFee: settings.tradeFee,
    assets: ASSETS.filter((a) => !settings.hiddenSymbols.includes(a.symbol)).map((a) => {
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
