import { useEffect, useState } from "react";
import Puzzles from "./pages/Puzzles.jsx";
import Play from "./pages/Play.jsx";
import Openings from "./pages/Openings.jsx";
import History from "./pages/History.jsx";
import Challenges from "./pages/Challenges.jsx";
import { load, save } from "./lib/storage.js";
import Appearance from "./components/Appearance.jsx";
import { useSettings, pieceUrl } from "./lib/settings.jsx";

const TABS = [
  ["puzzles", "Taktik", "♞"],
  ["challenges", "Challenges", "♛"],
  ["play", "Gegen Engine", "♚"],
  ["openings", "Eröffnungen", "♜"],
  ["history", "Verlauf", "♝"],
];

export default function App() {
  const [tab, setTab] = useState(() => load("tab", "puzzles"));
  const [playStart, setPlayStart] = useState(null);
  const [showLook, setShowLook] = useState(false);
  const { pieceSet } = useSettings();
  // Kinomodus (großes Brett, Rest darunter) und Vollbild lassen sich unabhängig voneinander umschalten
  const [kino, setKino] = useState(() => load("kino", false));
  const [full, setFull] = useState(false);
  const canFull = typeof document !== "undefined" && !!document.fullscreenEnabled;

  useEffect(() => save("kino", kino), [kino]);

  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  async function toggleFull() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* in manchen Ansichten (z. B. App-Fenstern) nicht erlaubt */
    }
  }

  // Tastenkürzel: K = Kinomodus, F = Vollbild
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (t && ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
      if (e.key === "k" || e.key === "K") setKino((v) => !v);
      else if ((e.key === "f" || e.key === "F") && canFull) toggleFull();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canFull]);

  const go = (t) => {
    setTab(t);
    save("tab", t);
  };

  return (
    <div className={`app ${kino ? "kino" : ""} ${full ? "full" : ""}`}>
      <header className="topbar">
        <div className="brand">
          <img src={pieceUrl(pieceSet, "w", "n")} alt="" />
          <span>Schachtrainer</span>
        </div>
        <nav>
          {TABS.map(([id, label, icon]) => (
            <button key={id} className={tab === id ? "active" : ""} onClick={() => go(id)}>
              <span className="nav-icon">{icon}</span>
              <span className="nav-lbl">{label}</span>
            </button>
          ))}
        </nav>
        <div className="view-btns">
          <button
            className={`view-btn ${kino ? "on" : ""}`}
            onClick={() => setKino((v) => !v)}
            title="Kinomodus: großes Brett, Rest darunter (Taste K)"
            aria-pressed={kino}
          >
            <span aria-hidden>▭</span>
            <span className="lbl">Kino</span>
          </button>
          {canFull && (
            <button
              className={`view-btn ${full ? "on" : ""}`}
              onClick={toggleFull}
              title="Vollbild an/aus (Taste F, Esc beendet)"
              aria-pressed={full}
            >
              <span aria-hidden>{full ? "⤡" : "⤢"}</span>
              <span className="lbl">Vollbild</span>
            </button>
          )}
          <button className="look-btn" onClick={() => setShowLook((v) => !v)} title="Brett & Figuren">
            🎨 <span className="lbl">Aussehen</span>
          </button>
        </div>
        {showLook && <Appearance onClose={() => setShowLook(false)} />}
      </header>
      <main>
        {tab === "puzzles" && (
          <Puzzles
            onPlayFrom={(s) => {
              setPlayStart({ ...s, key: Date.now() });
              go("play");
            }}
          />
        )}
        {tab === "play" && <Play start={playStart} />}
        {tab === "openings" && (
          <Openings
            onPlayFrom={(s) => {
              setPlayStart({ ...s, key: Date.now() });
              go("play");
            }}
          />
        )}
        {tab === "challenges" && <Challenges />}
        {tab === "history" && <History />}
      </main>
      <footer className="foot">
        Aufgaben: Lichess-Puzzle-Datenbank (CC0) · Engine: Stockfish 19 (GPLv3) · Figuren: Lichess-Figurensets (siehe README)
      </footer>
    </div>
  );
}
