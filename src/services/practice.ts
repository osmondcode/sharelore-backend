import { and, desc, eq, sql } from "drizzle-orm";
import { ASSETS, MARKET, findAsset, type Asset, type Currency } from "../data/market";
import { db } from "../db/client";
import { holdings, practiceTrades, practiceWallets, type PracticeWallet } from "../db/schema";
import { HttpError } from "../lib/errors";
import { fxAt, priceOf, pricesAt } from "./simulation";

const EPSILON = 1e-9;
const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
const symbolOf = (c: Currency) => (c === "USD" ? "$" : "₦");

/** The wallet id seeds the simulation, so each learner gets their own market story. */
const seedOf = (wallet: PracticeWallet) => wallet.id;

/** What a fresh wallet is worth in naira, at the day-0 official rate. */
const STARTING_VALUE_NGN = MARKET.startingNgn + MARKET.startingUsd * MARKET.officialRate;

export async function getOrCreateWallet(userId: string): Promise<PracticeWallet> {
  const [existing] = await db.select().from(practiceWallets).where(eq(practiceWallets.userId, userId));
  if (existing) return upgradeUntouchedLegacyWallet(existing);
  const [created] = await db
    .insert(practiceWallets)
    .values({
      userId,
      ngnBalance: MARKET.startingNgn,
      usdBalance: MARKET.startingUsd,
      startingValueNgn: STARTING_VALUE_NGN,
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [raced] = await db.select().from(practiceWallets).where(eq(practiceWallets.userId, userId));
  return raced;
}

/**
 * Wallets made before the starting balance changed (₦60,000 only) get the new
 * $100 + ₦100,000, but only if the learner hasn't used them yet.
 */
async function upgradeUntouchedLegacyWallet(wallet: PracticeWallet): Promise<PracticeWallet> {
  const untouched =
    wallet.simDay === 0 && wallet.ngnBalance === MARKET.legacyStartingNgn && wallet.usdBalance === 0;
  if (!untouched) return wallet;
  const [anyTrade] = await db
    .select({ id: practiceTrades.id })
    .from(practiceTrades)
    .where(eq(practiceTrades.walletId, wallet.id))
    .limit(1);
  if (anyTrade) return wallet;
  const [upgraded] = await db
    .update(practiceWallets)
    .set({ ngnBalance: MARKET.startingNgn, usdBalance: MARKET.startingUsd, startingValueNgn: STARTING_VALUE_NGN })
    .where(eq(practiceWallets.id, wallet.id))
    .returning();
  return upgraded;
}

/** A wallet counts as used once it has any history, holdings or simulated time. */
async function isTouched(wallet: PracticeWallet) {
  if (wallet.simDay > 0) return true;
  const [trade] = await db
    .select({ id: practiceTrades.id })
    .from(practiceTrades)
    .where(eq(practiceTrades.walletId, wallet.id))
    .limit(1);
  if (trade) return true;
  const [holding] = await db.select({ id: holdings.id }).from(holdings).where(eq(holdings.walletId, wallet.id)).limit(1);
  return Boolean(holding);
}

function requireAsset(symbol: string): Asset {
  const asset = findAsset(symbol);
  if (!asset) throw new HttpError(404, `Unknown company: ${symbol}`);
  return asset;
}

/** Adds (or subtracts, with a negative delta) money in one currency. */
function balanceChange(currency: Currency, delta: number) {
  return currency === "USD"
    ? { usdBalance: sql`${practiceWallets.usdBalance} + ${delta}` }
    : { ngnBalance: sql`${practiceWallets.ngnBalance} + ${delta}` };
}

async function findHolding(walletId: string, symbol: string) {
  const [row] = await db
    .select()
    .from(holdings)
    .where(and(eq(holdings.walletId, walletId), eq(holdings.symbol, symbol)));
  return row;
}

/** Everything the practice screen needs in one response. */
export async function snapshot(userId: string) {
  const wallet = await getOrCreateWallet(userId);
  const seed = seedOf(wallet);
  const owned = await db.select().from(holdings).where(eq(holdings.walletId, wallet.id));
  const trades = await db
    .select()
    .from(practiceTrades)
    .where(eq(practiceTrades.walletId, wallet.id))
    .orderBy(desc(practiceTrades.createdAt), desc(practiceTrades.simDay))
    .limit(30);

  const prices = pricesAt(seed, wallet.simDay);
  const startPrices = pricesAt(seed, 0);
  const fx = fxAt(seed, wallet.simDay);

  const valued = owned
    .filter((h) => h.quantity > EPSILON)
    .map((h) => {
      const asset = requireAsset(h.symbol);
      const price = prices[h.symbol];
      const value = h.quantity * price;
      const cost = h.quantity * h.avgCost;
      const valueNgn = asset.currency === "USD" ? value * fx.official : value;
      return {
        symbol: h.symbol,
        name: asset.name,
        currency: asset.currency,
        quantity: h.quantity,
        avgCost: h.avgCost,
        price,
        value,
        gain: value - cost,
        gainPct: cost > 0 ? ((value - cost) / cost) * 100 : 0,
        valueNgn,
        valueUsd: valueNgn / fx.official,
      };
    });

  const holdingsNgn = valued.reduce((sum, h) => sum + h.valueNgn, 0);
  const totalNgn = wallet.ngnBalance + wallet.usdBalance * fx.official + holdingsNgn;
  const [{ tradeCount }] = await db
    .select({ tradeCount: sql<number>`count(*)` })
    .from(practiceTrades)
    .where(eq(practiceTrades.walletId, wallet.id));

  return {
    wallet: {
      ngnBalance: wallet.ngnBalance,
      usdBalance: wallet.usdBalance,
      simDay: wallet.simDay,
      startingNgn: MARKET.startingNgn,
      startingUsd: MARKET.startingUsd,
      startingValueNgn: wallet.startingValueNgn,
      tradeCount: Number(tradeCount),
    },
    fx,
    totals: {
      /** Everything valued at the official rate */
      totalNgn,
      totalUsd: totalNgn / fx.official,
      gainNgn: totalNgn - wallet.startingValueNgn,
      gainPct: ((totalNgn - wallet.startingValueNgn) / wallet.startingValueNgn) * 100,
    },
    holdings: valued,
    assets: ASSETS.map((a) => ({
      symbol: a.symbol,
      name: a.name,
      exchange: a.exchange,
      market: a.market,
      currency: a.currency,
      sector: a.sector,
      description: a.description,
      price: prices[a.symbol],
      changePct: ((prices[a.symbol] - startPrices[a.symbol]) / startPrices[a.symbol]) * 100,
      dividendYield: a.dividendYield,
    })),
    rules: {
      tradeFee: MARKET.tradeFee,
      withholding: MARKET.withholding,
      minTrade: MARKET.minTrade,
      appBuyUsdPremium: MARKET.appBuyUsdPremium,
    },
    trades,
  };
}

export async function convert(userId: string, direction: "NGN_TO_USD" | "USD_TO_NGN", amount: number) {
  const wallet = await getOrCreateWallet(userId);
  const fx = fxAt(seedOf(wallet), wallet.simDay);
  const from: Currency = direction === "NGN_TO_USD" ? "NGN" : "USD";
  const to: Currency = from === "NGN" ? "USD" : "NGN";
  const balance = from === "NGN" ? wallet.ngnBalance : wallet.usdBalance;

  if (amount < MARKET.minTrade[from]) throw new HttpError(400, `Convert at least ${symbolOf(from)}${MARKET.minTrade[from]}.`);
  if (amount > balance + EPSILON) {
    throw new HttpError(400, `Not enough ${from === "NGN" ? "naira" : "dollars"} in your practice wallet.`);
  }

  const rate = from === "NGN" ? fx.appBuyUsd : fx.appSellUsd;
  const received = from === "NGN" ? amount / rate : amount * rate;
  const atOfficial = from === "NGN" ? amount / fx.official : amount * fx.official;

  await db.transaction(async (tx) => {
    await tx
      .update(practiceWallets)
      .set(
        from === "NGN"
          ? { ngnBalance: sql`${practiceWallets.ngnBalance} - ${amount}`, usdBalance: sql`${practiceWallets.usdBalance} + ${received}` }
          : { usdBalance: sql`${practiceWallets.usdBalance} - ${amount}`, ngnBalance: sql`${practiceWallets.ngnBalance} + ${received}` },
      )
      .where(eq(practiceWallets.id, wallet.id));
    await tx.insert(practiceTrades).values({
      walletId: wallet.id,
      type: "convert",
      currency: from,
      amount,
      fxRate: rate,
      quantity: received,
      simDay: wallet.simDay,
      note: `Got ${symbolOf(to)}${round(received)}; at the official rate it would be ${symbolOf(to)}${round(atOfficial)}`,
    });
  });

  return { received, currency: to, rate, official: fx.official, hiddenCost: atOfficial - received };
}

/** Buy `amount` (in the asset's currency) worth of a company. The fee comes out of the amount. */
export async function buy(userId: string, symbol: string, amount: number) {
  const asset = requireAsset(symbol);
  const wallet = await getOrCreateWallet(userId);
  const balance = asset.currency === "USD" ? wallet.usdBalance : wallet.ngnBalance;
  const min = MARKET.minTrade[asset.currency];
  if (amount < min) throw new HttpError(400, `The minimum is ${symbolOf(asset.currency)}${min}.`);
  if (amount > balance + EPSILON) {
    throw new HttpError(
      400,
      asset.currency === "USD"
        ? "Not enough dollars. Convert some naira to dollars first."
        : "Not enough naira in your practice wallet.",
    );
  }

  const price = priceOf(asset, seedOf(wallet), wallet.simDay);
  const fee = amount * MARKET.tradeFee;
  const quantity = (amount - fee) / price;
  const existing = await findHolding(wallet.id, asset.symbol);
  const newQty = (existing?.quantity ?? 0) + quantity;
  // Average cost includes fees, so the gain shown is what you'd really have made.
  const newAvg = ((existing?.quantity ?? 0) * (existing?.avgCost ?? 0) + amount) / newQty;

  await db.transaction(async (tx) => {
    await tx.update(practiceWallets).set(balanceChange(asset.currency, -amount)).where(eq(practiceWallets.id, wallet.id));
    await tx
      .insert(holdings)
      .values({ walletId: wallet.id, symbol: asset.symbol, quantity, avgCost: newAvg })
      .onConflictDoUpdate({ target: [holdings.walletId, holdings.symbol], set: { quantity: newQty, avgCost: newAvg } });
    await tx.insert(practiceTrades).values({
      walletId: wallet.id,
      type: "buy",
      symbol: asset.symbol,
      currency: asset.currency,
      amount,
      fee,
      price,
      quantity,
      simDay: wallet.simDay,
    });
  });

  return { symbol: asset.symbol, quantity, price, fee, invested: amount - fee, currency: asset.currency };
}

/** Sell some or all of a holding. `quantity` omitted = sell everything. */
export async function sell(userId: string, symbol: string, quantity?: number) {
  const asset = requireAsset(symbol);
  const wallet = await getOrCreateWallet(userId);
  const holding = await findHolding(wallet.id, asset.symbol);
  if (!holding || holding.quantity <= EPSILON) throw new HttpError(400, `You don't own any ${asset.name}.`);
  const qty = Math.min(quantity ?? holding.quantity, holding.quantity);
  if (quantity !== undefined && quantity > holding.quantity + EPSILON) {
    throw new HttpError(400, "You can't sell more than you own.");
  }

  const price = priceOf(asset, seedOf(wallet), wallet.simDay);
  const gross = qty * price;
  const fee = gross * MARKET.tradeFee;
  const remaining = holding.quantity - qty;

  await db.transaction(async (tx) => {
    await tx
      .update(practiceWallets)
      .set(balanceChange(asset.currency, gross - fee))
      .where(eq(practiceWallets.id, wallet.id));
    if (remaining <= EPSILON) await tx.delete(holdings).where(eq(holdings.id, holding.id));
    else await tx.update(holdings).set({ quantity: remaining }).where(eq(holdings.id, holding.id));
    await tx.insert(practiceTrades).values({
      walletId: wallet.id,
      type: "sell",
      symbol: asset.symbol,
      currency: asset.currency,
      amount: gross - fee,
      fee,
      price,
      quantity: qty,
      simDay: wallet.simDay,
    });
  });

  return { symbol: asset.symbol, quantity: qty, price, fee, received: gross - fee, currency: asset.currency };
}

/** Move simulated time forward. Dividends arrive every quarter, minus withholding tax. */
export async function advance(userId: string, days: number) {
  const wallet = await getOrCreateWallet(userId);
  const seed = seedOf(wallet);
  const owned = await db.select().from(holdings).where(eq(holdings.walletId, wallet.id));
  const fromDay = wallet.simDay;
  const toDay = fromDay + days;

  const dividends: { symbol: string; day: number; gross: number; tax: number; net: number; currency: Currency }[] = [];
  for (let day = fromDay + 1; day <= toDay; day++) {
    if (day % MARKET.dividendEveryDays !== 0) continue;
    for (const h of owned) {
      const asset = requireAsset(h.symbol);
      if (asset.dividendYield <= 0 || h.quantity <= EPSILON) continue;
      const gross = h.quantity * priceOf(asset, seed, day) * (asset.dividendYield / 4);
      const tax = gross * MARKET.withholding[asset.currency];
      dividends.push({ symbol: asset.symbol, day, gross, tax, net: gross - tax, currency: asset.currency });
    }
  }

  const netUsd = dividends.filter((d) => d.currency === "USD").reduce((s, d) => s + d.net, 0);
  const netNgn = dividends.filter((d) => d.currency === "NGN").reduce((s, d) => s + d.net, 0);

  await db.transaction(async (tx) => {
    await tx
      .update(practiceWallets)
      .set({
        simDay: toDay,
        usdBalance: sql`${practiceWallets.usdBalance} + ${netUsd}`,
        ngnBalance: sql`${practiceWallets.ngnBalance} + ${netNgn}`,
      })
      .where(eq(practiceWallets.id, wallet.id));
    for (const d of dividends) {
      await tx.insert(practiceTrades).values({
        walletId: wallet.id,
        type: "dividend",
        symbol: d.symbol,
        currency: d.currency,
        amount: d.net,
        fee: d.tax,
        simDay: d.day,
        note: `${symbolOf(d.currency)}${round(d.gross, 4)} dividend minus ${Math.round(
          MARKET.withholding[d.currency] * 100,
        )}% withholding tax`,
      });
    }
  });

  return { fromDay, toDay, dividends };
}

/**
 * "Start afresh": everything owned is sold off and all history is cleared, as if
 * the account were new. A new wallet id also means a new simulated market story.
 * Callers must check the PIN and typed confirmation first.
 */
export async function reset(userId: string) {
  const wallet = await getOrCreateWallet(userId);
  if (!(await isTouched(wallet))) throw new HttpError(400, "Your practice account is already fresh. Nothing to reset.");
  await db.transaction(async (tx) => {
    await tx.delete(practiceTrades).where(eq(practiceTrades.walletId, wallet.id));
    await tx.delete(holdings).where(eq(holdings.walletId, wallet.id));
    await tx.delete(practiceWallets).where(eq(practiceWallets.id, wallet.id));
  });
  await getOrCreateWallet(userId);
}
