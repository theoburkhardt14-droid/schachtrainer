import { useEffect, useRef } from "react";
import { PIECE_SETS, BOARD_THEMES, useSettings, pieceUrl } from "../lib/settings.jsx";
import { playCapture, playCheck } from "../lib/sound.js";

/** Popover zur Auswahl von Figurenset und Brettfarben. */
export default function Appearance({ onClose }) {
  const { pieceSet, setPieceSet, boardTheme, setBoardTheme, soundOn, setSoundOn } = useSettings();
  const ref = useRef(null);

  useEffect(() => {
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target) && !e.target.closest(".look-btn")) onClose();
    };
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const theme = BOARD_THEMES.find((t) => t.id === boardTheme) ?? BOARD_THEMES[0];

  return (
    <div className="look-pop panel" ref={ref}>
      <h3>Figuren</h3>
      <div className="set-grid">
        {PIECE_SETS.map((s) => (
          <button key={s.id} className={`set-opt ${pieceSet === s.id ? "on" : ""}`} onClick={() => setPieceSet(s.id)}>
            <div className="set-preview">
              {[["w", "n"], ["w", "q"], ["b", "k"], ["b", "p"]].map(([c, t], i) => (
                <span key={i} style={{ background: i % 2 ? theme.dark : theme.light }}>
                  <img src={pieceUrl(s.id, c, t)} alt="" />
                </span>
              ))}
            </div>
            <b>{s.name}</b>
            <small>{s.note}</small>
          </button>
        ))}
      </div>
      <h3>Brett</h3>
      <div className="theme-row">
        {BOARD_THEMES.map((t) => (
          <button
            key={t.id}
            className={`theme-opt ${boardTheme === t.id ? "on" : ""}`}
            onClick={() => setBoardTheme(t.id)}
            title={t.name}
          >
            <span style={{ background: `linear-gradient(135deg, ${t.light} 50%, ${t.dark} 50%)` }} />
            {t.name}
          </button>
        ))}
      </div>
      <h3>Töne</h3>
      <label className="sound-toggle">
        <input type="checkbox" checked={soundOn} onChange={(e) => setSoundOn(e.target.checked)} />
        Klick beim Schlagen (wie Golfbälle) und Klack bei Schach
        <button className="ghost small" onClick={() => { playCapture(); setTimeout(playCheck, 450); }}>
          ▶ Probehören
        </button>
      </label>
    </div>
  );
}
