// Gespeicherte Partien gegen die Engine (localStorage).
import { load, save } from "./storage.js";

const KEY = "gameHistory";
const MAX_GAMES = 150;

export function listGames() {
  return load(KEY, []);
}

/** Legt eine Partie an oder aktualisiert sie (gleiche id). Neueste zuerst. */
export function upsertGame(game) {
  const all = listGames();
  const i = all.findIndex((g) => g.id === game.id);
  if (i >= 0) all[i] = { ...all[i], ...game };
  else all.unshift(game);
  save(KEY, all.slice(0, MAX_GAMES));
}

export function deleteGame(id) {
  save(KEY, listGames().filter((g) => g.id !== id));
}

export const RESULT_LABEL = {
  win: "Sieg",
  loss: "Niederlage",
  draw: "Remis",
  aborted: "Abgebrochen",
};
