import { currentYear } from "~/lib/address";

/** Snowflakes for the background: fixed positions, so server and browser agree. */
const FLAKES = [
  [4, 0, 11, "❄"],
  [12, 6, 14, "❅"],
  [21, 2, 9, "❆"],
  [30, 9, 13, "❄"],
  [38, 4, 10, "❅"],
  [47, 11, 15, "❆"],
  [55, 1, 12, "❄"],
  [63, 7, 9, "❅"],
  [71, 3, 14, "❆"],
  [79, 10, 11, "❄"],
  [87, 5, 13, "❅"],
  [95, 8, 10, "❆"]
] as const;

/**
 * The festive frame around the household-facing pages (home and confirm),
 * dressed to match the confirm email. `below` sits under the card, on the
 * snowy background.
 */
export function Festive({
  fromName,
  below,
  children
}: {
  fromName: string;
  below?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="festive">
      <div className="snow" aria-hidden>
        {FLAKES.map(([left, delay, duration, flake], i) => (
          <span
            key={i}
            style={{
              left: `${left}%`,
              animationDelay: `-${delay}s`,
              animationDuration: `${duration}s`
            }}
          >
            {flake}
          </span>
        ))}
      </div>
      <main className="festive-card">
        <div className="candy-cane" aria-hidden />
        <header className="festive-header" aria-hidden>
          <span className="festive-tree">🎄</span>
          <span className="festive-greeting">Season's Greetings</span>
          {fromName && <span className="festive-from">from {fromName}</span>}
          <span className="festive-kicker">
            ❄ {currentYear()} Holiday Cards ❄
          </span>
        </header>
        <div className="festive-body">{children}</div>
        <footer className="festive-footer" aria-hidden>
          🎄 ❄ 🎁 ❄ 🎄
        </footer>
        <div className="candy-cane" aria-hidden />
      </main>
      {below && <div className="festive-below">{below}</div>}
    </div>
  );
}
