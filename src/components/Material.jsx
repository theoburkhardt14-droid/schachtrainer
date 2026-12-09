import { useSettings, pieceUrl } from "../lib/settings.jsx";

const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ORDER = ["q", "r", "b", "n", "p"];

/** Zählt Figuren pro Farbe aus der FEN. */
function count(fen) {
  const c = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(" ")[0]) {
    const t = ch.toLowerCase();
    if (!(t in VAL)) continue;
    c[ch === t ? "b" : "w"][t]++;
  }
  return c;
}

/**
 * Zeigt die von `color` geschlagenen Figuren und den Materialvorsprung (+N).
 */
export default function Material({ fen, color, label }) {
  const { pieceSet } = useSettings();
  const c = count(fen);
  const enemy = color === "w" ? "b" : "w";
  const points = (side) => ORDER.reduce((s, t) => s + c[side][t] * VAL[t], 0);
  const diff = points(color) - points(enemy);
  const captured = [];
  for (const t of ORDER) {
    // Umwandlungen können mehr Figuren als zu Beginn ergeben
    const missing = Math.max(0, START[t] - c[enemy][t]);
    for (let i = 0; i < missing; i++) captured.push(t);
  }
  return (
    <div className="material">
      <span className={`mat-dot ${color}`} />
      {label && <span className="mat-label">{label}</span>}
      <span className="mat-pieces">
        {captured.map((t, i) => (
          <img
            key={i}
            src={pieceUrl(pieceSet, enemy, t)}
            alt=""
            className={i > 0 && captured[i - 1] === t ? "stack" : ""}
          />
        ))}
      </span>
      {diff > 0 && <span className="mat-diff">+{diff}</span>}
    </div>
  );
}
