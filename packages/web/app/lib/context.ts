import type { Db } from "@christmas-cards/db";
import { createContext } from "react-router";

/** Cloudflare bindings + execution context for the current request. */
export const cloudflareContext = createContext<{
  env: Env;
  ctx: ExecutionContext;
}>();

/** Drizzle client bound to D1, created once per request in workers/app.ts. */
export const dbContext = createContext<Db>();
