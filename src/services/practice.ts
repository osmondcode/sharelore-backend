import { ASSETS, MARKET, findAsset, type Asset, type Currency } from "../data/market";
import { type TradeDoc, type WalletDoc, publicTrade } from "../db/models";
import { collections, newId } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { getSettings } from "./settings";
import { fxAt, priceOf, pricesAt } from "./simulation";

const EPSILON = 1e-9;
const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
const symbolOf = (c: Currency) => (c === "USD" ? "$" : "₦");
const balanceKey = (c: Currency) => (c === "USD" ? "usdBalance" : "ngnBalance");

/**
 * The wallet id seeds the simulation, so each learner gets their own market story.
 * Restarting the time machine moves to a new timeline: same wallet, a new made-up future.
 */
export const seedOf = (wallet: WalletDoc) => (wallet.timeline ? `${wallet._id}:t${wallet.timeline}` : wallet._id);
const timelineOf = (wallet: WalletDoc) => wallet.timeline ?? 0;
const elapsedOf = (wallet: WalletDoc) => wallet.elapsedDays ?? wallet.simDay;


type NewTrade = Omit<TradeDoc, "_id" | "createdAt" | "fee" | "symbol" | "price" | "quantity" | "fxRate" | "note"> &
  Partial<Pick<TradeDoc, "fee" | "symbol" | "price" | "quantity" | "fxRate" | "note">>;

async function recordTrade(trade: NewTrade) {
  const { trades } = await collections();
  await trades.insertOne({
    _id: newId(),
    fee: 0,
    symbol: null,
    price: null,
    quantity: null,
    fxRate: null,
    note: null,
    ...trade,
    createdAt: new Date(),
  });
}

export async function getOrCreateWallet(userId: string): Promise<WalletDoc> {
  const { wallets } = await collections();
  const existing = await wallets.findOne({ userId });
  if (existing) return existing;
  // Starting money is set in the admin panel (Settings).
  const { startingNgn, startingUsd } = await getSettings();
  const fresh: WalletDoc = {
    _id: newId(),
    userId,
    ngnBalance: startingNgn,
    usdBalance: startingUsd,
    simDay: 0,
    // What the fresh wallet is worth in naira, at the day-0 official rate.
    startingValueNgn: startingNgn + startingUsd * MARKET.officialRate,
    createdAt: new Date(),
  };
  try {
    await wallets.insertOne(fresh);
    return fresh;
  } catch (err) {
    // Two requests created a wallet at the same moment: use the one that won.
    if ((err as { code?: number }).code === 11000) {
      const raced = await wallets.findOne({ userId });
      if (raced) return raced;
    }
    throw err;
  }
}

/**
 * Takes money out of the wallet only if there's enough, in one atomic step,
 * so two quick taps can't spend the same naira twice.
 */
async function spend(wallet: WalletDoc, currency: Currency, amount: number, message: string) {
  const { wallets } = await collections();
  const key = balanceKey(currency);
  const res = await wallets.updateOne(
    { _id: wallet._id, [key]: { $gte: amount - EPSILON } },
    { $inc: { [key]: -amount } },
  );
  if (res.modifiedCount === 0) throw new HttpError(400, message);
}

async function credit(wallet: WalletDoc, currency: Currency, amount: number) {
  const { wallets } = await collections();
  await wallets.updateOne({ _id: wallet._id }, { $inc: { [balanceKey(currency)]: amount } });
}

/** A wallet counts as used once it has any history, holdings or simulated time. */
async function isTouched(wallet: WalletDoc) {
  if (wallet.simDay > 0) return true;
  const { trades, holdings } = await collections();
  const [trade, holding] = await Promise.all([
    trades.findOne({ walletId: wallet._id }, { projection: { _id: 1 } }),
    holdings.findOne({ walletId: wallet._id }, { projection: { _id: 1 } }),
  ]);
  return Boolean(trade || holding);
}

function requireAsset(symbol: string): Asset {
  const asset = findAsset(symbol);
  if (!asset) throw new HttpError(404, `Unknown company: ${symbol}`);
  return asset;
}

/** Everything the practice screen needs in one response. */
export async function snapshot(userId: string) {
  const wallet = await getOrCreateWallet(userId);
  const seed = seedOf(wallet);
  const settings = await getSettings();
  const { holdings, trades } = await collections();
  const [owned, recent, tradeCount] = await Promise.all([
    holdings.find({ walletId: wallet._id }).toArray(),
    trades.find({ walletId: wallet._id }).sort({ createdAt: -1, simDay: -1 }).limit(30).toArray(),
    trades.countDocuments({ walletId: wallet._id }),
  ]);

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

  return {
    wallet: {
      ngnBalance: wallet.ngnBalance,
      usdBalance: wallet.usdBalance,
      simDay: wallet.simDay,
      timeline: timelineOf(wallet),
      startingNgn: settings.startingNgn,
      startingUsd: settings.startingUsd,
      startingValueNgn: wallet.startingValueNgn,
      tradeCount,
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
    assets: ASSETS.filter((a) => !settings.hiddenSymbols.includes(a.symbol)).map((a) => ({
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
      tradeFee: settings.tradeFee,
      withholding: MARKET.withholding,
      minTrade: MARKET.minTrade,
      appBuyUsdPremium: MARKET.appBuyUsdPremium,
    },
    trades: recent.map(publicTrade),
  };
}

export async function convert(userId: string, direction: "NGN_TO_USD" | "USD_TO_NGN", amount: number) {
  const wallet = await getOrCreateWallet(userId);
  const fx = fxAt(seedOf(wallet), wallet.simDay);
  const from: Currency = direction === "NGN_TO_USD" ? "NGN" : "USD";
  const to: Currency = from === "NGN" ? "USD" : "NGN";

  if (amount < MARKET.minTrade[from]) throw new HttpError(400, `Convert at least ${symbolOf(from)}${MARKET.minTrade[from]}.`);

  const rate = from === "NGN" ? fx.appBuyUsd : fx.appSellUsd;
  const received = from === "NGN" ? amount / rate : amount * rate;
  const atOfficial = from === "NGN" ? amount / fx.official : amount * fx.official;

  await spend(wallet, from, amount, `Not enough ${from === "NGN" ? "naira" : "dollars"} in your practice wallet.`);
  await credit(wallet, to, received);
  await recordTrade({
    walletId: wallet._id,
    type: "convert",
    currency: from,
    amount,
    fxRate: rate,
    quantity: received,
    simDay: wallet.simDay,
    note: `Got ${symbolOf(to)}${round(received)}; at the official rate it would be ${symbolOf(to)}${round(atOfficial)}`,
  });

  return { received, currency: to, rate, official: fx.official, hiddenCost: atOfficial - received };
}

/** Buy `amount` (in the asset's currency) worth of a company. The fee comes out of the amount. */
export async function buy(userId: string, symbol: string, amount: number) {
  const asset = requireAsset(symbol);
  const settings = await getSettings();
  if (settings.hiddenSymbols.includes(asset.symbol)) {
    throw new HttpError(400, `${asset.name} isn't available to buy right now.`);
  }
  const wallet = await getOrCreateWallet(userId);
  const min = MARKET.minTrade[asset.currency];
  if (amount < min) throw new HttpError(400, `The minimum is ${symbolOf(asset.currency)}${min}.`);

  const price = priceOf(asset, seedOf(wallet), wallet.simDay);
  const fee = amount * settings.tradeFee;
  const quantity = (amount - fee) / price;

  await spend(
    wallet,
    asset.currency,
    amount,
    asset.currency === "USD"
      ? "Not enough dollars. Convert some naira to dollars first."
      : "Not enough naira in your practice wallet.",
  );

  const { holdings } = await collections();
  const existing = await holdings.findOne({ walletId: wallet._id, symbol: asset.symbol });
  const newQty = (existing?.quantity ?? 0) + quantity;
  // Average cost includes fees, so the gain shown is what you'd really have made.
  const newAvg = ((existing?.quantity ?? 0) * (existing?.avgCost ?? 0) + amount) / newQty;
  await holdings.updateOne(
    { walletId: wallet._id, symbol: asset.symbol },
    { $set: { quantity: newQty, avgCost: newAvg }, $setOnInsert: { _id: newId() } },
    { upsert: true },
  );
  await recordTrade({
    walletId: wallet._id,
    type: "buy",
    symbol: asset.symbol,
    currency: asset.currency,
    amount,
    fee,
    price,
    quantity,
    simDay: wallet.simDay,
    timeline: timelineOf(wallet),
  });

  return { symbol: asset.symbol, quantity, price, fee, invested: amount - fee, currency: asset.currency };
}

/** Sell some or all of a holding. `quantity` omitted = sell everything. */
export async function sell(userId: string, symbol: string, quantity?: number) {
  const asset = requireAsset(symbol);
  const wallet = await getOrCreateWallet(userId);
  const { holdings } = await collections();
  const holding = await holdings.findOne({ walletId: wallet._id, symbol: asset.symbol });
  if (!holding || holding.quantity <= EPSILON) throw new HttpError(400, `You don't own any ${asset.name}.`);
  if (quantity !== undefined && quantity > holding.quantity + EPSILON) {
    throw new HttpError(400, "You can't sell more than you own.");
  }
  const qty = Math.min(quantity ?? holding.quantity, holding.quantity);

  const price = priceOf(asset, seedOf(wallet), wallet.simDay);
  const gross = qty * price;
  const fee = gross * (await getSettings()).tradeFee;
  const remaining = holding.quantity - qty;

  // Only sell if the shares are still there (guards against a double tap).
  const taken =
    remaining <= EPSILON
      ? await holdings.deleteOne({ _id: holding._id, quantity: holding.quantity })
      : await holdings.updateOne({ _id: holding._id, quantity: holding.quantity }, { $set: { quantity: remaining } });
  const changed = "deletedCount" in taken ? taken.deletedCount : taken.modifiedCount;
  if (changed === 0) throw new HttpError(409, "Your holding just changed. Please try again.");

  await credit(wallet, asset.currency, gross - fee);
  await recordTrade({
    walletId: wallet._id,
    type: "sell",
    symbol: asset.symbol,
    currency: asset.currency,
    amount: gross - fee,
    fee,
    price,
    quantity: qty,
    simDay: wallet.simDay,
    timeline: timelineOf(wallet),
  });

  return { symbol: asset.symbol, quantity: qty, price, fee, received: gross - fee, currency: asset.currency };
}

/** Move simulated time forward. Dividends arrive every quarter, minus withholding tax. */
export async function advance(userId: string, days: number) {
  const wallet = await getOrCreateWallet(userId);
  const seed = seedOf(wallet);
  const { holdings, wallets } = await collections();
  const owned = await holdings.find({ walletId: wallet._id }).toArray();
  const fromDay = wallet.simDay;
  const toDay = fromDay + days;
  // Dividends follow the total days lived (not the day number), so restarting the clock can't pay them twice.
  const elapsed = elapsedOf(wallet);

  const dividends: { symbol: string; day: number; gross: number; tax: number; net: number; currency: Currency }[] = [];
  for (let step = 1; step <= days; step++) {
    if ((elapsed + step) % MARKET.dividendEveryDays !== 0) continue;
    const day = fromDay + step;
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

  // Only move forward from the day we read, so two quick taps don't skip twice.
  const res = await wallets.updateOne(
    { _id: wallet._id, simDay: fromDay },
    { $set: { simDay: toDay, elapsedDays: elapsed + days }, $inc: { usdBalance: netUsd, ngnBalance: netNgn } },
  );
  if (res.modifiedCount === 0) throw new HttpError(409, "Time already moved on. Please refresh.");

  for (const d of dividends) {
    await recordTrade({
      walletId: wallet._id,
      type: "dividend",
      symbol: d.symbol,
      currency: d.currency,
      amount: d.net,
      fee: d.tax,
      simDay: d.day,
      timeline: timelineOf(wallet),
      note: `${symbolOf(d.currency)}${round(d.gross, 4)} dividend minus ${Math.round(
        MARKET.withholding[d.currency] * 100,
      )}% withholding tax`,
    });
  }

  return { fromDay, toDay, dividends };
}

/**
 * Restart the time machine: the clock goes back to day 0 on a new made-up future.
 * Shares, cash, history and progress all stay. Only "Start afresh" wipes those.
 */
export async function rewind(userId: string) {
  const wallet = await getOrCreateWallet(userId);
  if (wallet.simDay === 0) throw new HttpError(400, "You're already on day 0.");
  const { wallets } = await collections();
  const res = await wallets.updateOne(
    { _id: wallet._id, simDay: wallet.simDay },
    { $set: { simDay: 0, timeline: timelineOf(wallet) + 1, elapsedDays: elapsedOf(wallet) } },
  );
  if (res.modifiedCount === 0) throw new HttpError(409, "Time already moved on. Please refresh.");
  return { fromDay: wallet.simDay, timeline: timelineOf(wallet) + 1 };
}

/**
 * "Start afresh": everything owned is sold off and all history is cleared, as if
 * the account were new. A new wallet id also means a new simulated market story.
 * Callers must check the PIN and typed confirmation first.
 */
export async function reset(userId: string, { force = false } = {}) {
  const wallet = await getOrCreateWallet(userId);
  if (!force && !(await isTouched(wallet))) throw new HttpError(400, "Your practice account is already fresh. Nothing to reset.");
  const { trades, holdings, wallets } = await collections();
  await trades.deleteMany({ walletId: wallet._id });
  await holdings.deleteMany({ walletId: wallet._id });
  await wallets.deleteOne({ _id: wallet._id });
  await getOrCreateWallet(userId);
}
