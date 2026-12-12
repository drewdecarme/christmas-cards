/**
 * A new random secret for a household's /confirm/:token link: 24 random
 * bytes as URL-safe base64 (32 characters).
 */
export function newConfirmToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
