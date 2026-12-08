import { createClient } from "@libsql/client";
import { count, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { config } from "../config";
import { lessons as lessonSeeds } from "../data/lessons";
import * as schema from "./schema";

const client = createClient({ url: config.databaseUrl, authToken: config.databaseAuthToken });

export const db = drizzle(client, { schema });
export type Db = typeof db;

/** Creates tables if needed and loads the starter lessons into an empty database. */
export async function bootstrapDatabase() {
  for (const statement of schema.bootstrapSql) await db.run(statement);
  for (const { table, column, sql: statement } of schema.addedColumns) {
    const columns = await db.all<{ name: string }>(sql.raw(`PRAGMA table_info(${table})`));
    if (!columns.some((c) => c.name === column)) await db.run(statement);
  }
  const [{ value }] = await db.select({ value: count() }).from(schema.lessons);
  if (value === 0) await seedLessons();
}

/** Upserts every lesson in src/data/lessons.ts by slug. */
export async function seedLessons() {
  for (const lesson of lessonSeeds) {
    const data = {
      position: lesson.order,
      title: lesson.title,
      summary: lesson.summary,
      minutes: lesson.minutes,
      level: lesson.level,
      content: JSON.stringify(lesson.content),
    };
    await db
      .insert(schema.lessons)
      .values({ slug: lesson.slug, ...data })
      .onConflictDoUpdate({ target: schema.lessons.slug, set: data });
  }
  return lessonSeeds.length;
}

export function closeDatabase() {
  client.close();
}
