import { Router } from "express";
import { z } from "zod";
import { MARKET } from "../data/market";
import { requireAuth, userIdOf } from "../middleware/auth";
import { HttpError } from "../lib/errors";
import { companyDetail } from "../services/company";
import { advance, buy, convert, reset, rewind, sell, snapshot } from "../services/practice";
import { PIN_PATTERN, hasPin, setPin, verifyPin } from "../services/pin";

export const practiceRouter = Router();
practiceRouter.use(requireAuth);

const pin = z.string().regex(PIN_PATTERN, "Enter your 4-digit transaction PIN");

const positive = z.number({ error: "Enter an amount" }).positive("Enter an amount above zero").finite();

async function state(userId: string) {
  return { ...(await snapshot(userId)), hasPin: await hasPin(userId) };
}

practiceRouter.get("/", async (_req, res) => {
  res.json(await state(userIdOf(res)));
});

/** One company: details, two years of price history, past dividends and your position. */
practiceRouter.get("/companies/:symbol", async (req, res) => {
  const userId = userIdOf(res);
  res.json({ ...(await companyDetail(userId, req.params.symbol)), hasPin: await hasPin(userId) });
});

/** Converting, buying and selling all need the transaction PIN. */
practiceRouter.post("/convert", async (req, res) => {
  const body = z
    .object({ direction: z.enum(["NGN_TO_USD", "USD_TO_NGN"]), amount: positive, pin })
    .parse(req.body);
  const userId = userIdOf(res);
  await verifyPin(userId, body.pin);
  const result = await convert(userId, body.direction, body.amount);
  res.json({ result, state: await state(userId) });
});

practiceRouter.post("/buy", async (req, res) => {
  const body = z.object({ symbol: z.string().min(1), amount: positive, pin }).parse(req.body);
  const userId = userIdOf(res);
  await verifyPin(userId, body.pin);
  const result = await buy(userId, body.symbol, body.amount);
  res.json({ result, state: await state(userId) });
});

practiceRouter.post("/sell", async (req, res) => {
  const body = z.object({ symbol: z.string().min(1), quantity: positive.optional(), pin }).parse(req.body);
  const userId = userIdOf(res);
  await verifyPin(userId, body.pin);
  const result = await sell(userId, body.symbol, body.quantity);
  res.json({ result, state: await state(userId) });
});

practiceRouter.post("/advance", async (req, res) => {
  const body = z
    .object({ days: z.number().int().min(1).max(MARKET.maxAdvanceDays) })
    .parse(req.body);
  const userId = userIdOf(res);
  const result = await advance(userId, body.days);
  res.json({ result, state: await state(userId) });
});

practiceRouter.get("/pin", async (_req, res) => {
  res.json({ hasPin: await hasPin(userIdOf(res)) });
});

/** Create a practice PIN, or change it (needs the current PIN). */
practiceRouter.post("/pin", async (req, res) => {
  const body = z.object({ pin, currentPin: pin.optional() }).parse(req.body);
  await setPin(userIdOf(res), body.pin, body.currentPin);
  res.json({ ok: true });
});

/** Step 1 of "Start afresh": check the PIN before showing the final warning. */
practiceRouter.post("/pin/verify", async (req, res) => {
  const body = z.object({ pin }).parse(req.body);
  await verifyPin(userIdOf(res), body.pin);
  res.json({ ok: true });
});

export const START_AFRESH_PHRASE = "start afresh";

/** Step 2 of "Start afresh": PIN again plus the typed phrase, then wipe and restart. */
// Restart the time machine only: shares, cash and history stay. No PIN needed, nothing is lost.
practiceRouter.post("/rewind", async (_req, res) => {
  const userId = userIdOf(res);
  const result = await rewind(userId);
  res.json({ result, state: await state(userId) });
});

practiceRouter.post("/reset", async (req, res) => {
  const body = z.object({ pin, confirmText: z.string() }).parse(req.body);
  const userId = userIdOf(res);
  if (body.confirmText.trim().toLowerCase() !== START_AFRESH_PHRASE) {
    throw new HttpError(400, `Type "${START_AFRESH_PHRASE}" to confirm.`);
  }
  await verifyPin(userId, body.pin);
  await reset(userId);
  res.json({ state: await state(userId) });
});
