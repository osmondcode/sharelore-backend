import { collections } from "../db/mongo";
import { FORMATS, type Format } from "../types/content";

export type FormatScore = { format: Format; score: number; completed: number; skipped: number };

const WEIGHTS = { completed: 1.5, skipped: -1 };
const RECENT_EVENTS = 60;

export function cleanFormats(list: unknown): Format[] {
  return Array.isArray(list) ? list.filter((f): f is Format => FORMATS.includes(f as Format)) : [];
}

/**
 * Orders formats for a learner: what they said they like (onboarding) plus
 * what they actually finish or skip. Behaviour counts more as it builds up.
 */
export async function rankFormats(userId: string): Promise<FormatScore[]> {
  const { preferences, events } = await collections();
  const [pref, recent] = await Promise.all([
    preferences.findOne({ userId }),
    events
      .find({ userId, action: { $in: ["completed", "skipped"] } }, { projection: { format: 1, action: 1 } })
      .sort({ createdAt: -1 })
      .limit(RECENT_EVENTS)
      .toArray(),
  ]);

  const stated = cleanFormats(pref?.formats);

  const scores = FORMATS.map((format) => {
    const rank = stated.indexOf(format);
    const base = rank === -1 ? 0.5 : FORMATS.length - rank;
    const completed = recent.filter((e) => e.format === format && e.action === "completed").length;
    const skipped = recent.filter((e) => e.format === format && e.action === "skipped").length;
    const score = base + completed * WEIGHTS.completed + skipped * WEIGHTS.skipped;
    return { format, score: Math.round(score * 10) / 10, completed, skipped };
  });

  return scores.sort((a, b) => b.score - a.score);
}
