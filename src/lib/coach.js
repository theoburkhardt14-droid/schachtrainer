// Lokaler Coach: begründet Züge anhand von Stellungsmotiven (chess.js)
// und der Stockfish-Analyse – ganz ohne Internet oder API.
import { Chess } from "chess.js";
import { winChance, toWhitePov, formatScore } from "./engine.js";

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME = { p: "Bauer", n: "Springer", b: "Läufer", r: "Turm", q: "Dame", k: "König" };
const ART = { p: "den", n: "den", b: "den", r: "den", q: "die", k: "den" }; // Akkusativ
const NOM = { p: "der", n: "der", b: "der", r: "der", q: "die", k: "der" };
const ART_DAT = { p: "dem", n: "dem", b: "dem", r: "dem", q: "der", k: "dem" };
const DE = { N: "S", B: "L", R: "T", Q: "D", K: "K" };

/** SAN in deutsche Notation (S, L, T, D, K). */
export const deSan = (san) => (san ? san.replace(/[NBRQK]/g, (m) => DE[m]) : san);
const NAME_OBL = (t) => (t === "p" ? "Bauern" : NAME[t]); // Akkusativ/Dativ: "den Bauern"
const pieceAcc = (t) => `${ART[t]} ${NAME_OBL(t)}`;
const pieceNom = (t) => `${NOM[t]} ${NAME[t]}`;
const pieceDat = (t) => `${ART_DAT[t]} ${NAME_OBL(t)}`;
const vonPiece = (t) => (t === "q" ? "von der Dame" : `vom ${NAME_OBL(t)}`);
export const pieceName = (t) => NAME[t];
const colorName = (c) => (c === "w" ? "Weiß" : "Schwarz");

const FILES = "abcdefgh";
const sq = (f, r) => FILES[f] + (r + 1);
const fr = (s) => [FILES.indexOf(s[0]), +s[1] - 1];

function uciToMove(fen, uci) {
  const c = new Chess(fen);
  try {
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
}

/** Wandelt eine UCI-Zugfolge in SAN (deutsch) um. */
export function pvToSan(fen, pv, max = 8) {
  const c = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, max)) {
    try {
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      out.push(m);
    } catch {
      break;
    }
  }
  return out;
}

export function formatLine(fen, moves) {
  const c = new Chess(fen);
  let n = c.moveNumber();
  let turn = c.turn();
  const parts = [];
  moves.forEach((m, i) => {
    if (turn === "w") parts.push(`${n}. ${deSan(m.san)}`);
    else parts.push(i === 0 ? `${n}… ${deSan(m.san)}` : deSan(m.san));
    if (turn === "b") n++;
    turn = turn === "w" ? "b" : "w";
  });
  return parts.join(" ");
}

// ---------- Hilfsfunktionen für Motive ----------

function pieceAt(c, s) {
  return c.get(s);
}

/** Ist eine Figur der Farbe col auf s "hängend" (ungedeckt angegriffen oder von billigerer Figur angegriffen)? */
function isHanging(c, s) {
  const p = pieceAt(c, s);
  if (!p || p.type === "k") return false;
  const enemy = p.color === "w" ? "b" : "w";
  const attackers = c.attackers(s, enemy);
  if (!attackers.length) return false;
  const defenders = c.attackers(s, p.color);
  const minAtt = Math.min(...attackers.map((a) => VALUE[pieceAt(c, a).type]));
  return defenders.length === 0 || minAtt < VALUE[p.type];
}

/** Gegnerische Figuren, die die Figur auf s angreift (ohne Turn-Abhängigkeit). */
function attackedTargets(c, from) {
  const p = pieceAt(c, from);
  if (!p) return [];
  const enemy = p.color === "w" ? "b" : "w";
  const res = [];
  for (const row of c.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== enemy) continue;
      if (c.attackers(cell.square, p.color).includes(from)) res.push(cell);
    }
  }
  return res;
}

const DIRS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};
DIRS.q = [...DIRS.b, ...DIRS.r];

/** Fesselungen / Spieße, die eine Langschrittler-Figur auf s ausübt. */
function linePressure(c, s) {
  const p = pieceAt(c, s);
  if (!p || !DIRS[p.type]) return [];
  const out = [];
  const [f0, r0] = fr(s);
  for (const [df, dr] of DIRS[p.type]) {
    let f = f0 + df, r = r0 + dr;
    let first = null;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const cell = pieceAt(c, sq(f, r));
      if (cell) {
        if (!first) {
          if (cell.color === p.color) break;
          first = { ...cell, square: sq(f, r) };
        } else {
          if (cell.color !== p.color && cell.type !== "p") {
            const behind = { ...cell, square: sq(f, r) };
            const worthy = ["k", "q", "r"].includes(behind.type) && (first.type !== "p" || behind.type === "k" || behind.type === "q");
            if (worthy && VALUE[behind.type] > VALUE[first.type] && VALUE[first.type] < VALUE[p.type] + (behind.type === "k" ? 100 : 0)) {
              out.push({ kind: "pin", front: first, behind });
            } else if (VALUE[first.type] > VALUE[behind.type] && first.type !== "p") {
              out.push({ kind: "skewer", front: first, behind });
            }
          }
          break;
        }
      }
      f += df;
      r += dr;
    }
  }
  return out;
}

function isPassed(c, s, color) {
  const [f, r] = fr(s);
  const dir = color === "w" ? 1 : -1;
  for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
    for (let rr = r + dir; rr >= 0 && rr < 8; rr += dir) {
      const cell = pieceAt(c, sq(ff, rr));
      if (cell && cell.type === "p" && cell.color !== color) return false;
    }
  }
  return true;
}

function isOpenFile(c, file) {
  for (let r = 0; r < 8; r++) {
    const cell = pieceAt(c, file + (r + 1));
    if (cell && cell.type === "p") return false;
  }
  return true;
}

function mateThreat(c, color) {
  // Kann color im nächsten Zug mattsetzen, wenn er nochmal am Zug wäre?
  if (c.inCheck()) return null;
  const t = new Chess(c.fen());
  try {
    if (!t.setTurn(color)) return null;
  } catch {
    return null;
  }
  for (const m of t.moves({ verbose: true })) {
    t.move(m);
    const mate = t.isCheckmate();
    t.undo();
    if (mate) return m;
  }
  return null;
}

/**
 * Liefert eine Liste von Begründungen (deutsch) für einen Zug.
 * @param {string} fen Stellung vor dem Zug
 * @param {object} move verbose Move von chess.js
 * @param {object} [prev] vorheriger Zug (für "schlägt zurück")
 */
export function describeMove(fen, move, prev) {
  const before = new Chess(fen);
  const after = new Chess(fen);
  after.move(move);
  const me = move.color;
  const enemy = me === "w" ? "b" : "w";
  const reasons = [];
  const moveNo = before.moveNumber();

  if (after.isCheckmate()) {
    reasons.push("setzt den gegnerischen König matt – die Partie ist entschieden.");
    return reasons;
  }

  if (before.inCheck()) reasons.push("pariert das Schach.");

  if (move.flags.includes("k") || move.flags.includes("q")) {
    reasons.push(
      `rochiert ${move.flags.includes("k") ? "kurz" : "lang"}: der König steht sicherer und der Turm kommt ins Spiel.`
    );
  }

  if (move.promotion) reasons.push(`verwandelt den Bauern in ${pieceAcc(move.promotion)}.`);

  // Schlagen
  if (move.captured) {
    const capVal = VALUE[move.captured];
    const myVal = VALUE[move.piece];
    const wasDefended = before.attackers(move.to, enemy).length > 0;
    if (prev && prev.to === move.to && prev.captured) {
      reasons.push(`schlägt auf ${move.to} zurück und stellt das Materialgleichgewicht wieder her.`);
    } else if (!wasDefended) {
      reasons.push(`schlägt ${pieceAcc(move.captured)} auf ${move.to}, ${move.captured === "q" ? "die" : "der"} ungedeckt war – reiner Materialgewinn.`);
    } else if (capVal > myVal) {
      reasons.push(
        `schlägt ${pieceAcc(move.captured)} mit ${pieceDat(move.piece)} – selbst wenn zurückgeschlagen wird, bleibt ein Materialvorteil.`
      );
    } else if (capVal === myVal) {
      reasons.push(`tauscht ${pieceAcc(move.captured)} auf ${move.to}.`);
    } else {
      reasons.push(`schlägt ${pieceAcc(move.captured)} auf ${move.to}.`);
    }
  }

  if (after.inCheck()) {
    // Abzugsschach?
    const checkers = after.attackers(after.findPiece({ type: "k", color: enemy })[0], me);
    const disc = checkers.filter((s) => s !== move.to);
    if (disc.length && checkers.includes(move.to)) reasons.push("gibt Doppelschach – der König muss ziehen!");
    else if (disc.length) reasons.push(`gibt Abzugsschach (die Figur auf ${disc[0]} gibt Schach).`);
    else reasons.push("gibt Schach und zwingt den Gegner zu reagieren.");
  }

  // Gabel / Angriffe der gezogenen Figur
  const movedType = move.promotion ?? move.piece;
  const targets = attackedTargets(after, move.to).filter((t) => {
    if (t.type === "k") return true;
    const defended = after.attackers(t.square, enemy).length > 0;
    return VALUE[t.type] > VALUE[movedType] || !defended;
  });
  const targetsBefore = new Set(
    before.get(move.from) ? attackedTargets(before, move.from).map((t) => t.square) : []
  );
  const newTargets = targets.filter((t) => !targetsBefore.has(t.square) || t.type === "k");
  const moverSafe = !isHanging(after, move.to);
  if (newTargets.length >= 2) {
    const names = [...newTargets].sort((a, b) => VALUE[b.type] - VALUE[a.type]).map((t) => (t.type === "k" ? "den König" : `${pieceAcc(t.type)} (${t.square})`));
    reasons.push(`Gabel! ${NAME[movedType]} greift gleichzeitig ${names.join(" und ")} an.`);
  } else if (newTargets.length === 1 && newTargets[0].type !== "k") {
    const t = newTargets[0];
    reasons.push(`greift ${pieceAcc(t.type)} auf ${t.square} an.`);
  }

  // Abzugsangriff (andere Figuren, die nun angreifen)
  for (const row of after.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== me || cell.square === move.to || !DIRS[cell.type]) continue;
      const now = attackedTargets(after, cell.square).filter((t) => t.type === "q" || (t.type !== "k" && VALUE[t.type] > VALUE[cell.type]));
      const then = new Set(attackedTargets(before, cell.square).map((t) => t.square));
      const fresh = now.filter((t) => !then.has(t.square));
      if (fresh.length && !after.inCheck()) {
        reasons.push(`öffnet die Linie: ${pieceNom(cell.type)} auf ${cell.square} greift jetzt ${pieceAcc(fresh[0].type)} auf ${fresh[0].square} an (Abzugsangriff).`);
      }
    }
  }

  // Fesselung / Spieß
  for (const lp of linePressure(after, move.to)) {
    if (lp.kind === "pin") {
      const absolute = lp.behind.type === "k";
      reasons.push(
        `fesselt ${pieceAcc(lp.front.type)} auf ${lp.front.square} an ${pieceAcc(lp.behind.type)}${absolute ? " – er darf nicht ziehen" : ""}.`
      );
    } else {
      reasons.push(
        `Spieß: ${pieceNom(lp.front.type)} auf ${lp.front.square} muss weichen, dahinter steht ${pieceNom(lp.behind.type)} auf ${lp.behind.square}.`
      );
    }
  }

  // Bedrohte Figur gerettet?
  if (!move.captured) {
    const hungBefore = [];
    for (const row of before.board())
      for (const cell of row) if (cell && cell.color === me && isHanging(before, cell.square)) hungBefore.push(cell);
    const saved = hungBefore.filter((h) => {
      const sqNow = h.square === move.from ? move.to : h.square;
      return !isHanging(after, sqNow);
    });
    const best = saved.sort((a, b) => VALUE[b.type] - VALUE[a.type])[0];
    if (best && VALUE[best.type] >= 3) {
      if (best.square === move.from) reasons.push(`bringt ${pieceAcc(best.type)} in Sicherheit – ${best.type === "q" ? "sie" : "er"} war angegriffen.`);
      else reasons.push(`deckt ${pieceAcc(best.type)} auf ${best.square}, ${best.type === "q" ? "die" : "der"} bedroht war.`);
    }
  }

  // Mattdrohung
  const mt = mateThreat(after, me);
  if (mt) reasons.push(`droht Matt mit ${deSan(mt.san)}.`);

  // Positionelle Motive
  if (moveNo <= 12 && (move.piece === "n" || move.piece === "b") && (move.from[1] === "1" || move.from[1] === "8")) {
    reasons.push("entwickelt eine Leichtfigur – in der Eröffnung zählt jedes Tempo.");
  }
  if (move.piece === "p" && ["d4", "e4", "d5", "e5", "c4", "c5"].includes(move.to) && moveNo <= 15 && !move.captured) {
    reasons.push("kämpft um das Zentrum und schafft Raum für die Figuren.");
  }
  if (move.piece === "n" && ["d4", "e4", "d5", "e5", "c5", "f5", "c4", "f4"].includes(move.to) && !move.captured) {
    reasons.push("platziert den Springer auf einem starken, zentralen Feld.");
  }
  if (move.piece === "p" && !move.promotion && isPassed(after, move.to, me)) {
    const rank = +move.to[1];
    if ((me === "w" && rank >= 5) || (me === "b" && rank <= 4)) reasons.push("schiebt einen Freibauern Richtung Umwandlung.");
  }
  if (move.piece === "r" && !move.captured && isOpenFile(after, move.to[0]) && move.from[0] !== move.to[0]) {
    reasons.push(`besetzt die offene ${move.to[0]}-Linie mit dem Turm.`);
  }
  if (move.piece === "k" && !move.flags.includes("k") && !move.flags.includes("q") && after.board().flat().filter(Boolean).length <= 12) {
    reasons.push("aktiviert den König – im Endspiel ist er eine starke Figur.");
  }

  // Warnung: gezogene Figur hängt
  if (!moverSafe && move.piece !== "k" && !after.inCheck() && !(move.captured && VALUE[move.captured] >= VALUE[move.piece])) {
    const attackers = after.attackers(move.to, enemy).map((s) => after.get(s).type);
    const cheapest = attackers.sort((a, b) => VALUE[a] - VALUE[b])[0];
    reasons.push(
      `Achtung: ${pieceNom(movedType)} auf ${move.to} kann ${vonPiece(cheapest)} geschlagen werden.`
    );
  }

  if (!reasons.length) reasons.push("ist ein ruhiger, verbessernder Zug ohne unmittelbare Drohung.");
  // Wichtigste taktische Motive zuerst
  const prio = (r) =>
    /^(Gabel|Spieß|droht Matt|gibt Doppelschach|fesselt|gibt Abzugsschach|öffnet die Linie)/.test(r) ? 0
      : /^(schlägt|verwandelt|tauscht)/.test(r) ? 1
        : /^Achtung/.test(r) ? 3
          : 2;
  return reasons.map((r, i) => [r, i]).sort((a, b) => prio(a[0]) - prio(b[0]) || a[1] - b[1]).map(([r]) => r);
}

/** Begründungen als lesbare Sätze: "Sc7+ gibt Schach …" bzw. eigenständige Sätze ("Gabel! …"). */
export function reasonSentences(san, reasons) {
  return reasons.map((r) => (/^[A-ZÄÖÜ]/.test(r) ? r : `${san} ${r}`));
}

// ---------- Bewertung & Klassifizierung ----------

export function describeEval(scoreWhite) {
  if (!scoreWhite) return "";
  if (scoreWhite.mate !== undefined) {
    const side = scoreWhite.mate > 0 ? "Weiß" : "Schwarz";
    return `${side} setzt in ${Math.abs(scoreWhite.mate)} Zügen matt`;
  }
  const cp = scoreWhite.cp ?? 0;
  const a = Math.abs(cp);
  const side = cp > 0 ? "Weiß" : "Schwarz";
  if (a < 40) return "die Stellung ist ausgeglichen";
  if (a < 120) return `${side} steht etwas besser`;
  if (a < 300) return `${side} hat einen klaren Vorteil`;
  return `${side} steht auf Gewinn`;
}

// Abstufungen ähnlich wie bei chess.com (Reihenfolge = Anzeige-Reihenfolge)
export const CLASSES = {
  brilliant: { label: "Brillant", icon: "!!", color: "#1baca6", info: "Ein starkes Figurenopfer, das die Engine als besten Zug sieht." },
  great: { label: "Großartig", icon: "!", color: "#5c8bb0", info: "Der einzige gute Zug in einer kritischen Stellung." },
  best: { label: "Bester Zug", icon: "★", color: "#81b64c", info: "Der Zug, den die Engine bevorzugt." },
  excellent: { label: "Ausgezeichnet", icon: "👍", color: "#96bc4b", info: "Fast so stark wie der beste Zug." },
  good: { label: "Guter Zug", icon: "✓", color: "#95af8a", info: "Ein solider Zug mit kleinem Wertverlust." },
  book: { label: "Buchzug", icon: "📖", color: "#a88865", info: "Ein bekannter Eröffnungszug." },
  inaccuracy: { label: "Ungenauigkeit", icon: "?!", color: "#f7c045", info: "Es gab einen spürbar besseren Zug." },
  mistake: { label: "Fehler", icon: "?", color: "#ffa459", info: "Ein deutlicher Wertverlust." },
  miss: { label: "Verpasst", icon: "✗", color: "#ff7769", info: "Eine Gewinnchance (Material oder Matt) wurde nicht genutzt." },
  blunder: { label: "Patzer", icon: "??", color: "#fa412d", info: "Ein schwerer Fehler, der die Partie kippen kann." },
};

/** Grundstufe aus dem Verlust an Gewinnchance (in Prozentpunkten), wie bei chess.com. */
/**
 * Grundstufe: "Bester Zug" nur für den Zug der Engine. Sonst zählt der Verlust an
 * Gewinnchance (Prozentpunkte) und – damit entschiedene Stellungen nicht alles schönrechnen –
 * zusätzlich der Verlust in Centipawns.
 */
export function classify(loss, isBest, cpLoss = 0) {
  if (isBest) return "best";
  if (loss < 2.5 && cpLoss <= 30) return "excellent";
  if (loss < 2.5) return "good";
  if (loss < 5) return "good";
  if (loss < 10) return "inaccuracy";
  if (loss < 20) return "mistake";
  return "blunder";
}

/** Materialbilanz (ohne König) aus Sicht von color. */
function materialBalance(fen, color) {
  let s = 0;
  for (const ch of fen.split(" ")[0]) {
    const t = ch.toLowerCase();
    if (!"pnbrq".includes(t)) continue;
    s += (ch === t ? "b" : "w") === color ? VALUE[t] : -VALUE[t];
  }
  return s;
}

/**
 * Opfert der Zug Material? Ja, wenn
 *  - der Gegner nach der besten Fortsetzung mindestens 2 Punkte vorne liegt und man es nicht sofort zurückholt, oder
 *  - die gezogene Figur (mind. Leichtfigur) ungeschützt bzw. von einer billigeren Figur angegriffen stehen bleibt.
 */
function isSacrifice(fenBefore, move, after) {
  const me = move.color;
  const base = materialBalance(fenBefore, me);
  const c = new Chess(fenBefore);
  c.move(move);
  const movedType = move.promotion ?? move.piece;
  if (VALUE[movedType] >= 3 && movedType !== "k" && isHanging(c, move.to) && !c.inCheck()) return true;
  const pv = after?.lines?.[0]?.pv ?? [];
  const bal = [];
  for (const u of pv.slice(0, 3)) {
    try {
      c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch {
      break;
    }
    bal.push(materialBalance(c.fen(), me));
  }
  if (!bal.length) return false;
  const afterReply = bal[0];
  const afterRecapture = bal[1] ?? afterReply;
  return afterReply <= base - 2 && afterRecapture <= base - 2;
}

/**
 * Klassifiziert einen Zug mit chess.com-ähnlichen Kriterien.
 * before/after: Analysen (Sicht Seite am Zug); before.lines[1] = zweitbeste Variante (optional).
 * prev: vorheriger Zug, prevCls: dessen Klassifizierung (für "Verpasst").
 */
/** Bewertung in Centipawns (Matt = ±2000) für den Vergleich in Bauerneinheiten. */
const cpOf = (s) => (!s ? 0 : s.mate !== undefined ? (s.mate > 0 ? 2000 : -2000) : s.cp ?? 0);

export function classifyMove({ fenBefore, move, before, after, prev, prevCls, book = false }) {
  const turn = move.color;
  const opp = turn === "w" ? "b" : "w";
  const sign = turn === "w" ? 1 : -1;
  const bestLine = before?.lines?.[0];
  const c = new Chess(fenBefore);
  const legalCount = c.moves().length;
  c.move(move);
  let afterW;
  if (c.isCheckmate()) afterW = { mate: sign };
  else if (c.isGameOver()) afterW = { cp: 0 };
  else afterW = toWhitePov(after?.lines?.[0], opp);
  const wcMover = (sW) => (sW ? winChance(flip(sW, sign)) : 50);
  if (!bestLine) return { cls: "good", loss: 0, wcBefore: 50, wcAfter: wcMover(afterW) };

  const bestW = toWhitePov(bestLine, turn);
  const wcBefore = wcMover(bestW);
  const wcAfter = wcMover(afterW);
  const loss = Math.max(0, wcBefore - wcAfter);
  const uci = move.from + move.to + (move.promotion ?? "");
  const isBest = bestLine.pv?.[0] === uci;
  const recapture = !!(prev && move.captured && prev.captured && prev.to === move.to);
  if (book) return { cls: "book", loss, wcBefore, wcAfter };
  const cpLoss = Math.max(0, cpOf(flip(bestW, sign)) - cpOf(afterW && flip(afterW, sign)));
  let cls = classify(loss, isBest, cpLoss);

  // Verpasst: Matt ausgelassen oder gegnerischen Fehler nicht bestraft
  const hadMate = bestLine.mate !== undefined && bestLine.mate > 0;
  const keepsMate = afterW?.mate !== undefined && afterW.mate * sign > 0;
  if (!isBest && hadMate && !keepsMate && loss >= 5) {
    cls = wcAfter < 40 ? "blunder" : "miss";
  } else if (["mistake", "blunder", "miss"].includes(prevCls) && loss >= 10 && wcBefore >= 60) {
    cls = wcAfter < 40 ? "blunder" : "miss";
  }

  // Brillant: (fast) bester Zug, der Material opfert, ohne danach schlechter zu stehen
  if ((cls === "best" || cls === "excellent") && legalCount > 1 && !recapture && wcAfter >= 50 && (wcBefore <= 97 || keepsMate) && !c.isCheckmate()) {
    if (isSacrifice(fenBefore, move, after)) return { cls: "brilliant", loss, wcBefore, wcAfter };
  }

  // Großartig: einziger guter Zug – die zweitbeste Variante wäre deutlich schlechter
  const second = before.lines[1];
  if (cls === "best" && second && legalCount > 2 && !recapture && wcBefore >= 3 && wcBefore <= 97) {
    const wcSecond = wcMover(toWhitePov(second, turn));
    if (wcBefore - wcSecond >= 12) cls = "great";
  }
  return { cls, loss, wcBefore, wcAfter };
}

/**
 * Vollständige Coach-Erklärung eines gespielten Zuges.
 * @param {object} p
 * @param {string} p.fenBefore
 * @param {object} p.move  verbose move
 * @param {object} p.before Analyse (MultiPV) der Stellung vor dem Zug
 * @param {object} p.after  Analyse der Stellung nach dem Zug
 * @param {object} [p.prev] vorheriger Zug
 * @param {string} [p.who] "Du" | "Die Engine" | ...
 */
export function explainMove({ fenBefore, move, before, after, prev, prevCls, book = false, who = "Du" }) {
  const turn = move.color;
  const bestLine = before?.lines?.[0];
  const bestScoreW = toWhitePov(bestLine, turn);
  const afterLine = after?.lines?.[0];
  const opp = turn === "w" ? "b" : "w";
  let afterScoreW = toWhitePov(afterLine, opp);
  const fenAfter = new Chess(fenBefore);
  fenAfter.move(move);
  if (fenAfter.isCheckmate()) afterScoreW = { mate: turn === "w" ? 1 : -1 };

  const sign = turn === "w" ? 1 : -1;
  const uci = move.from + move.to + (move.promotion ?? "");
  const isBest = bestLine?.pv?.[0] === uci;
  const cls = before ? classifyMove({ fenBefore, move, before, after, prev, prevCls, book }).cls : "good";

  const reasons = describeMove(fenBefore, move, prev);
  const res = {
    san: deSan(move.san),
    cls,
    reasons,
    evalText: afterScoreW ? `${describeEval(afterScoreW)} (${formatScore(afterScoreW)}).` : "",
    scoreWhite: afterScoreW,
    better: null,
    threat: null,
    plan: null,
  };

  // Besserer Zug
  if (bestLine && !isBest && ["inaccuracy", "mistake", "blunder", "miss"].includes(cls)) {
    const pv = pvToSan(fenBefore, bestLine.pv, 6);
    if (pv.length) {
      res.better = {
        san: deSan(pv[0].san),
        uci: bestLine.pv[0],
        reasons: describeMove(fenBefore, pv[0], prev),
        line: formatLine(fenBefore, pv),
        evalText: `${describeEval(bestScoreW)} (${formatScore(bestScoreW)})`,
      };
    }
  }

  // Was droht / plant der Gegner nach dem Zug?
  if (afterLine?.pv?.length && !fenAfter.isGameOver()) {
    const pv = pvToSan(fenAfter.fen(), afterLine.pv, 6);
    if (pv.length) {
      const r = describeMove(fenAfter.fen(), pv[0], move);
      res.threat = {
        san: deSan(pv[0].san),
        uci: afterLine.pv[0],
        reasons: r,
        line: formatLine(fenAfter.fen(), pv),
      };
    }
  }

  // Eigener Plan (Fortsetzung der Hauptvariante nach dem Zug)
  if (isBest && bestLine.pv.length > 2) {
    const pv = pvToSan(fenBefore, bestLine.pv, 7);
    res.plan = formatLine(fenBefore, pv);
  }
  res.who = who;
  return res;
}

function flip(score, sign) {
  return { cp: score.cp !== undefined ? score.cp * sign : undefined, mate: score.mate !== undefined ? score.mate * sign : undefined };
}

/** Kurze Zusammenfassung des besten Zuges einer Stellung (für Hinweise). */
export function explainBest(fen, analysis) {
  const line = analysis?.lines?.[0];
  if (!line?.pv?.length) return null;
  const pv = pvToSan(fen, line.pv, 8);
  if (!pv.length) return null;
  const turn = new Chess(fen).turn();
  const score = toWhitePov(line, turn);
  return {
    san: deSan(pv[0].san),
    uci: line.pv[0],
    reasons: describeMove(fen, pv[0]),
    line: formatLine(fen, pv),
    evalText: `${describeEval(score)} (${formatScore(score)})`,
    scoreWhite: score,
  };
}

// ---------- Lichess-Themen ----------

export const THEMES = {
  mate: ["Matt", "Die Aufgabe endet mit Schachmatt."],
  mateIn1: ["Matt in 1", "Finde den einen Zug, der sofort mattsetzt."],
  mateIn2: ["Matt in 2", "Ein erzwungenes Matt in zwei Zügen."],
  mateIn3: ["Matt in 3", "Ein erzwungenes Matt in drei Zügen."],
  mateIn4: ["Matt in 4", "Ein erzwungenes Matt in vier Zügen."],
  mateIn5: ["Matt in 5+", "Eine lange, erzwungene Mattfolge."],
  fork: ["Gabel", "Eine Figur greift zwei oder mehr gegnerische Figuren gleichzeitig an."],
  pin: ["Fesselung", "Eine Figur kann nicht ziehen, ohne eine wertvollere dahinter preiszugeben."],
  skewer: ["Spieß", "Eine wertvolle Figur wird angegriffen und muss weichen – dahinter fällt eine andere."],
  discoveredAttack: ["Abzugsangriff", "Eine Figur zieht weg und gibt die Linie einer anderen Figur frei."],
  doubleCheck: ["Doppelschach", "Zwei Figuren geben gleichzeitig Schach – nur ein Königszug hilft."],
  hangingPiece: ["Hängende Figur", "Eine ungedeckte oder unzureichend gedeckte Figur kann geschlagen werden."],
  trappedPiece: ["Gefangene Figur", "Eine Figur hat keine sicheren Felder mehr."],
  sacrifice: ["Opfer", "Material wird gegeben, um einen größeren Vorteil zu erzielen."],
  deflection: ["Ablenkung", "Eine verteidigende Figur wird von ihrer Aufgabe weggelockt."],
  attraction: ["Hinlenkung", "Eine gegnerische Figur wird auf ein ungünstiges Feld gezwungen."],
  clearance: ["Räumung", "Ein Feld oder eine Linie wird für eine andere Figur frei gemacht."],
  interference: ["Verstellung", "Eine Figur wird zwischen zwei gegnerische Figuren gestellt und unterbricht ihre Verbindung."],
  intermezzo: ["Zwischenzug", "Statt der erwarteten Antwort kommt zuerst ein noch stärkerer Zug."],
  xRayAttack: ["Röntgenangriff", "Eine Figur wirkt durch eine andere hindurch."],
  backRankMate: ["Grundreihenmatt", "Der König wird auf der Grundreihe von den eigenen Bauern eingesperrt."],
  smotheredMate: ["Ersticktes Matt", "Ein Springer setzt einen König matt, der von eigenen Figuren umzingelt ist."],
  anastasiaMate: ["Anastasias Matt", "Springer und Turm/Dame setzen am Rand matt."],
  arabianMate: ["Arabisches Matt", "Springer und Turm setzen in der Ecke matt."],
  hookMate: ["Hakenmatt", "Turm, Springer und Bauer arbeiten zusammen."],
  bodenMate: ["Bodens Matt", "Zwei Läufer auf sich kreuzenden Diagonalen setzen matt."],
  doubleBishopMate: ["Läuferpaar-Matt", "Zwei Läufer setzen auf benachbarten Diagonalen matt."],
  dovetailMate: ["Schwalbenschwanzmatt", "Die Dame setzt den König matt, eigene Figuren blockieren die Flucht."],
  promotion: ["Umwandlung", "Ein Bauer wird zu einer stärkeren Figur."],
  underPromotion: ["Unterverwandlung", "Ein Bauer wird nicht zur Dame, sondern zu einer anderen Figur."],
  advancedPawn: ["Weit vorgerückter Bauer", "Ein Bauer kurz vor der Umwandlung spielt die Hauptrolle."],
  enPassant: ["En passant", "Der besondere Bauernschlag im Vorbeigehen."],
  castling: ["Rochade", "Die Lösung enthält eine Rochade."],
  kingsideAttack: ["Königsflügelangriff", "Angriff auf den kurz rochierten König."],
  queensideAttack: ["Damenflügelangriff", "Angriff auf den lang rochierten König."],
  exposedKing: ["Ungeschützter König", "Ein König ohne Bauernschutz wird angegriffen."],
  defensiveMove: ["Verteidigungszug", "Ein präziser Zug, der Materialverlust oder Matt verhindert."],
  quietMove: ["Stiller Zug", "Ein Zug ohne Schach oder Schlagen, der dennoch eine unparierbare Drohung aufstellt."],
  zugzwang: ["Zugzwang", "Der Gegner muss ziehen und verschlechtert dadurch seine Stellung."],
  capturingDefender: ["Verteidiger beseitigen", "Die Figur, die etwas Wichtiges deckt, wird geschlagen."],
  equality: ["Ausgleich", "Aus einer schlechteren Stellung rettest du dich ins Gleichgewicht."],
  advantage: ["Vorteil", "Die Lösung bringt einen klaren Vorteil."],
  crushing: ["Vernichtend", "Die Lösung bringt einen entscheidenden Vorteil."],
  opening: ["Eröffnung", "Eine Taktik aus der Eröffnungsphase."],
  middlegame: ["Mittelspiel", "Eine Taktik aus dem Mittelspiel."],
  endgame: ["Endspiel", "Eine Aufgabe aus dem Endspiel."],
  rookEndgame: ["Turmendspiel", ""],
  bishopEndgame: ["Läuferendspiel", ""],
  pawnEndgame: ["Bauernendspiel", ""],
  knightEndgame: ["Springerendspiel", ""],
  queenEndgame: ["Damenendspiel", ""],
  queenRookEndgame: ["Dame-Turm-Endspiel", ""],
  oneMove: ["Ein Zug", "Die Lösung besteht aus einem einzigen Zug."],
  short: ["Kurz", "Zwei Züge bis zur Lösung."],
  long: ["Lang", "Drei Züge bis zur Lösung."],
  veryLong: ["Sehr lang", "Vier oder mehr Züge bis zur Lösung."],
  master: ["Meisterpartie", "Aus einer Partie von Titelträgern."],
  masterVsMaster: ["Meister gegen Meister", ""],
  superGM: ["Super-GM", "Aus einer Partie der Weltspitze."],
};

export const themeLabel = (t) => THEMES[t]?.[0] ?? t;
export const themeInfo = (t) => THEMES[t]?.[1] ?? "";
