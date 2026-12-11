import { createRemoteJWKSet, jwtVerify } from "jose";
import type { MiddlewareFunction } from "react-router";

import { cloudflareContext } from "./context";

const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/**
 * Admin routes are protected by Cloudflare Access. Access signs every request
 * it lets through; we verify that signature so the admin stays locked even if
 * the Access policy is removed or the Worker is reached another way.
 *
 * The check is skipped only on the local dev server (`yarn dev` and the e2e
 * tests). That's decided when the app is built, not by a setting:
 * `import.meta.env.DEV` is always false in a deployed build. Deployed, if
 * Access isn't configured the admin refuses every request (fails closed).
 */
export const requireAdmin: MiddlewareFunction<Response> = async (
  { request, context },
  next
) => {
  const { env } = context.get(cloudflareContext);
  if (import.meta.env.DEV) return next();

  if (!env.CLOUDFLARE_ACCESS_TEAM_DOMAIN || !env.CLOUDFLARE_ACCESS_AUD) {
    throw new Response(
      "Admin is locked: Cloudflare Access is not configured.",
      {
        status: 403
      }
    );
  }
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) throw new Response("Forbidden", { status: 403 });

  const issuer = `https://${env.CLOUDFLARE_ACCESS_TEAM_DOMAIN}`;
  let keys = jwks.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwks.set(issuer, keys);
  }
  try {
    await jwtVerify(token, keys, {
      issuer,
      audience: env.CLOUDFLARE_ACCESS_AUD
    });
  } catch {
    throw new Response("Forbidden", { status: 403 });
  }
  return next();
};
