import { useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import Board from "./Board.jsx";
import Material from "./Material.jsx";
import { EvalBar } from "./Coach.jsx";
import { getCoachEngine, toWhitePov, formatScore } from "../lib/engine.js";
import { deSan, describeMove, describeEval, pvToSan, reasonSentences } from "../lib/coach.js";

/**
 * Engine-Analyse eines falschen Zuges: zeigt die Stellung nach dem Zug, die besten
 * Antworten des Gegners (bis zu 3 Varianten) und lässt dich jede Variante Zug für Zug durchgehen.
 * props: fenBefore (Stellung vor deinem Zug), move (verbose Zug), orientation, onClose
 */
export default function Refutation({ fenBefore, move, orientation, onClose }) {
  const fenAfter = useMemo(() => {
    const c = new Chess(fenBefore);
    c.move(move);
    return c.fen();
  }, [fenBefore, move]);
  const [analysis, setAnalysis] = useState(null);
  const [lineIdx, setLineIdx] = useState(0);
  const [ply, setPly] = useState(0); // 0 = Stellung direkt nach deinem Zug

  useEffect(() => {
    let alive = true;
    const c = new Chess(fenAfter);
    if (c.isGameOver()) {
      setAnalysis({ lines: [] });
      return;
    }
    getCoachEngine()
      .analyse(fenAfter, { movetime: 1500, multipv: 3 })
      .then((a) => alive && setAnalysis(a));
    return () => {
      alive = false;
    };
  }, [fenAfter]);

  // Varianten als Züge (verbose) aufbereiten
  const lines = useMemo(() => {
    if (!analysis) return [];
    const turn = new Chess(fenAfter).turn();
    return analysis.lines
      .filter((l) => l.pv?.length)
      .map((l) => ({ moves: pvToSan(fenAfter, l.pv, 10), score: toWhitePov(l, turn) }));
  }, [analysis, fenAfter]);

  const line = lines[lineIdx];
  const lineMoves = line?.moves ?? [];

  // Pfeiltasten steuern hier die Variante (Vorrang vor der Zugnavigation der Aufgabe)
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
      const n = lineMoves.length;
      let handled = true;
      if (e.key === "ArrowLeft") setPly((p) => Math.max(0, p - 1));
      else if (e.key === "ArrowRight") setPly((p) => Math.min(n, p + 1));
      else if (e.key === "ArrowUp" || e.key === "Home") setPly(0);
      else if (e.key === "ArrowDown" || e.key === "End") setPly(n);
      else if (e.key === "Escape") onClose();
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [lineMoves.length, onClose]);

  const shownFen = ply === 0 ? fenAfter : lineMoves[ply - 1].after;
  const shownLast = ply === 0 ? [move.from, move.to] : [lineMoves[ply - 1].from, lineMoves[ply - 1].to];
  const nextMove = lineMoves[ply];
  const arrows = nextMove ? [{ from: nextMove.from, to: nextMove.to, color: "#e2605a" }] : [];
  // Ein falscher Zug ist nie "ruhig und verbessernd" – dann lieber direkt auf die Widerlegung verweisen
  const myReasons = describeMove(fenBefore, move).map((r) =>
    r.startsWith("ist ein ruhiger") ? "übersieht die starke Antwort des Gegners." : r
  );
  const nextReasons = nextMove ? describeMove(nextMove.before, nextMove, ply === 0 ? move : lineMoves[ply - 1]) : null;
  const bestScore = lines[0]?.score;

  const pick = (i) => {
    setLineIdx(i);
    setPly(0);
  };

  return (
    <div className="layout">
      <div className="board-col">
        <Material fen={shownFen} color={orientation === "w" ? "b" : "w"} />
        <div className="board-with-eval">
          <EvalBar score={line?.score} orientation={orientation} />
          <Board fen={shownFen} orientation={orientation} movable={null} lastMove={shownLast} arrows={arrows} />
        </div>
        <Material fen={shownFen} color={orientation} />
        <div className="browse-bar">
          <button onClick={() => setPly(0)} disabled={ply === 0} title="Zur Stellung nach deinem Zug (↑)">
            ⏮
          </button>
          <button onClick={() => setPly((p) => Math.max(0, p - 1))} disabled={ply === 0} title="Zug zurück (←)">
            ◀
          </button>
          <button onClick={() => setPly((p) => Math.min(lineMoves.length, p + 1))} disabled={ply >= lineMoves.length} title="Zug vor (→)">
            ▶
          </button>
          <button onClick={() => setPly(lineMoves.length)} disabled={ply >= lineMoves.length} title="Ende der Variante (↓)">
            ⏭
          </button>
          <span className="browse-note">
            {ply === 0 ? "Stellung nach deinem Zug" : `Variante: Zug ${ply}/${lineMoves.length}`}
          </span>
        </div>
      </div>

      <div className="side-col">
        <section className="panel refute">
          <button className="ghost small back" onClick={onClose}>
            ← Zurück zur Aufgabe
          </button>
          <h2 className="op-title">Engine-Analyse: {deSan(move.san)}</h2>
          <div className="msg bad">
            <strong className="msg-title">Dein Zug {deSan(move.san)}</strong>
            {reasonSentences(deSan(move.san), myReasons)
              .slice(0, 2)
              .map((t, i) => (
                <p key={i}>{t}</p>
              ))}
            {bestScore && (
              <p className="eval-text">
                Danach: {describeEval(bestScore)} ({formatScore(bestScore)}).
              </p>
            )}
          </div>

          <h3 className="refute-h">Beste Antworten des Gegners</h3>
          {!analysis ? (
            <p className="muted">Die Engine rechnet …</p>
          ) : lines.length === 0 ? (
            <p className="muted">Die Partie ist nach deinem Zug beendet.</p>
          ) : (
            <div className="refute-lines">
              {lines.map((l, i) => (
                <button key={i} className={`refute-line ${i === lineIdx ? "on" : ""}`} onClick={() => pick(i)}>
                  <span className={`refute-score ${scoreSide(l.score)}`}>{formatScore(l.score)}</span>
                  <span className="refute-moves">
                    {l.moves.map((m, j) => (
                      <span
                        key={j}
                        className={`rm ${i === lineIdx && ply === j + 1 ? "active" : ""} ${j % 2 === 0 ? "opp" : "you"}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setLineIdx(i);
                          setPly(j + 1);
                        }}
                      >
                        {deSan(m.san)}
                      </span>
                    ))}
                  </span>
                </button>
              ))}
            </div>
          )}

          {nextMove && (
            <div className="msg info">
              <strong className="msg-title">
                {ply % 2 === 0 ? "Antwort des Gegners" : "Deine beste Fortsetzung"}: {deSan(nextMove.san)}
              </strong>
              {reasonSentences(deSan(nextMove.san), nextReasons).map((t, i) => (
                <p key={i}>{t}</p>
              ))}
              <p className="muted small">Mit ▶ oder → spielst du den Zug auf dem Brett.</p>
            </div>
          )}
          <div className="btn-row">
            <button className="primary" onClick={onClose}>
              Zurück zur Aufgabe
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function scoreSide(s) {
  if (!s) return "";
  const v = s.mate !== undefined ? s.mate : s.cp ?? 0;
  return v > 30 ? "w" : v < -30 ? "b" : "eq";
}
