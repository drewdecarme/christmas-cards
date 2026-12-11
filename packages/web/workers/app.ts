import { createDb } from "@christmas-cards/db";
import { createRequestHandler, RouterContextProvider } from "react-router";

import { cloudflareContext, dbContext } from "../app/lib/context";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE
);

export default {
  async fetch(request, env, ctx) {
    const context = new RouterContextProvider();
    context.set(cloudflareContext, { env, ctx });
    context.set(dbContext, createDb(env.DB));
    return requestHandler(request, context);
  }
} satisfies ExportedHandler<Env>;
