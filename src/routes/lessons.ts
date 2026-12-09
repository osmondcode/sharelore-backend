import { Router } from "express";
import { z } from "zod";
import { collections, newId } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { requireAuth, userIdOf } from "../middleware/auth";
import { rankFormats } from "../services/adaptive";
import { FORMATS, type LessonContent } from "../types/content";

export const lessonsRouter = Router();
lessonsRouter.use(requireAuth);

const PASS_MARK = 60;
/** Lessons an admin has unpublished are hidden from learners. */
export const PUBLISHED = { published: { $ne: false } } as const;

async function findLesson(slug: string) {
  const { lessons } = await collections();
  const lesson = await lessons.findOne({ slug, ...PUBLISHED });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  return { ...lesson, content: lesson.content as LessonContent };
}

/** Marks a lesson complete. With a quiz score, only a pass completes it; the best score is kept. */
async function recordProgress(userId: string, lessonId: string, quizScore?: number) {
  const { progress } = await collections();
  const existing = await progress.findOne({ userId, lessonId });
  const bestScore =
    quizScore === undefined ? (existing?.quizScore ?? null) : Math.max(quizScore, existing?.quizScore ?? 0);
  const completed = Boolean(existing?.completed) || quizScore === undefined || quizScore >= PASS_MARK;
  const now = new Date();
  const data = {
    completed,
    quizScore: bestScore,
    completedAt: existing?.completedAt ?? (completed ? now : null),
    updatedAt: now,
  };
  await progress.updateOne({ userId, lessonId }, { $set: data, $setOnInsert: { _id: newId() } }, { upsert: true });
  return data;
}

async function logEvent(userId: string, lessonId: string, format: string, action: string) {
  const { events } = await collections();
  await events.insertOne({ _id: newId(), userId, lessonId, format, action, createdAt: new Date() });
}

/** All lessons with this learner's progress. */
lessonsRouter.get("/", async (_req, res) => {
  const userId = userIdOf(res);
  const { lessons, progress } = await collections();
  const [all, mine] = await Promise.all([
    lessons.find(PUBLISHED, { projection: { content: 0 } }).sort({ position: 1 }).toArray(),
    progress.find({ userId }).toArray(),
  ]);
  const byLesson = new Map(mine.map((p) => [p.lessonId, p]));
  res.json({
    lessons: all.map((l, i) => ({
      slug: l.slug,
      order: i + 1,
      title: l.title,
      summary: l.summary,
      minutes: l.minutes,
      level: l.level,
      completed: byLesson.get(l._id)?.completed ?? false,
      quizScore: byLesson.get(l._id)?.quizScore ?? null,
    })),
  });
});

/** One lesson, with formats ordered for this learner. Quiz answers stay on the server. */
lessonsRouter.get("/:slug", async (req, res) => {
  const userId = userIdOf(res);
  const lesson = await findLesson(req.params.slug);
  const { lessons, progress } = await collections();
  const [ranking, mine, siblings] = await Promise.all([
    rankFormats(userId),
    progress.findOne({ userId, lessonId: lesson._id }),
    lessons.find(PUBLISHED, { projection: { slug: 1, title: 1, _id: 0 } }).sort({ position: 1 }).toArray(),
  ]);
  const index = siblings.findIndex((s) => s.slug === lesson.slug);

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
    formatOrder: ranking.map((r) => r.format),
    progress: { completed: mine?.completed ?? false, quizScore: mine?.quizScore ?? null },
    prev: siblings[index - 1] ?? null,
    next: siblings[index + 1] ?? null,
  });
});

const eventSchema = z.object({
  format: z.enum(FORMATS),
  action: z.enum(["opened", "completed", "skipped"]),
});

lessonsRouter.post("/:slug/events", async (req, res) => {
  const userId = userIdOf(res);
  const lesson = await findLesson(req.params.slug);
  const body = eventSchema.parse(req.body);
  await logEvent(userId, lesson._id, body.format, body.action);
  res.status(201).json({ ok: true });
});

const quizSchema = z.object({ answers: z.array(z.number().int().min(0)) });

/** Grades the quiz on the server. Also records a "completed" quiz event. */
lessonsRouter.post("/:slug/quiz", async (req, res) => {
  const userId = userIdOf(res);
  const lesson = await findLesson(req.params.slug);
  const { quiz } = lesson.content;
  const { answers } = quizSchema.parse(req.body);
  if (answers.length !== quiz.length) throw new HttpError(400, `Answer all ${quiz.length} questions.`);

  const results = quiz.map((q, i) => ({
    correct: answers[i] === q.answer,
    answer: q.answer,
    explanation: q.explanation,
  }));
  const score = Math.round((results.filter((r) => r.correct).length / quiz.length) * 100);
  const progress = await recordProgress(userId, lesson._id, score);
  await logEvent(userId, lesson._id, "quiz", "completed");

  res.json({ score, passed: score >= PASS_MARK, passMark: PASS_MARK, results, completed: progress.completed });
});

lessonsRouter.post("/:slug/complete", async (req, res) => {
  const userId = userIdOf(res);
  const lesson = await findLesson(req.params.slug);
  const progress = await recordProgress(userId, lesson._id);
  res.json({ completed: progress.completed });
});
