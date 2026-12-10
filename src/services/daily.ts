import { DAILY_BANK } from "../data/dailyBank";
import type { StreakDoc, UserDoc } from "../db/models";
import { collections } from "../db/mongo";
import type { LessonContent } from "../types/content";

/** How many questions are in each day's quiz. */
export const DAILY_QUESTIONS = 5;
/** The streak flame changes look every this many days in a row. */
export const TIER_DAYS = 15;
export const DEFAULT_TIMEZONE = "Africa/Lagos";

/* ---------------- Dates in the learner's own time zone ---------------- */

export function validTimezone(tz: unknown): string | null {
  if (typeof tz !== "string" || !tz || tz.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

/** "YYYY-MM-DD" for `date` as seen in `tz`. */
export function dayKey(tz: string, date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** The calendar day before "YYYY-MM-DD". */
export function previousDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function timezoneOf(user: Pick<UserDoc, "timezone"> | null | undefined) {
  return validTimezone(user?.timezone) ?? DEFAULT_TIMEZONE;
}

/* ---------------- Picking today's questions ---------------- */

export type DailyQuestion = {
  id: string;
  topic: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
};

// Small deterministic random generator so everyone gets the same quiz on the same date.
function seededRandom(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Every possible daily question: the extra bank plus every published lesson's quiz. */
async function questionPool(): Promise<DailyQuestion[]> {
  const { lessons } = await collections();
  const published = await lessons.find({ published: { $ne: false } }).sort({ position: 1 }).toArray();
  const fromLessons = published.flatMap((l) =>
    (l.content as LessonContent).quiz.map((q, i) => ({
      id: `${l.slug}#${i}`,
      topic: l.title,
      question: q.question,
      options: q.options,
      answer: q.answer,
      explanation: q.explanation,
    })),
  );
  return [...DAILY_BANK, ...fromLessons];
}

/** The same 5 questions for everyone on a given date, mixing topics. */
export async function questionsFor(day: string): Promise<DailyQuestion[]> {
  const pool = await questionPool();
  const rand = seededRandom(`sharelore-daily-${day}`);
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  // Prefer different topics so a day isn't five questions on the same thing.
  const picked: DailyQuestion[] = [];
  const topics = new Set<string>();
  for (const q of shuffled) {
    if (picked.length >= DAILY_QUESTIONS) break;
    if (!topics.has(q.topic)) {
      picked.push(q);
      topics.add(q.topic);
    }
  }
  for (const q of shuffled) {
    if (picked.length >= DAILY_QUESTIONS) break;
    if (!picked.includes(q)) picked.push(q);
  }
  return picked;
}

/* ---------------- Streaks ---------------- */

export type StreakView = {
  current: number;
  longest: number;
  totalDays: number;
  doneToday: boolean;
  /** Streak is alive but today's quiz isn't done yet */
  atRisk: boolean;
  tier: number;
  daysToNextTier: number;
  today: string;
};

/** The streak as it stands right now: a streak whose last day was before yesterday has ended. */
export function viewStreak(doc: StreakDoc | null, today: string): StreakView {
  const yesterday = previousDay(today);
  const alive = Boolean(doc?.lastDay && (doc.lastDay === today || doc.lastDay === yesterday));
  const current = alive ? (doc?.current ?? 0) : 0;
  const doneToday = doc?.lastDay === today;
  return {
    current,
    longest: doc?.longest ?? 0,
    totalDays: doc?.totalDays ?? 0,
    doneToday,
    atRisk: current > 0 && !doneToday,
    tier: Math.floor(current / TIER_DAYS),
    daysToNextTier: TIER_DAYS - (current % TIER_DAYS),
    today,
  };
}

/** Counts today's quiz towards the streak (only once per day). */
export async function recordDay(userId: string, today: string) {
  const { streaks } = await collections();
  const doc = await streaks.findOne({ _id: userId });
  if (doc?.lastDay === today) return { doc, extended: false };
  const continues = doc?.lastDay === previousDay(today);
  const current = continues ? (doc?.current ?? 0) + 1 : 1;
  const next: StreakDoc = {
    _id: userId,
    current,
    longest: Math.max(doc?.longest ?? 0, current),
    lastDay: today,
    totalDays: (doc?.totalDays ?? 0) + 1,
    updatedAt: new Date(),
  };
  await streaks.updateOne({ _id: userId }, { $set: next }, { upsert: true });
  return { doc: next, extended: true };
}
