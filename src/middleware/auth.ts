import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { HttpError } from "../lib/errors";

type TokenPayload = { sub: string };

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId } satisfies TokenPayload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

/** Reads `Authorization: Bearer <token>` and sets res.locals.userId. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new HttpError(401, "Please log in.");
  try {
    const payload = jwt.verify(token, config.jwtSecret) as TokenPayload;
    res.locals.userId = payload.sub;
    next();
  } catch {
    throw new HttpError(401, "Your session has expired. Please log in again.");
  }
}

/** Like requireAuth, but guests are allowed through (res.locals.userId stays unset). */
export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (token) {
    try {
      res.locals.userId = (jwt.verify(token, config.jwtSecret) as TokenPayload).sub;
    } catch {
      /* expired or bad token: treat as a guest */
    }
  }
  next();
}

export function userIdOf(res: Response): string {
  const id = res.locals.userId as string | undefined;
  if (!id) throw new HttpError(401, "Please log in.");
  return id;
}
