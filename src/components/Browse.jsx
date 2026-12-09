import { useEffect, useState } from "react";

/**
 * Rein visuelles Vor- und Zurückblättern durch die gespielten Züge.
 * Die Partie selbst bleibt unverändert; sobald ein neuer Zug kommt, springt die Ansicht zurück auf "live".
 * @param {object[]} history verbose Züge (chess.js, mit before/after)
 * @param {string} liveFen aktuelle Stellung
 */
export function useBrowse(history, liveFen) {
  const [idx, setIdx] = useState(null); // null = aktuelle Stellung
  const n = history.length;

  useEffect(() => setIdx(null), [liveFen]);

  const cur = idx ?? n;
  const go = (i) => {
    const c = Math.max(0, Math.min(n, i));
    setIdx(c === n ? null : c);
  };

  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowLeft") go(cur - 1);
      else if (e.key === "ArrowRight") go(cur + 1);
      else if (e.key === "ArrowUp" || e.key === "Home") go(0);
      else if (e.key === "ArrowDown" || e.key === "End") go(n);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const browsing = idx !== null;
  let view = null;
  if (browsing) {
    const fen = idx === 0 ? history[0]?.before ?? liveFen : history[idx - 1].after;
    const last = idx > 0 ? [history[idx - 1].from, history[idx - 1].to] : null;
    view = { fen, lastMove: last };
  }
  return { browsing, view, cur, n, go };
}

/** Steuerleiste ⏮ ◀ ▶ ⏭ unter dem Brett. */
export function BrowseBar({ nav, backLabel = "zurück zur Partie" }) {
  const { cur, n, go, browsing } = nav;
  return (
    <div className="browse-bar">
      <button onClick={() => go(0)} disabled={cur === 0} title="Zum Anfang (↑ / Pos1)">
        ⏮
      </button>
      <button onClick={() => go(cur - 1)} disabled={cur === 0} title="Zug zurück (←)">
        ◀
      </button>
      <button onClick={() => go(cur + 1)} disabled={cur === n} title="Zug vor (→)">
        ▶
      </button>
      <button onClick={() => go(n)} disabled={cur === n} title="Zur aktuellen Stellung (↓ / Ende)">
        ⏭
      </button>
      {browsing && (
        <span className="browse-note">
          Ansicht: Zug {cur}/{n} · <button className="link" onClick={() => go(n)}>{backLabel}</button>
        </span>
      )}
    </div>
  );
}
