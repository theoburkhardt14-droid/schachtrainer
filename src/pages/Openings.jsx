import { useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import Board from "../components/Board.jsx";
import { useBrowse, BrowseBar } from "../components/Browse.jsx";
import Material from "../components/Material.jsx";
import { CoachPanel } from "../components/Coach.jsx";
import { OPENINGS } from "../data/openings.js";
import { deSan, describeMove, describeEval, reasonSentences } from "../lib/coach.js";
import { getCoachEngine, toWhitePov, formatScore, winChance } from "../lib/engine.js";
import { load, save } from "../lib/storage.js";

let msgId = 0;
const msg = (o) => ({ id: "o" + ++msgId, ...o });

export default function Openings({ onPlayFrom }) {
  const [progress, setProgress] = useState(() => load("openingProgress", {}));
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("all");

  if (!selected) {
    const list = OPENINGS.filter((o) => filter === "all" || o.side === filter);
    return (
      <div className="openings-home">
        <div className="openings-intro">
          <h2>Eröffnungs-Trainingscenter</h2>
          <p className="muted">
            Lerne bekannte Eröffnungen Zug für Zug mit Begründung – und übe sie danach aus dem Gedächtnis. Im Übungsmodus
            bewertet die Engine auch deine Abweichungen.
          </p>
          <div className="seg">
            {[
              ["all", "Alle"],
              ["w", "Mit Weiß"],
              ["b", "Mit Schwarz"],
            ].map(([v, l]) => (
              <button key={v} className={filter === v ? "on" : ""} onClick={() => setFilter(v)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="opening-grid">
          {list.map((o) => {
            const p = progress[o.id];
            return (
              <button key={o.id} className="opening-card panel" onClick={() => setSelected(o)}>
                <div className="oc-top">
                  <span className={`side-chip ${o.side}`}>{o.side === "w" ? "Weiß" : "Schwarz"}</span>
                  <span className="muted small">{o.eco}</span>
                </div>
                <h3>{o.name}</h3>
                <p>{o.summary}</p>
                <div className="oc-bottom">
                  <span className="level">{o.level}</span>
                  <span className="muted small">{Math.ceil(o.line.length / 2)} Züge</span>
                  {p?.mastered ? (
                    <span className="mastered">✓ sitzt</span>
                  ) : p?.runs ? (
                    <span className="muted small">{p.runs}× geübt</span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <Trainer
      opening={selected}
      progress={progress[selected.id]}
      onBack={() => setSelected(null)}
      onPlayFrom={onPlayFrom}
      onResult={(r) => {
        const cur = progress[selected.id] ?? { runs: 0, mastered: false };
        const next = {
          ...progress,
          [selected.id]: { runs: cur.runs + 1, mastered: cur.mastered || (r.mode === "practice" && r.mistakes === 0) },
        };
        setProgress(next);
        save("openingProgress", next);
      }}
    />
  );
}

function Trainer({ opening, onBack, onPlayFrom, onResult, progress }) {
  const [mode, setMode] = useState("learn"); // learn | practice
  const [ply, setPly] = useState(0);
  const [fen, setFen] = useState(new Chess().fen());
  const [lastMove, setLastMove] = useState(null);
  const [arrows, setArrows] = useState([]);
  const [marks, setMarks] = useState({});
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [wrongTries, setWrongTries] = useState(0);
  const [done, setDone] = useState(false);
  const chess = useRef(new Chess());
  const token = useRef(0);
  const mistakesRef = useRef(0);
  const bump = () => {
    mistakesRef.current += 1;
    setMistakes(mistakesRef.current);
  };
  const line = opening.line;
  const side = opening.side;

  useEffect(() => {
    restart("learn");
  }, [opening.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function restart(m) {
    const t = ++token.current;
    chess.current = new Chess();
    setMode(m);
    setPly(0);
    setFen(chess.current.fen());
    setLastMove(null);
    setArrows([]);
    setMarks({});
    setMistakes(0);
    mistakesRef.current = 0;
    setWrongTries(0);
    setDone(false);
    setMessages([
      msg({
        title: opening.name,
        text:
          m === "learn"
            ? [`Lernmodus: Ich zeige dir jeden Zug mit einem Pfeil und erkläre die Idee. Du spielst ${side === "w" ? "Weiß" : "Schwarz"}.`]
            : [`Übungsmodus: Spiele die Hauptvariante aus dem Gedächtnis. Bei Abweichungen bewertet die Engine deinen Zug.`],
      }),
    ]);
    advance(0, t, m);
  }

  // Führt Gegnerzüge automatisch aus und bereitet den nächsten Nutzerzug vor
  function advance(p, t, m = mode) {
    if (t !== token.current) return;
    if (p >= line.length) {
      finish(m);
      return;
    }
    const isUser = (p % 2 === 0 ? "w" : "b") === side;
    if (!isUser) {
      setTimeout(() => {
        if (t !== token.current) return;
        const [san, why] = line[p];
        const mv = chess.current.move(san);
        setFen(chess.current.fen());
        setLastMove([mv.from, mv.to]);
        setArrows([]);
        setMessages((ms) => [...ms, msg({ tone: "engine", title: `Gegner: ${deSan(mv.san)}`, text: why })]);
        setPly(p + 1);
        advance(p + 1, t, m);
      }, 650);
    } else {
      setPly(p);
      setWrongTries(0);
      if (m === "learn") {
        const c = new Chess(chess.current.fen());
        const mv = c.move(line[p][0]);
        setArrows([{ from: mv.from, to: mv.to, color: "rgba(30,110,220,0.8)" }]);
        setMessages((ms) => [...ms, msg({ tone: "hint", title: `Dein Zug: ${deSan(mv.san)}`, text: line[p][1] })]);
      } else {
        setArrows([]);
      }
    }
  }

  function finish(m) {
    setDone(true);
    setArrows([]);
    const mk = mistakesRef.current;
    onResult({ mode: m, mistakes: mk });
    setMessages((ms) => [
      ...ms,
      msg({
        tone: "good",
        title: m === "practice" ? (mk === 0 ? "Perfekt – fehlerfrei gespielt!" : `Geschafft – mit ${mk} Fehler(n).`) : "Variante abgeschlossen!",
        text: [
          "Die wichtigsten Ideen dieser Eröffnung:",
          ...opening.ideas.map((i) => "• " + i),
          m === "learn" ? "Wechsle jetzt in den Übungsmodus und spiele sie aus dem Gedächtnis." : "Teste die Stellung jetzt gegen die Engine!",
        ],
      }),
    ]);
  }

  function onMove({ from, to, promotion }) {
    if (done) return false;
    const t = token.current;
    const expectedSan = line[ply][0];
    const fenBefore = chess.current.fen();
    let mv;
    try {
      mv = chess.current.move({ from, to, promotion: promotion ?? "q" });
    } catch {
      return false;
    }
    const ref = new Chess(fenBefore).move(expectedSan);
    if (mv.san === ref.san) {
      setFen(chess.current.fen());
      setLastMove([mv.from, mv.to]);
      setArrows([]);
      setMarks({});
      if (mode === "practice") {
        setMessages((ms) => [...ms, msg({ tone: "good", title: `✓ ${deSan(mv.san)}`, text: line[ply][1] })]);
      } else {
        setMessages((ms) => [...ms, msg({ tone: "good", title: `✓ ${deSan(mv.san)}`, text: "Genau!" })]);
      }
      advance(ply + 1, t);
      return true;
    }
    // Abweichung
    chess.current.undo();
    const tries = wrongTries + 1;
    setWrongTries(tries);
    if (wrongTries === 0) bump();
    setMarks({ [mv.to]: "rgba(220,60,60,0.45)" });
    setMessages((ms) => [
      ...ms,
      msg({
        tone: "bad",
        title: `✗ ${deSan(mv.san)} ist nicht der Buchzug`,
        text: tries >= 2 ? `Der Buchzug ist ${deSan(ref.san)} (siehe Pfeil): ${line[ply][1]}` : "Versuche es noch einmal – denk an die Ideen der Eröffnung.",
      }),
    ]);
    if (tries >= 2) setArrows([{ from: ref.from, to: ref.to, color: "rgba(30,110,220,0.8)" }]);
    compareWithEngine(fenBefore, mv, ref, t);
    return false;
  }

  async function compareWithEngine(fenBefore, mv, ref, t) {
    setBusy(true);
    try {
      const eng = getCoachEngine();
      const a = new Chess(fenBefore);
      a.move(mv);
      const b = new Chess(fenBefore);
      b.move(ref);
      const [ra, rb] = [await eng.analyse(a.fen(), { movetime: 450 }), await eng.analyse(b.fen(), { movetime: 450 })];
      if (t !== token.current) return;
      const opp = a.turn();
      const sa = toWhitePov(ra.lines[0], opp);
      const sb = toWhitePov(rb.lines[0], opp);
      const sign = side === "w" ? 1 : -1;
      const wa = winChance(sa && { cp: sa.cp !== undefined ? sa.cp * sign : undefined, mate: sa.mate !== undefined ? sa.mate * sign : undefined });
      const wb = winChance(sb && { cp: sb.cp !== undefined ? sb.cp * sign : undefined, mate: sb.mate !== undefined ? sb.mate * sign : undefined });
      const diff = wb - wa;
      const verdict =
        diff < 3
          ? "Laut Engine ist dein Zug ebenfalls spielbar – er gehört nur nicht zur trainierten Hauptvariante."
          : diff < 10
            ? "Dein Zug ist etwas ungenauer als der Buchzug."
            : "Dein Zug ist deutlich schwächer als der Buchzug.";
      const reasons = describeMove(fenBefore, mv);
      setMessages((ms) => [
        ...ms,
        msg({
          tone: "info",
          title: "Engine-Vergleich",
          text: [
            `${reasonSentences(deSan(mv.san), reasons)[0]} → ${describeEval(sa)} (${formatScore(sa)}).`,
            `${deSan(ref.san)} (Buch) → ${describeEval(sb)} (${formatScore(sb)}).`,
            verdict,
          ],
        }),
      ]);
    } finally {
      setBusy(false);
    }
  }

  function showMove() {
    if (done || ply >= line.length) return;
    const ref = new Chess(chess.current.fen()).move(line[ply][0]);
    setArrows([{ from: ref.from, to: ref.to, color: "rgba(30,110,220,0.8)" }]);
    if (mode === "practice" && wrongTries === 0) {
      bump();
      setWrongTries(1);
    }
    setMessages((ms) => [...ms, msg({ tone: "hint", title: `Buchzug: ${deSan(ref.san)}`, text: line[ply][1] })]);
  }

  const played = line.slice(0, ply).map(([s]) => s);
  const nav = useBrowse(chess.current.history({ verbose: true }), fen);
  const movable = !done && ply < line.length && (ply % 2 === 0 ? "w" : "b") === side ? side : null;

  return (
    <div className="layout">
      <div className="board-col">
        <Material fen={nav.view?.fen ?? fen} color={side === "w" ? "b" : "w"} />
        <Board
          fen={nav.view?.fen ?? fen}
          orientation={side}
          movable={nav.browsing ? null : movable}
          onMove={onMove}
          lastMove={nav.view ? nav.view.lastMove : lastMove}
          arrows={nav.browsing ? [] : arrows}
          marks={nav.browsing ? {} : marks}
        />
        <Material fen={nav.view?.fen ?? fen} color={side} />
        <BrowseBar nav={nav} />
        <div className="under-board">
          <span className={`turn-dot ${side}`} />
          {done ? "Variante beendet" : movable ? "Dein Zug" : "Gegner zieht…"}
          <span className="muted">
            {" "}
            · Zug {Math.min(ply, line.length)}/{line.length}
            {mode === "practice" && ` · Fehler: ${mistakes}`}
          </span>
        </div>
        <div className="progress-bar">
          <div style={{ width: `${(Math.min(ply, line.length) / line.length) * 100}%` }} />
        </div>
      </div>
      <div className="side-col">
        <section className="panel">
          <button className="ghost small back" onClick={onBack}>
            ← Alle Eröffnungen
          </button>
          <h2 className="op-title">{opening.name}</h2>
          <p className="muted small">
            {opening.eco} · {opening.level} · du spielst {side === "w" ? "Weiß" : "Schwarz"}
            {progress?.mastered && <span className="mastered"> · ✓ sitzt</span>}
          </p>
          <div className="seg">
            <button className={mode === "learn" ? "on" : ""} onClick={() => restart("learn")}>
              Lernen
            </button>
            <button className={mode === "practice" ? "on" : ""} onClick={() => restart("practice")}>
              Üben
            </button>
          </div>
          <div className="line-view">
            {line.map(([s], i) => (
              <span key={i} className={`lv ${i < ply ? "played" : ""} ${i === ply && !done ? "current" : ""}`}>
                {i % 2 === 0 && <span className="no">{i / 2 + 1}.</span>}
                {i < ply || mode === "learn" ? deSan(s) : "?"}
              </span>
            ))}
          </div>
          <div className="btn-row">
            {!done && (
              <button onClick={showMove} disabled={!movable}>
                Zug zeigen
              </button>
            )}
            <button onClick={() => restart(mode)}>Neu starten</button>
            <button className="primary" onClick={() => onPlayFrom({ moves: done ? line.map(([s]) => s) : played, color: side, name: opening.name })}>
              Gegen Engine weiterspielen
            </button>
          </div>
        </section>
        <CoachPanel messages={messages} busy={busy} title="Eröffnungs-Coach" />
      </div>
    </div>
  );
}
