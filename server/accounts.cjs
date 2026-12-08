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

function accounts(db, adminEmail, adminLogin) {
  db.exec(`CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    salt TEXT NOT NULL, verifier TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS doctor_accounts (account TEXT PRIMARY KEY REFERENCES accounts(id), doctor TEXT NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS assistant_accounts(account TEXT PRIMARY KEY REFERENCES accounts(id));
  CREATE TABLE IF NOT EXISTS account_sessions (
    hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
  );`);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='assistant_specialties'").get()) {
      db.exec("CREATE TABLE assistant_specialties(account TEXT NOT NULL REFERENCES assistant_accounts(account),specialty TEXT NOT NULL,PRIMARY KEY(account,specialty))");
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='assistant_assignments'").get()) {
        const specialties=new Map(require("../shared/catalog.json").map(d=>[d.id,d.specialty]));
        if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='directory_entries'").get()){
          for(const d of db.prepare("SELECT doctor,specialty,deleted FROM directory_entries").all()){
            if(d.deleted)specialties.delete(d.doctor);else specialties.set(d.doctor,d.specialty);
          }
        }
        const grant=db.prepare("INSERT OR IGNORE INTO assistant_specialties VALUES(?,?)");
        for(const a of db.prepare("SELECT account,doctor FROM assistant_assignments WHERE active=1").all()){
          if(specialties.has(a.doctor))grant.run(a.account,specialties.get(a.doctor));
        }
      }
      db.prepare("UPDATE accounts SET name=? WHERE email=? AND name=? AND id IN (SELECT account FROM assistant_accounts)").run("Trợ lý khoa Nội tổng quát","trolytoan@xample.test","Trợ lý Võ Khải Toàn");
    }
    db.exec("COMMIT");
  } catch(e){db.exec("ROLLBACK");throw e}
  db.prepare(`UPDATE accounts SET email='hoanggia@example.test'
    WHERE email='minhchau@example.test'
    AND id=(SELECT account FROM doctor_accounts WHERE doctor='chau')
    AND NOT EXISTS(SELECT 1 FROM accounts WHERE email='hoanggia@example.test')`).run();
  rotateDoctorPassword(db, process.env.MEDCARE_CHAU_PASSWORD_ROTATION);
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
      assistant: !!db.prepare("SELECT 1 FROM assistant_accounts WHERE account=?").get(user.id),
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
    const changePassword = path === "/api/auth/change-password";
    if (!changePassword && path !== "/api/auth/login" && path !== "/api/auth/register")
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
    if (identifier === adminEmail?.trim().toLowerCase()) {
      if (path === "/api/auth/login") return adminLogin(req, {email:identifier,password}, reply, true);
      if (path === "/api/auth/register") return reply(409,{error:"Tài khoản này đã được đăng ký."});
    }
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
    if (changePassword) {
      const token = (req.headers.authorization || "").replace(/^Bearer /,"");
      if (owner(token) !== user.id) return reply(401,{error:"Vui lòng đăng nhập lại."});
      if (typeof body.newPassword !== "string" || body.newPassword.length < 8 || body.newPassword.length > 128)
        return reply(400,{error:"Mật khẩu mới cần từ 8 đến 128 ký tự."});
      const salt = randomBytes(16).toString("hex");
      const verifier = (await derive(body.newPassword,salt,64)).toString("hex");
      db.exec("BEGIN IMMEDIATE");
      try {
        if (owner(token) !== user.id || !db.prepare("UPDATE accounts SET salt=?, verifier=? WHERE id=? AND verifier=?").run(salt,verifier,user.id,user.verifier).changes) {
          db.exec("ROLLBACK"); return reply(409,{error:"Vui lòng đăng nhập lại."});
        }
        db.prepare("DELETE FROM account_sessions WHERE account=?").run(user.id);
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
      return reply(200,{ok:true});
    }
    if (!db.prepare("SELECT 1 FROM accounts WHERE id=? AND verifier=?").get(user.id,user.verifier))
      return reply(401,{error:"Vui lòng đăng nhập lại."});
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
function rotateDoctorPassword(db, rotation) {
  if (!rotation || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(rotation)) return;
  db.exec("CREATE TABLE IF NOT EXISTS credential_rotations(id TEXT PRIMARY KEY)");
  const marker = digest(rotation);
  db.exec("BEGIN IMMEDIATE");
  try {
    const user = db.prepare("SELECT a.id FROM accounts a JOIN doctor_accounts d ON d.account=a.id WHERE a.email=? AND d.doctor=?").get("hoanggia@example.test","chau");
    if (user && db.prepare("INSERT OR IGNORE INTO credential_rotations VALUES(?)").run(marker).changes) {
      const [salt, verifier] = rotation.split(":");
      db.prepare("UPDATE accounts SET salt=?,verifier=? WHERE id=?").run(salt,verifier,user.id);
      db.prepare("DELETE FROM account_sessions WHERE account=?").run(user.id);
    }
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}
module.exports = { accounts, rotateDoctorPassword };
