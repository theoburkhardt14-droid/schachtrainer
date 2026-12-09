// Dünne Hülle um Stockfish 19 (lite, single-threaded) im Web Worker.
// Alle Anfragen laufen nacheinander über eine Warteschlange.

const ENGINE_URL = "engine/stockfish-19-lite-single.js"; // relativ, damit es auch gehostet funktioniert

export class Engine {
  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      for (const l of [...this.listeners]) l(line);
    };
    this.ready = this.#cmdUntil("uci", (l) => l === "uciok").then(() => this.#isReady());
  }

  #send(cmd) {
    this.worker.postMessage(cmd);
  }

  #cmdUntil(cmd, done, onLine) {
    return new Promise((resolve) => {
      const fn = (line) => {
        onLine?.(line);
        if (done(line)) {
          this.listeners.delete(fn);
          resolve(line);
        }
      };
      this.listeners.add(fn);
      this.#send(cmd);
    });
  }

  #isReady() {
    return this.#cmdUntil("isready", (l) => l === "readyok");
  }

  #enqueue(job) {
    const p = this.queue.then(() => this.ready).then(job);
    this.queue = p.catch(() => {});
    return p;
  }

  setOptions(opts) {
    return this.#enqueue(async () => {
      for (const [k, v] of Object.entries(opts)) this.#send(`setoption name ${k} value ${v}`);
      await this.#isReady();
    });
  }

  newGame() {
    return this.#enqueue(async () => {
      this.#send("ucinewgame");
      await this.#isReady();
    });
  }

  /**
   * Analysiert eine Stellung.
   * @returns {Promise<{bestmove: string, lines: {multipv:number, depth:number, cp?:number, mate?:number, pv:string[]}[]}>}
   * Bewertungen sind aus Sicht der Seite am Zug.
   */
  analyse(fen, { depth, movetime, multipv = 1, skill } = {}) {
    return this.#enqueue(async () => {
      this.#send(`setoption name MultiPV value ${multipv}`);
      if (skill !== undefined) this.#send(`setoption name Skill Level value ${skill}`);
      this.#send(`position fen ${fen}`);
      await this.#isReady();
      const lines = new Map();
      const go = depth ? `go depth ${depth}` : `go movetime ${movetime ?? 800}`;
      const last = await this.#cmdUntil(
        go,
        (l) => l.startsWith("bestmove"),
        (l) => {
          if (!l.startsWith("info") || !l.includes(" pv ")) return;
          const m = l.match(/ multipv (\d+)/);
          const idx = m ? +m[1] : 1;
          const d = +(l.match(/ depth (\d+)/)?.[1] ?? 0);
          const cp = l.match(/ score cp (-?\d+)/);
          const mate = l.match(/ score mate (-?\d+)/);
          if (l.includes("upperbound") || l.includes("lowerbound")) return;
          lines.set(idx, {
            multipv: idx,
            depth: d,
            cp: cp ? +cp[1] : undefined,
            mate: mate ? +mate[1] : undefined,
            pv: l.split(" pv ")[1].trim().split(/\s+/),
          });
        }
      );
      const bestmove = last.split(/\s+/)[1];
      return { bestmove, lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv) };
    });
  }

  stop() {
    this.#send("stop");
  }

  terminate() {
    this.worker.terminate();
  }
}

// Gemeinsame Instanzen: eine für den Gegner, eine für den Coach.
let opponent, coach;
export const getOpponentEngine = () => (opponent ??= new Engine());
export const getCoachEngine = () => (coach ??= new Engine());

/** Wandelt eine Engine-Bewertung (Sicht Seite am Zug) in Weiß-Sicht um. */
export function toWhitePov(line, turn) {
  if (!line) return null;
  const s = turn === "w" ? 1 : -1;
  return { cp: line.cp !== undefined ? line.cp * s : undefined, mate: line.mate !== undefined ? line.mate * s : undefined };
}

/** Gewinnchance (0–100) aus Centipawns, Lichess-Formel. */
export function winChance(score) {
  if (!score) return 50;
  if (score.mate !== undefined) return score.mate > 0 ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, score.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function formatScore(score) {
  if (!score) return "–";
  if (score.mate !== undefined) return (score.mate > 0 ? "+" : "-") + "M" + Math.abs(score.mate);
  const v = (score.cp ?? 0) / 100;
  return (v > 0 ? "+" : "") + v.toFixed(1);
}
