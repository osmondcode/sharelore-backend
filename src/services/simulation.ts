import { ASSETS, MARKET, type Asset } from "../data/market";

/**
 * Deterministic random walk: the same (seed, symbol, day) always gives the
 * same price, so a learner's practice world is reproducible without storing
 * price history.
 */

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal sample for one (seed, key, day) */
function normal(seed: string, key: string, day: number): number {
  const rand = mulberry32(hashString(`${seed}:${key}:${day}`));
  const u1 = Math.max(rand(), 1e-12);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function walk(seed: string, key: string, base: number, drift: number, vol: number, day: number): number {
  const dt = 1 / 365;
  let logPrice = Math.log(base);
  for (let d = 1; d <= day; d++) {
    logPrice += (drift - (vol * vol) / 2) * dt + vol * Math.sqrt(dt) * normal(seed, key, d);
  }
  return Math.exp(logPrice);
}

export function priceOf(asset: Asset, seed: string, day: number): number {
  return walk(seed, asset.symbol, asset.basePrice, asset.drift, asset.volatility, day);
}

export function pricesAt(seed: string, day: number): Record<string, number> {
  return Object.fromEntries(ASSETS.map((a) => [a.symbol, priceOf(a, seed, day)]));
}

export type FxQuote = {
  /** Official naira per dollar */
  official: number;
  /** What an app charges you per dollar when you buy dollars */
  appBuyUsd: number;
  /** What an app pays you per dollar when you sell dollars */
  appSellUsd: number;
};

export function fxAt(seed: string, day: number): FxQuote {
  const official = walk(seed, "USDNGN", MARKET.officialRate, MARKET.fxDrift, MARKET.fxVolatility, day);
  return {
    official,
    appBuyUsd: official * (1 + MARKET.appBuyUsdPremium),
    appSellUsd: official * (1 - MARKET.appSellUsdDiscount),
  };
}

/**
 * Daily prices from `fromDay` to `toDay` (inclusive). Days before 0 are
 * "history before you joined": the same random walk run backwards from day 0,
 * so the chart has a past even on a brand-new account.
 */
export function priceSeries(asset: Asset, seed: string, fromDay: number, toDay: number) {
  const dt = 1 / 365;
  const step = (day: number) =>
    (asset.drift - (asset.volatility * asset.volatility) / 2) * dt +
    asset.volatility * Math.sqrt(dt) * normal(seed, asset.symbol, day);

  const logAt = new Map<number, number>([[0, Math.log(asset.basePrice)]]);
  for (let d = 1; d <= toDay; d++) logAt.set(d, logAt.get(d - 1)! + step(d));
  for (let d = 0; d > fromDay; d--) logAt.set(d - 1, logAt.get(d)! - step(d));

  const out: { day: number; price: number }[] = [];
  for (let d = fromDay; d <= toDay; d++) out.push({ day: d, price: Math.exp(logAt.get(d)!) });
  return out;
}
