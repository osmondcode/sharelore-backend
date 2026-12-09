import { closeDb, getDb, seedLessons } from "./mongo";

/**
 * `npm run db:seed` adds lessons from src/data/lessons.ts that aren't in the database yet.
 * `npm run db:seed -- --overwrite` puts every lesson back to the text in src/data/lessons.ts
 * (this replaces edits made in the admin panel).
 */
async function main() {
  const overwrite = process.argv.includes("--overwrite");
  const db = await getDb();
  const total = await seedLessons(db, { overwrite });
  console.log(overwrite ? `Restored ${total} lessons to the original text.` : `Checked ${total} lessons; added any missing.`);
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
