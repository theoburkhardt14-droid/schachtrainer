// Kleines Eröffnungsbuch: Ein Zug gilt als "Buchzug", wenn die Partie bis dahin
// genau einer bekannten Theorievariante folgt (Repertoire des Trainingscenters + gängige Hauptlinien).
import { OPENINGS } from "../data/openings.js";

const EXTRA_LINES = [
  // 1.e4 e5
  "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5", // Spanisch, Berliner
  "e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6", // Spanisch, Abtausch
  "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6", // Zweispringerspiel
  "e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O",
  "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4", // Evans-Gambit
  "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7", // Schottisch, Lc5
  "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6", // Vierspringer
  "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3", // Russisch (Petrow)
  "e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7", // Philidor
  "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3", // Wiener Partie
  "e4 e5 Nc3 Nc6 Bc4 Nf6 d3 Bc5",
  "e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5", // Königsgambit
  "e4 e5 f4 Bc5 Nf3 d6 c3",
  "e4 e5 Bc4 Nf6 d3 c6 Nf3 d5", // Läuferspiel
  // Sizilianisch
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6", // Drachen
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7", // Najdorf, Lg5
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7",
  "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5", // Sweschnikow
  "e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be2 a6", // Taimanow
  "e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O", // Kan
  "e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nc6", // Moskauer
  "e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6", // Alapin
  "e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3",
  "e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6", // Geschlossen
  "e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6", // Smith-Morra
  // Französisch / Caro-Kann / andere
  "e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7", // Winawer
  "e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7", // Klassisch
  "e4 e6 d4 d5 Nd2 c5 exd5 exd5 Ngf3 Nc6", // Tarrasch
  "e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3", // Abtausch
  "e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5", // Caro-Kann, Vorstoß
  "e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6", // Caro-Kann, Abtausch
  "e4 c6 Nc3 d5 Nf3 Bg4 h3 Bxf3 Qxf3",
  "e4 d5 exd5 Nf6 d4 Nxd5 Nf3 Bg4", // Skandinavisch mit ...Sf6
  "e4 d5 exd5 Qxd5 Nc3 Qd6 d4 Nf6 Nf3 a6",
  "e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O", // Pirc
  "e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6",
  "e4 g6 d4 Bg7 Nc3 d6 Be3 a6", // Modern
  "e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6", // Aljechin
  "e4 Nc6 d4 d5 Nc3 dxe4 d5 Ne5", // Nimzowitsch
  // 1.d4
  "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6", // Damengambit angenommen
  "d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3 Nbd7", // Abtauschvariante
  "d4 d5 c4 c6 Nc3 Nf6 e3 e6 Nf3 Nbd7 Bd3 dxc4 Bxc4 b5", // Semi-Slawisch, Meraner
  "d4 d5 c4 c6 Nf3 Nf6 e3 Bf5 Nc3 e6 Nh4",
  "d4 d5 c4 Nc6 Nc3 dxc4 Nf3 Nf6", // Tschigorin
  "d4 d5 Nf3 Nf6 c4 e6 g3 Be7 Bg2 O-O O-O dxc4", // Katalanisch
  "d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4",
  "d4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7", // Damenindisch
  "d4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7 g3 Nc6", // Bogo-Indisch
  "d4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6", // Nimzo, Dc2
  "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5", // Grünfeld
  "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5", // Königsindisch, Sämisch
  "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7",
  "d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7", // Moderne Benoni
  "d4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6", // Wolga-Gambit
  "d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6", // Holländisch, Leningrader
  "d4 f5 c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O d5",
  "d4 Nf6 Bg5 e6 e4 h6 Bxf6 Qxf6", // Trompowsky
  "d4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O h3 d6",
  "d4 d5 Bf4 c5 e3 Nc6 c3 Nf6 Nd2", // London
  "d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O", // Colle
  "d4 d5 Nc3 Nf6 Bg5 Nbd7 f3", // Veresov / Jobava
  // Flügeleröffnungen
  "c4 e5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6", // Englisch, geschlossen
  "c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6", // Englisch, symmetrisch
  "c4 Nf6 Nc3 e6 e4 d5 e5 d4",
  "c4 e6 Nc3 d5 d4 Nf6 Nf3 Be7",
  "Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4", // Réti / KIA
  "Nf3 Nf6 c4 g6 Nc3 Bg7 e4 d6 d4 O-O",
  "Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O",
  "g3 d5 Bg2 Nf6 Nf3 c6 O-O Bg4",
  "f4 d5 Nf3 Nf6 e3 g6 Be2 Bg7 O-O O-O", // Bird
  "b3 e5 Bb2 Nc6 e3 d5 Bb5 Bd6", // Larsen
];

const BOOK = new Set();
function addLine(sans) {
  for (let i = 1; i <= sans.length; i++) BOOK.add(sans.slice(0, i).join(" "));
}
for (const o of OPENINGS) addLine(o.line.map(([san]) => san));
for (const l of EXTRA_LINES) addLine(l.split(" "));

/** Folgt die Partie (SAN-Liste, englische Notation) bis zum letzten Zug einer Theorievariante? */
export function isBookLine(sans) {
  return sans.length > 0 && BOOK.has(sans.join(" "));
}

export const BOOK_LINES_FOR_TEST = EXTRA_LINES;
