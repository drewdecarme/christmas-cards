// Shared by every confirm-email design, so they all say the same thing.
// Kept outside src/emails/, where the preview tool treats each file as an email.

export type ConfirmEmailProps = {
  kind: "request" | "reminder";
  /** Name exactly as printed on the card. */
  cardName: string;
  /** The mailing address, one line per entry; empty when there isn't one. */
  addressLines: string[];
  /** The household's private /confirm/:token link. */
  confirmUrl: string;
  year: number;
  /** Who the card is from, for the sign-off. */
  fromName: string;
};

/** The opening paragraph, shared with the plain-text version. */
export function introText({
  kind,
  cardName
}: Pick<ConfirmEmailProps, "kind" | "cardName">) {
  return kind === "reminder"
    ? `Just a quick reminder: we're getting our holiday card list ready and want to make sure we have the right address for ${cardName}.`
    : `We're getting our holiday card list ready and want to make sure we have the right address for ${cardName}.`;
}

/** The inbox preview line. */
export function previewText({ kind, year }: ConfirmEmailProps) {
  return kind === "reminder"
    ? `A quick reminder: is this still your address for our ${year} holiday cards?`
    : `Is this still your address? We're getting our ${year} holiday cards ready.`;
}

/** Sample data for the preview tool (`yarn workspace @christmas-cards/email dev`). */
export const previewProps: ConfirmEmailProps = {
  kind: "request",
  cardName: "The Testers",
  addressLines: ["10 MAIN ST", "WILMINGTON, DE 19808-0001"],
  confirmUrl: "http://localhost:5173/confirm/preview-token",
  year: new Date().getFullYear(),
  fromName: "Drew & Heather"
};
