import { Chess } from "chess.js";
import { BOOK_LINES_FOR_TEST, isBookLine } from "../src/lib/book.js";
let ok = true;
for (const l of BOOK_LINES_FOR_TEST) {
  const c = new Chess();
  const sans = l.split(" ");
  for (const [i, s] of sans.entries()) {
    try { const m = c.move(s); if (m.san !== s) { console.log("SAN-Abweichung", l, s, "->", m.san); ok = false; } }
    catch { console.log("UNGÜLTIG:", l, "bei Halbzug", i + 1, s); ok = false; break; }
  }
}
console.log("Test isBookLine:", isBookLine(["e4","e5","Nf3"]), isBookLine(["e4","e5","Qh5"]));
console.log(ok ? "Alle Buchlinien gültig" : "Fehler gefunden");
process.exit(ok ? 0 : 1);
