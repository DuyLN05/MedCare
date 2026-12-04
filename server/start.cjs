const path = require("node:path"),
  fs = require("node:fs"),
  http = require("node:http");
const { localApi } = require("./api.cjs");
const api = localApi(),
  root = path.resolve(__dirname, "../dist");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".json": "application/json",
  ".css": "text/css",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};
http
  .createServer((req, res) =>
    api.handler(req, res, () => {
      let url;
      try {
        url = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      } catch {
        res.writeHead(400).end();
        return;
      }
      const file = path.resolve(
        root,
        "." + (url === "/" ? "/index.html" : url),
      );
      if (
        !file.startsWith(root + path.sep) ||
        !fs.existsSync(file) ||
        !fs.statSync(file).isFile()
      ) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
      });
      fs.createReadStream(file).pipe(res);
    }),
  )
  .listen(Number(process.env.PORT || 3001), "0.0.0.0", () =>
    console.log(
      "MedCare API / web: http://localhost:" + (process.env.PORT || 3001),
    ),
  );
