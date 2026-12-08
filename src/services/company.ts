import { and, desc, eq } from "drizzle-orm";
import { MARKET, findAsset } from "../data/market";
import { db } from "../db/client";
import { holdings, practiceTrades } from "../db/schema";
import { HttpError } from "../lib/errors";
import { getOrCreateWallet } from "./practice";
import { fxAt, priceSeries } from "./simulation";

const HISTORY_DAYS = 730; // two simulated years

/** Everything the company page needs: details, price history, dividends and the learner's own position. */
export async function companyDetail(userId: string, symbol: string) {
  const asset = findAsset(symbol);
  if (!asset) throw new HttpError(404, `Unknown company: ${symbol}`);
  const wallet = await getOrCreateWallet(userId);
  const seed = wallet.id;
  const today = wallet.simDay;

  const history = priceSeries(asset, seed, today - HISTORY_DAYS, today);
  const priceOn = (day: number) => history.find((p) => p.day === day)?.price ?? history[0].price;
  const price = history[history.length - 1].price;
  const lastYear = history.filter((p) => p.day > today - 365);
  const changeOver = (days: number) => ((price - priceOn(today - days)) / priceOn(today - days)) * 100;

  // Quarterly dividends: one every 91 simulated days (negative days = before you joined).
  const every = MARKET.dividendEveryDays;
  const dividends =
    asset.dividendYield > 0
      ? history
          .filter((p) => p.day !== today - HISTORY_DAYS && ((p.day % every) + every) % every === 0)
          .map((p) => ({ day: p.day, perShare: p.price * (asset.dividendYield / 4), priceThatDay: p.price }))
          .reverse()
      : [];
  const nextDividendDay = asset.dividendYield > 0 ? Math.ceil((today + 1) / every) * every : null;

  const [holding] = await db
    .select()
    .from(holdings)
    .where(and(eq(holdings.walletId, wallet.id), eq(holdings.symbol, asset.symbol)));
  const trades = await db
    .select()
    .from(practiceTrades)
    .where(and(eq(practiceTrades.walletId, wallet.id), eq(practiceTrades.symbol, asset.symbol)))
    .orderBy(desc(practiceTrades.createdAt))
    .limit(30);

  const volatility = asset.volatility < 0.22 ? "Low" : asset.volatility < 0.38 ? "Medium" : "High";
  const fx = fxAt(seed, today);

  return {
    asset: {
      symbol: asset.symbol,
      name: asset.name,
      exchange: asset.exchange,
      market: asset.market,
      currency: asset.currency,
      sector: asset.sector,
      description: asset.description,
      dividendYield: asset.dividendYield,
    },
    today,
    price,
    stats: {
      change1m: changeOver(30),
      change1y: changeOver(365),
      high52w: Math.max(...lastYear.map((p) => p.price)),
      low52w: Math.min(...lastYear.map((p) => p.price)),
      volatility,
      annualDividendPerShare: price * asset.dividendYield,
      withholdingTax: MARKET.withholding[asset.currency],
      officialRate: fx.official,
    },
    history: history.map((p) => ({ day: p.day, price: p.price })),
    dividends,
    nextDividendDay,
    position:
      holding && holding.quantity > 1e-9
        ? {
            quantity: holding.quantity,
            avgCost: holding.avgCost,
            value: holding.quantity * price,
            gain: holding.quantity * (price - holding.avgCost),
            gainPct: ((price - holding.avgCost) / holding.avgCost) * 100,
          }
        : null,
    trades,
  };
}
