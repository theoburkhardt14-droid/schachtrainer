import { createContext, useContext, useEffect, useState } from "react";
import { load, save } from "./storage.js";

export const PIECE_SETS = [
  { id: "staunty", name: "Staunty", note: "modern, weich schattiert" },
  { id: "maestro", name: "Maestro", note: "modern, elegant" },
  { id: "california", name: "California", note: "kräftige Konturen" },
  { id: "chessnut", name: "Chessnut", note: "flach & verspielt" },
  { id: "companion", name: "Companion", note: "rund & freundlich" },
  { id: "cburnett", name: "Klassisch", note: "Lichess-Standard" },
  { id: "alpha", name: "Alpha", note: "Turnier-Look" },
];

export const BOARD_THEMES = [
  { id: "green", name: "Grün", light: "#ebecd0", dark: "#739552" },
  { id: "brown", name: "Holz", light: "#f0d9b5", dark: "#b58863" },
  { id: "blue", name: "Blau", light: "#dee3e6", dark: "#8ca2ad" },
  { id: "slate", name: "Schiefer", light: "#d9d9d9", dark: "#7b8794" },
  { id: "purple", name: "Lila", light: "#efeff5", dark: "#8877b7" },
];

const Ctx = createContext(null);

export function SettingsProvider({ children }) {
  const [pieceSet, setPieceSet] = useState(() => load("pieceSet", "staunty"));
  const [boardTheme, setBoardTheme] = useState(() => load("boardTheme", "green"));
  const [soundOn, setSoundOn] = useState(() => load("soundOn", true));

  useEffect(() => {
    save("soundOn", soundOn);
  }, [soundOn]);

  useEffect(() => {
    save("pieceSet", pieceSet);
  }, [pieceSet]);

  useEffect(() => {
    save("boardTheme", boardTheme);
    const t = BOARD_THEMES.find((b) => b.id === boardTheme) ?? BOARD_THEMES[0];
    document.documentElement.style.setProperty("--sq-light", t.light);
    document.documentElement.style.setProperty("--sq-dark", t.dark);
  }, [boardTheme]);

  return <Ctx.Provider value={{ pieceSet, setPieceSet, boardTheme, setBoardTheme, soundOn, setSoundOn }}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);

/** Pfad zur Figurengrafik, z. B. pieceUrl("staunty", "w", "n"). */
export const pieceUrl = (set, color, type) => `pieces/${set}/${color}${type.toUpperCase()}.svg`;
