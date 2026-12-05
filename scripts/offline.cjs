const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const dist = path.join(__dirname, "../dist");
function walk(folder) {
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .flatMap((d) =>
      d.isDirectory()
        ? walk(path.join(folder, d.name))
        : [path.join(folder, d.name)],
    );
}
const files = walk(dist).filter(
  (f) =>
    !f.endsWith(".map") && !f.endsWith(".gz") &&
    !f.endsWith("/sw.js") &&
    path.basename(f) !== "sw.js",
);
const version =
  "medcare-" +
  crypto
    .createHash("sha256")
    .update(
      files
        .map((f) =>
          crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"),
        )
        .join(""),
    )
    .digest("hex")
    .slice(0, 16);
const urls = [
  "/",
  ...files.map((f) => "/" + path.relative(dist, f).split(path.sep).join("/")),
];
fs.writeFileSync(
  path.join(dist, "sw.js"),
  `const version=${JSON.stringify(version)}, urls=${JSON.stringify(urls)};
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(c=>c.addAll(urls)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('medcare-')&&k!==version).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method==='GET'&&url.origin===location.origin&&!url.pathname.startsWith('/api/'))event.respondWith(caches.match(event.request).then(r=>r||fetch(event.request)));});`,
);
// Precompress the versioned scripts once per release, outside request handling.
const {gzipSync} = require("node:zlib");
for (const file of files.filter(f=>f.endsWith(".js"))) {
  fs.writeFileSync(file+".gz",gzipSync(fs.readFileSync(file),{level:9}));
}
