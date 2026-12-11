import { fileURLToPath } from "node:url";

import { createDb, type Db } from "@christmas-cards/db";
import { getPlatformProxy } from "wrangler";

/**
 * This PR's own Preview database (christmas-cards-pr-<n>), through the same
 * Drizzle client the app uses. `preview-db.ts up` writes the config, where
 * the binding is remote, so wrangler connects to the real database.
 */
const config = fileURLToPath(
  new URL("../../web/.wrangler/preview-db.json", import.meta.url)
);

export async function openPreviewDb(): Promise<{
  db: Db;
  close: () => Promise<void>;
}> {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: config,
    persist: false
  });
  return { db: createDb(proxy.env.DB), close: proxy.dispose };
}
