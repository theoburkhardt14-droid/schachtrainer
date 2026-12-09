import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import Board from "../components/Board.jsx";
import Material from "../components/Material.jsx";
import { useBrowse, BrowseBar } from "../components/Browse.jsx";
import { ExplanationCard, EvalBar } from "../components/Coach.jsx";
import { CLASSES, classifyMove, deSan, explainMove, explainBest } from "../lib/coach.js";
import { getCoachEngine, toWhitePov, winChance } from "../lib/engine.js";
import { listGames, upsertGame, deleteGame, RESULT_LABEL } from "../lib/games.js";
import { isBookLine } from "../lib/book.js";

const ANALYSIS_MS = 800; // Rechenzeit pro Stellung – länger = weniger Messrauschen

// ---------- Berechnungen ----------

/** Spielt die gespeicherten SAN-Züge nach und liefert Stellungen und Züge. */
function replay(game) {
  // Partien aus einer Taktikaufgabe beginnen nicht in der Grundstellung
  const c = game.startFen ? new Chess(game.startFen) : new Chess();
  const moves = [];
  const fens = [c.fen()];
  for (const san of game.moves) {
    try {
      moves.push(c.move(san));
      fens.push(c.fen());
    } catch {
      break;
    }
  }
  return { moves, fens };
}

/** Bewertung einer Stellung aus Weiß-Sicht. */
function scoreW(entry, fen) {
  if (!entry) return null;
  const turn = fen.split(" ")[1];
  if (entry.terminal === "mate") return { mate: turn === "w" ? -1 : 1 };
  if (entry.terminal === "draw") return { cp: 0 };
  return toWhitePov(entry, turn);
}

const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

function gameAccuracy(values) {
  if (!values.length) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const harmonic = values.length / values.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return (mean + harmonic) / 2;
}

/** Klassifizierung und Genauigkeit aller Züge. */
/** Engine-Varianten eines gespeicherten Analyse-Eintrags (beste + ggf. zweitbeste). */
const linesOf = (entry) => (entry?.pv?.length ? [entry, ...(entry.alt ? [entry.alt] : [])] : []);

function evaluate(moves, fens, analysis) {
  const fromStart = fens[0] === new Chess().fen(); // Buchzüge nur bei Partien aus der Grundstellung
  if (!analysis) return null;
  const wc = fens.map((f, i) => winChance(scoreW(analysis[i], f)));
  const perMove = [];
  moves.forEach((m, i) => {
    const before = m.color === "w" ? wc[i] : 100 - wc[i];
    const after = m.color === "w" ? wc[i + 1] : 100 - wc[i + 1];
    const loss = Math.max(0, before - after);
    const { cls } = classifyMove({
      fenBefore: fens[i],
      move: m,
      before: { lines: linesOf(analysis[i]) },
      after: { lines: linesOf(analysis[i + 1]) },
      prev: moves[i - 1],
      prevCls: perMove[i - 1]?.cls,
      book: fromStart && isBookLine(moves.slice(0, i + 1).map((x) => x.san)),
    });
    perMove.push({ loss, acc: moveAccuracy(loss), cls });
  });
  const side = (c) => {
    const list = perMove.filter((_, i) => moves[i].color === c);
    const count = (k) => list.filter((x) => x.cls === k).length;
    const counts = Object.fromEntries(Object.keys(CLASSES).map((k) => [k, count(k)]));
    return { acc: gameAccuracy(list.map((x) => x.acc)), ...counts };
  };
  return { wc, perMove, w: side("w"), b: side("b") };
}

// ---------- Komponenten ----------

export default function History() {
  const [games, setGames] = useState(() => listGames());
  const [openId, setOpenId] = useState(null);
  const [confirmId, setConfirmId] = useState(null); // Löschen per zweitem Klick bestätigen
  const open = games.find((g) => g.id === openId);

  const refresh = () => setGames(listGames());
  // Neu einlesen, nachdem der Partie-Reiter beim Verlassen die laufende Partie gespeichert hat
  useEffect(() => refresh(), []);

  if (open) {
    return (
      <Analysis
        key={open.id}
        game={open}
        onBack={() => {
          refresh();
          setOpenId(null);
        }}
        onSaved={refresh}
      />
    );
  }

  return (
    <div className="history-home">
      <div className="openings-intro">
        <h2>Partieverlauf</h2>
        <p className="muted">
          Alle Partien gegen die Engine. Öffne eine Partie, um sie Zug für Zug analysieren zu lassen – mit Genauigkeit,
          Fehlerübersicht und Erklärungen des Coaches.
        </p>
      </div>
      {games.length === 0 ? (
        <div className="panel empty-history">
          Noch keine Partien gespeichert. Spiele im Reiter <b>Gegen Engine</b> – beendete, aufgegebene und abgebrochene
          Partien (ab 4 Zügen) landen automatisch hier.
        </div>
      ) : (
        <div className="game-list">
          {games.map((g) => (
            <div key={g.id} className="game-row panel">
              <span className={`result-badge ${g.result}`}>{RESULT_LABEL[g.result] ?? g.result}</span>
              <div className="gr-main">
                <div className="gr-title">
                  <span className={`side-chip ${g.color}`}>{g.color === "w" ? "Weiß" : "Schwarz"}</span>
                  <b>vs. Engine {g.elo}</b>
                  {g.opening && <span className="muted small">· {g.startFen ? "ab Stellung aus " : ""}{g.opening}</span>}
                </div>
                <div className="muted small">
                  {new Date(g.date).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  {Math.ceil(g.moves.length / 2)} Züge · {g.resultText}
                </div>
              </div>
              <div className="gr-acc">
                {g.summary ? (
                  <>
                    <span title="Deine Genauigkeit">
                      Du <b>{Math.round(g.summary[g.color])}%</b>
                    </span>
                    <span className="muted" title="Genauigkeit der Engine">
                      Engine {Math.round(g.summary[g.color === "w" ? "b" : "w"])}%
                    </span>
                  </>
                ) : (
                  <span className="muted small">nicht analysiert</span>
                )}
              </div>
              <div className="gr-actions">
                <button className="primary" onClick={() => setOpenId(g.id)}>
                  {g.summary ? "Ansehen" : "Analysieren"}
                </button>
                <button
                  className={`ghost ${confirmId === g.id ? "danger" : ""}`}
                  title="Partie löschen"
                  onClick={() => {
                    if (confirmId === g.id) {
                      deleteGame(g.id);
                      setConfirmId(null);
                      refresh();
                    } else {
                      setConfirmId(g.id);
                    }
                  }}
                >
                  {confirmId === g.id ? "Löschen?" : "✕"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Analysis({ game, onBack, onSaved }) {
  const { moves, fens } = useMemo(() => replay(game), [game]);
  const [analysis, setAnalysis] = useState(game.analysis ?? null);
  const [progress, setProgress] = useState(null); // 0..1 während der Analyse
  const token = useRef(0);
  const nav = useBrowse(moves, fens[fens.length - 1]);
  const ev = useMemo(() => evaluate(moves, fens, analysis), [moves, fens, analysis]);
  const user = game.color;

  useEffect(() => {
    if (!game.analysis) runAnalysis();
    return () => {
      token.current++;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function runAnalysis() {
    const t = ++token.current;
    const eng = getCoachEngine();
    const out = [];
    setProgress(0);
    for (let i = 0; i < fens.length; i++) {
      const c = new Chess(fens[i]);
      if (c.isCheckmate()) out.push({ terminal: "mate" });
      else if (c.isGameOver()) out.push({ terminal: "draw" });
      else {
        const r = await eng.analyse(fens[i], { movetime: ANALYSIS_MS, multipv: 2 });
        if (t !== token.current) return;
        const l = r.lines[0] ?? {};
        const l2 = r.lines[1];
        out.push({
          cp: l.cp,
          mate: l.mate,
          pv: (l.pv ?? []).slice(0, 10),
          alt: l2 ? { cp: l2.cp, mate: l2.mate, pv: (l2.pv ?? []).slice(0, 2) } : null,
        });
      }
      setProgress((i + 1) / fens.length);
    }
    if (t !== token.current) return;
    const e = evaluate(moves, fens, out);
    upsertGame({ id: game.id, analysis: out, summary: { w: e.w.acc ?? 0, b: e.b.acc ?? 0 } });
    setAnalysis(out);
    setProgress(null);
    onSaved?.();
  }

  const cur = nav.cur;
  const fenNow = fens[cur];
  const moveIdx = cur - 1;
  const move = moves[moveIdx];

  // Erklärung des zuletzt gespielten Zuges der angezeigten Stellung
  const explanation = useMemo(() => {
    if (!analysis || !move) return null;
    const e = explainMove({
      fenBefore: fens[moveIdx],
      move,
      before: { lines: linesOf(analysis[moveIdx]) },
      after: { lines: linesOf(analysis[cur]) },
      prev: moves[moveIdx - 1],
      who: move.color === user ? "Du" : "Engine",
    });
    // gleiche Einstufung wie in Liste und Übersicht (berücksichtigt auch den Vorzug)
    if (ev) e.cls = ev.perMove[moveIdx].cls;
    return e;
  }, [analysis, cur]); // eslint-disable-line react-hooks/exhaustive-deps

  const bestHere = useMemo(() => {
    if (!analysis?.[cur]?.pv?.length) return null;
    return explainBest(fenNow, { lines: [analysis[cur]] });
  }, [analysis, cur]); // eslint-disable-line react-hooks/exhaustive-deps

  const arrows = bestHere ? [{ from: bestHere.uci.slice(0, 2), to: bestHere.uci.slice(2, 4) }] : [];
  const lastMove = move ? [move.from, move.to] : null;
  const score = analysis ? scoreW(analysis[cur], fenNow) : null;

  // Zeilen der Zugliste; beginnt Schwarz, bleibt das erste Weißfeld leer
  const pad = moves[0]?.color === "b" ? 1 : 0;
  const startNo = new Chess(fens[0]).moveNumber();
  const rows = [];
  for (let i = -pad; i < moves.length; i += 2) rows.push(i);

  return (
    <div className="layout">
      <div className="board-col">
        <Material fen={fenNow} color={user === "w" ? "b" : "w"} label={`Engine (${game.elo})`} />
        <div className="board-with-eval">
          <EvalBar score={score} orientation={user} />
          <Board fen={fenNow} orientation={user} movable={null} lastMove={lastMove} arrows={arrows} />
        </div>
        <Material fen={fenNow} color={user} label="Du" />
        <BrowseBar nav={nav} backLabel="zum Partieende" />
      </div>
      <div className="side-col">
        <section className="panel">
          <button className="ghost small back" onClick={onBack}>
            ← Alle Partien
          </button>
          <h2 className="op-title">
            {RESULT_LABEL[game.result]} gegen Engine {game.elo}
          </h2>
          <p className="muted small">
            {new Date(game.date).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })} · du spieltest{" "}
            {user === "w" ? "Weiß" : "Schwarz"} · {game.resultText}
          </p>

          {progress !== null && (
            <div className="analysis-progress">
              <span>Engine analysiert die Partie… {Math.round(progress * 100)}%</span>
              <div className="progress-bar">
                <div style={{ width: `${progress * 100}%` }} />
              </div>
            </div>
          )}

          {ev && (
            <>
              <div className="acc-grid">
                <AccuracyCard title="Du" side={ev[user]} color={user} />
                <AccuracyCard title="Engine" side={ev[user === "w" ? "b" : "w"]} color={user === "w" ? "b" : "w"} />
              </div>
              <EvalGraph wc={ev.wc} cur={cur} onPick={nav.go} perMove={ev.perMove} />
            </>
          )}

          <div className="move-legend">
            <span className="mv-user">■ Du</span>
            <span className="mv-engine">■ Engine</span>
          </div>
          <div className="movelist analysis-moves">
            {rows.map((i) => (
              <div className="move-row" key={i}>
                <span className="no">{startNo + (i + pad) / 2}.</span>
                {[i, i + 1].map((j) =>
                  moves[j] ? (
                    <span
                      key={j}
                      className={`mv clickable ${moves[j].color === user ? "mv-user" : "mv-engine"} ${cur === j + 1 ? "active" : ""}`}
                      onClick={() => nav.go(j + 1)}
                    >
                      {deSan(moves[j].san)}
                      {ev && <ClsIcon cls={ev.perMove[j].cls} />}
                    </span>
                  ) : (
                    <span key={j} className="mv">{j < 0 ? "…" : ""}</span>
                  )
                )}
              </div>
            ))}
          </div>
          {analysis && !progress && (
            <div className="btn-row">
              <button className="ghost small" onClick={runAnalysis}>
                Neu analysieren
              </button>
            </div>
          )}
        </section>

        <section className="panel coach-analysis">
          {!analysis ? (
            <p className="muted">Die Erklärungen erscheinen, sobald die Analyse fertig ist.</p>
          ) : explanation ? (
            <>
              <ExplanationCard e={{ ...explanation, threat: null }} tone={move.color === user ? "user" : "engine"} title={`${new Chess(fens[moveIdx]).moveNumber()}${move.color === "w" ? "." : "…"} ${explanation.san} (${explanation.who})`} />
              {ev && (
                <p className="muted small acc-line">
                  Zuggenauigkeit: {Math.round(ev.perMove[moveIdx].acc)}%
                </p>
              )}
            </>
          ) : (
            <p className="muted">Ausgangsstellung – wähle einen Zug in der Liste, im Graphen oder mit den Pfeiltasten.</p>
          )}
          {bestHere && cur < moves.length + 1 && !new Chess(fenNow).isGameOver() && (
            <div className="msg info best-here">
              <strong className="msg-title">Bester Zug in dieser Stellung: {bestHere.san}</strong>
              <p>Variante: {bestHere.line}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const LIST_ICONS = ["brilliant", "great", "best", "book", "inaccuracy", "mistake", "miss", "blunder"];

function ClsIcon({ cls }) {
  if (!LIST_ICONS.includes(cls)) return null;
  const c = CLASSES[cls];
  return (
    <span className={`cls-chip ${cls}`} style={{ background: c.color }} title={c.label}>
      {c.icon}
    </span>
  );
}

function AccuracyCard({ title, side, color }) {
  return (
    <div className="acc-card">
      <div className="acc-head">
        <span className={`mat-dot ${color}`} />
        {title}
      </div>
      <div className="acc-value">{side.acc === null ? "–" : `${Math.round(side.acc)}%`}</div>
      <div className="acc-sub">Genauigkeit</div>
      <ul className="acc-counts">
        {Object.entries(CLASSES)
          
          .map(([k, c]) => (
            <li key={k} className={side[k] ? "" : "zero"} title={c.info}>
              <span className="cls-chip" style={{ background: c.color }}>
                {c.icon}
              </span>
              {c.label}
              <b>{side[k]}</b>
            </li>
          ))}
      </ul>
    </div>
  );
}

/** Bewertungsverlauf (Gewinnchance Weiß), anklickbar. */
function EvalGraph({ wc, cur, onPick, perMove }) {
  const n = wc.length - 1;
  if (n < 1) return null;
  const W = 100, H = 40;
  const x = (i) => (i / n) * W;
  const y = (v) => H - (v / 100) * H;
  const line = wc.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = `0,${H} ${line} ${W},${H}`;
  const pick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPick(Math.round(((e.clientX - r.left) / r.width) * n));
  };
  return (
    <svg className="eval-graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={pick}>
      <rect x="0" y="0" width={W} height={H} fill="#3a3f4a" />
      <polygon points={area} fill="#ecebe6" />
      <line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke="#888" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />
      {perMove.map((m, i) =>
        ["mistake", "blunder", "miss", "brilliant", "great"].includes(m.cls) ? (
          <circle key={i} cx={x(i + 1)} cy={y(wc[i + 1])} r="1.1" fill={CLASSES[m.cls].color} />
        ) : null
      )}
      <line x1={x(cur)} y1="0" x2={x(cur)} y2={H} stroke="var(--accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
