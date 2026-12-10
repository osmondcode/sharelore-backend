/**
 * Shapes of the documents stored in MongoDB. Ids are UUID strings (not
 * ObjectIds) so they stay simple to put in tokens and URLs.
 */

export type UserDoc = {
  _id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: Date;
  /** "admin" can open the admin panel. Emails in ADMIN_EMAILS are always admins. */
  role?: "user" | "admin";
  /** Suspended users can't log in or use the API */
  suspended?: boolean;
  suspendedReason?: string | null;
  lastSeenAt?: Date;
  /** IANA time zone from their device (e.g. Africa/Lagos), so "today" means their today */
  timezone?: string;
  /** Daily reminder notifications */
  reminders?: { enabled: boolean };
};

/** How the learner said they like to learn (set during onboarding). One per user. */
export type PreferenceDoc = {
  _id: string;
  userId: string;
  /** Formats in the learner's order, e.g. ["visual","quiz","read"] */
  formats: string[];
  experience: string;
  goal: string;
  updatedAt: Date;
};

export type LessonDoc = {
  _id: string;
  slug: string;
  position: number;
  title: string;
  summary: string;
  minutes: number;
  level: string;
  /** { read, visual, story, quiz, practice } — see types/content.ts */
  content: unknown;
  /** Hidden from learners when false. Missing means published. */
  published?: boolean;
  updatedAt?: Date;
};

export type ProgressDoc = {
  _id: string;
  userId: string;
  lessonId: string;
  completed: boolean;
  quizScore: number | null;
  completedAt: Date | null;
  updatedAt: Date;
};

/** Every time a learner opens, finishes or skips a format. Drives the adaptive ordering. */
export type FormatEventDoc = {
  _id: string;
  userId: string;
  lessonId: string;
  format: string;
  action: string;
  createdAt: Date;
};

/** Practice mode: pretend money, realistic costs. One per user. */
export type WalletDoc = {
  _id: string;
  userId: string;
  ngnBalance: number;
  usdBalance: number;
  simDay: number;
  /** How many times the time machine was restarted. Each restart gets its own made-up future. Missing = 0. */
  timeline?: number;
  /** Total simulated days lived through across all restarts. Never goes back, so dividends can't be collected twice. Missing = simDay. */
  elapsedDays?: number;
  /** What the wallet was worth (in naira) when it was created; gains are measured from this */
  startingValueNgn: number;
  createdAt: Date;
};

export type HoldingDoc = {
  _id: string;
  walletId: string;
  symbol: string;
  quantity: number;
  /** Average cost per unit (fees included), in the asset's own currency */
  avgCost: number;
};

export type TradeDoc = {
  _id: string;
  walletId: string;
  type: "convert" | "buy" | "sell" | "dividend";
  symbol: string | null;
  currency: "USD" | "NGN";
  /** Money that left the wallet (convert, buy) or entered it (sell, dividend) */
  amount: number;
  fee: number;
  price: number | null;
  quantity: number | null;
  fxRate: number | null;
  note: string | null;
  simDay: number;
  /** Which time-machine run this happened in (0 = the first). Missing = 0. */
  timeline?: number;
  createdAt: Date;
};

/** Risk-comfort profile from onboarding. One per user; retaking replaces it. */
export type RiskProfileDoc = {
  _id: string;
  userId: string;
  answers: number[];
  score: number;
  percent: number;
  profile: string;
  monthlyBudget: string;
  currencyFocus: string;
  updatedAt: Date;
};

/** 4-digit transaction PIN: approves conversions and "Start afresh". */
export type PinDoc = {
  _id: string;
  userId: string;
  pinHash: string;
  failedAttempts: number;
  lockedUntil: Date | null;
  updatedAt: Date;
};

/** Trades go to the browser with `id` instead of Mongo's `_id`. */
export function publicTrade({ _id, ...rest }: TradeDoc) {
  return { id: _id, ...rest };
}

/** App ratings, reviews, suggestions and problem reports. One review per user (editable). */
export type FeedbackKind = "review" | "suggestion" | "problem";
export type FeedbackDoc = {
  _id: string;
  kind: FeedbackKind;
  /** null for guests (they can suggest or report, not rate) */
  userId: string | null;
  name: string | null;
  /** Guests can leave an email so we can reply */
  email: string | null;
  rating: number | null;
  message: string;
  category: string | null;
  page: string | null;
  status: "new" | "seen" | "done";
  createdAt: Date;
  updatedAt: Date;
};

/** App-wide switches the admin panel controls. A single document with _id "app". */
export type SettingsDoc = {
  _id: "app";
  signupsOpen: boolean;
  guestModeEnabled: boolean;
  freeLessons: number;
  startingNgn: number;
  startingUsd: number;
  /** e.g. 0.015 for 1.5% */
  tradeFee: number;
  hiddenSymbols: string[];
  announcement: { active: boolean; text: string; tone: "info" | "success" | "warning"; link: string | null };
  maintenance: { active: boolean; message: string };
  updatedAt: Date;
  updatedBy: string | null;
};

/** Every change made in the admin panel. */
export type AuditDoc = {
  _id: string;
  adminId: string;
  adminName: string;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  createdAt: Date;
};

/** One row per user: their daily-quiz streak. _id is the userId. */
export type StreakDoc = {
  _id: string;
  current: number;
  longest: number;
  /** YYYY-MM-DD (in the user's time zone) of the last daily quiz they finished */
  lastDay: string | null;
  totalDays: number;
  updatedAt: Date;
};

/** A finished daily quiz. One per user per day. */
export type DailyAttemptDoc = {
  _id: string;
  userId: string;
  day: string;
  score: number;
  correct: number;
  total: number;
  createdAt: Date;
};

/** A browser/phone that agreed to receive push notifications. _id is a hash of the endpoint. */
export type PushSubDoc = {
  _id: string;
  userId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent: string | null;
  createdAt: Date;
  /** Day (user's time zone) we last sent a reminder, so one is sent at most once a day */
  lastReminderDay?: string | null;
};
