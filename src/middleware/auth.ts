import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import type { UserDoc } from "../db/models";
import { collections } from "../db/mongo";
import { HttpError } from "../lib/errors";
import { getSettings } from "../services/settings";

type TokenPayload = { sub: string };

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId } satisfies TokenPayload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

function tokenUserId(req: Request): string | null {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  try {
    return (jwt.verify(token, config.jwtSecret) as TokenPayload).sub;
  } catch {
    return null;
  }
}

/** Admins: role "admin" in the database, or an email listed in ADMIN_EMAILS. */
export function isAdminUser(user: Pick<UserDoc, "email" | "role"> | null | undefined) {
  if (!user) return false;
  return user.role === "admin" || config.adminEmails.includes(user.email.toLowerCase());
}

export function suspendedError(user: Pick<UserDoc, "suspendedReason">) {
  return new HttpError(
    403,
    `Your account has been suspended${user.suspendedReason ? `: ${user.suspendedReason}` : ""}. Contact support if you think this is a mistake.`,
  );
}

const SEEN_EVERY_MS = 5 * 60_000;

/**
 * Reads `Authorization: Bearer <token>`, checks the account still exists and isn't suspended,
 * and sets res.locals.userId (and res.locals.user).
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  if (!header.startsWith("Bearer ")) throw new HttpError(401, "Please log in.");
  const userId = tokenUserId(req);
  if (!userId) throw new HttpError(401, "Your session has expired. Please log in again.");
  const { users } = await collections();
  const user = await users.findOne({ _id: userId }, { projection: { passwordHash: 0 } });
  if (!user) throw new HttpError(401, "Account not found. Please log in again.");
  if (user.suspended) throw suspendedError(user);
  res.locals.userId = userId;
  res.locals.user = user;
  // Remember roughly when they were last active (for the admin panel), without a write on every request.
  if (!user.lastSeenAt || Date.now() - new Date(user.lastSeenAt).getTime() > SEEN_EVERY_MS) {
    users.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } }).catch(() => {});
  }
  next();
}

/** Like requireAuth, but guests are allowed through (res.locals.userId stays unset). */
export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const userId = tokenUserId(req);
  if (userId) res.locals.userId = userId;
  next();
}

/** requireAuth + admin check. */
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  await requireAuth(req, res, () => {});
  if (!isAdminUser(res.locals.user as UserDoc)) throw new HttpError(403, "Only Sharelore admins can do this.");
  next();
}

export function userIdOf(res: Response): string {
  const id = res.locals.userId as string | undefined;
  if (!id) throw new HttpError(401, "Please log in.");
  return id;
}

/** Paths that keep working during maintenance, so people can see the message and admins can log in. */
const MAINTENANCE_OPEN = ["/health", "/settings", "/auth/login", "/auth/me"];

/** While maintenance mode is on, only admins can use the API. */
export async function maintenanceGate(req: Request, _res: Response, next: NextFunction) {
  const settings = await getSettings();
  if (!settings.maintenance.active || MAINTENANCE_OPEN.some((p) => req.path === p || req.path.startsWith("/admin"))) {
    return next();
  }
  const userId = tokenUserId(req);
  if (userId) {
    const { users } = await collections();
    const user = await users.findOne({ _id: userId }, { projection: { email: 1, role: 1 } });
    if (isAdminUser(user)) return next();
  }
  throw new HttpError(503, settings.maintenance.message || "Sharelore is down for maintenance. Please check back soon.");
}
