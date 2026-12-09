// Lädt einen Ausschnitt der Lichess-Puzzle-Datenbank (CC0) per Streaming,
// dekomprimiert ihn on-the-fly und speichert eine nach Rating ausgewogene Auswahl.
import { Decompress } from "fzstd";
import { writeFileSync, mkdirSync } from "node:fs";

const URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst";
const PER_BUCKET = Number(process.env.PER_BUCKET ?? 120); // Aufgaben pro 100er-Ratingstufe
const MIN = 400, MAX = 3000, MAX_LINES = Number(process.env.MAX_LINES ?? 6_000_000);

const buckets = new Map();
let header = null, rest = "", lines = 0, done = false;
const dec = new TextDecoder();

function full() {
  for (let r = MIN; r < MAX; r += 100) if ((buckets.get(r)?.length ?? 0) < PER_BUCKET) return false;
  return true;
}

function handleLine(line) {
  if (!line) return;
  if (!header) { header = line.split(","); return; }
  lines++;
  const c = line.split(",");
  // PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
  const rating = +c[3], rd = +c[4], pop = +c[5], plays = +c[6];
  if (rd > 90 || pop < 80 || plays < 200) return;
  const b = Math.floor(rating / 100) * 100;
  if (b < MIN || b >= MAX) return;
  const arr = buckets.get(b) ?? [];
  if (arr.length >= PER_BUCKET) return;
  arr.push({ id: c[0], fen: c[1], moves: c[2], rating, themes: c[7], url: c[8] });
  buckets.set(b, arr);
}

const d = new Decompress((chunk) => {
  if (done) return;
  rest += dec.decode(chunk, { stream: true });
  const parts = rest.split("\n");
  rest = parts.pop();
  for (const l of parts) handleLine(l.trim());
  if (full() || lines >= MAX_LINES) done = true;
});

const ctrl = new AbortController();
const res = await fetch(URL, { signal: ctrl.signal });
if (!res.ok) throw new Error("HTTP " + res.status);
let bytes = 0;
try {
  for await (const chunk of res.body) {
    bytes += chunk.length;
    d.push(chunk);
    if (done) { ctrl.abort(); break; }
    if (bytes % (5 << 20) < chunk.length) process.stdout.write(`\r${(bytes / 1e6).toFixed(0)} MB geladen, ${lines} Zeilen gelesen`);
  }
} catch (e) { if (e.name !== "AbortError") throw e; }

const all = [...buckets.values()].flat().sort((a, b) => a.rating - b.rating);
mkdirSync("public", { recursive: true });
writeFileSync("public/puzzles.json", JSON.stringify(all));
console.log(`\n${all.length} Aufgaben gespeichert (${(bytes / 1e6).toFixed(0)} MB geladen).`);
for (const [b, a] of [...buckets].sort((x, y) => x[0] - y[0])) process.stdout.write(`${b}:${a.length} `);
console.log();
