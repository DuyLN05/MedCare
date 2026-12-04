const { DatabaseSync } = require("node:sqlite");
const { randomUUID, createHash } = require("node:crypto");
const doctors = require("../shared/catalog.json");

const times = [
  "08:00",
  "08:30",
  "09:00",
  "09:30",
  "10:00",
  "10:30",
  "13:30",
  "14:00",
  "14:30",
  "15:00",
  "15:30",
  "16:00",
];
const zoneOffset = 7 * 3600000;
function dateKey(offset = 0) {
  return new Date(Date.now() + zoneOffset + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
function validDate(date) {
  return (
    typeof date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date >= dateKey() &&
    date <= dateKey(30) &&
    Number.isFinite(Date.parse(date + "T00:00:00Z")) &&
    new Date(date + "T00:00:00Z").toISOString().startsWith(date)
  );
}
function createApi(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, doctor TEXT NOT NULL, date TEXT NOT NULL,
      time TEXT NOT NULL, member TEXT NOT NULL, status TEXT NOT NULL, request TEXT NOT NULL,
      UNIQUE(owner,request));
    CREATE UNIQUE INDEX IF NOT EXISTS doctor_slot ON appointments(doctor,date,time) WHERE status='confirmed';
    CREATE UNIQUE INDEX IF NOT EXISTS member_slot ON appointments(owner,member,date,time) WHERE status='confirmed';
  `);
  const list = (owner) =>
    db
      .prepare(
        "SELECT id,doctor,date,time,member,status FROM appointments WHERE owner=? ORDER BY date,time",
      )
      .all(owner);
  const taken = (doctor, date) =>
    db
      .prepare(
        "SELECT time FROM appointments WHERE doctor=? AND date=? AND status='confirmed'",
      )
      .all(doctor, date)
      .map((row) => row.time);
  function slots(doctor, date) {
    const busy = new Set(taken(doctor, date));
    return times.map((time) => ({
      time,
      available:
        !busy.has(time) &&
        Date.parse(date + "T" + time + ":00+07:00") > Date.now(),
    }));
  }
  async function handler(req, res, next) {
    const url = new URL(req.url, "http://localhost");
    if (!url.pathname.startsWith("/api/"))
      return next ? next() : reply(404, { error: "Không tìm thấy." });
    function reply(status, body) {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    }
    try {
      if (
        req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host
      )
        return reply(403, { error: "Nguồn yêu cầu không hợp lệ." });
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      if (!/^[a-f0-9]{64}$/.test(token))
        return reply(401, { error: "Phiên làm việc không hợp lệ." });
      const owner = createHash("sha256").update(token).digest("hex");
      if (url.pathname === "/api/session" && req.method === "POST") {
        db.exec("BEGIN IMMEDIATE");
        try {
          const added = db
            .prepare("INSERT OR IGNORE INTO sessions(id) VALUES(?)")
            .run(owner).changes;
          if (added) {
            const date = dateKey(2);
            const slot = slots("chau", date).find(
              (s) => s.time >= "09:00" && s.available,
            );
            if (slot)
              db.prepare(
                "INSERT INTO appointments VALUES(?,?,?,?,?,?,'confirmed','demo')",
              ).run(randomUUID(), owner, "chau", date, slot.time, "self");
          }
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
        return reply(200, list(owner));
      }
      if (!db.prepare("SELECT id FROM sessions WHERE id=?").get(owner))
        return reply(401, { error: "Vui lòng kết nối lại." });
      if (url.pathname === "/api/appointments" && req.method === "GET")
        return reply(200, list(owner));
      if (url.pathname === "/api/slots" && req.method === "GET") {
        const doctor = url.searchParams.get("doctor"),
          date = url.searchParams.get("date");
        if (!doctors.some((d) => d.id === doctor) || !validDate(date))
          return reply(400, { error: "Ngày khám hoặc bác sĩ không hợp lệ." });
        return reply(200, slots(doctor, date));
      }
      if (url.pathname === "/api/appointments" && req.method === "POST") {
        let input = "";
        for await (const chunk of req) {
          if (input.length + chunk.length > 4096)
            return reply(413, { error: "Dữ liệu quá lớn." });
          input += chunk;
        }
        let body;
        try {
          body = JSON.parse(input);
        } catch {
          return reply(400, { error: "Dữ liệu không hợp lệ." });
        }
        const { doctor, date, time, member, request } = body || {};
        if (
          !doctors.some((d) => d.id === doctor) ||
          !validDate(date) ||
          !times.includes(time) ||
          !/^[\w-]{1,64}$/.test(member || "") ||
          !/^[\w-]{8,80}$/.test(request || "")
        )
          return reply(400, { error: "Kiểm tra lại thông tin đặt lịch." });
        if (
          db
            .prepare("SELECT id FROM appointments WHERE owner=? AND request=?")
            .get(owner, request)
        )
          return reply(200, list(owner));
        if (Date.parse(date + "T" + time + ":00+07:00") <= Date.now())
          return reply(409, { error: "Khung giờ này đã qua." });
        try {
          db.prepare(
            "INSERT INTO appointments VALUES(?,?,?,?,?,?,'confirmed',?)",
          ).run(randomUUID(), owner, doctor, date, time, member, request);
        } catch (err) {
          if (String(err.message).includes("UNIQUE"))
            return reply(409, {
              error:
                "Bác sĩ hoặc người khám đã có lịch trong khung giờ này. Vui lòng chọn giờ khác.",
            });
          throw err;
        }
        return reply(201, list(owner));
      }
      if (
        url.pathname.startsWith("/api/appointments/") &&
        req.method === "DELETE"
      ) {
        const result = db
          .prepare(
            "UPDATE appointments SET status='cancelled' WHERE id=? AND owner=? AND (date||'T'||time)>?",
          )
          .run(
            url.pathname.split("/").pop(),
            owner,
            new Date(Date.now() + zoneOffset).toISOString().slice(0, 16),
          );
        return result.changes
          ? reply(200, list(owner))
          : reply(404, { error: "Lịch hẹn không tồn tại hoặc đã qua." });
      }
      return reply(404, { error: "Không tìm thấy." });
    } catch {
      return reply(500, { error: "Máy chủ chưa thể xử lý yêu cầu." });
    }
  }
  return { handler, close: () => db.close() };
}
function localApi() {
  const fs = require("node:fs"),
    path = require("node:path");
  const dir =
    process.env.MEDCARE_DATA_DIR || path.join(__dirname, "..", ".medcare");
  fs.mkdirSync(dir, { recursive: true });
  return createApi(path.join(dir, "booking.sqlite"));
}
module.exports = { createApi, localApi, dateKey };
