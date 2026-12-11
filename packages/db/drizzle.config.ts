import { defineConfig } from "drizzle-kit";

// Only used to generate SQL migrations (`yarn db:migration <name>`).
// They're applied with `wrangler d1 migrations apply` from packages/web.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema.ts",
  out: "./migrations",
  casing: "snake_case"
});
