// Open Graph / Twitter tags so a shared link unfurls as a card in
// Messages, Slack, Facebook and the like. Scrapers need absolute URLs.
// Never put household details here: anyone holding the link can see them.
export const shareDescription =
  "Help us get your holiday card to the right address.";

export function shareMeta({
  origin,
  path = "/",
  title,
  description = shareDescription
}: {
  origin: string;
  path?: string;
  title: string;
  description?: string;
}) {
  const image = `${origin}/og-image.png`;
  return [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "Christmas Cards" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: `${origin}${path}` },
    { property: "og:image", content: image },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: "Season's Greetings: holiday cards" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: image }
  ];
}

// "Season's Greetings from …", or just "Season's Greetings" without a name.
export function greetingTitle(fromName: string | undefined) {
  return fromName
    ? `Season's Greetings from ${fromName}`
    : "Season's Greetings";
}
