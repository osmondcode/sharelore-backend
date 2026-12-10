import { MARKET, findAsset } from "../data/market";
import { publicTrade } from "../db/models";
import { collections } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { getOrCreateWallet, seedOf } from "./practice";
import { fxAt, priceSeries } from "./simulation";

const HISTORY_DAYS = 730; // two simulated years

/** Everything the company page needs: details, price history, dividends and the learner's own position. */
export async function companyDetail(userId: string, symbol: string) {
  const wallet = await getOrCreateWallet(userId);
  const view = companyView(symbol, seedOf(wallet), wallet.simDay);
  const { asset, price } = view;

  const { holdings, trades: tradeDocs } = await collections();
  const [holding, ownTrades] = await Promise.all([
    holdings.findOne({ walletId: wallet._id, symbol: asset.symbol }),
    tradeDocs.find({ walletId: wallet._id, symbol: asset.symbol }).sort({ createdAt: -1 }).limit(30).toArray(),
  ]);

  return {
    ...view,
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
    trades: ownTrades.map(publicTrade),
  };
}

/** The public part of a company page: no wallet needed, so guests can see it too. */
export function companyView(symbol: string, seed: string, today: number) {
  const asset = findAsset(symbol);
  if (!asset) throw new HttpError(404, `Unknown company: ${symbol}`);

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
  };
}
