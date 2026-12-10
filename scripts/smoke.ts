/**
 * End-to-end check against a running API (local or deployed).
 *
 *   npm run smoke                                   # http://localhost:4747
 *   npm run smoke -- https://sharelore-backend.vercel.app
 *
 * Creates a throwaway account, goes through onboarding, lessons and practice
 * mode, then deletes the account again.
 */
const BASE = (process.argv[2] ?? "http://localhost:4747").replace(/\/$/, "");
let token = "";
let passed = 0;

async function call<T = any>(method: string, path: string, body?: unknown, expectStatus = 200): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status !== expectStatus) {
    throw new Error(`${method} ${path} → ${res.status} (expected ${expectStatus}): ${JSON.stringify(data)}`);
  }
  return data as T;
}

function check(label: string, ok: unknown) {
  if (!ok) throw new Error(`Check failed: ${label}`);
  passed++;
  console.log(`  ✓ ${label}`);
}

async function main() {
  console.log(`Smoke test against ${BASE}\n`);
  const email = `smoke-${Date.now()}@example.com`;

  const health = await call("GET", "/health");
  check("API is up and the database is connected", health.database === "connected");

  // Guest preview (no account)
  const preview = await call("GET", "/preview/lessons");
  const free = preview.lessons.filter((l: any) => !l.locked);
  check("Guests see the lesson list with free lessons unlocked", free.length === preview.freeLessons);
  const firstFree = await call("GET", `/preview/lessons/${free[0].slug}`);
  check("Guests can open a free lesson", firstFree.lesson.content.quiz.length > 0);
  await call("POST", `/preview/lessons/${free[0].slug}/quiz`, { answers: firstFree.lesson.content.quiz.map(() => 0) });
  const locked = preview.lessons.find((l: any) => l.locked);
  if (locked) await call("GET", `/preview/lessons/${locked.slug}`, undefined, 403);
  check("Guests can take a free quiz but locked lessons stay locked", true);
  const market = await call("GET", "/preview/market");
  await call("GET", `/preview/companies/${market.assets[0].symbol}`);
  check("Guests can browse the market and company pages", market.assets.length > 30);
  await call("POST", "/practice/buy", { symbol: market.assets[0].symbol, amount: 10 }, 401);
  check("Guests can't trade", true);

  await call("POST", "/feedback", { kind: "suggestion", message: "Smoke test: please add more lessons" }, 401);
  await call("POST", "/feedback", { kind: "review", rating: 5 }, 401);
  check("Guests can't send feedback", true);

  const signup = await call("POST", "/auth/signup", { name: "Smoke Test", email, password: "password123" }, 201);
  token = signup.token;
  check("Sign up", token && signup.user.onboarded === false);
  await call("POST", "/auth/signup", { name: "Smoke Test", email, password: "password123" }, 409);
  check("Duplicate email is refused", true);

  await call("PUT", "/preferences", { formats: ["visual", "quiz"], experience: "new", goal: "learn" });
  const questions = await call("GET", "/risk/questions");
  const risk = await call("PUT", "/risk", {
    answers: questions.questions.map(() => 2),
    monthlyBudget: "20k-50k",
    currencyFocus: "both",
  });
  check("Risk profile saved", risk.risk.label);
  const me = await call("GET", "/auth/me");
  check("Onboarded after preferences + risk", me.user.onboarded === true);

  const { lessons } = await call("GET", "/lessons");
  check("Lessons are seeded", lessons.length >= 8);
  const lesson = await call("GET", `/lessons/${lessons[1].slug}`);
  check("Quiz answers stay on the server", !("answer" in lesson.lesson.content.quiz[0]));
  await call("POST", `/lessons/${lessons[1].slug}/events`, { format: "visual", action: "completed" }, 201);
  const quiz = await call("POST", `/lessons/${lessons[1].slug}/quiz`, { answers: [2, 1] });
  check("Quiz is graded", typeof quiz.score === "number");

  let state = await call("GET", "/practice");
  check("Practice wallet starts with ₦100,000 and $100", state.wallet.ngnBalance === 100000 && state.wallet.usdBalance === 100);
  await call("POST", "/practice/pin", { pin: "1357" });
  await call("POST", "/practice/convert", { direction: "NGN_TO_USD", amount: 10000, pin: "0000" }, 403);
  check("Wrong PIN blocks a conversion", true);
  const conv = await call("POST", "/practice/convert", { direction: "NGN_TO_USD", amount: 10000, pin: "1357" });
  check("Convert ₦10,000 to dollars", conv.result.received > 0);
  await call("POST", "/practice/buy", { symbol: "ZENITHBANK", amount: 1000 }, 400);
  check("Buying needs the PIN", true);
  await call("POST", "/practice/buy", { symbol: "ZENITHBANK", amount: 1000, pin: "0000" }, 403);
  check("Wrong PIN blocks a purchase", true);
  await call("POST", "/practice/buy", { symbol: "MSFT", amount: 1_000_000, pin: "1357" }, 400);
  check("Can't spend more than you have", true);
  const bought = await call("POST", "/practice/buy", { symbol: "ZENITHBANK", amount: 20000, pin: "1357" });
  check("Buy Zenith Bank", bought.result.quantity > 0);
  const adv = await call("POST", "/practice/advance", { days: 91 });
  check("Time machine pays a dividend", adv.result.dividends.length > 0);
  const company = await call("GET", "/practice/companies/ZENITHBANK");
  check("Company page has history and your shares", company.history.length > 300 && company.position);
  const before = (await call("GET", "/practice")) as any;
  const rew = await call("POST", "/practice/rewind", {});
  const zen = rew.state.holdings.find((h: any) => h.symbol === "ZENITHBANK");
  check(
    "Restarting the time machine keeps shares, cash and history",
    rew.state.wallet.simDay === 0 && rew.state.wallet.timeline === 1 && zen?.quantity === before.holdings.find((h: any) => h.symbol === "ZENITHBANK").quantity &&
      rew.state.wallet.ngnBalance === before.wallet.ngnBalance && rew.state.wallet.tradeCount === before.wallet.tradeCount,
  );
  await call("POST", "/practice/rewind", {}, 400);
  check("Can't restart when already on day 0", true);
  const afterRewind = await call("POST", "/practice/advance", { days: 90 });
  check("Restarting can't pay the same dividend twice", afterRewind.result.dividends.length === 0);
  const next = await call("POST", "/practice/advance", { days: 91 });
  check("Next quarter's dividend still arrives", next.result.dividends.length > 0);
  await call("POST", "/practice/sell", { symbol: "ZENITHBANK", pin: "0000" }, 403);
  check("Wrong PIN blocks a sale", true);
  const sold = await call("POST", "/practice/sell", { symbol: "ZENITHBANK", pin: "1357" });
  check("Sell everything", sold.result.received > 0);
  state = await call("POST", "/practice/reset", { pin: "1357", confirmText: "start afresh" });
  check("Start afresh resets the wallet", state.state.wallet.tradeCount === 0);

  await call("DELETE", "/risk");
  check("Retake clears onboarding", (await call("GET", "/auth/me")).user.onboarded === false);

  await call("POST", "/feedback", { kind: "review", rating: 4, message: "Smoke test review" }, 201);
  await call("POST", "/feedback", { kind: "review", rating: 5, message: "Changed my mind" }, 201);
  const mine = await call("GET", "/feedback/mine");
  check("Rating and review saved, and editing replaces it", mine.review.rating === 5);
  await call("POST", "/feedback", { kind: "problem", message: "Smoke test problem report", category: "Lessons" }, 201);
  await call("GET", "/feedback/admin", undefined, 403);
  const daily = await call("GET", "/daily");
  check("Daily quiz has 5 questions with answers hidden", daily.questions.length === 5 && daily.questions.every((q: any) => q.answer === undefined));
  const done = await call("POST", "/daily/submit", { answers: [0, 0, 0, 0, 0] });
  check("Finishing the daily quiz starts a streak", done.streak.current >= 1 && done.streak.doneToday);
  await call("POST", "/daily/submit", { answers: [0, 0, 0, 0, 0] }, 409);
  const again = await call("GET", "/daily");
  check("Same day: quiz is marked done and answers are shown", again.result !== null && again.questions[0].answer !== undefined);
  await call("GET", "/push/key");
  await call("GET", "/push/status");
  await call("GET", "/cron/daily-reminder", undefined, 401);
  check("Reminder settings load; the reminder job needs its secret", true);
  await call("GET", "/admin/overview", undefined, 403);
  const publicSettings = await call("GET", "/settings");
  check("Admin panel is locked to admins; public settings load", typeof publicSettings.signupsOpen === "boolean");
  check("Problem reports work; feedback admin is locked to admins", true);

  await call("DELETE", "/auth/me", { password: "password123", confirmText: "nope" }, 400);
  await call("DELETE", "/auth/me", { password: "password123", confirmText: "delete my account" });
  await call("GET", "/auth/me", undefined, 401);
  check("Account deleted", true);

  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((err) => {
  console.error(`\n✗ ${err.message}`);
  process.exit(1);
});
