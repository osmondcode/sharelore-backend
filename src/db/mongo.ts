import { MongoClient, type Db } from "mongodb";
import { config } from "../config";
import { lessons as lessonSeeds } from "../data/lessons";
import type {
  FormatEventDoc,
  HoldingDoc,
  LessonDoc,
  PinDoc,
  FeedbackDoc,
  SettingsDoc,
  AuditDoc,
  StreakDoc,
  DailyAttemptDoc,
  PushSubDoc,
  PreferenceDoc,
  ProgressDoc,
  RiskProfileDoc,
  TradeDoc,
  UserDoc,
  WalletDoc,
} from "./models";

/**
 * One MongoDB connection per server process. On Vercel each warm function
 * reuses it (kept on globalThis), so we don't open a new connection per request.
 */
type Cache = { client: MongoClient | null; ready: Promise<Db> | null };
const cache: Cache = ((globalThis as { __sharelore?: Cache }).__sharelore ??= { client: null, ready: null });

export function newId() {
  return crypto.randomUUID();
}

async function connect(): Promise<Db> {
  if (!config.mongoUri) {
    throw new Error("MONGODB_URI is not set. Add your MongoDB Atlas connection string to backend/.env.");
  }
  const client = new MongoClient(config.mongoUri, { maxPoolSize: 10, serverSelectionTimeoutMS: 10_000 });
  await client.connect();
  cache.client = client;
  const db = client.db(config.mongoDb);
  await ensureIndexes(db);
  if ((await db.collection<LessonDoc>("lessons").estimatedDocumentCount()) === 0) await seedLessons(db);
  return db;
}

/** Connects on first use and sets up indexes and starter lessons. Safe to call on every request. */
export function getDb(): Promise<Db> {
  if (!cache.ready) {
    cache.ready = connect().catch((err) => {
      cache.ready = null; // let the next request retry
      throw err;
    });
  }
  return cache.ready;
}

/** Typed collection handles. */
export async function collections() {
  const db = await getDb();
  return {
    users: db.collection<UserDoc>("users"),
    preferences: db.collection<PreferenceDoc>("learning_preferences"),
    lessons: db.collection<LessonDoc>("lessons"),
    progress: db.collection<ProgressDoc>("lesson_progress"),
    events: db.collection<FormatEventDoc>("format_events"),
    wallets: db.collection<WalletDoc>("practice_wallets"),
    holdings: db.collection<HoldingDoc>("holdings"),
    trades: db.collection<TradeDoc>("practice_trades"),
    risk: db.collection<RiskProfileDoc>("risk_profiles"),
    pins: db.collection<PinDoc>("practice_pins"),
    feedback: db.collection<FeedbackDoc>("feedback"),
    settings: db.collection<SettingsDoc>("settings"),
    audit: db.collection<AuditDoc>("admin_audit"),
    streaks: db.collection<StreakDoc>("streaks"),
    daily: db.collection<DailyAttemptDoc>("daily_attempts"),
    push: db.collection<PushSubDoc>("push_subscriptions"),
  };
}

async function ensureIndexes(db: Db) {
  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("learning_preferences").createIndex({ userId: 1 }, { unique: true }),
    db.collection("lessons").createIndex({ slug: 1 }, { unique: true }),
    db.collection("lessons").createIndex({ position: 1 }),
    db.collection("lesson_progress").createIndex({ userId: 1, lessonId: 1 }, { unique: true }),
    db.collection("format_events").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("practice_wallets").createIndex({ userId: 1 }, { unique: true }),
    db.collection("holdings").createIndex({ walletId: 1, symbol: 1 }, { unique: true }),
    db.collection("practice_trades").createIndex({ walletId: 1, createdAt: -1 }),
    db.collection("practice_trades").createIndex({ walletId: 1, symbol: 1 }),
    db.collection("risk_profiles").createIndex({ userId: 1 }, { unique: true }),
    db.collection("practice_pins").createIndex({ userId: 1 }, { unique: true }),
    db.collection("feedback").createIndex({ kind: 1, createdAt: -1 }),
    db.collection("feedback").createIndex({ userId: 1, kind: 1 }),
    db.collection("admin_audit").createIndex({ createdAt: -1 }),
    // Admin log entries (which can include a user's name and email) are deleted after 12 months (see the Privacy Policy).
    db.collection("admin_audit").createIndex({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 }),
    db.collection("daily_attempts").createIndex({ userId: 1, day: 1 }, { unique: true }),
    db.collection("daily_attempts").createIndex({ day: 1 }),
    db.collection("push_subscriptions").createIndex({ userId: 1 }),
    db.collection("streaks").createIndex({ current: -1 }),
    db.collection("users").createIndex({ createdAt: -1 }),
  ]);
}

/**
 * Adds any lesson from src/data/lessons.ts that isn't in the database yet.
 * Existing lessons are left alone so edits made in the admin panel are kept.
 * Pass { overwrite: true } (npm run db:seed -- --overwrite) to restore every lesson to the original text.
 */
export async function seedLessons(db?: Db, { overwrite = false } = {}) {
  const target = db ?? (await getDb());
  const lessons = target.collection<LessonDoc>("lessons");
  for (const l of lessonSeeds) {
    const fields = {
      position: l.order,
      title: l.title,
      summary: l.summary,
      minutes: l.minutes,
      level: l.level,
      content: l.content,
    };
    await lessons.updateOne(
      { slug: l.slug },
      overwrite
        ? { $set: { ...fields, updatedAt: new Date() }, $setOnInsert: { _id: newId(), published: true } }
        : { $setOnInsert: { _id: newId(), published: true, ...fields } },
      { upsert: true },
    );
  }
  return lessonSeeds.length;
}

export async function closeDb() {
  await cache.client?.close();
  cache.client = null;
  cache.ready = null;
}
