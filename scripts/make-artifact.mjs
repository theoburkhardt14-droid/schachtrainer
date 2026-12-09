// Erzeugt dist/schachtrainer.html – die Seite für das claude.ai-Artifact
// (ohne eigenes <html>/<head>/<body>, das ergänzt claude.ai beim Veröffentlichen).
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const html = readFileSync("dist/index.html", "utf8");
const js = html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1];
const css = html.match(/href="\.\/(assets\/[^"]+\.css)"/)[1];

writeFileSync(
  "dist/schachtrainer.html",
  `<title>Schachtrainer</title>
<link rel="icon" href="pieces/staunty/wN.svg">
<link rel="stylesheet" href="${css}">
<style>:root { color-scheme: dark; } html, body { background: #16181d; }</style>
<div id="root"></div>
<script type="module" src="${js}"></script>
`
);

// Liste aller mitzuveröffentlichenden Dateien (relativ zu dist/)
const files = [];
(function walk(dir) {
  for (const f of readdirSync(join("dist", dir))) {
    const rel = dir ? `${dir}/${f}` : f;
    if (statSync(join("dist", rel)).isDirectory()) walk(rel);
    else if (!["index.html", "schachtrainer.html"].includes(rel)) files.push(rel);
  }
})("");
writeFileSync("dist/artifact-files.json", JSON.stringify(Object.fromEntries(files.map((f) => [f, f])), null, 1));
console.log(files.length, "Dateien");
