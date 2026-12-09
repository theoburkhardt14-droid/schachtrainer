import { useEffect, useRef } from "react";
import { CLASSES, reasonSentences } from "../lib/coach.js";
import Switch from "./Switch.jsx";

/** Chatartiger Verlauf mit Coach-Nachrichten. */
export function CoachPanel({ messages, busy, title = "Coach", onClear, children, enabled = true, onToggle }) {
  const endRef = useRef(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages.length, busy]);
  return (
    <section className={`coach panel ${enabled ? "" : "off"}`}>
      <header className="coach-head">
        <div className="coach-avatar" aria-hidden>
          ♞
        </div>
        <div>
          <h3>{title}</h3>
          <small>{!enabled ? "ausgeschaltet" : busy ? "analysiert…" : "erklärt jeden Zug"}</small>
        </div>
        {onToggle && (
          <span className="coach-switch">
            <Switch checked={enabled} onChange={onToggle} label={enabled ? "An" : "Aus"} title="Coach an- oder ausschalten" />
          </span>
        )}
        {enabled && onClear && messages.length > 0 && (
          <button className="ghost small" onClick={onClear} title="Verlauf leeren">
            Leeren
          </button>
        )}
      </header>
      {!enabled ? (
        <p className="muted coach-off">Der Coach ist ausgeschaltet – deine Züge und die der Engine werden nicht kommentiert. Schalte ihn oben rechts wieder ein, wenn du Erklärungen möchtest.</p>
      ) : (
      <div className="coach-feed">
        {messages.length === 0 && !busy && <p className="muted">Spiele einen Zug – ich erkläre dir, was dahintersteckt.</p>}
        {messages.map((m) => (
          <CoachMessage key={m.id} m={m} />
        ))}
        {busy && (
          <div className="msg thinking">
            <span className="dot" />
            <span className="dot" />
            <span className="dot" />
          </div>
        )}
        <div ref={endRef} />
      </div>
      )}
      {children}
    </section>
  );
}

function CoachMessage({ m }) {
  if (m.explanation) return <ExplanationCard e={m.explanation} title={m.title} tone={m.tone ?? (m.explanation.who === "Du" ? "user" : undefined)} />;
  return (
    <div className={`msg ${m.tone ?? ""}`}>
      {m.title && <strong className="msg-title">{m.title}</strong>}
      {Array.isArray(m.text) ? m.text.map((t, i) => <p key={i}>{t}</p>) : <p>{m.text}</p>}
    </div>
  );
}

export function ExplanationCard({ e, title, tone }) {
  const cls = CLASSES[e.cls];
  return (
    <div className={`msg explain ${tone ?? ""}`}>
      <div className="explain-head">
        <span className="move-san">{title ?? `${e.who ?? "Du"}: ${e.san}`}</span>
        {cls && (
          <span className="badge" style={{ background: cls.color }}>
            {cls.icon} {cls.label}
          </span>
        )}
      </div>
      <ul className="reasons">
        {reasonSentences(e.san, e.reasons).map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      {e.evalText && <p className="eval-text">Bewertung: {e.evalText}</p>}
      {e.plan && <p className="plan">Idee: {e.plan}</p>}
      {e.better && (
        <div className="better">
          <p>
            <b>Besser war {e.better.san}</b> – {e.better.evalText}.
          </p>
          <ul className="reasons">
            {reasonSentences(e.better.san, e.better.reasons).map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          <p className="line">Variante: {e.better.line}</p>
        </div>
      )}
      {e.threat && (
        <div className="threat">
          <p>
            <b>Antwort des Gegners:</b> {reasonSentences(e.threat.san, e.threat.reasons)[0]}
          </p>
          <p className="line">Erwartete Fortsetzung: {e.threat.line}</p>
        </div>
      )}
    </div>
  );
}

/** Bewertungsbalken (Weiß-Sicht). */
export function EvalBar({ score, orientation = "w" }) {
  let pct = 50;
  let label = "0.0";
  if (score) {
    if (score.mate !== undefined) {
      pct = score.mate > 0 ? 100 : 0;
      label = "M" + Math.abs(score.mate);
    } else {
      const cp = score.cp ?? 0;
      pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * cp)) - 1);
      label = (Math.abs(cp) / 100).toFixed(1);
    }
  }
  const whiteBottom = orientation === "w";
  return (
    <div className={`evalbar ${whiteBottom ? "" : "flipped"}`} title="Bewertung">
      <div className="evalbar-white" style={{ height: `${pct}%` }} />
      <span className={`evalbar-label ${pct >= 50 ? "w" : "b"}`}>{label}</span>
    </div>
  );
}
