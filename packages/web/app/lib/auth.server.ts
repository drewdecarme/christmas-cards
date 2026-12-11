import { createRemoteJWKSet, jwtVerify } from "jose";
import type { MiddlewareFunction } from "react-router";

import { cloudflareContext } from "./context";

const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/**
 * Admin routes are protected by Cloudflare Access. Access signs every request
 * it lets through; we verify that signature so the admin stays locked even if
 * the Access policy is removed or the Worker is reached another way.
 *
 * Locally (vite dev) the check is skipped. In production, if Access isn't
 * configured the admin refuses every request (fails closed).
 */
export const requireAdmin: MiddlewareFunction<Response> = async (
  { request, context },
  next
) => {
  const { env } = context.get(cloudflareContext);
  if (import.meta.env.DEV && !env.ACCESS_AUD) return next();

  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    throw new Response(
      "Admin is locked: Cloudflare Access is not configured.",
      {
        status: 403
      }
    );
  }
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) throw new Response("Forbidden", { status: 403 });

  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  let keys = jwks.get(issuer);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwks.set(issuer, keys);
  }
  try {
    await jwtVerify(token, keys, { issuer, audience: env.ACCESS_AUD });
  } catch {
    throw new Response("Forbidden", { status: 403 });
  }
  return next();
};
