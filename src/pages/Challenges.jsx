import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import Board from "../components/Board.jsx";
import Material from "../components/Material.jsx";
import Refutation from "../components/Refutation.jsx";
import { describeMove, deSan, reasonSentences, themeLabel, themeInfo } from "../lib/coach.js";
import { load, save } from "../lib/storage.js";

const LENGTH = 50; // Aufgaben pro Challenge
const MIN_POOL = 140;
const R_MIN = 400, R_MAX = 3000;

// Themen, für die genug Aufgaben über viele Stufen vorhanden sind
const THEMES = [
  "", "fork", "pin", "skewer", "discoveredAttack", "hangingPiece", "sacrifice", "deflection", "attraction",
  "clearance", "quietMove", "defensiveMove", "mateIn1", "mateIn2", "mateIn3", "backRankMate", "kingsideAttack",
  "exposedKing", "promotion", "advancedPawn", "endgame", "rookEndgame", "pawnEndgame", "opening",
];

let cache = null;
const loadPuzzles = () => (cache ??= fetch("puzzles.json").then((r) => r.json()));

/** Neue Zielstärke nach einer Aufgabe: richtig = schwerer (mit Serienbonus), falsch = leichter. */
function nextTarget(target, correct, streak) {
  const step = correct ? 70 + 20 * Math.min(streak, 4) : -110;
  return Math.max(R_MIN, Math.min(R_MAX, target + step));
}

/** Elo-Leistung: Durchschnitt der Gegnerstärken ± 400 × (Siege − Niederlagen) / Anzahl. */
function performance(results) {
  if (!results.length) return null;
  const avg = results.reduce((s, r) => s + r.rating, 0) / results.length;
  const w = results.filter((r) => r.ok).length;
  return Math.round(avg + (400 * (w - (results.length - w))) / results.length);
}

const fmtTime = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function Challenges() {
  const [all, setAll] = useState(null);
  const [run, setRun] = useState(null); // {theme, startRating}
  const [stats, setStats] = useState(() => load("challengeStats", {}));
  const [startRating, setStartRating] = useState(() => load("puzzleRating", 1200));

  useEffect(() => {
    loadPuzzles().then(setAll).catch(() => setAll([]));
  }, []);

  const pools = useMemo(() => {
    if (!all) return {};
    const out = {};
    for (const t of THEMES) {
      const list = t ? all.filter((p) => p.themes.split(" ").includes(t)) : all;
      if (list.length >= MIN_POOL)
        out[t] = { list, min: Math.min(...list.map((p) => p.rating)), max: Math.max(...list.map((p) => p.rating)) };
    }
    return out;
  }, [all]);

  function onFinish(summary) {
    const cur = stats[summary.theme] ?? { runs: 0, best: 0, bestPerf: null };
    const next = {
      ...stats,
      [summary.theme]: {
        runs: cur.runs + 1,
        best: Math.max(cur.best, summary.correct),
        bestPerf: Math.max(cur.bestPerf ?? 0, summary.perf ?? 0) || null,
      },
    };
    setStats(next);
    save("challengeStats", next);
  }

  if (run && pools[run.theme]) {
    return (
      <Run
        key={run.id}
        theme={run.theme}
        pool={pools[run.theme].list}
        startRating={run.startRating}
        onExit={() => setRun(null)}
        onRestart={() => setRun({ ...run, id: Date.now() })}
        onFinish={onFinish}
      />
    );
  }

  return (
    <div className="challenges-home">
      <div className="openings-intro">
        <h2>Taktik-Challenges</h2>
        <p className="muted">
          {LENGTH} Aufgaben zu einem Thema. Die Schwierigkeit passt sich an: Jede richtige Lösung macht die nächste Aufgabe
          schwerer, jeder Fehler leichter. Am Ende siehst du deine Leistung als Elo-Zahl. Deine Taktik-Wertung bleibt
          davon unberührt.
        </p>
        <div className="start-rating">
          <label htmlFor="start-rating">
            Startschwierigkeit: <b>{startRating}</b>{" "}
            <span className="muted small">(Vorgabe: deine Taktik-Wertung)</span>
          </label>
          <input
            id="start-rating"
            type="range"
            min={R_MIN}
            max={2600}
            step={50}
            value={startRating}
            onChange={(e) => setStartRating(+e.target.value)}
          />
        </div>
      </div>
      {!all ? (
        <p className="muted">Aufgaben werden geladen…</p>
      ) : (
        <div className="opening-grid">
          {THEMES.filter((t) => pools[t]).map((t) => {
            const s = stats[t];
            return (
              <button
                key={t || "mix"}
                className="opening-card panel challenge-card"
                onClick={() => setRun({ theme: t, startRating, id: Date.now() })}
              >
                <h3>{t ? themeLabel(t) : "Gemischt"}</h3>
                <p>{t ? themeInfo(t) : "Alle Motive bunt gemischt – wie im echten Spiel."}</p>
                <div className="oc-bottom">
                  <span className="muted small">
                    {pools[t].list.length} Aufgaben · {pools[t].min}–{pools[t].max}
                  </span>
                  {s ? (
                    <span className="mastered" title="Bestes Ergebnis">
                      {s.best}/{LENGTH}
                      {s.bestPerf ? ` · ${s.bestPerf}` : ""}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Run({ theme, pool, startRating, onExit, onRestart, onFinish }) {
  const [target, setTarget] = useState(startRating);
  const [results, setResults] = useState([]); // {id, rating, ok, target}
  const [puzzle, setPuzzle] = useState(null);
  const [fen, setFen] = useState(new Chess().fen());
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState("play"); // play | correct | wrong | done
  const [lastMove, setLastMove] = useState(null);
  const [arrows, setArrows] = useState([]);
  const [marks, setMarks] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [streak, setStreak] = useState(0);
  const [startedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const chess = useRef(new Chess());
  const used = useRef(new Set());
  const token = useRef(0);
  const finished = useRef(false);
  const [lastWrong, setLastWrong] = useState(null); // {fenBefore, move} des falschen Zuges
  const [refuteOpen, setRefuteOpen] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    next(startRating);
    return () => {
      token.current++;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const solution = puzzle ? puzzle.moves.split(" ") : [];
  const orientation = puzzle ? (new Chess(puzzle.fen).turn() === "w" ? "b" : "w") : "w";
  const correct = results.filter((r) => r.ok).length;
  const done = phase === "done";

  function pick(t) {
    const avail = pool.filter((p) => !used.current.has(p.id));
    const list = avail.length ? avail : pool;
    const sorted = [...list].sort((a, b) => Math.abs(a.rating - t) - Math.abs(b.rating - t));
    const near = sorted.slice(0, 6);
    return near[Math.floor(Math.random() * near.length)];
  }

  function next(t) {
    const p = pick(t);
    used.current.add(p.id);
    const tk = ++token.current;
    chess.current = new Chess(p.fen);
    setPuzzle(p);
    setFen(p.fen);
    setStep(0);
    setPhase("play");
    setLastMove(null);
    setArrows([]);
    setMarks({});
    setFeedback(null);
    setLastWrong(null);
    setRefuteOpen(false);
    setTimeout(() => {
      if (tk !== token.current) return;
      const u = p.moves.split(" ")[0];
      const m = chess.current.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      setFen(chess.current.fen());
      setLastMove([m.from, m.to]);
      setStep(1);
    }, 550);
  }

  function record(ok) {
    const r = { id: puzzle.id, rating: puzzle.rating, ok, target, time: Date.now() };
    const res = [...results, r];
    const newStreak = ok ? streak + 1 : 0;
    setResults(res);
    setStreak(newStreak);
    setTarget(nextTarget(target, ok, newStreak));
    if (res.length >= LENGTH && !finished.current) {
      finished.current = true;
      const perf = performance(res);
      onFinish({ theme, correct: res.filter((x) => x.ok).length, perf });
    }
    return res;
  }

  function onMove({ from, to, promotion }) {
    if (phase !== "play") return false;
    const before = chess.current.fen();
    let m;
    try {
      m = chess.current.move({ from, to, promotion: promotion ?? "q" });
    } catch {
      return false;
    }
    const uci = m.from + m.to + (m.promotion ?? "");
    const mate = chess.current.isCheckmate();
    if (uci === solution[step] || mate) {
      setFen(chess.current.fen());
      setLastMove([m.from, m.to]);
      setMarks({});
      const n = step + 1;
      if (n >= solution.length || mate) {
        const res = record(true);
        setPhase(res.length >= LENGTH ? "done" : "correct");
        setFeedback({
          ok: true,
          title: `Richtig! ${deSan(m.san)}`,
          text: reasonSentences(deSan(m.san), describeMove(before, m)).slice(0, 2),
        });
        if (res.length < LENGTH) {
          const tk = token.current;
          setTimeout(() => tk === token.current && next(nextTarget(target, true, streak + 1)), 1300);
        }
        return true;
      }
      setStep(n);
      const tk = token.current;
      setTimeout(() => {
        if (tk !== token.current) return;
        const u = solution[n];
        const om = chess.current.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        setFen(chess.current.fen());
        setLastMove([om.from, om.to]);
        setStep(n + 1);
      }, 400);
      return true;
    }
    chess.current.undo();
    setLastWrong({ fenBefore: before, move: m });
    setMarks({ [m.to]: "rgba(220, 60, 60, 0.45)" });
    fail(`${deSan(m.san)} war nicht die Lösung.`);
    return false;
  }

  function fail(title) {
    const res = record(false);
    setPhase(res.length >= LENGTH ? "done" : "wrong");
    playSolution(title);
  }

  // Spielt den Rest der Lösung mit Pfeilen vor
  function playSolution(title) {
    const tk = token.current;
    let s = step;
    const lines = [];
    const tick = () => {
      if (tk !== token.current) return;
      if (s >= solution.length) {
        setFeedback({ ok: false, title, text: lines.length ? [`Lösung: ${lines.join(" ")}`] : [] });
        return;
      }
      const u = solution[s];
      const m = chess.current.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      lines.push(deSan(m.san));
      setFen(chess.current.fen());
      setLastMove([m.from, m.to]);
      setArrows(s % 2 === 1 ? [{ from: m.from, to: m.to }] : []);
      setMarks({});
      s++;
      setStep(s);
      setTimeout(tick, 750);
    };
    setFeedback({ ok: false, title, text: ["Die Lösung wird gezeigt …"] });
    setTimeout(tick, 500);
  }

  const elapsed = (done ? results.at(-1)?.time ?? now : now) - startedAt;
  const perf = performance(results);
  const best = results.filter((r) => r.ok).reduce((m, r) => Math.max(m, r.rating), 0);

  if (refuteOpen && lastWrong)
    return (
      <Refutation
        fenBefore={lastWrong.fenBefore}
        move={lastWrong.move}
        orientation={orientation}
        onClose={() => setRefuteOpen(false)}
      />
    );

  // Aktionsknöpfe – im Seitenpanel und (Kinomodus) in der Leiste unter dem Brett
  const actionButtons = (withExit) => (
    <>
      {phase === "play" && step % 2 === 1 && <button onClick={() => fail("Lösung angesehen.")}>Lösung zeigen</button>}
      {phase === "wrong" && (
        <button className="primary" onClick={() => next(target)}>
          Nächste Aufgabe →
        </button>
      )}
      {phase === "correct" && (
        <button className="primary" onClick={() => next(target)}>
          Weiter →
        </button>
      )}
      {lastWrong && phase !== "play" && (
        <button className="analyze-btn" onClick={() => setRefuteOpen(true)} title="Zeigt die Engine-Antwort auf deinen falschen Zug">
          🔍 Fehler analysieren ({deSan(lastWrong.move.san)})
        </button>
      )}
      {withExit && !done && (
        <button className="ghost" onClick={onExit}>
          Abbrechen
        </button>
      )}
    </>
  );

  return (
    <div className="layout challenge-run">
      <div className="board-col">
        <Material fen={fen} color={orientation === "w" ? "b" : "w"} />
        <Board
          fen={fen}
          orientation={orientation}
          movable={phase === "play" && step % 2 === 1 ? orientation : null}
          onMove={onMove}
          lastMove={lastMove}
          arrows={arrows}
          marks={marks}
        />
        <Material fen={fen} color={orientation} />
        <div className="under-board">
          <span className={`turn-dot ${orientation}`} />
          {done
            ? "Challenge beendet"
            : phase === "play"
              ? step % 2 === 1
                ? `Du bist am Zug (${orientation === "w" ? "Weiß" : "Schwarz"})`
                : "Gegner zieht…"
              : phase === "correct"
                ? "Richtig – nächste Aufgabe kommt…"
                : "Falsch – sieh dir die Lösung an"}
        </div>
        {/* Kompakte Leiste für den Kinomodus: alles Wichtige ohne Scrollen */}
        <div className="ch-hud">
          <span className="hud-count">
            <b>{Math.min(results.length + (phase === "play" ? 1 : 0), LENGTH)}</b>/{LENGTH}
          </span>
          <span className="hud-ok">✓ {correct}</span>
          <span className="hud-no">✗ {results.length - correct}</span>
          <span className="muted">Aufgabe {puzzle?.rating ?? "–"}</span>
          <span className="muted">{fmtTime(elapsed)}</span>
          {streak >= 2 && <span className="streak">🔥 {streak}</span>}
          {feedback && <span className={`hud-msg ${feedback.ok ? "ok" : "no"}`}>{feedback.title}</span>}
          <span className="hud-actions">{actionButtons(false)}</span>
        </div>
      </div>
      <div className="side-col">
        <section className="panel">
          <button className="ghost small back" onClick={onExit}>
            ← Alle Challenges
          </button>
          <h2 className="op-title">Challenge: {theme ? themeLabel(theme) : "Gemischt"}</h2>
          <div className="ch-stats">
            <div>
              <span className="ch-num">{Math.min(results.length + (phase === "play" ? 1 : 0), LENGTH)}</span>
              <span className="ch-lbl">von {LENGTH}</span>
            </div>
            <div>
              <span className="ch-num good">{correct}</span>
              <span className="ch-lbl">richtig</span>
            </div>
            <div>
              <span className="ch-num bad">{results.length - correct}</span>
              <span className="ch-lbl">falsch</span>
            </div>
            <div>
              <span className="ch-num">{puzzle?.rating ?? "–"}</span>
              <span className="ch-lbl">Aufgabe</span>
            </div>
            <div>
              <span className="ch-num">{fmtTime(elapsed)}</span>
              <span className="ch-lbl">Zeit</span>
            </div>
          </div>
          <div className="progress-bar">
            <div style={{ width: `${(results.length / LENGTH) * 100}%` }} />
          </div>
          <DifficultyChart results={results} />
          <div className="ch-meta muted small">
            {streak >= 2 && <span className="streak">🔥 {streak} in Folge</span>}
            <span>Nächste Stufe: ~{target}</span>
            {perf && <span>Leistung bisher: {perf}</span>}
          </div>

          {feedback && (
            <div className={`msg ${feedback.ok ? "good" : "bad"} ch-feedback`}>
              <strong className="msg-title">{feedback.title}</strong>
              {feedback.text.map((t, i) => (
                <p key={i}>{t}</p>
              ))}
            </div>
          )}

          <div className="btn-row">{actionButtons(true)}</div>
        </section>

        {done && (
          <section className="panel ch-summary">
            <h3>Ergebnis</h3>
            <div className="ch-stats big">
              <div>
                <span className="ch-num">
                  {correct}/{LENGTH}
                </span>
                <span className="ch-lbl">gelöst ({Math.round((correct / LENGTH) * 100)}%)</span>
              </div>
              <div>
                <span className="ch-num">{perf}</span>
                <span className="ch-lbl">Leistung (Elo)</span>
              </div>
              <div>
                <span className="ch-num">{best || "–"}</span>
                <span className="ch-lbl">schwerste gelöste</span>
              </div>
            </div>
            <p className="muted small">
              Die Leistung berechnet sich wie bei Turnieren: Durchschnittsstärke der Aufgaben ± 400 × (richtig − falsch) /
              Anzahl.
            </p>
            <div className="btn-row">
              <button className="primary" onClick={onRestart}>
                Nochmal
              </button>
              <button onClick={onExit}>Anderes Thema</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Verlauf der Aufgabenstärke; grüne Punkte = gelöst, rote = falsch. */
function DifficultyChart({ results }) {
  if (results.length < 2) return <div className="ch-chart empty muted small">Der Schwierigkeitsverlauf erscheint nach den ersten Aufgaben.</div>;
  const W = 100, H = 36;
  const rs = results.map((r) => r.rating);
  const lo = Math.min(...rs) - 50, hi = Math.max(...rs) + 50;
  const x = (i) => (i / (LENGTH - 1)) * W;
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  return (
    <div className="ch-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <polyline
          points={results.map((r, i) => `${x(i)},${y(r.rating)}`).join(" ")}
          fill="none"
          stroke="var(--muted)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="ch-dots">
        {results.map((r, i) => (
          <span
            key={i}
            className={r.ok ? "ok" : "no"}
            style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(r.rating) / H) * 100}%` }}
            title={`Aufgabe ${i + 1}: ${r.rating} – ${r.ok ? "gelöst" : "falsch"}`}
          />
        ))}
      </div>
      <div className="ch-axis muted">
        <span>{Math.round(hi)}</span>
        <span>{Math.round(lo)}</span>
      </div>
    </div>
  );
}
