// Erkennt neue Versionen auf GitHub Pages, auch wenn Browser oder Startbildschirm-App
// noch die alte Startseite im Zwischenspeicher haben.
const BUILD = typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "dev"; // im Entwicklungsserver ggf. nicht gesetzt
const RELOAD_KEY = "schachtrainer.reloadedFor";

async function latestBuild() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null; // z. B. auf claude.ai gibt es keine version.json
    return (await r.json()).build ?? null;
  } catch {
    return null;
  }
}

// Lädt die Seite mit neuer Adresse (?v=...), damit garantiert die frische Startseite kommt
function loadVersion(build) {
  try {
    if (sessionStorage.getItem(RELOAD_KEY) === build) return; // keine Endlosschleife
    sessionStorage.setItem(RELOAD_KEY, build);
  } catch {
    /* ignorieren */
  }
  location.replace(`${location.pathname}?v=${build}${location.hash}`);
}

function showBanner(build) {
  if (document.getElementById("update-banner")) return;
  const bar = document.createElement("div");
  bar.id = "update-banner";
  bar.innerHTML = `<span>Neue Version verfügbar</span><button type="button">Jetzt laden</button><button type="button" class="later" aria-label="Später">✕</button>`;
  bar.querySelector("button").addEventListener("click", () => loadVersion(build));
  bar.querySelector(".later").addEventListener("click", () => bar.remove());
  document.body.appendChild(bar);
}

export function startUpdateCheck() {
  if (!import.meta.env.PROD) return;
  // Beim Start sofort aktualisieren (es gibt noch keinen Spielstand zu verlieren)
  latestBuild().then((b) => b && b !== BUILD && loadVersion(b));
  // Später (z. B. beim Zurückkehren in die App) nur einen Hinweis zeigen, damit keine Partie verloren geht
  const later = () => latestBuild().then((b) => b && b !== BUILD && showBanner(b));
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && later());
  setInterval(later, 15 * 60 * 1000);
}
