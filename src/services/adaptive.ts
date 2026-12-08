import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import { formatEvents, learningPreferences } from "../db/schema";
import { FORMATS, type Format } from "../types/content";

export type FormatScore = { format: Format; score: number; completed: number; skipped: number };

const WEIGHTS = { completed: 1.5, skipped: -1 };
const RECENT_EVENTS = 60;

export function parseFormats(raw: string | null | undefined): Format[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((f): f is Format => FORMATS.includes(f as Format)) : [];
  } catch {
    return [];
  }
}

/**
 * Orders formats for a learner: what they said they like (onboarding) plus
 * what they actually finish or skip. Behaviour counts more as it builds up.
 */
export async function rankFormats(userId: string): Promise<FormatScore[]> {
  const [pref] = await db.select().from(learningPreferences).where(eq(learningPreferences.userId, userId));
  const events = await db
    .select({ format: formatEvents.format, action: formatEvents.action })
    .from(formatEvents)
    .where(and(eq(formatEvents.userId, userId), inArray(formatEvents.action, ["completed", "skipped"])))
    .orderBy(desc(formatEvents.createdAt))
    .limit(RECENT_EVENTS);

  const stated = parseFormats(pref?.formats);

  const scores = FORMATS.map((format) => {
    const rank = stated.indexOf(format);
    const base = rank === -1 ? 0.5 : FORMATS.length - rank;
    const completed = events.filter((e) => e.format === format && e.action === "completed").length;
    const skipped = events.filter((e) => e.format === format && e.action === "skipped").length;
    const score = base + completed * WEIGHTS.completed + skipped * WEIGHTS.skipped;
    return { format, score: Math.round(score * 10) / 10, completed, skipped };
  });

  return scores.sort((a, b) => b.score - a.score);
}
