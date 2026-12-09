import { useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import Board from "../components/Board.jsx";
import { useBrowse, BrowseBar } from "../components/Browse.jsx";
import { CoachPanel, EvalBar } from "../components/Coach.jsx";
import Switch from "../components/Switch.jsx";
import { explainMove, explainBest, deSan, CLASSES, reasonSentences } from "../lib/coach.js";
import { getCoachEngine, toWhitePov } from "../lib/engine.js";
import { pickEngineMove, ELO_MIN, ELO_MAX, eloLabel } from "../lib/opponent.js";
import { load, save } from "../lib/storage.js";
import { upsertGame } from "../lib/games.js";
import { isBookLine } from "../lib/book.js";
import Material from "../components/Material.jsx";

let msgId = 0;
const msg = (o) => ({ id: "p" + ++msgId, ...o });

// Analyse-Cache: FEN -> Promise<Analyse>
const cache = new Map();
function analyse(fen) {
  if (!cache.has(fen)) {
    if (cache.size > 300) cache.clear();
    cache.set(fen, getCoachEngine().analyse(fen, { movetime: 700, multipv: 3 }));
  }
  return cache.get(fen);
}

export default function Play({ start }) {
  const [elo, setElo] = useState(() => load("engineElo", 1200));
  const [colorPref, setColorPref] = useState(() => load("playColor", "w"));
  const [coachOn, setCoachOn] = useState(() => load("coachOn", true));
  const [showEval, setShowEval] = useState(() => load("showEval", true));
  const [userColor, setUserColor] = useState("w");
  const [fen, setFen] = useState(new Chess().fen());
  const [moves, setMoves] = useState([]); // [{san, cls, color}]
  const [lastMove, setLastMove] = useState(null);
  const [arrows, setArrows] = useState([]);
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [score, setScore] = useState(null);
  const [result, setResult] = useState(null);
  const [startInfo, setStartInfo] = useState(null);
  const game = useRef(new Chess());
  const gameId = useRef(0);
  const colorRef = useRef("w");
  const clsRef = useRef([]); // Einstufung je Halbzug (für "Verpasst")
  const meta = useRef(null); // Daten der laufenden Partie für den Verlauf

  function persist(status, resultText) {
    const m = meta.current;
    const c = game.current;
    if (!m) return;
    if (status === "aborted" && (m.ended || c.history().length - m.bookPlies < 4)) return;
    upsertGame({
      id: m.id,
      date: m.date,
      elo: m.elo,
      color: m.color,
      opening: m.name ?? null,
      startFen: m.startFen ?? null, // gesetzt, wenn die Partie aus einer Stellung (z. B. Taktikaufgabe) startet
      moves: c.history(),
      result: status,
      resultText,
      analysis: null,
    });
    if (status !== "aborted") m.ended = true;
  }

  // Laufende Partie beim Verlassen des Reiters als "abgebrochen" sichern
  useEffect(() => () => persist("aborted", "Abgebrochen"), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => save("engineElo", elo), [elo]);
  useEffect(() => save("playColor", colorPref), [colorPref]);
  useEffect(() => save("coachOn", coachOn), [coachOn]);
  useEffect(() => save("showEval", showEval), [showEval]);

  // Start aus dem Eröffnungstraining
  useEffect(() => {
    if (start) newGame(start.color, start.moves ?? [], start.name, start.fen ?? null);
    else newGame();
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  function newGame(forceColor, initialMoves = [], name, startFen = null) {
    persist("aborted", "Abgebrochen");
    const id = ++gameId.current;
    const c = startFen ? new Chess(startFen) : new Chess();
    const mv = [];
    for (const san of initialMoves) {
      const m = c.move(san);
      mv.push({ san: m.san, cls: "book", color: m.color });
    }
    game.current = c;
    clsRef.current = [];
    let color = forceColor ?? colorPref;
    if (color === "r") color = Math.random() < 0.5 ? "w" : "b";
    setUserColor(color);
    colorRef.current = color;
    meta.current = { id: `g${Date.now()}${Math.floor(Math.random() * 1000)}`, date: Date.now(), elo, color, name, startFen, bookPlies: initialMoves.length, ended: false };
    setFen(c.fen());
    setMoves(mv);
    const h = c.history({ verbose: true });
    setLastMove(h.length ? [h[h.length - 1].from, h[h.length - 1].to] : null);
    setArrows([]);
    setResult(null);
    setScore(null);
    setStartInfo(name ? { name, color } : null);
    setMessages([
      msg({
        text: startFen
          ? `Du spielst die Stellung aus „${name}“ gegen die Engine (${elo} Elo) weiter. Du hast ${color === "w" ? "Weiß" : "Schwarz"}.`
          : name
          ? `Weiter geht's nach der Eröffnung „${name}“ gegen die Engine (${elo} Elo). Du spielst ${color === "w" ? "Weiß" : "Schwarz"}.`
          : `Neue Partie gegen die Engine (${elo} Elo – ${eloLabel(elo)}). Du spielst ${color === "w" ? "Weiß" : "Schwarz"}.`,
      }),
    ]);
    analyse(c.fen()).then((a) => id === gameId.current && setScore(toWhitePov(a.lines[0], c.turn())));
    if (c.turn() !== color) setTimeout(() => engineMove(id), 400);
  }

  function checkEnd(c) {
    if (!c.isGameOver()) return false;
    let r;
    if (c.isCheckmate()) r = c.turn() === colorRef.current ? "Schachmatt – die Engine gewinnt." : "Schachmatt – du gewinnst! 🎉";
    else if (c.isStalemate()) r = "Patt – Remis.";
    else if (c.isThreefoldRepetition()) r = "Dreifache Stellungswiederholung – Remis.";
    else if (c.isInsufficientMaterial()) r = "Ungenügendes Material – Remis.";
    else r = "Remis (50-Züge-Regel).";
    persist(c.isCheckmate() ? (c.turn() === colorRef.current ? "loss" : "win") : "draw", r);
    setResult(r);
    setMessages((ms) => [...ms, msg({ tone: "info", title: "Partieende", text: r })]);
    return true;
  }

  async function coachExplain(fenBefore, move, prev, who, id, ply) {
    if (!coachOn) return null;
    setBusy((b) => b + 1);
    try {
      const fenAfter = new Chess(fenBefore);
      fenAfter.move(move);
      const [before, after] = await Promise.all([analyse(fenBefore), analyse(fenAfter.fen())]);
      if (id !== gameId.current) return null;
      const prevCls = clsRef.current[ply - 1];
      const book = !meta.current?.startFen && isBookLine(game.current.history().slice(0, ply + 1));
      const e = explainMove({ fenBefore, move, before, after, prev, prevCls, book, who });
      clsRef.current[ply] = e.cls;
      setScore(e.scoreWhite);
      return e;
    } finally {
      setBusy((b) => b - 1);
    }
  }

  async function engineMove(id) {
    const c = game.current;
    if (c.isGameOver()) return;
    setThinking(true);
    const fenBefore = c.fen();
    const uci = await pickEngineMove(fenBefore, elo);
    setThinking(false);
    if (id !== gameId.current || c.fen() !== fenBefore) return;
    const prev = c.history({ verbose: true }).slice(-1)[0];
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    setFen(c.fen());
    setLastMove([m.from, m.to]);
    const idx = c.history().length - 1;
    setMoves((mv) => [...mv, { san: m.san, cls: null, color: m.color }]);
    const ended = checkEnd(c);
    if (!ended) analyse(c.fen()); // Vorab-Analyse für den nächsten Nutzerzug
    const e = await coachExplain(fenBefore, m, prev, "Engine", id, idx);
    if (!e || id !== gameId.current) return;
    setMoves((mv) => mv.map((x, i) => (i === idx ? { ...x, cls: e.cls } : x)));
    const engineErr = ["mistake", "blunder"].includes(e.cls);
    setMessages((ms) => [
      ...ms,
      msg({
        explanation: { ...e, better: null, threat: null },
        title: `Engine: ${e.san}`,
        tone: "engine",
      }),
      ...(engineErr
        ? [msg({ tone: "hint", text: "Die Engine hat hier nicht den stärksten Zug gespielt – schau genau hin, vielleicht kannst du davon profitieren! (Tipp: »Bester Zug?« zeigt dir die Lösung.)" })]
        : []),
    ]);
  }

  function onMove({ from, to, promotion }) {
    const c = game.current;
    if (result || c.turn() !== userColor) return false;
    const fenBefore = c.fen();
    const prev = c.history({ verbose: true }).slice(-1)[0];
    let m;
    try {
      m = c.move({ from, to, promotion: promotion ?? "q" });
    } catch {
      return false;
    }
    const id = gameId.current;
    setFen(c.fen());
    setLastMove([m.from, m.to]);
    setArrows([]);
    const idx = c.history().length - 1;
    setMoves((mv) => [...mv, { san: m.san, cls: null, color: m.color }]);
    const ended = checkEnd(c);
    coachExplain(fenBefore, m, prev, "Du", id, idx).then((e) => {
      if (!e || id !== gameId.current) return;
      setMoves((mv) => mv.map((x, i) => (i === idx ? { ...x, cls: e.cls } : x)));
      setMessages((ms) => [...ms, msg({ explanation: e, title: `Du: ${e.san}`, tone: "user" })]);
    });
    if (!ended) setTimeout(() => engineMove(id), 300);
    return true;
  }

  async function hint() {
    const c = game.current;
    if (result || c.turn() !== userColor) return;
    const id = gameId.current;
    setBusy((b) => b + 1);
    try {
      const f = c.fen();
      const a = await analyse(f);
      if (id !== gameId.current || c.fen() !== f) return;
      const best = explainBest(f, a);
      if (!best) return;
      setArrows([{ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4) }]);
      setMessages((ms) => [
        ...ms,
        msg({
          tone: "hint",
          title: `Bester Zug: ${best.san}`,
          text: [...reasonSentences(best.san, best.reasons), `Bewertung danach: ${best.evalText}.`, `Variante: ${best.line}`],
        }),
      ]);
    } finally {
      setBusy((b) => b - 1);
    }
  }

  function undo() {
    const c = game.current;
    if (thinking) return;
    gameId.current++;
    const id = gameId.current;
    // Bis zum letzten eigenen Zug zurück
    let n = 0;
    if (c.turn() === userColor && c.history().length >= 2) n = 2;
    else if (c.turn() !== userColor && c.history().length >= 1) n = 1;
    for (let i = 0; i < n; i++) c.undo();
    if (!n) return;
    setFen(c.fen());
    setMoves((mv) => mv.slice(0, mv.length - n));
    const h = c.history({ verbose: true });
    setLastMove(h.length ? [h[h.length - 1].from, h[h.length - 1].to] : null);
    setArrows([]);
    setResult(null);
    if (meta.current) meta.current.ended = false;
    setMessages((ms) => [...ms, msg({ tone: "info", text: "Zug zurückgenommen." })]);
    analyse(c.fen()).then((a) => id === gameId.current && setScore(toWhitePov(a.lines[0], c.turn())));
    if (c.turn() !== userColor) setTimeout(() => engineMove(id), 300);
  }

  function resign() {
    if (result) return;
    persist("loss", "Aufgegeben");
    setResult("Du hast aufgegeben.");
    setMessages((ms) => [...ms, msg({ tone: "info", title: "Partieende", text: "Du hast aufgegeben. Starte eine neue Partie, wenn du bereit bist." })]);
  }

  const nav = useBrowse(game.current.history({ verbose: true }), fen);

  const rows = [];
  const firstColor = moves[0]?.color ?? "w";
  const startNo = new Chess(meta.current?.startFen || undefined).moveNumber(); // Zugnummer der Startstellung
  const pad = firstColor === "b" ? 1 : 0;
  const list = pad ? [null, ...moves] : moves;
  // [Zugnummer, Weißzug, Schwarzzug, Halbzug-Nummer des Weißzugs]
  for (let i = 0; i < list.length; i += 2) rows.push([startNo + i / 2, list[i], list[i + 1], i - pad + 1]);

  return (
    <div className="layout">
      <div className="board-col">
        <Material fen={nav.view?.fen ?? fen} color={userColor === "w" ? "b" : "w"} label={`Engine (${meta.current?.elo ?? elo})`} />
        <div className="board-with-eval">
          {showEval && <EvalBar score={score} orientation={userColor} />}
          <Board
            fen={nav.view?.fen ?? fen}
            orientation={userColor}
            movable={!result && !thinking && !nav.browsing ? userColor : null}
            onMove={onMove}
            lastMove={nav.view ? nav.view.lastMove : lastMove}
            arrows={nav.browsing ? [] : arrows}
          />
        </div>
        <Material fen={nav.view?.fen ?? fen} color={userColor} label="Du" />
        <BrowseBar nav={nav} />
        <div className="under-board">
          <span className={`turn-dot ${game.current.turn()}`} />
          {result ?? (thinking ? "Engine denkt nach…" : game.current.turn() === userColor ? "Du bist am Zug" : "Engine ist am Zug")}
          {startInfo && <span className="muted"> · aus: {startInfo.name}</span>}
        </div>
      </div>
      <div className="side-col">
        <section className="panel">
          <div className="elo-control">
            <label htmlFor="elo">
              Engine-Stärke: <b>{elo} Elo</b> <span className="muted">({eloLabel(elo)})</span>
            </label>
            <input id="elo" type="range" min={ELO_MIN} max={ELO_MAX} step={50} value={elo} onChange={(e) => setElo(+e.target.value)} />
            <div className="range-labels">
              <span>{ELO_MIN}</span>
              <span>{ELO_MAX}</span>
            </div>
          </div>
          <div className="seg">
            {[
              ["w", "Weiß"],
              ["b", "Schwarz"],
              ["r", "Zufall"],
            ].map(([v, l]) => (
              <button key={v} className={colorPref === v ? "on" : ""} onClick={() => setColorPref(v)}>
                {l}
              </button>
            ))}
          </div>
          <div className="toggles">
            <Switch checked={coachOn} onChange={setCoachOn} label="Coach" />
            <Switch checked={showEval} onChange={setShowEval} label="Bewertungsbalken" />
          </div>
          <div className="btn-row">
            <button className="primary" onClick={() => newGame()}>
              Neue Partie
            </button>
            <button onClick={hint} disabled={!!result}>
              Bester Zug?
            </button>
            <button onClick={undo} title="Nimmt deinen letzten Zug wirklich zurück">Zug zurücknehmen</button>
            <button className="ghost" onClick={resign}>
              Aufgeben
            </button>
          </div>
          <div className="move-legend">
            <span className="mv-user">■ Du</span>
            <span className="mv-engine">■ Engine</span>
          </div>
          <div className="movelist">
            {rows.length === 0 && <span className="muted">Noch keine Züge.</span>}
            {rows.map(([n, w, b, p]) => (
              <div className="move-row" key={n}>
                <span className="no">{n}.</span>
                <MoveCell m={w} ply={p} nav={nav} user={userColor} />
                <MoveCell m={b} ply={p + 1} nav={nav} user={userColor} />
              </div>
            ))}
          </div>
        </section>
        <CoachPanel
          messages={messages}
          busy={busy > 0}
          title="Partie-Coach"
          onClear={() => setMessages([])}
          enabled={coachOn}
          onToggle={setCoachOn}
        />
      </div>
    </div>
  );
}

function MoveCell({ m, ply, nav, user }) {
  if (!m) return <span className="mv">…</span>;
  const active = nav.cur === ply;
  const c = m.cls ? CLASSES[m.cls] : null;
  const showIcon = c && ["brilliant", "great", "best", "book", "inaccuracy", "mistake", "miss", "blunder"].includes(m.cls);
  return (
    <span
      className={`mv clickable ${m.color === user ? "mv-user" : "mv-engine"} ${active ? "active" : ""}`}
      onClick={() => nav.go(ply)}
      title={m.color === user ? "Dein Zug – Stellung ansehen" : "Engine-Zug – Stellung ansehen"}
    >
      {deSan(m.san)}
      {showIcon && (
        <span className="cls-chip" style={{ background: c.color }} title={c.label}>
          {c.icon}
        </span>
      )}
    </span>
  );
}
