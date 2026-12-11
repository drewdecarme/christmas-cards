import type { HouseholdStatus } from "@christmas-cards/db";

const SKIP = new Set(["the", "and", "&", "family"]);

/** Initials from a card name: "Mark & Susan Smith" → "MS", "The Emerys" → "E". */
function initials(name: string) {
  const words = name
    .split(/\s+/)
    .filter((w) => w && !SKIP.has(w.toLowerCase()) && /[a-z]/i.test(w));
  const picked = words.length > 1 ? [words[0], words.at(-1)!] : words;
  return picked.map((w) => w[0]!.toUpperCase()).join("") || "?";
}

const HUES = [152, 200, 24, 280, 340, 45, 175, 230];

export function Avatar({ id, name }: { id: string; name: string }) {
  const n = [...id].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  const hue = HUES[n % HUES.length];
  return (
    <span
      className="avatar"
      aria-hidden
      style={{
        background: `hsl(${hue} 45% 90%)`,
        color: `hsl(${hue} 45% 28%)`
      }}
    >
      {initials(name)}
    </span>
  );
}

const STATUS_LABEL: Record<HouseholdStatus, string> = {
  Active: "Active",
  NeedsAddress: "Needs address",
  DoNotSend: "Do not send",
  Moved: "Moved"
};

export function StatusBadge({ status }: { status: HouseholdStatus }) {
  return (
    <span className={`badge status-${status}`}>
      <span className="dot" />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** A settings-style section: title and description on the left, content on the right. */
export function Section({
  title,
  description,
  children
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="pane-section">
      <div className="pane-section-head">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      <div className="pane-section-body">{children}</div>
    </section>
  );
}

/** A confirmation message that fades out on its own. */
export function Toast({ message }: { message: string }) {
  return (
    <div className="toast" role="status" key={message}>
      <span className="toast-icon">✓</span>
      {message}
    </div>
  );
}
