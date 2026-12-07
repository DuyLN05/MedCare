const {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} = require("node:crypto");
const { promisify } = require("node:util");
const { normalizeLoginId } = require("../shared/login-id");
const derive = promisify(scrypt);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const lifetime = 30 * 86400000;

function accounts(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    salt TEXT NOT NULL, verifier TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS doctor_accounts (account TEXT PRIMARY KEY REFERENCES accounts(id), doctor TEXT NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS account_sessions (
    hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
  );`);
  const attempts = new Map();
  function issue(user) {
    const token = "mc_" + randomBytes(32).toString("hex");
    const expiresAt = Date.now() + lifetime;
    db.prepare("DELETE FROM account_sessions WHERE expires<=?").run(Date.now());
    db.prepare("INSERT INTO account_sessions VALUES(?,?,?)").run(
      digest(token),
      user.id,
      expiresAt,
    );
    return {
      id: user.id,
      name: user.name,
      email: user.email.includes("@") ? user.email : "",
      phone: user.email.includes("@") ? "" : user.email,
      token,
      expiresAt,
      kind: "account",
      doctorId: db.prepare("SELECT doctor FROM doctor_accounts WHERE account=?").get(user.id)?.doctor ?? null,
    };
  }
  async function handle(req, path, reply) {
    if (req.method !== "POST")
      return reply(405, { error: "Phương thức không hợp lệ." });
    if (path === "/api/auth/logout") {
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      db.prepare("DELETE FROM account_sessions WHERE hash=?").run(
        digest(token),
      );
      return reply(200, { ok: true });
    }
    if (path !== "/api/auth/login" && path !== "/api/auth/register")
      return reply(404, { error: "Không tìm thấy." });
    const client = req.socket.remoteAddress || "local",
      now = Date.now();
    for (const [key, value] of attempts)
      if (value.until <= now) attempts.delete(key);
    const count = attempts.get(client) || { count: 0, until: now + 60000 };
    if (count.count >= 15)
      return reply(429, {
        error: "Bạn đã thử nhiều lần. Vui lòng đợi một phút rồi thử lại.",
      });
    count.count++;
    attempts.set(client, count);
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 4096) return reply(413, { error: "Thông tin quá dài." });
      chunks.push(chunk);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return reply(400, { error: "Dữ liệu không hợp lệ." });
    }
    // The existing unique email column stores the canonical login identifier.
    const identifier = normalizeLoginId(body?.identifier ?? body?.email);
    const password = body?.password;
    if (
      !identifier ||
      typeof password !== "string" ||
      password.length > 128
    )
      return reply(400, { error: "Kiểm tra lại email hoặc số điện thoại và mật khẩu." });
    if (path === "/api/auth/register") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 2 || name.length > 80 || password.length < 8)
        return reply(400, {
          error: "Nhập họ tên và mật khẩu từ 8 đến 128 ký tự.",
        });
      const user = { id: randomUUID(), name, email: identifier },
        salt = randomBytes(16).toString("hex");
      const verifier = (await derive(password, salt, 64)).toString("hex");
      db.exec("BEGIN IMMEDIATE");
      try {
        const inserted = db
          .prepare(
            "INSERT INTO accounts VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING",
          )
          .run(user.id, identifier, name, salt, verifier);
        if (!inserted.changes) {
          db.exec("ROLLBACK");
          return reply(409, {
            error: (identifier.includes("@") ? "Email" : "Số điện thoại") + " này đã được đăng ký. Hãy chọn Đăng nhập.",
          });
        }
        const session = issue(user);
        db.exec("COMMIT");
        return reply(201, session);
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    const user = db.prepare("SELECT * FROM accounts WHERE email=?").get(identifier);
    const actual = await derive(password, user?.salt || "none-registered", 64);
    if (!user || !timingSafeEqual(Buffer.from(user.verifier, "hex"), actual))
      return reply(401, {
        error: "Thông tin đăng nhập chưa đúng. Vui lòng thử lại.",
      });
    return reply(200, issue(user));
  }
  function owner(token) {
    return db
      .prepare(
        "SELECT account FROM account_sessions WHERE hash=? AND expires>?",
      )
      .get(digest(token), Date.now())?.account;
  }
  return { handle, owner };
}
module.exports = { accounts };
