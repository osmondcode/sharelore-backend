import { and, asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client";
import { formatEvents, lessonProgress, lessons } from "../db/schema";
import { HttpError } from "../lib/errors";
import { requireAuth, userIdOf } from "../middleware/auth";
import { rankFormats } from "../services/adaptive";
import { FORMATS, type LessonContent } from "../types/content";

export const lessonsRouter = Router();
lessonsRouter.use(requireAuth);

const PASS_MARK = 60;

async function findLesson(slug: string) {
  const [lesson] = await db.select().from(lessons).where(eq(lessons.slug, slug));
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  return lesson;
}

async function progressFor(userId: string, lessonId: string) {
  const [row] = await db
    .select()
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessonId)));
  return row;
}

/** Marks a lesson complete. With a quiz score, only a pass completes it; the best score is kept. */
async function recordProgress(userId: string, lessonId: string, quizScore?: number) {
  const existing = await progressFor(userId, lessonId);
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
  await db
    .insert(lessonProgress)
    .values({ userId, lessonId, ...data })
    .onConflictDoUpdate({ target: [lessonProgress.userId, lessonProgress.lessonId], set: data });
  return data;
}

/** All lessons with this learner's progress. */
lessonsRouter.get("/", async (_req, res) => {
  const userId = userIdOf(res);
  const all = await db.select().from(lessons).orderBy(asc(lessons.position));
  const progress = await db.select().from(lessonProgress).where(eq(lessonProgress.userId, userId));
  const byLesson = new Map(progress.map((p) => [p.lessonId, p]));
  res.json({
    lessons: all.map((l) => ({
      slug: l.slug,
      order: l.position,
      title: l.title,
      summary: l.summary,
      minutes: l.minutes,
      level: l.level,
      completed: byLesson.get(l.id)?.completed ?? false,
      quizScore: byLesson.get(l.id)?.quizScore ?? null,
    })),
  });
});

/** One lesson, with formats ordered for this learner. Quiz answers stay on the server. */
lessonsRouter.get("/:slug", async (req, res) => {
  const userId = userIdOf(res);
  const lesson = await findLesson(req.params.slug);
  const content = JSON.parse(lesson.content) as LessonContent;
  const ranking = await rankFormats(userId);
  const progress = await progressFor(userId, lesson.id);
  const siblings = await db
    .select({ slug: lessons.slug, title: lessons.title })
    .from(lessons)
    .orderBy(asc(lessons.position));
  const index = siblings.findIndex((s) => s.slug === lesson.slug);

  res.json({
    lesson: {
      slug: lesson.slug,
      order: lesson.position,
      title: lesson.title,
      summary: lesson.summary,
      minutes: lesson.minutes,
      level: lesson.level,
      content: {
        ...content,
        quiz: content.quiz.map(({ question, options }) => ({ question, options })),
      },
    },
    formatOrder: ranking.map((r) => r.format),
    progress: { completed: progress?.completed ?? false, quizScore: progress?.quizScore ?? null },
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
  await db.insert(formatEvents).values({ userId, lessonId: lesson.id, ...body });
  res.status(201).json({ ok: true });
});

const quizSchema = z.object({ answers: z.array(z.number().int().min(0)) });

/** Grades the quiz on the server. Also records a "completed" quiz event. */
lessonsRouter.post("/:slug/quiz", async (req, res) => {
  const userId = userIdOf(res);
  const lesson = await findLesson(req.params.slug);
  const { quiz } = JSON.parse(lesson.content) as LessonContent;
  const { answers } = quizSchema.parse(req.body);
  if (answers.length !== quiz.length) throw new HttpError(400, `Answer all ${quiz.length} questions.`);

  const results = quiz.map((q, i) => ({
    correct: answers[i] === q.answer,
    answer: q.answer,
    explanation: q.explanation,
  }));
  const score = Math.round((results.filter((r) => r.correct).length / quiz.length) * 100);
  const progress = await recordProgress(userId, lesson.id, score);
  await db.insert(formatEvents).values({ userId, lessonId: lesson.id, format: "quiz", action: "completed" });

  res.json({ score, passed: score >= PASS_MARK, passMark: PASS_MARK, results, completed: progress.completed });
});

lessonsRouter.post("/:slug/complete", async (req, res) => {
  const userId = userIdOf(res);
  const lesson = await findLesson(req.params.slug);
  const progress = await recordProgress(userId, lesson.id);
  res.json({ completed: progress.completed });
});
