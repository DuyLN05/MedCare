const { DatabaseSync } = require("node:sqlite");
const { randomBytes, randomUUID, scryptSync } = require("node:crypto");
const { normalizeLoginId } = require("../../shared/login-id");
const catalog = require("../../shared/catalog.json");
const { accounts } = require("../../server/accounts.cjs");

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
function field(value, max = 80) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    fail(400, "Vui lòng kiểm tra các trường bắt buộc và độ dài dữ liệu.");
  return value.trim();
}

function openStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA foreign_keys=ON");
  accounts(db);
  db.exec(`CREATE TABLE IF NOT EXISTS specialties(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, name TEXT NOT NULL, title TEXT NOT NULL,
      years INTEGER NOT NULL, bio TEXT NOT NULL, specialty TEXT NOT NULL REFERENCES specialties(id));
    CREATE TABLE IF NOT EXISTS demo_version(version INTEGER PRIMARY KEY);`);
  function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try { const result = work(); db.exec("COMMIT"); return result; }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  function list(kind) {
    if (kind === "specialties") return db.prepare("SELECT id,name FROM specialties ORDER BY name").all();
    if (kind === "profiles") return db.prepare("SELECT * FROM profiles ORDER BY name").all();
    return db.prepare(`SELECT a.id,a.name,a.email AS identifier,d.doctor AS profile FROM accounts a
      LEFT JOIN doctor_accounts d ON d.account=a.id WHERE d.account IS ${kind === "patients" ? "NULL" : "NOT NULL"} ORDER BY a.name`).all();
  }
  function mutate(kind, method, id, data) {
    return transaction(() => {
      if (method !== "POST" && !list(kind).some(row => row.id === id)) fail(404, "Không tìm thấy bản ghi.");
      if (method === "POST") id = randomUUID();
      if (kind === "profiles" && method === "DELETE" && db.prepare("SELECT 1 FROM doctor_accounts WHERE doctor=?").get(id))
        fail(409, "Hồ sơ đang gắn với tài khoản bác sĩ.");
      if (kind === "specialties" || kind === "profiles") {
        const table = kind === "profiles" ? "profiles" : "specialties";
        if (method === "DELETE") return db.prepare("DELETE FROM " + table + " WHERE id=?").run(id);
        const values = { name: field(data.name) };
        if (kind === "profiles") {
          const years = Number(data.years);
          if (data.years == null || String(data.years).trim() === "" || !Number.isInteger(years) || years < 0 || years > 80) fail(400, "Số năm kinh nghiệm phải từ 0 đến 80.");
          if (typeof data.bio !== "string" || data.bio.length > 2000) fail(400, "Giới thiệu tối đa 2000 ký tự.");
          Object.assign(values, { title: field(data.title), years, bio: data.bio.trim(), specialty: field(data.specialty) });
        }
        const cols = Object.keys(values);
        const sql = method === "POST"
          ? `INSERT INTO ${table} (${cols.join(",")},id) VALUES (${cols.map(() => "?").join(",")},?)`
          : `UPDATE ${table} SET ${cols.map(key => key + "=?").join(",")} WHERE id=?`;
        db.prepare(sql).run(...Object.values(values), id);
      } else if (method === "DELETE") {
        db.prepare("DELETE FROM account_sessions WHERE account=?").run(id);
        db.prepare("DELETE FROM doctor_accounts WHERE account=?").run(id);
        db.prepare("DELETE FROM accounts WHERE id=?").run(id);
      } else {
        const name = field(data.name), identifier = normalizeLoginId(data.identifier);
        if (!identifier) fail(400, "Email hoặc số điện thoại chưa hợp lệ.");
        if (method === "POST") {
          if (typeof data.password !== "string" || data.password.length < 8 || data.password.length > 128) fail(400, "Mật khẩu cần từ 8 đến 128 ký tự.");
          const salt = randomBytes(16).toString("hex");
          db.prepare("INSERT INTO accounts VALUES(?,?,?,?,?)").run(id, identifier, name, salt, scryptSync(data.password,salt,64).toString("hex"));
        } else db.prepare("UPDATE accounts SET name=?,email=? WHERE id=?").run(name,identifier,id);
        if (kind === "doctors") {
          if (!db.prepare("SELECT id FROM profiles WHERE id=?").get(field(data.profile))) fail(400, "Chọn hồ sơ bác sĩ hợp lệ.");
          db.prepare("INSERT INTO doctor_accounts VALUES(?,?) ON CONFLICT(account) DO UPDATE SET doctor=excluded.doctor").run(id,data.profile);
        }
      }
    });
  }
  if (!db.prepare("SELECT version FROM demo_version").get()) transaction(() => {
    for (const doctor of catalog) {
      db.prepare("INSERT OR IGNORE INTO specialties VALUES(?,?)").run(doctor.specialty, doctor.specialty);
      db.prepare("INSERT INTO profiles VALUES(?,?,?,?,?,?)").run(doctor.id, doctor.name, doctor.title, doctor.years, "", doctor.specialty);
    }
    db.prepare("INSERT INTO demo_version VALUES(1)").run();
  });
  return { list, mutate, close: () => db.close() };
}
module.exports = { openStore, fail };
