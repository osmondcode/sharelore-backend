import { RISK_PROFILES, scoreRisk, type RiskProfileKey } from "../data/risk";
import { collections } from "../db/mongo";

/** The stored risk profile, expanded with its description and any warnings. */
export async function getRiskProfile(userId: string) {
  const { risk } = await collections();
  const row = await risk.findOne({ userId });
  if (!row) return null;
  const { flags } = scoreRisk(row.answers);
  const key = row.profile as RiskProfileKey;
  return {
    profile: key,
    ...RISK_PROFILES[key],
    score: row.score,
    percent: row.percent,
    flags,
    answers: row.answers,
    monthlyBudget: row.monthlyBudget,
    currencyFocus: row.currencyFocus,
    updatedAt: row.updatedAt,
  };
}
