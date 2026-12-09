// Baut die App und lädt das Ergebnis in den Zweig "gh-pages" hoch (Quelle für GitHub Pages).
// Aufruf: npm run deploy
import { execSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";

const run = (cmd, opts = {}) => execSync(cmd, { stdio: "inherit", ...opts });
const remote = execSync("git remote get-url origin").toString().trim();

run("npm run build");
writeFileSync("dist/.nojekyll", ""); // Dateien mit Unterstrich nicht von Jekyll verarbeiten lassen
rmSync("dist/.git", { recursive: true, force: true });
run("git init -q -b gh-pages", { cwd: "dist" });
run("git add -A", { cwd: "dist" });
run('git -c user.name=deploy -c user.email=deploy@localhost commit -q -m "Veröffentlichung"', { cwd: "dist" });
run(`git push -f ${remote} gh-pages`, { cwd: "dist" });
rmSync("dist/.git", { recursive: true, force: true });
console.log("Hochgeladen. GitHub Pages aktualisiert sich in 1–2 Minuten.");
