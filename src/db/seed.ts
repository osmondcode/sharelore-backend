import { closeDb, getDb, seedLessons } from "./mongo";

/** `npm run db:seed` — reload lessons after editing src/data/lessons.ts. */
async function main() {
  await getDb();
  const total = await seedLessons();
  console.log(`Seeded ${total} lessons.`);
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
