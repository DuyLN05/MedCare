const path = require("node:path"),
  fs = require("node:fs"),
  http = require("node:http");
const { adminPage } = require("./admin-page.cjs");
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
    api.handler(req, res, () => adminPage(req,res,async () => {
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
      if (!file.startsWith(root + path.sep)) {
        res.writeHead(404).end();
        return;
      }
      const headers = {"Content-Type": types[path.extname(file)] || "application/octet-stream"};
      let source = file;
      if (url.startsWith("/_expo/static/") && file.endsWith(".js")) {
        headers["Cache-Control"] = "public, max-age=31536000, immutable";
        headers.Vary = "Accept-Encoding";
        if (/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers["accept-encoding"] || "") &&
            await fs.promises.stat(file+".gz").then(s=>s.isFile(),()=>false)) {
          source += ".gz";
          headers["Content-Encoding"] = "gzip";
        }
      }
      const stat = await fs.promises.stat(source).catch(()=>null);
      if (!stat?.isFile()) return res.writeHead(404).end();
      headers["Content-Length"] = stat.size;
      res.writeHead(200,headers);
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(source).on("error",()=>res.destroy()).pipe(res);
    })),
  )
  .listen(Number(process.env.PORT || 3001), process.env.MEDCARE_BIND_HOST || "0.0.0.0", function () {
    console.log(
      "MedCare API / web: http://localhost:" + this.address().port,
    );
  });
