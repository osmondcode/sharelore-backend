import { MARKET } from "../data/market";
import type { SettingsDoc } from "../db/models";
import { collections } from "../db/mongo";

export const DEFAULT_SETTINGS: Omit<SettingsDoc, "_id" | "updatedAt" | "updatedBy"> = {
  signupsOpen: true,
  guestModeEnabled: true,
  freeLessons: 2,
  startingNgn: MARKET.startingNgn,
  startingUsd: MARKET.startingUsd,
  tradeFee: MARKET.tradeFee,
  hiddenSymbols: [],
  announcement: { active: false, text: "", tone: "info", link: null },
  maintenance: { active: false, message: "Sharelore is getting an upgrade. We'll be back shortly." },
};

export type AppSettings = typeof DEFAULT_SETTINGS & { updatedAt: Date | null; updatedBy: string | null };

// Short in-memory cache so every request doesn't read the settings document.
// (On Vercel each instance has its own cache; changes reach all of them within a few seconds.)
const TTL_MS = 5_000;
let cached: { value: AppSettings; at: number } | null = null;

export async function getSettings(): Promise<AppSettings> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const { settings } = await collections();
  const doc = await settings.findOne({ _id: "app" });
  const value: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(doc ?? {}),
    announcement: { ...DEFAULT_SETTINGS.announcement, ...(doc?.announcement ?? {}) },
    maintenance: { ...DEFAULT_SETTINGS.maintenance, ...(doc?.maintenance ?? {}) },
    updatedAt: doc?.updatedAt ?? null,
    updatedBy: doc?.updatedBy ?? null,
  };
  delete (value as Partial<SettingsDoc>)._id;
  cached = { value, at: Date.now() };
  return value;
}

export async function saveSettings(patch: Partial<typeof DEFAULT_SETTINGS>, adminName: string) {
  const { settings } = await collections();
  const current = await getSettings();
  const next = {
    ...current,
    ...patch,
    announcement: { ...current.announcement, ...(patch.announcement ?? {}) },
    maintenance: { ...current.maintenance, ...(patch.maintenance ?? {}) },
    updatedAt: new Date(),
    updatedBy: adminName,
  };
  await settings.updateOne({ _id: "app" }, { $set: next }, { upsert: true });
  cached = null;
  return getSettings();
}

/** What every visitor (signed in or not) is allowed to know. */
export function publicSettings(s: AppSettings) {
  return {
    signupsOpen: s.signupsOpen,
    guestModeEnabled: s.guestModeEnabled,
    freeLessons: s.freeLessons,
    startingNgn: s.startingNgn,
    startingUsd: s.startingUsd,
    tradeFee: s.tradeFee,
    announcement: s.announcement.active && s.announcement.text ? s.announcement : null,
    maintenance: s.maintenance.active ? { message: s.maintenance.message } : null,
  };
}
