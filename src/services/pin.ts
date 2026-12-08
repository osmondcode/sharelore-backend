import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { practicePins } from "../db/schema";
import { HttpError } from "../lib/errors";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export const PIN_PATTERN = /^\d{4}$/;

async function findPin(userId: string) {
  const [row] = await db.select().from(practicePins).where(eq(practicePins.userId, userId));
  return row;
}

export async function hasPin(userId: string) {
  return Boolean(await findPin(userId));
}

/** Creates the PIN, or changes it when the current PIN is given. */
export async function setPin(userId: string, pin: string, currentPin?: string) {
  const existing = await findPin(userId);
  if (existing) {
    if (!currentPin) throw new HttpError(400, "Enter your current PIN to change it.");
    await verifyPin(userId, currentPin);
  }
  const data = { pinHash: await bcrypt.hash(pin, 10), failedAttempts: 0, lockedUntil: null, updatedAt: new Date() };
  await db
    .insert(practicePins)
    .values({ userId, ...data })
    .onConflictDoUpdate({ target: practicePins.userId, set: data });
}

/**
 * Throws if the PIN is wrong. After 5 wrong tries in a row the PIN is locked
 * for 15 minutes, so it can't be guessed.
 */
export async function verifyPin(userId: string, pin: string) {
  const row = await findPin(userId);
  if (!row) throw new HttpError(400, "Create a transaction PIN first.");

  if (row.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
    const minutes = Math.ceil((row.lockedUntil.getTime() - Date.now()) / 60000);
    throw new HttpError(429, `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }

  const ok = await bcrypt.compare(pin, row.pinHash);
  if (ok) {
    if (row.failedAttempts > 0) {
      await db.update(practicePins).set({ failedAttempts: 0, lockedUntil: null }).where(eq(practicePins.id, row.id));
    }
    return;
  }

  const attempts = row.failedAttempts + 1;
  const locked = attempts >= MAX_ATTEMPTS;
  await db
    .update(practicePins)
    .set({
      failedAttempts: locked ? 0 : attempts,
      lockedUntil: locked ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
    })
    .where(eq(practicePins.id, row.id));

  if (locked) throw new HttpError(429, `Too many wrong PINs. Try again in ${LOCK_MINUTES} minutes.`);
  const left = MAX_ATTEMPTS - attempts;
  throw new HttpError(403, `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left.`);
}
