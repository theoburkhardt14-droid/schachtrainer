import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { useSettings, pieceUrl } from "../lib/settings.jsx";
import { playCapture, playCheck } from "../lib/sound.js";

const FILES = "abcdefgh";

// Zeichenfarben: Rechtsklick = orange, +Shift = rot, +Alt/Strg = blau, Shift+Alt = grün
const BRUSH = {
  orange: "#f2802c",
  red: "#d63c3c",
  blue: "#2f6fd6",
  green: "#2e9a45",
};
function brushFor(e) {
  const alt = e.altKey || e.ctrlKey || e.metaKey;
  if (e.shiftKey && alt) return "green";
  if (e.shiftKey) return "red";
  if (alt) return "blue";
  return "orange";
}
const ARROW_WIDTH = 0.24; // in Feldbreiten (vorher 0.16)

function squareAt(fileIdx, rankIdx) {
  return FILES[fileIdx] + (rankIdx + 1);
}

/**
 * Schachbrett mit Klick- und Drag-Bedienung.
 * props:
 *  fen, orientation ("w"|"b"), movable ("w"|"b"|"both"|null),
 *  onMove({from,to,promotion}) -> boolean (true = Zug angenommen),
 *  lastMove [from,to], arrows [{from,to,color}] (Engine-Hinweise), marks {square: cssColor}
 * Rechtsklick (+ Ziehen) zeichnet eigene Pfeile und Kreise; Linksklick löscht sie.
 */
export default function Board({ fen, orientation = "w", movable = null, onMove, lastMove, arrows = [], marks = {} }) {
  const game = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);
  const { pieceSet, soundOn } = useSettings();
  const prevPos = useRef({ fen, last: lastMove?.join("") });
  const [selected, setSelected] = useState(null);
  const [drag, setDrag] = useState(null); // {from, x, y, piece}
  const [promo, setPromo] = useState(null); // {from, to, color}
  const [shapes, setShapes] = useState([]); // [{from, to, brush}] – to === from: Kreis
  const [drawing, setDrawing] = useState(null); // {from, to, brush}
  const [hideHints, setHideHints] = useState(false);
  const boardRef = useRef(null);

  useEffect(() => {
    setSelected(null);
    setPromo(null);
    setShapes([]);
  }, [fen]);

  useEffect(() => setHideHints(false), [arrows]);

  // Geräusch, wenn ein neuer Zug geschlagen oder Schach gegeben hat
  useEffect(() => {
    const prev = prevPos.current;
    const last = lastMove?.join("");
    prevPos.current = { fen, last };
    if (!soundOn || !lastMove || last === prev.last && fen === prev.fen || fen === prev.fen) return;
    const pieces = (f) => f.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;
    const captured = pieces(prev.fen) - pieces(fen) === 1;
    if (game.inCheck()) playCheck();
    else if (captured) playCapture();
  }, [fen]); // eslint-disable-line react-hooks/exhaustive-deps

  const canMoveColor = (c) => movable === "both" || movable === c;
  const targets = useMemo(() => {
    if (!selected) return [];
    return game.moves({ square: selected, verbose: true });
  }, [selected, game]);

  const ranks = orientation === "w" ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = orientation === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const kingInCheck = game.inCheck() ? game.findPiece({ type: "k", color: game.turn() })[0] : null;

  function tryMove(from, to) {
    const legal = game.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return false;
    if (legal.some((m) => m.promotion)) {
      setPromo({ from, to, color: legal[0].color });
      return true;
    }
    const ok = onMove?.({ from, to });
    setSelected(null);
    return ok !== false;
  }

  function squareFromPoint(x, y) {
    const rect = boardRef.current.getBoundingClientRect();
    const fx = Math.floor(((x - rect.left) / rect.width) * 8);
    const fy = Math.floor(((y - rect.top) / rect.height) * 8);
    if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return null;
    return squareAt(files[fx], ranks[fy]);
  }

  function onPointerDown(e, sq) {
    if (promo) return;
    if (e.button === 2) {
      e.preventDefault();
      setDrawing({ from: sq, to: sq, brush: brushFor(e) });
      boardRef.current.setPointerCapture?.(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    // Linksklick entfernt Zeichnungen und Engine-Pfeile
    if (shapes.length) setShapes([]);
    if (arrows.length) setHideHints(true);
    const p = game.get(sq);
    const own = p && p.color === game.turn() && canMoveColor(p.color);
    if (selected && selected !== sq && !own) {
      tryMove(selected, sq);
      setSelected(null);
      return;
    }
    if (own) {
      e.preventDefault();
      setSelected(sq);
      setDrag({ from: sq, x: e.clientX, y: e.clientY, piece: p, moved: false });
      boardRef.current.setPointerCapture?.(e.pointerId);
    } else {
      setSelected(null);
    }
  }

  function onPointerMove(e) {
    if (drawing) {
      const to = squareFromPoint(e.clientX, e.clientY);
      if (to && to !== drawing.to) setDrawing((d) => ({ ...d, to }));
      return;
    }
    if (!drag) return;
    setDrag((d) => ({ ...d, x: e.clientX, y: e.clientY, moved: true }));
  }

  function onPointerUp(e) {
    if (drawing) {
      const d = drawing;
      setDrawing(null);
      const to = squareFromPoint(e.clientX, e.clientY) ?? d.to;
      setShapes((list) => {
        const same = list.find((x) => x.from === d.from && x.to === to);
        const rest = list.filter((x) => !(x.from === d.from && x.to === to));
        // gleiche Form nochmal = entfernen; andere Farbe = ersetzen
        return same && same.brush === d.brush ? rest : [...rest, { from: d.from, to, brush: d.brush }];
      });
      return;
    }
    if (!drag) return;
    const to = squareFromPoint(e.clientX, e.clientY);
    const from = drag.from;
    setDrag(null);
    if (to && to !== from && drag.moved) {
      tryMove(from, to);
    }
  }

  const pos = (s) => {
    const f = FILES.indexOf(s[0]);
    const r = +s[1] - 1;
    return [files.indexOf(f) + 0.5, ranks.indexOf(r) + 0.5];
  };

  function renderArrow(key, from, to, color, opacity, width = ARROW_WIDTH) {
    const [x1, y1] = pos(from);
    const [x2, y2] = pos(to);
    const dx = x2 - x1, dy = y2 - y1;
    const head = Math.max(0.24, width * 1.3);
    // Springerzug: L-förmiger Pfeil (erst die lange, dann die kurze Strecke)
    const isKnight = (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);
    const corner = isKnight ? (Math.abs(dy) > Math.abs(dx) ? [x1, y2] : [x2, y1]) : null;
    const [sx, sy] = corner ?? [x1, y1]; // Startpunkt des letzten (pfeiltragenden) Segments
    const ldx = x2 - sx, ldy = y2 - sy;
    const len = Math.hypot(ldx, ldy);
    const ux = ldx / len, uy = ldy / len;
    const tipX = x2 - ux * 0.08, tipY = y2 - uy * 0.08;
    const baseX = tipX - ux * head * 1.25, baseY = tipY - uy * head * 1.25;
    let path;
    if (corner) {
      const fl = Math.hypot(corner[0] - x1, corner[1] - y1);
      const fux = (corner[0] - x1) / fl, fuy = (corner[1] - y1) / fl;
      // erstes Segment etwas über die Ecke hinaus, damit die Ecke sauber geschlossen ist
      path = `M ${x1 + fux * 0.18} ${y1 + fuy * 0.18} L ${corner[0] + fux * (width / 2)} ${corner[1] + fuy * (width / 2)} M ${corner[0]} ${corner[1]} L ${baseX} ${baseY}`;
    } else {
      path = `M ${x1 + ux * 0.18} ${y1 + uy * 0.18} L ${baseX} ${baseY}`;
    }
    return (
      <g key={key} opacity={opacity}>
        <path d={path} stroke={color} strokeWidth={width} strokeLinecap="butt" fill="none" />
        <polygon points={`${tipX},${tipY} ${baseX - uy * head},${baseY + ux * head} ${baseX + uy * head},${baseY - ux * head}`} fill={color} />
      </g>
    );
  }

  function renderShape(key, sh, opacity) {
    const color = BRUSH[sh.brush] ?? sh.brush;
    if (sh.from === sh.to) return null; // markierte Felder werden direkt im Feld eingefärbt (unter der Figur)
    return renderArrow(key, sh.from, sh.to, color, opacity);
  }

  // Engine-Hinweise halbtransparent und schmaler, damit die Figuren darunter sichtbar bleiben
  const hintEls = hideHints ? [] : arrows.map((a, i) => renderArrow("h" + i, a.from, a.to, a.color ?? "#15781b", 0.45, 0.18));
  const shapeEls = shapes.map((sh, i) => renderShape("s" + i, sh, 0.75));
  if (drawing) shapeEls.push(renderShape("d", drawing, 0.55));
  // Per Rechtsklick markierte Felder: ganzes Feld in der Pinselfarbe
  const squareFill = {};
  for (const sh of shapes) if (sh.from === sh.to) squareFill[sh.from] = BRUSH[sh.brush] ?? sh.brush;
  if (drawing && drawing.from === drawing.to) squareFill[drawing.from] = BRUSH[drawing.brush];

  const rect = boardRef.current?.getBoundingClientRect();
  const sqSize = rect ? rect.width / 8 : 60;

  return (
    <div className="board-wrap">
      <div
        className="board"
        ref={boardRef}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {ranks.map((r, ri) =>
          files.map((f, fi) => {
            const sq = squareAt(f, r);
            const light = (f + r) % 2 === 1;
            const p = game.get(sq);
            const isLast = lastMove && (lastMove[0] === sq || lastMove[1] === sq);
            const target = targets.find((m) => m.to === sq);
            const dragging = drag && drag.from === sq && drag.moved;
            return (
              <div
                key={sq}
                className={`sq ${light ? "light" : "dark"} ${isLast ? "last" : ""} ${selected === sq ? "sel" : ""} ${kingInCheck === sq ? "check" : ""}`}
                style={marks[sq] ? { boxShadow: `inset 0 0 0 100px ${marks[sq]}` } : undefined}
                onPointerDown={(e) => onPointerDown(e, sq)}
              >
                {squareFill[sq] && <span className="sq-fill" style={{ background: squareFill[sq] }} />}
                {fi === 0 && <span className="coord rank">{r + 1}</span>}
                {ri === 7 && <span className="coord file">{FILES[f]}</span>}
                {p && (
                  <img
                    className="piece"
                    src={pieceUrl(pieceSet, p.color, p.type)}
                    alt=""
                    draggable={false}
                    style={dragging ? { opacity: 0.3 } : undefined}
                  />
                )}
                {target && <span className={target.captured ? "move-dot capture" : "move-dot"} />}
              </div>
            );
          })
        )}
        <svg className="arrows" viewBox="0 0 8 8">
          {hintEls}
          {shapeEls}
        </svg>
        {promo && (
          <div className="promo-overlay" onPointerDown={(e) => e.stopPropagation()}>
            <div className="promo-box">
              {["q", "r", "b", "n"].map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    const { from, to } = promo;
                    setPromo(null);
                    setSelected(null);
                    onMove?.({ from, to, promotion: t });
                  }}
                >
                  <img src={pieceUrl(pieceSet, promo.color, t)} alt={t} />
                </button>
              ))}
              <button className="promo-cancel" onClick={() => setPromo(null)}>
                ✕
              </button>
            </div>
          </div>
        )}
      </div>
      {drag && drag.moved && (
        <img
          className="drag-piece"
          src={pieceUrl(pieceSet, drag.piece.color, drag.piece.type)}
          alt=""
          style={{ left: drag.x - sqSize / 2, top: drag.y - sqSize / 2, width: sqSize, height: sqSize }}
        />
      )}
    </div>
  );
}
