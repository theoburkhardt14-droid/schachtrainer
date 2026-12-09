import { useEffect, useState } from "react";
import Puzzles from "./pages/Puzzles.jsx";
import Play from "./pages/Play.jsx";
import Openings from "./pages/Openings.jsx";
import History from "./pages/History.jsx";
import Challenges from "./pages/Challenges.jsx";
import { load, save } from "./lib/storage.js";
import Settings from "./components/Settings.jsx";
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

  // Kinomodus gibt es nur am PC (breiter Bildschirm + Maus); auf Handy und Tablet bleibt er immer aus
  const desktopQuery = "(min-width: 901px) and (hover: hover) and (pointer: fine)";
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia(desktopQuery).matches);
  useEffect(() => {
    const mq = window.matchMedia(desktopQuery);
    const onChange = () => setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const kinoActive = kino && isDesktop;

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
      if ((e.key === "k" || e.key === "K") && isDesktop) setKino((v) => !v);
      else if ((e.key === "f" || e.key === "F") && canFull) toggleFull();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canFull, isDesktop]);

  const go = (t) => {
    setTab(t);
    save("tab", t);
  };

  return (
    <div className={`app ${kinoActive ? "kino" : ""} ${full ? "full" : ""}`}>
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
        <button
          className={`gear-btn ${showLook ? "on" : ""}`}
          onClick={() => setShowLook((v) => !v)}
          title="Einstellungen"
          aria-label="Einstellungen"
          aria-expanded={showLook}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="currentColor"
              d="M19.14 12.94a7.07 7.07 0 0 0 .05-.94 7.07 7.07 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.65 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.38 1.04.7 1.63.94l.36 2.54c.04.24.25.42.5.42h3.84c.25 0 .46-.18.5-.42l.36-2.54c.59-.24 1.13-.56 1.63-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"
            />
          </svg>
        </button>
        {showLook && (
          <Settings
            onClose={() => setShowLook(false)}
            kino={kino}
            setKino={setKino}
            full={full}
            toggleFull={toggleFull}
            canFull={canFull}
            showKino={isDesktop}
          />
        )}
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
