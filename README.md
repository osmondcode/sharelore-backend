# sharelore-backend

API for **Sharelore**: the stock market, explained the way you learn. Lessons in five formats that adapt to each learner, a risk-comfort onboarding, and a practice mode with pretend money and real-world costs for Nigerian investors.

Frontend: [osmondcode/sharelore-frontend](https://github.com/osmondcode/sharelore-frontend)

**Stack:** Express 5, TypeScript, MongoDB (official driver), Zod, JWT auth. Runs locally or on Vercel.

## Set up MongoDB (free)

1. Create a free account at [mongodb.com/atlas](https://www.mongodb.com/cloud/atlas) and create a **Free** cluster (pick a region near your users, e.g. Frankfurt or London).
2. **Database Access** → add a database user with a password.
3. **Network Access** → add `0.0.0.0/0` (allow from anywhere). Vercel doesn't have fixed IP addresses, so this is needed for the deployed API.
4. **Connect → Drivers** → copy the connection string (`mongodb+srv://…`) and put your password in it.

## Run it locally

You need Node.js 20 or newer.

```bash
cp .env.example .env      # then paste your MONGODB_URI into .env
npm install
npm run dev
```

The API starts on http://localhost:4747. On first start it creates the indexes and loads the starter lessons. There is no separate migration step.

| Script | What it does |
| --- | --- |
| `npm run dev` | Start with auto-reload |
| `npm run build` / `npm start` | Compile to `dist/` and run it |
| `npm run typecheck` | Type-check only |
| `npm run db:seed` | Reload lessons after editing `src/data/lessons.ts` |
| `npm run smoke` | End-to-end check of a running API (add a URL to test the deployed one) |

## What's built

- **Accounts:** sign up, log in, JWT sessions (7 days).
- **Onboarding:** a step-by-step welcome flow. Learners rank the formats they like, pick their experience level and goal, answer 6 risk-comfort questions (time horizon, emergency savings, reaction to a 20% drop, priorities, income, best/worst-year trade-off) and say what they might invest monthly and in which currency. They get a risk profile (Cautious, Balanced, Growth or Adventurous) on an animated gauge, with warnings when relevant (for example, no emergency fund yet). Questions and scoring live in `backend/src/data/risk.ts`. Learners can retake it from their profile.
- **Adaptive formats:** each lesson opens in the learner's top format. Ranking = stated preference + 1.5 per format finished − 1 per format skipped (left after 3+ seconds without finishing). See `backend/src/services/adaptive.ts`.
- **8 lessons:** what a stock is, fractional shares, exchange-rate costs, fees, dividends and the 30% US withholding tax, naira vs dollar stocks, bull vs bear case, investing small and steady. Content lives in `backend/src/data/lessons.ts`.
- **Quizzes:** graded on the server (answers never reach the browser). 60% passes the lesson.
- **Story format:** plays an uploaded video when a lesson has `videoUrl`, otherwise plays the storyboard as an animated reel.
- **Practice mode:** every learner starts with ₦100,000 and $100 of pretend money. Converting money asks for the transaction PIN. Selling returns money (minus the 1.5% fee, which is never refunded). "Start afresh" sells everything and wipes history like a new account; it needs the learner's 4-digit transaction PIN (created the first time it's needed; 5 wrong tries locks it for 15 minutes) and then typing "start afresh" on a second warning. Convert naira to dollars at an app-style rate (with the hidden cost shown against the official rate), buy fractional shares with a 1.5% fee, sell, fast-forward time, and receive quarterly dividends after withholding tax (30% US, 10% NGX). Prices are a simulated random walk per learner, not live data. 35 companies to practise with (17 Nigerian on the NGX, 18 US) across banking, oil & gas, telecoms, consumer goods, tech and more. Learners switch between Nigeria and US, filter by industry and search, and open any company for its details, a 2-year price chart (simulated history runs back before day 0) and past dividends. Tune companies, starting prices and dividends in `backend/src/data/market.ts`.

## Admin panel

Open `/admin` in the frontend while logged in as an admin. Admins are the emails in `ADMIN_EMAILS` (always admins, can't be removed in the panel) plus anyone an admin promotes there.

| Section | What you can do |
| --- | --- |
| Overview | Learners, sign-ups per day, lessons finished, favourite formats, ratings |
| Users | Search, view progress and wallet, suspend/restore, make/remove admin, clear PIN, reset wallet, clear progress, delete |
| Lessons | Edit text, quiz, story, practice task and diagram; add, reorder, hide/publish, restore the original, delete |
| Feedback | Ratings, ideas and problem reports; mark seen/done, delete |
| Settings | Maintenance mode, announcement banner, sign-ups on/off, guest mode and free lessons, starting money, trade fee, hide companies |
| Activity | A log of every change made in the panel |

### Locked out?

`npm run set-password -- you@example.com "new password"` sets a new password for that account and makes it an admin. It uses `MONGODB_URI` from `.env`, so it changes the database that points at (your Atlas database).

## Daily quiz, streaks and reminders

- `/api/daily` gives 5 questions a day (the same for everyone on the same date), mixed from every lesson's quiz and `src/data/dailyBank.ts`. Finishing it, at any score, adds a day to the learner's streak. "Today" is the learner's own day, from their device's time zone.
- The streak flame changes colour and animation every 15 days in a row (Ember → Blaze → Blue → Violet → Emerald → Gold → Legend).
- Reminders use Web Push. `vercel.json` runs `/api/cron/daily-reminder` once a day at 17:00 UTC (6 pm in Lagos). It only notifies people who haven't done that day's quiz, and never more than once a day. Vercel's free plan allows one cron run a day.
- On iPhone, notifications only work after the learner adds Sharelore to their Home Screen (iOS 16.4+).

## Editing lessons

Edit lessons in the admin panel. Lessons in `backend/src/data/lessons.ts` are only the starting set:

- `npm run db:seed` adds any lesson from that file that isn't in the database yet (your edits are kept).
- `npm run db:seed -- --overwrite` puts every lesson back to the text in that file (replaces edits made in the panel).

To add a real video to a lesson, set its video link in the lesson's Story tab.

## API

All routes are under `/api`. Everything except auth and health needs `Authorization: Bearer <token>`.

| Method | Route | What it does |
| --- | --- | --- |
| GET | `/health` | Health check |
| POST | `/auth/signup` | `{ name, email, password }` → `{ token, user }` |
| POST | `/auth/login` | `{ email, password }` → `{ token, user }` |
| GET | `/auth/me` | Current user |
| GET / PUT | `/preferences` | Learning preferences and the current format ranking |
| GET | `/risk/questions` | Risk-comfort questions (scoring stays on the server) |
| GET / PUT | `/risk` | The learner's risk profile; PUT `{ answers, monthlyBudget, currencyFocus }` |
| GET | `/lessons` | All lessons with progress |
| GET | `/lessons/:slug` | One lesson, formats ordered for this learner |
| POST | `/lessons/:slug/events` | `{ format, action: opened\|completed\|skipped }` |
| POST | `/lessons/:slug/quiz` | `{ answers: number[] }` → score and explanations |
| POST | `/lessons/:slug/complete` | Mark a lesson complete |
| GET | `/practice` | Wallet, prices, exchange rates, holdings, history |
| GET | `/practice/companies/:symbol` | One company: details, 2 years of price history, past dividends, your shares and activity |
| POST | `/practice/convert` | `{ direction: NGN_TO_USD\|USD_TO_NGN, amount, pin }` (needs the transaction PIN) |
| POST | `/practice/buy` | `{ symbol, amount }` (amount in the stock's currency) |
| POST | `/practice/sell` | `{ symbol, quantity? }` (omit quantity to sell all) |
| POST | `/practice/advance` | `{ days }` (1–365) |
| POST | `/practice/pin` | Create a 4-digit PIN `{ pin }`, or change it `{ pin, currentPin }` |
| POST | `/practice/pin/verify` | `{ pin }`; first step of Start afresh |
| POST | `/practice/reset` | Start afresh: `{ pin, confirmText: "start afresh" }` |

## Deploying to Vercel

`src/index.ts` exports the Express app, so Vercel runs it as a serverless function (it only calls `listen` when running locally). In the Vercel project → Settings → Environment Variables, set:

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Your Atlas connection string |
| `MONGODB_DB` | `sharelore` |
| `JWT_SECRET` | A long random string |
| `CORS_ORIGIN` | Your frontend URL, e.g. `https://sharelore-learn.vercel.app` |
| `NODE_ENV` | `production` |
| `ADMIN_EMAILS` | Comma-separated emails that are always admins, e.g. `osmondcode@gmail.com` |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Keys for reminder notifications (`npx web-push generate-vapid-keys`) |
| `VAPID_SUBJECT` | `mailto:` + an email push services can contact |
| `CRON_SECRET` | Long random string; Vercel sends it when it runs the daily reminder job |

Then redeploy and check it with `npm run smoke -- https://your-backend.vercel.app` (it creates a test account and deletes it again).

Sharelore is for education only. It does not give financial advice or recommend specific investments.
