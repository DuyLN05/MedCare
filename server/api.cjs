const { DatabaseSync } = require("node:sqlite");
const { randomUUID, createHash } = require("node:crypto");
const { accounts } = require("./accounts.cjs");
const {clinic}=require("./clinic.cjs");
const {appointmentChat}=require("./chat.cjs");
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
    BEGIN IMMEDIATE;
    CREATE UNIQUE INDEX IF NOT EXISTS active_doctor_slot ON appointments(doctor,date,time) WHERE status IN ('pending','confirmed');
    CREATE UNIQUE INDEX IF NOT EXISTS active_member_slot ON appointments(owner,member,date,time) WHERE status IN ('pending','confirmed');
    DROP INDEX IF EXISTS doctor_slot;
    DROP INDEX IF EXISTS member_slot;
    COMMIT;
  `);
  const auth = accounts(db);
  const chat = appointmentChat(db);
  const practice=clinic(db,{times,dateKey,validDate});
  const list=practice.list;
  const slots=(doctor,date)=>practice.hours(doctor,date).map(s=>({time:s.time,available:s.state==="open" && !s.past}));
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
      if (url.pathname.startsWith("/api/auth/"))
        return await auth.handle(req, url.pathname, reply);
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      const named = /^mc_[a-f0-9]{64}$/.test(token);
      if (!named && !/^[a-f0-9]{64}$/.test(token))
        return reply(401, { error: "Phiên làm việc không hợp lệ." });
      const owner = named
        ? auth.owner(token)
        : createHash("sha256").update(token).digest("hex");
      if (!owner) return reply(401, { error: "Phiên đăng nhập đã kết thúc." });
      const doctorId=named?db.prepare("SELECT doctor FROM doctor_accounts WHERE account=?").get(owner)?.doctor:null;
      if (url.pathname === "/api/doctor-ratings" && req.method === "GET")
        return reply(200,db.prepare(`SELECT a.doctor AS id,COUNT(*) AS count,SUM(r.stars) AS total
          FROM visit_reviews r JOIN appointments a ON a.id=r.appointment GROUP BY a.doctor`).all());
      if (url.pathname === "/api/doctor-profiles" && req.method === "GET")
        return reply(200,db.prepare("SELECT doctor AS id,name,title,years,bio,version FROM doctor_profiles").all());
      const conversation = /^\/api\/appointments\/([a-zA-Z0-9-]+)\/messages$/.exec(url.pathname);
      if (url.pathname === "/api/chat/unread") return await chat(req,url,null,owner,doctorId,reply);
      if (conversation) return await chat(req,url,conversation[1],owner,doctorId,reply);
      if(url.pathname.startsWith("/api/doctor/"))return await practice.staff(req,url,doctorId,reply);
      if(doctorId)return reply(403,{error:"Hãy sử dụng không gian bác sĩ."});
      if (url.pathname === "/api/session" && req.method === "POST") {
        if (named) return reply(200, list(owner));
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
                "INSERT INTO appointments VALUES(?,?,?,?,?,?,'pending','demo')",
              ).run(randomUUID(), owner, "chau", date, slot.time, "self");
          }
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
        return reply(200, list(owner));
      }
      if (
        !named &&
        !db.prepare("SELECT id FROM sessions WHERE id=?").get(owner)
      )
        return reply(401, { error: "Vui lòng kết nối lại." });
      const resultPath=/^\/api\/appointments\/([a-zA-Z0-9-]+)\/result$/.exec(url.pathname);
      const reviewPath=/^\/api\/appointments\/([a-zA-Z0-9-]+)\/review$/.exec(url.pathname);
      if (reviewPath && req.method==="PUT") return await practice.review(req,reviewPath[1],owner,reply);
      const noticePath = /^\/api\/(?:reschedule-notices|appointment-notices)(?:\/(\d+))?$/.exec(url.pathname);
      const combined = url.pathname.startsWith("/api/appointment-notices");
      const completion = /^\/api\/appointment-notices\/completed-(\d+)$/.exec(url.pathname);
      if (completion && req.method === "DELETE") {
        db.prepare("DELETE FROM completion_notices WHERE owner=? AND id=?").run(owner, completion[1]);
      }
      if ((completion && req.method === "DELETE") || (noticePath && ((!noticePath[1] && req.method === "GET") || (noticePath[1] && req.method === "DELETE")))) {
        if (noticePath?.[1]) db.prepare("DELETE FROM reschedule_notices WHERE owner=? AND id=?").run(owner,noticePath[1]);
        const next = db.prepare(`SELECT n.id,n.previousDate,n.previousTime,n.date,n.time,v.doctor,v.patientName
          FROM reschedule_notices n JOIN clinic_visits v ON v.id=n.appointment
          WHERE n.owner=? ORDER BY n.id LIMIT 1`).get(owner);
        if (!combined) return reply(200,next ?? null);
        if (next) return reply(200,{...next,kind:"rescheduled"});
        const done = db.prepare(`SELECT 'completed-' || n.id AS id, 'completed' AS kind,
          v.date,v.time,v.doctor,v.patientName FROM completion_notices n
          JOIN clinic_visits v ON v.id=n.appointment WHERE n.owner=? ORDER BY n.id LIMIT 1`).get(owner);
        return reply(200,done ?? null);
      }
      if(resultPath && req.method==="GET")return practice.patientResult(resultPath[1],owner,reply);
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
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 8192)
            return reply(413, { error: "Dữ liệu quá lớn." });
          chunks.push(chunk);
        }
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          return reply(400, { error: "Dữ liệu không hợp lệ." });
        }
        const { doctor, date, time, member, request, patientName, note = "" } = body || {};
        if (typeof note !== "string" || note.length > 1000)
          return reply(400, {error:"Ghi chú không được vượt quá 1000 ký tự."});
        if (
          (patientName!==undefined && (typeof patientName!=="string"||patientName.length>80||!patientName.trim())) ||
          !doctors.some((d) => d.id === doctor) ||
          !validDate(date) ||
          !times.includes(time) ||
          !/^[\w-]{1,64}$/.test(member || "") ||
          !/^[\w-]{8,80}$/.test(request || "")
        )
          return reply(400, { error: "Kiểm tra lại thông tin đặt lịch." });
        db.exec("BEGIN IMMEDIATE");
        try {
          if(db.prepare("SELECT id FROM appointments WHERE owner=? AND request=?").get(owner,request)){
            db.exec("COMMIT");return reply(200,list(owner));
          }
          if(Date.parse(date+"T"+time+":00+07:00")<=Date.now()||db.prepare("SELECT 1 FROM closed_hours WHERE doctor=? AND date=? AND time=?").get(doctor,date,time)){
            db.exec("ROLLBACK");return reply(409,{error:"Khung giờ này không còn nhận lịch."});
          }
          const id=randomUUID();
          db.prepare("INSERT INTO appointments VALUES(?,?,?,?,?,?,'pending',?)").run(id,owner,doctor,date,time,member,request);
          if(patientName)db.prepare("INSERT INTO appointment_people VALUES(?,?)").run(id,patientName.trim());
          if (note.trim()) db.prepare("INSERT INTO appointment_notes VALUES(?,?)").run(id,note.trim());
          db.exec("COMMIT");
        } catch(err){
          db.exec("ROLLBACK");
          if(String(err.message).includes("UNIQUE"))return reply(409,{error:"Bác sĩ hoặc người khám đã có lịch trong khung giờ này. Vui lòng chọn giờ khác."});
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
            "UPDATE appointments SET status='cancelled' WHERE id=? AND owner=? AND status IN ('pending','confirmed') AND NOT EXISTS (SELECT 1 FROM visit_results WHERE appointment=appointments.id) AND (date||'T'||time)>?",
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
function localDatabasePath() {
  const fs = require("node:fs"),
    path = require("node:path");
  const dir =
    process.env.MEDCARE_DATA_DIR || path.join(__dirname, "..", ".medcare");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "booking.sqlite");
}
function localApi(){ return createApi(localDatabasePath()); }
module.exports = { createApi, localApi, localDatabasePath, dateKey };
