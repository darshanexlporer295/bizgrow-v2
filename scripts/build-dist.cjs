// Rebuilds the single-file demo bundle from the multi-file v2 folder.
// Usage: node scripts/build-dist.cjs <v2-folder> <out-file>   (run from the repo root by scripts/build.sh)
// Keeps the same layout as the earlier bundle: hyv-type meta, hyv-layout meta,
// in-memory storage shim, inlined CSS and scripts, icons as data links.
const fs = require("fs");
const path = require("path");

const v2 = process.argv[2];
const out = process.argv[3];
if (!v2 || !out) { console.error("usage: build.js <v2-folder> <out-file>"); process.exit(2); }

const A = path.join(v2, "assets");
const read = (p) => fs.readFileSync(p, "utf8");
const b64 = (p) => fs.readFileSync(p).toString("base64");
const shim = read(path.join(__dirname, "dist", "shim.html.part"));

const index = read(path.join(v2, "index.html"));
// Head pieces that come from index.html before the stylesheet and script tags.
const metaEnd = index.indexOf('<meta name="hyv-layout" content="full">') + '<meta name="hyv-layout" content="full">'.length;
const metaPart = index.slice(index.indexOf("<meta charset"), metaEnd);
const titleAndDesc = index.slice(index.indexOf("<title>"), index.indexOf("<meta name=\"theme-color\""));
const fontsLinks = index.match(/<link rel="preconnect"[^>]*><link rel="preconnect"[^>]*>\s*<link href="https:\/\/fonts[^>]*>/)[0];

const iconLinks =
  `<link rel="icon" href="data:image/svg+xml;base64,${b64(path.join(A, "icon.svg"))}" type="image/svg+xml">` +
  `<link rel="apple-touch-icon" href="data:image/png;base64,${b64(path.join(A, "icon-192.png"))}">`;

const css1 = read(path.join(A, "styles.css"));
const css2 = read(path.join(A, "v2-layer.css"));
const css3 = read(path.join(A, "v2-supabase.css"));
const css4 = read(path.join(A, "v2-stage3.css"));

// The script list comes from the <script src> tags in index.html, in the order they appear there.
const scripts = [...index.matchAll(/<script src="\/assets\/([^"]+\.js)"><\/script>/g)].map((m) => m[1]);
if (!scripts.length) { console.error("no scripts found in index.html"); process.exit(1); }

let html = '<!doctype html><html lang="en"><head>\n<meta name="hyv-type" content="website">\n';
html += metaPart.replace(/\n?$/, "") + "\n";
html += shim.replace(/\n$/, "") + iconLinks + "\n";
html += fontsLinks + "\n";
html += "<style>\n" + css1 + "\n</style><style>\n" + css2 + "\n</style><style>\n" + css3 + "\n</style><style>\n" + css4 + "\n</style></head>\n";
html += '<body><div id="app"></div><noscript>BizGrow needs JavaScript to run.</noscript>';
scripts.forEach((f, i) => {
  // The service worker is not registered in the single-file bundle (it cannot
  // work from a file opened on its own), so that one line is blanked out.
  const code = read(path.join(A, f)).replace(/^if\('serviceWorker' in navigator\).*$/m, "");
  html += "<script>\n" + code + "\n</script>";
});
html += "</body></html>";

fs.writeFileSync(out, html);
console.log("wrote", out, html.length, "bytes,", scripts.length, "scripts");
