import { drizzle } from "drizzle-orm/d1";

import * as schema from "./schema.ts";

export * from "./schema.ts";
export {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql
} from "drizzle-orm";

/** Create a Drizzle client bound to a D1 database (env.DB in the Worker). */
export function createDb(d1: D1Database) {
  return drizzle(d1, { schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;
