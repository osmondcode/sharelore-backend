/**
 * Risk-comfort questionnaire used during onboarding.
 * It is educational: it helps us pitch lessons and practice tips. It is not
 * financial advice and doesn't recommend specific investments.
 */

export type RiskOption = { label: string; points: 1 | 2 | 3 | 4; detail?: string };
export type RiskQuestion = { id: string; topic: string; question: string; options: RiskOption[] };

export const RISK_QUESTIONS: RiskQuestion[] = [
  {
    id: "horizon",
    topic: "Time",
    question: "When might you need the money you'd invest?",
    options: [
      { label: "Within a year", points: 1 },
      { label: "In 1 to 3 years", points: 2 },
      { label: "In 3 to 5 years", points: 3 },
      { label: "Not for 5+ years", points: 4 },
    ],
  },
  {
    id: "emergency",
    topic: "Safety net",
    question: "Do you have savings set aside for emergencies?",
    options: [
      { label: "Not yet", points: 1 },
      { label: "Some, but less than 3 months of expenses", points: 2 },
      { label: "Yes, about 3 to 6 months of expenses", points: 3 },
      { label: "Yes, more than 6 months", points: 4 },
    ],
  },
  {
    id: "drop",
    topic: "Reaction",
    question: "You invest ₦100,000. A month later it's worth ₦80,000. What do you do?",
    options: [
      { label: "Sell everything before it falls further", points: 1 },
      { label: "Sell some to feel safer", points: 2 },
      { label: "Wait it out", points: 3 },
      { label: "Buy more while it's cheaper", points: 4 },
    ],
  },
  {
    id: "priority",
    topic: "Priority",
    question: "Which matters more to you?",
    options: [
      { label: "Not losing money", points: 1 },
      { label: "Mostly safety, a little growth", points: 2 },
      { label: "A balance of both", points: 3 },
      { label: "Growing my money, even with big ups and downs", points: 4 },
    ],
  },
  {
    id: "income",
    topic: "Income",
    question: "How steady is your income?",
    options: [
      { label: "Irregular, or I don't have one yet", points: 1 },
      { label: "Somewhat steady", points: 2 },
      { label: "Steady salary or business income", points: 3 },
      { label: "Very steady, plus other sources", points: 4 },
    ],
  },
  {
    id: "range",
    topic: "Trade-off",
    question: "Pick the investment you'd be most comfortable holding for a year.",
    options: [
      { label: "Option A", detail: "Best year +5% · Worst year 0%", points: 1 },
      { label: "Option B", detail: "Best year +12% · Worst year −5%", points: 2 },
      { label: "Option C", detail: "Best year +25% · Worst year −15%", points: 3 },
      { label: "Option D", detail: "Best year +50% · Worst year −35%", points: 4 },
    ],
  },
];

export const RISK_PROFILES = {
  cautious: {
    label: "Cautious",
    summary: "You'd rather keep what you have than chase big gains. Big drops would worry you.",
    mix: [
      { label: "Savings & treasury bills", pct: 60 },
      { label: "Bonds & money-market funds", pct: 25 },
      { label: "Index funds", pct: 15 },
    ],
    practiceTip: "In practice mode, try the S&P 500 index fund and watch how much calmer it moves than single companies.",
  },
  balanced: {
    label: "Balanced",
    summary: "You want some growth but also some stability. You can sit through small dips.",
    mix: [
      { label: "Savings & treasury bills", pct: 30 },
      { label: "Bonds & money-market funds", pct: 25 },
      { label: "Index funds", pct: 35 },
      { label: "Individual stocks", pct: 10 },
    ],
    practiceTip: "In practice mode, split your money between an index fund and one company, then fast-forward a year.",
  },
  growth: {
    label: "Growth",
    summary: "You're focused on growing your money over years and can handle real ups and downs.",
    mix: [
      { label: "Savings & treasury bills", pct: 15 },
      { label: "Bonds & money-market funds", pct: 10 },
      { label: "Index funds", pct: 50 },
      { label: "Individual stocks", pct: 25 },
    ],
    practiceTip: "In practice mode, hold a naira stock and a dollar stock and compare them over a year.",
  },
  adventurous: {
    label: "Adventurous",
    summary: "You're comfortable with large swings for the chance of bigger growth over the long run.",
    mix: [
      { label: "Savings & treasury bills", pct: 10 },
      { label: "Index funds", pct: 40 },
      { label: "Individual stocks", pct: 50 },
    ],
    practiceTip: "In practice mode, buy a volatile company like ASML and practise holding through the drops.",
  },
} as const;

export type RiskProfileKey = keyof typeof RISK_PROFILES;

export const BUDGETS = ["under-20k", "20k-50k", "50k-200k", "over-200k", "not-sure"] as const;
export const CURRENCY_FOCUS = ["naira", "dollars", "both", "not-sure"] as const;

export function scoreRisk(answers: number[]) {
  const points = RISK_QUESTIONS.map((q, i) => q.options[answers[i]].points);
  const score = points.reduce<number>((s, p) => s + p, 0);
  const max = RISK_QUESTIONS.length * 4;
  const min = RISK_QUESTIONS.length;
  // 0–100 so the frontend can draw a gauge
  const percent = Math.round(((score - min) / (max - min)) * 100);

  const profile: RiskProfileKey =
    percent < 25 ? "cautious" : percent < 50 ? "balanced" : percent < 75 ? "growth" : "adventurous";

  const flags: { tone: "warn" | "info"; text: string }[] = [];
  const byId = (id: string) => points[RISK_QUESTIONS.findIndex((q) => q.id === id)];
  if (byId("emergency") === 1) {
    flags.push({
      tone: "warn",
      text: "Build an emergency fund first. Money you might need suddenly shouldn't be in investments that can fall.",
    });
  }
  if (byId("horizon") === 1) {
    flags.push({
      tone: "warn",
      text: "Money you need within a year is usually kept in savings, not stocks, because prices can drop right when you need it.",
    });
  }
  if (byId("drop") === 1 && byId("priority") >= 3) {
    flags.push({
      tone: "info",
      text: "You want growth but would sell during a drop. Our 'Small and steady' lesson helps with exactly this.",
    });
  }

  return { score, percent, profile, flags };
}
