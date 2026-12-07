const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, createHash, timingSafeEqual } = require("node:crypto");
const { openStore, fail } = require("./store.cjs");
const hash = value => createHash("sha256").update(value).digest();
const username = "admin@medcare.test";

function createDemo(filename, password) {
  const store = openStore(filename), sessions = new Map();
  const secret = hash(password);
  const files = { "/": ["index.html","text/html"], "/admin.js": ["admin.js","application/javascript"], "/admin.css": ["admin.css","text/css"] };
  const server = http.createServer(async (req,res) => {
    function json(status, body) {
      res.writeHead(status, { "Content-Type":"application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    }
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const host = "127.0.0.1:" + server.address().port;
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== "http://" + host)) fail(403,"Nguồn yêu cầu không hợp lệ.");
      if (req.method === "GET" && Object.hasOwn(files,req.url)) {
        const [file,type] = files[req.url];
        res.setHeader("Content-Type",type+"; charset=utf-8");
        return res.end(fs.readFileSync(path.join(__dirname,file)));
      }
      const cookie = (req.headers.cookie || "").match(/(?:^|;\s*)medcare_demo=([a-f0-9]{64})(?:;|$)/)?.[1];
      for (const [key,expiry] of sessions) if (expiry <= Date.now()) sessions.delete(key);
      const login = req.url === "/admin/login" && req.method === "POST";
      if (!login && !sessions.has(cookie)) fail(401,"Vui lòng đăng nhập quản trị.");
      let data = {};
      if (["POST","PUT","DELETE"].includes(req.method)) {
        if (req.headers["content-type"] !== "application/json") fail(415,"Cần dữ liệu JSON.");
        let size = 0; const chunks = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 16384) fail(413,"Dữ liệu quá dài.");
          chunks.push(chunk);
        }
        try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { fail(400,"JSON không hợp lệ."); }
        if (!data || typeof data !== "object" || Array.isArray(data)) fail(400,"Dữ liệu không hợp lệ.");
      }
      if (login) {
        if (data.identifier !== username || typeof data.password !== "string" || !timingSafeEqual(hash(data.password),secret)) fail(401,"Thông tin đăng nhập chưa đúng.");
        const token = randomBytes(32).toString("hex");
        sessions.delete(cookie);
        sessions.set(token, Date.now()+8*3600000);
        res.setHeader("Set-Cookie","medcare_demo="+token+"; HttpOnly; SameSite=Strict; Path=/admin");
      } else if (req.url === "/admin/logout" && req.method === "POST") {
        sessions.delete(cookie);
        res.setHeader("Set-Cookie","medcare_demo=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/admin");
      } else {
        const route = /^\/admin\/(patients|doctors|profiles|specialties)(?:\/([^/?]+))?$/.exec(req.url);
        if (!route) fail(404,"Không tìm thấy chức năng.");
        const [,kind,rawId] = route;
        if (req.method === "GET" && !rawId) return json(200,store.list(kind));
        if (!(req.method === "POST" && !rawId || ["DELETE","PUT"].includes(req.method) && rawId)) fail(405,"Phương thức không hợp lệ.");
        store.mutate(kind, req.method, rawId && decodeURIComponent(rawId), data);
      }
      json(200,{ok:true});
    } catch (error) {
      if (error.errcode === 787) return json(409,{error:"Chuyên khoa đang được sử dụng hoặc không còn tồn tại."});
      if ([1555,2067].includes(error.errcode)) return json(409,{error:"Thông tin đã được sử dụng."});
      json(error.status || 500,{error:error.status ? error.message : "Không thể hoàn tất thao tác."});
    }
  });
  server.on("close",store.close);
  return server;
}
if (require.main === module) {
  const dir = path.resolve(__dirname,"../../.medcare/admin-demo");
  fs.mkdirSync(dir,{recursive:true});
  const passwordFile = path.join(dir,"password.txt");
  const configured = fs.existsSync(passwordFile);
  const password = configured ? fs.readFileSync(passwordFile,"utf8").trimEnd() : randomBytes(15).toString("base64url");
  if (!password) throw new Error("Tệp mật khẩu admin cục bộ đang trống.");
  createDemo(path.join(dir,"demo.sqlite"),password).listen(3187,"127.0.0.1",() => {
    console.log("MedCare Admin   http://127.0.0.1:3187\nTài khoản:",username);
    if (!configured) console.log("Mật khẩu phiên demo:",password);
  });
}
module.exports = { createDemo };
