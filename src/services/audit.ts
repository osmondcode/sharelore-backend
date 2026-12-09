import type { Response } from "express";
import type { UserDoc } from "../db/models";
import { collections, newId } from "../db/mongo";

/** Records an admin action in the activity log. Never blocks the action if logging fails. */
export async function audit(res: Response, action: string, target: string | null, details: Record<string, unknown> | null) {
  const admin = res.locals.user as UserDoc | undefined;
  if (!admin) return;
  try {
    const { audit: log } = await collections();
    await log.insertOne({
      _id: newId(),
      adminId: admin._id,
      adminName: admin.name,
      action,
      target,
      details,
      createdAt: new Date(),
    });
  } catch (err) {
    console.error("[audit] could not record", action, err);
  }
}
