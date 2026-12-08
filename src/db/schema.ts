import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());

export const users = sqliteTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

/** How the learner said they like to learn (set during onboarding). */
export const learningPreferences = sqliteTable("learning_preferences", {
  id: id(),
  userId: text("user_id").notNull().unique(),
  /** JSON array of formats in the learner's order, e.g. ["visual","quiz","read"] */
  formats: text("formats").notNull(),
  experience: text("experience").notNull().default("new"),
  goal: text("goal").notNull().default("learn"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const lessons = sqliteTable("lessons", {
  id: id(),
  slug: text("slug").notNull().unique(),
  position: integer("position").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  minutes: integer("minutes").notNull(),
  level: text("level").notNull().default("beginner"),
  /** JSON: { read, visual, story, quiz, practice } */
  content: text("content").notNull(),
});

export const lessonProgress = sqliteTable(
  "lesson_progress",
  {
    id: id(),
    userId: text("user_id").notNull(),
    lessonId: text("lesson_id").notNull(),
    completed: integer("completed", { mode: "boolean" }).notNull().default(false),
    quizScore: integer("quiz_score"),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex("lesson_progress_user_lesson").on(t.userId, t.lessonId)],
);

/** Every time a learner opens, finishes or skips a format. Drives the adaptive ordering. */
export const formatEvents = sqliteTable(
  "format_events",
  {
    id: id(),
    userId: text("user_id").notNull(),
    lessonId: text("lesson_id").notNull(),
    format: text("format").notNull(),
    action: text("action").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("format_events_user_format").on(t.userId, t.format)],
);

/** Practice mode: pretend money, realistic costs. */
export const practiceWallets = sqliteTable("practice_wallets", {
  id: id(),
  userId: text("user_id").notNull().unique(),
  ngnBalance: real("ngn_balance").notNull(),
  usdBalance: real("usd_balance").notNull().default(0),
  simDay: integer("sim_day").notNull().default(0),
  /** What the wallet was worth (in naira) when it was created; gains are measured from this */
  startingValueNgn: real("starting_value_ngn").notNull().default(60000),
  createdAt: createdAt(),
});

export const holdings = sqliteTable(
  "holdings",
  {
    id: id(),
    walletId: text("wallet_id").notNull(),
    symbol: text("symbol").notNull(),
    quantity: real("quantity").notNull(),
    /** Average cost per unit (fees included), in the asset's own currency */
    avgCost: real("avg_cost").notNull(),
  },
  (t) => [uniqueIndex("holdings_wallet_symbol").on(t.walletId, t.symbol)],
);

export const practiceTrades = sqliteTable(
  "practice_trades",
  {
    id: id(),
    walletId: text("wallet_id").notNull(),
    /** convert | buy | sell | dividend */
    type: text("type").notNull(),
    symbol: text("symbol"),
    currency: text("currency").notNull(),
    /** Money that left the wallet (convert, buy) or entered it (sell, dividend) */
    amount: real("amount").notNull(),
    fee: real("fee").notNull().default(0),
    price: real("price"),
    quantity: real("quantity"),
    fxRate: real("fx_rate"),
    note: text("note"),
    simDay: integer("sim_day").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("practice_trades_wallet").on(t.walletId)],
);

/** Risk-comfort profile from onboarding. One per user; retaking replaces it. */
export const riskProfiles = sqliteTable("risk_profiles", {
  id: id(),
  userId: text("user_id").notNull().unique(),
  /** JSON array of chosen option indexes, one per question */
  answers: text("answers").notNull(),
  score: integer("score").notNull(),
  percent: integer("percent").notNull(),
  profile: text("profile").notNull(),
  monthlyBudget: text("monthly_budget").notNull().default("not-sure"),
  currencyFocus: text("currency_focus").notNull().default("not-sure"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 4-digit transaction PIN: approves conversions and "Start afresh" in practice mode. */
export const practicePins = sqliteTable("practice_pins", {
  id: id(),
  userId: text("user_id").notNull().unique(),
  pinHash: text("pin_hash").notNull(),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export type PracticeWallet = typeof practiceWallets.$inferSelect;

/**
 * Creates tables on startup if they don't exist, so a fresh clone runs with
 * no migration step. Keep in sync with the definitions above.
 */
/** Columns added after launch. Each is added once, if the table doesn't have it yet. */
export const addedColumns = [
  {
    table: "practice_wallets",
    column: "starting_value_ngn",
    sql: sql`ALTER TABLE practice_wallets ADD COLUMN starting_value_ngn REAL NOT NULL DEFAULT 60000`,
  },
];

export const bootstrapSql = [
  sql`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    password_hash TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  sql`CREATE TABLE IF NOT EXISTS learning_preferences (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    formats TEXT NOT NULL, experience TEXT NOT NULL DEFAULT 'new', goal TEXT NOT NULL DEFAULT 'learn',
    updated_at INTEGER NOT NULL)`,
  sql`CREATE TABLE IF NOT EXISTS lessons (
    id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, position INTEGER NOT NULL, title TEXT NOT NULL,
    summary TEXT NOT NULL, minutes INTEGER NOT NULL, level TEXT NOT NULL DEFAULT 'beginner', content TEXT NOT NULL)`,
  sql`CREATE TABLE IF NOT EXISTS lesson_progress (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    completed INTEGER NOT NULL DEFAULT 0, quiz_score INTEGER, completed_at INTEGER, updated_at INTEGER NOT NULL)`,
  sql`CREATE UNIQUE INDEX IF NOT EXISTS lesson_progress_user_lesson ON lesson_progress(user_id, lesson_id)`,
  sql`CREATE TABLE IF NOT EXISTS format_events (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    format TEXT NOT NULL, action TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  sql`CREATE INDEX IF NOT EXISTS format_events_user_format ON format_events(user_id, format)`,
  sql`CREATE TABLE IF NOT EXISTS practice_wallets (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    ngn_balance REAL NOT NULL, usd_balance REAL NOT NULL DEFAULT 0, sim_day INTEGER NOT NULL DEFAULT 0,
    starting_value_ngn REAL NOT NULL DEFAULT 60000, created_at INTEGER NOT NULL)`,
  sql`CREATE TABLE IF NOT EXISTS holdings (
    id TEXT PRIMARY KEY, wallet_id TEXT NOT NULL REFERENCES practice_wallets(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL, quantity REAL NOT NULL, avg_cost REAL NOT NULL)`,
  sql`CREATE UNIQUE INDEX IF NOT EXISTS holdings_wallet_symbol ON holdings(wallet_id, symbol)`,
  sql`CREATE TABLE IF NOT EXISTS practice_trades (
    id TEXT PRIMARY KEY, wallet_id TEXT NOT NULL REFERENCES practice_wallets(id) ON DELETE CASCADE,
    type TEXT NOT NULL, symbol TEXT, currency TEXT NOT NULL, amount REAL NOT NULL, fee REAL NOT NULL DEFAULT 0,
    price REAL, quantity REAL, fx_rate REAL, note TEXT, sim_day INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  sql`CREATE INDEX IF NOT EXISTS practice_trades_wallet ON practice_trades(wallet_id)`,
  sql`CREATE TABLE IF NOT EXISTS risk_profiles (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    answers TEXT NOT NULL, score INTEGER NOT NULL, percent INTEGER NOT NULL, profile TEXT NOT NULL,
    monthly_budget TEXT NOT NULL DEFAULT 'not-sure', currency_focus TEXT NOT NULL DEFAULT 'not-sure',
    updated_at INTEGER NOT NULL)`,
  sql`CREATE TABLE IF NOT EXISTS practice_pins (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    pin_hash TEXT NOT NULL, failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until INTEGER,
    updated_at INTEGER NOT NULL)`,
];
