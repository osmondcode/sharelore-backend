import { collections } from "../db/mongo";

/** Permanently removes a user and everything linked to them. */
export async function deleteAccount(userId: string) {
  const c = await collections();
  const wallet = await c.wallets.findOne({ userId });
  if (wallet) {
    await c.trades.deleteMany({ walletId: wallet._id });
    await c.holdings.deleteMany({ walletId: wallet._id });
    await c.wallets.deleteOne({ _id: wallet._id });
  }
  await Promise.all([
    c.preferences.deleteMany({ userId }),
    c.progress.deleteMany({ userId }),
    c.events.deleteMany({ userId }),
    c.risk.deleteMany({ userId }),
    c.pins.deleteMany({ userId }),
    c.feedback.deleteMany({ userId }),
    c.streaks.deleteMany({ _id: userId }),
    c.daily.deleteMany({ userId }),
    c.push.deleteMany({ userId }),
  ]);
  await c.users.deleteOne({ _id: userId });
}
