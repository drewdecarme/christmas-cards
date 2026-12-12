import { createCookie } from "react-router";

/**
 * A one-time message carried across a redirect, e.g. "Household added." after
 * the new-household form opens the household it created. Shown as text only.
 */
const flash = createCookie("flash", {
  path: "/admin",
  httpOnly: true,
  sameSite: "lax",
  maxAge: 60
});

/** Headers for a redirect that should show `message` on the next page. */
export async function setFlash(message: string) {
  return { "Set-Cookie": await flash.serialize(message) };
}

/** Read the message, if any, and the headers that clear it. */
export async function takeFlash(request: Request) {
  const value: unknown = await flash.parse(request.headers.get("Cookie"));
  if (typeof value !== "string" || !value) return { message: null };
  return {
    message: value,
    headers: { "Set-Cookie": await flash.serialize("", { maxAge: 0 }) }
  };
}
