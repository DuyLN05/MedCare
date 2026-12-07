const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);

function profileAuth(config) {
  const sessions = new Map(), attempts = new Map();
  const handoffs = new Map();
  function issueSession(now) {
      const token="adm_"+randomBytes(32).toString("hex");
      sessions.set(token,now+8*3600000);
      return {token};
  }
  async function login(req,data,reply,handoff=false) {
    const now=Date.now();
    if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(config.verifier || "")) return reply(503,{error:"Máy chủ chưa cấu hình tài khoản quản trị."});
      for (const [ip, attempt] of attempts) if (attempt.until <= now) attempts.delete(ip);
      const ip = req.socket.remoteAddress;
      const attempt = attempts.get(ip) || {count:0,until:now+60000};
      if (attempt.count >= 12) { reply(429,{error:"Vui lòng thử lại sau một phút."}); return false; }
      attempts.set(ip,attempt); attempt.count++;
      const [salt,digest]=config.verifier.split(":");
      if (typeof data?.email!=="string" || data.email.trim().toLowerCase()!==config.email.toLowerCase() ||
          typeof data.password!=="string" || data.password.length>128 ||
          !timingSafeEqual(await derive(data.password,salt,64),Buffer.from(digest,"hex"))) {
        reply(401,{error:"Email hoặc mật khẩu chưa đúng."}); return false;
      }
      attempts.delete(ip);
    if (!handoff) return reply(200,issueSession(now));
    for (const [key,expires] of handoffs) if (expires<=now) handoffs.delete(key);
    const code=randomBytes(32).toString("hex");
    handoffs.set(code,now+60000);
    return reply(200,{kind:"admin",code});
  }
  async function authorize(req, path, reply) {
    if (!config.email || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(config.verifier || "")) {
      reply(503,{error:"Máy chủ chưa cấu hình tài khoản quản trị."}); return false;
    }
    const now = Date.now();
    for (const [token, expires] of sessions) if (expires <= now) sessions.delete(token);
    if (["/api/admin/login","/api/admin/exchange"].includes(path) && req.method === "POST") {
      let data;
      try {
        const chunks=[]; let size=0;
        for await (const chunk of req) { size+=chunk.length; if (size>4096) throw Error(); chunks.push(chunk); }
        data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch { reply(400,{error:"Thông tin không hợp lệ."}); return false; }
      if (path === "/api/admin/exchange") {
        const expires=handoffs.get(data?.code);
        handoffs.delete(data?.code);
        if (!expires || expires<=now) reply(401,{error:"Mã đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại."});
        else reply(200,issueSession(now));
      } else await login(req,data,reply);
      return false;
    }
    const token=/^Bearer (adm_[a-f0-9]{64})$/.exec(req.headers.authorization || "")?.[1];
    if (!sessions.has(token)) { reply(401,{error:"Vui lòng đăng nhập quản trị."}); return false; }
    if (path==="/api/admin/logout" && req.method==="POST") {
      sessions.delete(token); reply(200,{ok:true}); return false;
    }
    return true;
  }
  return {authorize,login};
}
module.exports = { profileAuth };
