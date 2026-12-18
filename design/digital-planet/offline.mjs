// A local review copy with embedded modules, font and GLB. No package installation required.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const read = path => readFileSync(path, "utf8");
const encode = data => Buffer.from(data).toString("base64");
const vendor = "../../vendor/";
const imports = {};
const asBare = js => js.replace(/\?v=(?:atlas6|nav1)(?=")/g, "").replace(/((?:from\s*|import\(\s*)["'])(?:\.\.\/\.\.\/(?:vendor|js)\/|\.\.\/vendor\/|\.\/)([\w.-]+\.js)(["'])/g, "$1$2$3");
for (const name of ["gallery.js", "projects.js", "portrait.js"]) {
  imports[name] = "data:text/javascript;base64," + encode(asBare(read("../../js/" + name)));
}
for (const name of ["seated.js", "workbench.js", "play.js", "sample.js", "studio.js", "ambience.js", "controls.js", "gallery-bridge.js"]) {
  imports[name] = "data:text/javascript;base64," + encode(asBare(read(name)));
}
for (const name of ["three.module.min.js", "three.core.min.js", "GLTFLoader.js", "BufferGeometryUtils.js"]) {
  imports[name] = "data:text/javascript;base64," + encode(asBare(read(vendor + name)));
}
const font = "data:font/woff2;base64," + encode(readFileSync(vendor + "urbanist-latin-wght-normal.woff2"));
const css = read("sample.css").replace(vendor + "urbanist-latin-wght-normal.woff2", font);
const app = asBare(read("entry.js"));
let assets = "";
function embed(id, path, prefix = "") {
  const value = prefix + encode(readFileSync(path));
  assets += '<script type="application/octet-stream" id="' + id + '">' + value + '</script>\n';
  return value;
}
for (const name of ["world.glb", "world-lite.glb"]) embed("asset-" + name, name);
const models = [
  "art_gallery.glb",
  "dining_room__kichen_baked.glb",
  "gallery_round_flatfloor_baked.glb",
  "greeting_waving_110_frames_loop.glb",
  "lancy-head.glb",
  "male_jogging_30_frames_loop.glb",
  "male_slow_walk_40_frames_loop.glb",
  "room_diorama_model.glb"
];
for (const name of models) embed("asset-" + name, "../../models/" + name);
embed("embedded-resume", "../../images/resume.svg", "data:image/svg+xml;base64,");
const orbit = embed("still-orbit", "still-orbit.jpg", "data:image/jpeg;base64,");
for (const name of ["shanghai","home","page","night"]) {
  embed("still-" + name, "still-" + name + ".jpg", "data:image/jpeg;base64,");
}
const html = read("index.html").replace(/\?v=(?:atlas6|nav1)(?=")/g, "")
  .replace("url(still-orbit.jpg)", () => "url(" + orbit + ")")
  .replace('href="../../"', 'href="https://lancy.site/"')
  .replace('<link rel="stylesheet" href="sample.css">', () =>
    `<style>${css}</style>\n<!-- ${read(vendor+"urbanist-LICENSE.txt")} -->\n<script type="importmap">${JSON.stringify({imports})}</script>`)
  .replace('<script type="module" src="entry.js"></script>', () => assets + `<script type="module">${app}</script>`);
writeFileSync("preview.html", html);
console.log("preview.html", Buffer.byteLength(html), "bytes");
