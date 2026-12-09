import { Chess } from "chess.js";
import { OPENINGS } from "../src/data/openings.js";
let ok = true;
for (const o of OPENINGS) {
  const c = new Chess();
  for (const [i, [san]] of o.line.entries()) {
    try { c.move(san); } catch { console.log(`FEHLER ${o.id} Halbzug ${i + 1}: ${san}`); ok = false; break; }
  }
}
console.log(ok ? "Alle Eröffnungen gültig" : "Fehler gefunden");
process.exit(ok ? 0 : 1);
