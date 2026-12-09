import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import Board from "../components/Board.jsx";
import { useBrowse, BrowseBar } from "../components/Browse.jsx";
import Material from "../components/Material.jsx";
import Refutation from "../components/Refutation.jsx";
import { CoachPanel } from "../components/Coach.jsx";
import { describeMove, deSan, themeLabel, themeInfo, THEMES, explainBest, reasonSentences } from "../lib/coach.js";
import { getCoachEngine } from "../lib/engine.js";
import { load, save } from "../lib/storage.js";

const START_RATING = 1200;
const FILTER_THEMES = [
  "", "mateIn1", "mateIn2", "mateIn3", "fork", "pin", "skewer", "discoveredAttack", "hangingPiece",
  "sacrifice", "deflection", "attraction", "backRankMate", "promotion", "endgame", "opening", "middlegame",
  "quietMove", "defensiveMove", "trappedPiece", "capturingDefender",
];

function expected(user, puzzle) {
  return 1 / (1 + Math.pow(10, (puzzle - user) / 400));
}

let msgId = 0;
const msg = (o) => ({ id: ++msgId, ...o });

export default function Puzzles({ onPlayFrom }) {
  const [all, setAll] = useState(null);
  const [rating, setRating] = useState(() => load("puzzleRating", START_RATING));
  const [played, setPlayed] = useState(() => load("puzzlePlayed", 0));
  const [history, setHistory] = useState(() => load("puzzleHistory", [])); // [{id, rating, win, delta, after}]
  const [seen, setSeen] = useState(() => new Set(load("puzzleSeen", [])));
  const [theme, setTheme] = useState(() => load("puzzleTheme", ""));
  const [puzzle, setPuzzle] = useState(null);
  const [fen, setFen] = useState(new Chess().fen());
  const [step, setStep] = useState(0);
  const [state, setState] = useState("loading"); // loading | play | solved | failed-continue | done
  const [failed, setFailed] = useState(false);
  const [lastMove, setLastMove] = useState(null);
  const [marks, setMarks] = useState({});
  const [arrows, setArrows] = useState([]);
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [lastWrong, setLastWrong] = useState(null); // {fenBefore, move} des letzten falschen Zuges
  const [refuteOpen, setRefuteOpen] = useState(false);
  const [streak, setStreak] = useState(0);
  const chess = useRef(new Chess());
  const playedMoves = useRef([]); // verbose Züge der Lösung, die gespielt wurden
  const puzzleToken = useRef(0);

  useEffect(() => {
    fetch("puzzles.json")
      .then((r) => r.json())
      .then(setAll)
      .catch(() => setAll([]));
  }, []);

  useEffect(() => save("puzzleTheme", theme), [theme]);

  const orientation = useMemo(() => {
    if (!puzzle) return "w";
    return new Chess(puzzle.fen).turn() === "w" ? "b" : "w";
  }, [puzzle]);

  const solution = puzzle ? puzzle.moves.split(" ") : [];

  const pickPuzzle = useCallback(() => {
    if (!all?.length) return null;
    let pool = theme ? all.filter((p) => p.themes.split(" ").includes(theme)) : all;
    if (!pool.length) pool = all;
    const unseen = pool.filter((p) => !seen.has(p.id));
    const base = unseen.length ? unseen : pool;
    for (let w = 75; w <= 3000; w += 75) {
      const cand = base.filter((p) => Math.abs(p.rating - rating) <= w);
      if (cand.length >= 3 || w >= 3000) return cand[Math.floor(Math.random() * cand.length)] ?? base[0];
    }
    return base[0];
  }, [all, theme, seen, rating]);

  const startPuzzle = useCallback(
    (p) => {
      if (!p) return;
      const token = ++puzzleToken.current;
      chess.current = new Chess(p.fen);
      playedMoves.current = [];
      setPuzzle(p);
      setFen(p.fen);
      setStep(0);
      setFailed(false);
      setLastWrong(null);
      setRefuteOpen(false);
      setLastMove(null);
      setMarks({});
      setArrows([]);
      setState("play");
      const toMove = chess.current.turn() === "w" ? "b" : "w";
      setMessages([
        msg({
          text: `Aufgabe (Wertung ${p.rating}). ${toMove === "w" ? "Weiß" : "Schwarz"} ist gleich am Zug – finde den besten Zug!`,
        }),
      ]);
      // Erster Zug ist der Zug des Gegners
      setTimeout(() => {
        if (token !== puzzleToken.current) return;
        const u = p.moves.split(" ")[0];
        const m = chess.current.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        setFen(chess.current.fen());
        setLastMove([m.from, m.to]);
        setStep(1);
      }, 600);
    },
    []
  );

  useEffect(() => {
    if (all && !puzzle) startPuzzle(pickPuzzle());
  }, [all]); // eslint-disable-line react-hooks/exhaustive-deps

  function finish(win) {
    const exp = expected(rating, puzzle.rating);
    const k = played < 30 ? 40 : 20;
    const delta = Math.round(k * ((win ? 1 : 0) - exp));
    const newRating = Math.max(100, rating + delta);
    const h = [...history, { id: puzzle.id, rating: puzzle.rating, win, delta, after: newRating }].slice(-100);
    const s = new Set(seen);
    s.add(puzzle.id);
    setRating(newRating);
    setPlayed(played + 1);
    setHistory(h);
    setSeen(s);
    setStreak(win ? streak + 1 : 0);
    save("puzzleRating", newRating);
    save("puzzlePlayed", played + 1);
    save("puzzleHistory", h);
    save("puzzleSeen", [...s]);
    return delta;
  }

  function onMove({ from, to, promotion }) {
    if (state !== "play" && state !== "failed-continue") return false;
    const exp = solution[step];
    const before = chess.current.fen();
    let m;
    try {
      m = chess.current.move({ from, to, promotion: promotion ?? "q" });
    } catch {
      return false;
    }
    const uci = m.from + m.to + (m.promotion ?? "");
    const isMate = chess.current.isCheckmate();
    if (uci === exp || isMate) {
      playedMoves.current.push({ fen: before, move: m, prev: lastMoveObj() });
      setFen(chess.current.fen());
      setLastMove([m.from, m.to]);
      setMarks({});
      setArrows([]);
      const reasons = describeMove(before, m);
      const nextStep = step + 1;
      if (nextStep >= solution.length || isMate) {
        complete(m, reasons);
        return true;
      }
      setMessages((ms) => [...ms, msg({ tone: "good", title: `✓ ${deSan(m.san)} – richtig!`, text: reasonSentences(deSan(m.san), reasons.filter((r) => !r.startsWith("Achtung"))) })]);
      // Gegnerzug
      const token = puzzleToken.current;
      setTimeout(() => {
        if (token !== puzzleToken.current) return;
        const u = solution[nextStep];
        const prevFen = chess.current.fen();
        const om = chess.current.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        playedMoves.current.push({ fen: prevFen, move: om, opponent: true });
        setFen(chess.current.fen());
        setLastMove([om.from, om.to]);
        setStep(nextStep + 1);
      }, 450);
      setStep(nextStep);
      return true;
    }
    // Falsch
    chess.current.undo();
    const wrongReasons = describeMove(before, m);
    const firstFail = !failed;
    let delta = 0;
    if (firstFail) {
      setFailed(true);
      delta = finish(false);
      setState("failed-continue");
    }
    setMarks({ [m.to]: "rgba(220, 60, 60, 0.45)" });
    setLastWrong({ fenBefore: before, move: m });
    setMessages((ms) => [
      ...ms,
      msg({
        tone: "bad",
        title: `✗ ${deSan(m.san)} ist nicht die Lösung${firstFail ? ` (${delta} Punkte)` : ""}`,
        text: [
          reasonSentences(deSan(m.san), wrongReasons)[0],
          "Aber es gibt etwas Stärkeres. Versuche es noch einmal oder lass dir die Lösung zeigen.",
          "Mit »Fehler analysieren« siehst du in der Engine-Analyse, wie der Gegner deinen Zug widerlegt.",
        ],
      }),
    ]);
    explainWhyWrong(before, m);
    return false;
  }

  function lastMoveObj() {
    const h = chess.current.history({ verbose: true });
    return h[h.length - 2];
  }

  async function explainWhyWrong(fenBefore, m) {
    // Engine-Widerlegung des falschen Zuges
    const token = puzzleToken.current;
    const c = new Chess(fenBefore);
    c.move(m);
    if (c.isGameOver()) return;
    setBusy(true);
    try {
      const res = await getCoachEngine().analyse(c.fen(), { movetime: 600, multipv: 1 });
      if (token !== puzzleToken.current) return;
      const best = explainBest(c.fen(), res);
      if (best) {
        setMessages((ms) => [
          ...ms,
          msg({
            tone: "info",
            title: `Widerlegung: ${best.san}`,
            text: [`Nach deinem Zug antwortet der Gegner am besten mit ${best.san}.`, ...reasonSentences(best.san, best.reasons), `Variante: ${best.line}`],
          }),
        ]);
      }
    } finally {
      setBusy(false);
    }
  }

  function complete(lastUserMove, reasons) {
    let delta = 0;
    if (!failed) delta = finish(true);
    setState("done");
    const themes = puzzle.themes.split(" ").filter((t) => THEMES[t] && !["short", "long", "veryLong", "oneMove", "master", "masterVsMaster", "superGM", "crushing", "advantage", "middlegame", "opening", "endgame"].includes(t));
    setMessages((ms) => [
      ...ms,
      msg({
        tone: "good",
        title: `✓ ${deSan(lastUserMove.san)} – ${failed ? "gelöst (mit Fehler)" : `gelöst! +${delta}`}`,
        text: reasonSentences(deSan(lastUserMove.san), reasons),
      }),
      msg({
        tone: "info",
        title: "Worum ging es?",
        text: themes.length
          ? themes.map((t) => `${themeLabel(t)}: ${themeInfo(t)}`)
          : ["Eine Kombination, die Material oder einen entscheidenden Vorteil gewinnt."],
      }),
    ]);
  }

  async function showHint() {
    if (state !== "play" && state !== "failed-continue") return;
    const exp = solution[step];
    if (!exp) return;
    if (!failed) {
      const delta = finish(false);
      setFailed(true);
      setState("failed-continue");
      setMessages((ms) => [...ms, msg({ tone: "info", text: `Hinweis genutzt – die Aufgabe zählt als nicht gelöst (${delta}).` })]);
    }
    const from = exp.slice(0, 2);
    const p = chess.current.get(from);
    setMarks({ [from]: "rgba(255, 200, 40, 0.55)" });
    setMessages((ms) => [
      ...ms,
      msg({ tone: "hint", title: "Hinweis", text: `Schau dir ${p ? (p.type === "q" ? "die Dame" : `den ${pieceDe(p.type)}`) : "die Figur"} auf ${from} genauer an.` }),
    ]);
  }

  function showSolution() {
    if (state === "done") return;
    if (!failed) {
      finish(false);
      setFailed(true);
    }
    setState("done");
    const token = puzzleToken.current;
    let s = step;
    const lines = [];
    const playNext = () => {
      if (token !== puzzleToken.current || s >= solution.length) {
        setMessages((ms) => [...ms, msg({ tone: "info", title: "Lösung", text: lines })]);
        return;
      }
      const u = solution[s];
      const before = chess.current.fen();
      const m = chess.current.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      const isUser = s % 2 === 1;
      if (isUser) lines.push(`${deSan(m.san)}: ${describeMove(before, m).join(" ")}`);
      else lines.push(`Gegner: ${deSan(m.san)}`);
      setFen(chess.current.fen());
      setLastMove([m.from, m.to]);
      setArrows(isUser ? [{ from: m.from, to: m.to }] : []);
      s++;
      setStep(s);
      setTimeout(playNext, 900);
    };
    playNext();
  }

  async function explainPosition() {
    // Engine-gestützte Analyse der aktuellen Stellung
    const f = chess.current.fen();
    if (chess.current.isGameOver()) return;
    if (state === "play" && !failed) {
      const delta = finish(false);
      setFailed(true);
      setState("failed-continue");
      setMessages((ms) => [...ms, msg({ tone: "info", text: `Engine-Hilfe genutzt – die Aufgabe zählt als nicht gelöst (${delta}).` })]);
    }
    setBusy(true);
    try {
      const res = await getCoachEngine().analyse(f, { movetime: 900, multipv: 1 });
      const best = explainBest(f, res);
      if (best)
        setMessages((ms) => [
          ...ms,
          msg({
            tone: "info",
            title: `Engine-Analyse: ${best.san}`,
            text: [...reasonSentences(best.san, best.reasons), `Bewertung: ${best.evalText}.`, `Variante: ${best.line}`],
          }),
        ]);
    } finally {
      setBusy(false);
    }
  }

  // Zweistufige Bestätigung im Button (Browser-Dialoge sind gehostet blockiert)
  const [confirmReset, setConfirmReset] = useState(false);
  function resetRating() {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfirmReset(false);
    setRating(START_RATING);
    setPlayed(0);
    setHistory([]);
    setSeen(new Set());
    save("puzzleRating", START_RATING);
    save("puzzlePlayed", 0);
    save("puzzleHistory", []);
    save("puzzleSeen", []);
  }

  const userColor = orientation;
  const nav = useBrowse(chess.current.history({ verbose: true }), fen);
  const movable = (state === "play" || state === "failed-continue") && step % 2 === 1 ? userColor : null;
  const wins = history.filter((h) => h.win).length;

  if (refuteOpen && lastWrong)
    return (
      <Refutation
        fenBefore={lastWrong.fenBefore}
        move={lastWrong.move}
        orientation={orientation}
        onClose={() => setRefuteOpen(false)}
      />
    );

  if (all && !all.length)
    return (
      <div className="empty panel">
        Keine Aufgaben gefunden. Führe <code>npm run puzzles</code> aus, um die Lichess-Aufgaben herunterzuladen.
      </div>
    );

  return (
    <div className="layout">
      <div className="board-col">
        <Material fen={nav.view?.fen ?? fen} color={orientation === "w" ? "b" : "w"} />
        <Board
          fen={nav.view?.fen ?? fen}
          orientation={orientation}
          movable={nav.browsing ? null : movable}
          onMove={onMove}
          lastMove={nav.view ? nav.view.lastMove : lastMove}
          marks={nav.browsing ? {} : marks}
          arrows={nav.browsing ? [] : arrows}
        />
        <Material fen={nav.view?.fen ?? fen} color={orientation} />
        <BrowseBar nav={nav} />
        <div className="under-board">
          <span className={`turn-dot ${userColor}`} />
          {state === "done"
            ? failed
              ? "Nicht gelöst – weiter zur nächsten Aufgabe."
              : "Gelöst!"
            : step % 2 === 1
              ? `Du bist am Zug (${userColor === "w" ? "Weiß" : "Schwarz"})`
              : "Gegner zieht…"}
        </div>
      </div>
      <div className="side-col">
        <section className="panel stats">
          <div className="rating-big">
            <span className="label">Deine Taktik-Wertung</span>
            <span className="value">{rating}</span>
            {history.length > 0 && (
              <span className={`delta ${history[history.length - 1].delta >= 0 ? "up" : "down"}`}>
                {history[history.length - 1].delta >= 0 ? "+" : ""}
                {history[history.length - 1].delta}
              </span>
            )}
          </div>
          <Sparkline data={history.map((h) => h.after)} />
          <div className="stat-row">
            <span>Gespielt: {played}</span>
            <span>Quote: {history.length ? Math.round((wins / history.length) * 100) : 0}%</span>
            <span>Serie: {streak}</span>
          </div>
          {puzzle && (
            <div className="puzzle-meta">
              Aufgabe <b>{puzzle.rating}</b>
              {state === "done" && (
                <>
                  {" · "}
                  {puzzle.themes
                    .split(" ")
                    .filter((t) => THEMES[t])
                    .slice(0, 4)
                    .map((t) => themeLabel(t))
                    .join(", ")}
                  {" · "}
                  <a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">
                    auf Lichess
                  </a>
                </>
              )}
            </div>
          )}
          <label className="field">
            Thema
            <select value={theme} onChange={(e) => setTheme(e.target.value)}>
              {FILTER_THEMES.map((t) => (
                <option key={t} value={t}>
                  {t ? themeLabel(t) : "Alle Themen (gemischt)"}
                </option>
              ))}
            </select>
          </label>
          <div className="btn-row">
            {state === "done" ? (
              <button className="primary" onClick={() => startPuzzle(pickPuzzle())}>
                Nächste Aufgabe →
              </button>
            ) : (
              <>
                <button onClick={showHint}>Hinweis</button>
                <button onClick={showSolution}>Lösung zeigen</button>
                <button className="ghost" onClick={() => startPuzzle(pickPuzzle())} title="Überspringen zählt als verloren, wenn schon ein Fehler gemacht wurde">
                  Überspringen
                </button>
              </>
            )}
            {(state === "done" || failed) && puzzle && onPlayFrom && (
              <button
                onClick={() => {
                  const f = nav.view?.fen ?? fen;
                  if (new Chess(f).isGameOver()) return;
                  onPlayFrom({ fen: f, color: orientation, name: `Taktikaufgabe ${puzzle.rating}` });
                }}
                disabled={new Chess(nav.view?.fen ?? fen).isGameOver()}
                title="Spielt die angezeigte Stellung gegen die Engine weiter (Stärke wie im Reiter „Gegen Engine“)"
              >
                ♟ Gegen Engine weiterspielen
              </button>
            )}
            {lastWrong && (
              <button className="analyze-btn" onClick={() => setRefuteOpen(true)} title="Zeigt die Engine-Antwort auf deinen falschen Zug">
                🔍 Fehler analysieren ({deSan(lastWrong.move.san)})
              </button>
            )}
          </div>
        </section>
        <CoachPanel messages={messages} busy={busy} title="Taktik-Coach">
          <div className="btn-row coach-actions">
            <button className="ghost small" onClick={explainPosition} disabled={busy}>
              Engine-Analyse (zählt als Hilfe)
            </button>
            <button className={`ghost small ${confirmReset ? "danger" : ""}`} onClick={resetRating}>
              {confirmReset ? "Wirklich zurücksetzen? Nochmal klicken" : "Wertung zurücksetzen"}
            </button>
          </div>
        </CoachPanel>
      </div>
    </div>
  );
}

function pieceDe(t) {
  return { p: "Bauern", n: "Springer", b: "Läufer", r: "Turm", k: "König" }[t];
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function Sparkline({ data }) {
  if (data.length < 2) return <div className="sparkline empty-spark">Wertungsverlauf erscheint nach ein paar Aufgaben.</div>;
  const d = data.slice(-40);
  const min = Math.min(...d) - 10, max = Math.max(...d) + 10;
  const pts = d.map((v, i) => `${(i / (d.length - 1)) * 100},${30 - ((v - min) / (max - min)) * 30}`).join(" ");
  return (
    <svg className="sparkline" viewBox="0 0 100 30" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
