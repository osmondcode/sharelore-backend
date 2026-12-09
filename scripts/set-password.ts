/**
 * Set a new password for an account (and make it an admin), straight in the database.
 * Use it when you're locked out of your own account.
 *
 *   npm run set-password -- you@example.com "your new password"
 *   npm run set-password -- you@example.com "your new password" --no-admin
 *
 * It uses MONGODB_URI from backend/.env, so it changes whichever database that points at.
 */
import bcrypt from "bcryptjs";
import { closeDb, collections, getDb } from "../src/db/mongo";

async function main() {
  const [email, password] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const makeAdmin = !process.argv.includes("--no-admin");
  if (!email || !password) {
    console.error('Usage: npm run set-password -- you@example.com "new password"');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("The password needs at least 8 characters.");
    process.exit(1);
  }

  await getDb();
  const { users } = await collections();
  const user = await users.findOne({ email: email.trim().toLowerCase() });
  if (!user) {
    console.error(`No account found for ${email}. Sign up in the app first.`);
    process.exit(1);
  }
  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash: await bcrypt.hash(password, 10),
        suspended: false,
        suspendedReason: null,
        ...(makeAdmin ? { role: "admin" as const } : {}),
      },
    },
  );
  console.log(`Done. ${user.name} <${user.email}> can now log in with the new password${makeAdmin ? " and is an admin" : ""}.`);
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
