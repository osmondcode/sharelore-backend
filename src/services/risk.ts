import { eq } from "drizzle-orm";
import { RISK_PROFILES, scoreRisk, type RiskProfileKey } from "../data/risk";
import { db } from "../db/client";
import { riskProfiles } from "../db/schema";

/** The stored risk profile, expanded with its description and any warnings. */
export async function getRiskProfile(userId: string) {
  const [row] = await db.select().from(riskProfiles).where(eq(riskProfiles.userId, userId));
  if (!row) return null;
  const answers = JSON.parse(row.answers) as number[];
  const { flags } = scoreRisk(answers);
  const key = row.profile as RiskProfileKey;
  return {
    profile: key,
    ...RISK_PROFILES[key],
    score: row.score,
    percent: row.percent,
    flags,
    answers,
    monthlyBudget: row.monthlyBudget,
    currencyFocus: row.currencyFocus,
    updatedAt: row.updatedAt,
  };
}
