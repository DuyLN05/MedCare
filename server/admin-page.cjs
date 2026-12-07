const fs = require("node:fs"), path = require("node:path");
const types = {".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".jpg":"image/jpeg",".png":"image/png"};
function adminPage(req,res,next) {
  const url = new URL(req.url,"http://localhost").pathname;
      const adminFiles = new Map([["/admin","index.html"],["/admin/","index.html"],["/admin/profile.js","profile.js"],["/admin/profile.css","profile.css"]]);
      const media = /^\/admin\/media\/(icon\.png|family-consultation\.jpg|doctor-[1-4]\.jpg)$/.exec(url);
      if (media) {
        res.writeHead(200,{"Content-Type":types[path.extname(media[1])]});
        return fs.createReadStream(path.join(__dirname,"../assets",media[1])).on("error",()=>res.destroy()).pipe(res);
      }
      if (adminFiles.has(url)) {
        const name = adminFiles.get(url);
        const content = fs.readFileSync(path.join(__dirname,"profile-admin",name));
        res.writeHead(200,{"Content-Type":types[path.extname(name)],"Cache-Control":"no-store",
          "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
        return res.end(req.method === "HEAD" ? undefined : content);
      }
  return next();
}
module.exports = {adminPage};
