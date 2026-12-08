import { bootstrapDatabase, closeDatabase, seedLessons } from "./client";

/** `npm run db:seed` — re-load lessons after editing src/data/lessons.ts. */
async function main() {
  await bootstrapDatabase();
  const total = await seedLessons();
  console.log(`Seeded ${total} lessons.`);
  closeDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
