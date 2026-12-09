// Zugwahl der Engine abhängig von der eingestellten Elo.
// Ab 1320 Elo nutzt Stockfish seine eingebaute Spielstärkebegrenzung (UCI_Elo).
// Darunter simulieren wir schwächeres Spiel: geringe Tiefe, MultiPV und gelegentliche Fehler.
import { Chess } from "chess.js";
import { getOpponentEngine } from "./engine.js";

export const ELO_MIN = 400;
export const ELO_MAX = 3000;
const SF_MIN_ELO = 1320;

let configuredElo = null;

async function configure(engine, elo) {
  if (configuredElo === elo) return;
  if (elo >= SF_MIN_ELO) {
    await engine.setOptions({ "UCI_LimitStrength": "true", "UCI_Elo": Math.min(elo, 3190), "Skill Level": 20 });
  } else {
    await engine.setOptions({ "UCI_LimitStrength": "false", "Skill Level": 0 });
  }
  configuredElo = elo;
}

function scoreCp(line) {
  if (line.mate !== undefined) return line.mate > 0 ? 10000 - line.mate : -10000 - line.mate;
  return line.cp ?? 0;
}

/** Liefert den Engine-Zug (UCI) für die Stellung. */
export async function pickEngineMove(fen, elo) {
  const engine = getOpponentEngine();
  await configure(engine, elo);

  if (elo >= SF_MIN_ELO) {
    // Mehr Bedenkzeit für stärkere Stufen, damit sich die Stärke auch zeigt.
    const movetime = Math.round(250 + ((elo - SF_MIN_ELO) / (ELO_MAX - SF_MIN_ELO)) * 1250);
    const res = await engine.analyse(fen, { movetime, multipv: 1 });
    return res.bestmove;
  }

  // Unter 1320: eigene Schwächung
  const t = (elo - ELO_MIN) / (SF_MIN_ELO - ELO_MIN); // 0..1
  const depth = 1 + Math.round(t * 5); // 1..6
  const res = await engine.analyse(fen, { depth, multipv: 5, skill: 0 });
  const legal = new Chess(fen).moves({ verbose: true });

  // Gelegentlicher "Patzer": völlig zufälliger legaler Zug
  const blunderChance = 0.22 - t * 0.19; // 22% bei 400, 3% bei 1300
  if (Math.random() < blunderChance && legal.length > 1) {
    const m = legal[Math.floor(Math.random() * legal.length)];
    return m.from + m.to + (m.promotion ?? "");
  }

  const lines = res.lines.filter((l) => l.pv?.length);
  if (!lines.length) return res.bestmove;
  const best = scoreCp(lines[0]);
  const tolerance = 350 - t * 230; // erlaubter Verlust in Centipawns
  const ok = lines.filter((l) => best - scoreCp(l) <= tolerance);
  // Gewichtet: bessere Züge wahrscheinlicher
  const weights = ok.map((_, i) => 1 / (i + 1));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ok.length; i++) {
    r -= weights[i];
    if (r <= 0) return ok[i].pv[0];
  }
  return ok[0].pv[0];
}

export function eloLabel(elo) {
  if (elo < 800) return "Anfänger";
  if (elo < 1200) return "Gelegenheitsspieler";
  if (elo < 1600) return "Vereinsspieler";
  if (elo < 2000) return "Starker Vereinsspieler";
  if (elo < 2300) return "Experte / Meisteranwärter";
  if (elo < 2600) return "Internationaler Meister";
  return "Großmeister";
}
