const catalog = require("../shared/catalog.json");
const titles = new Set(catalog.map(d => d.title));
async function readBody(req,limit=24000) {
  let size=0;const chunks=[];
  for await (const chunk of req){size+=chunk.length;if(size>limit)throw new Error("size");chunks.push(chunk)}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function clinic(db,{times,dateKey,validDate}){
 db.exec(`CREATE TABLE IF NOT EXISTS appointment_people(appointment TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS appointment_notes(appointment TEXT PRIMARY KEY, note TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS doctor_visit_notes(appointment TEXT PRIMARY KEY, note TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS doctor_profiles(doctor TEXT PRIMARY KEY,name TEXT NOT NULL,title TEXT NOT NULL,
    years INTEGER NOT NULL,bio TEXT NOT NULL,version INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS closed_hours(doctor TEXT NOT NULL,date TEXT NOT NULL,time TEXT NOT NULL,PRIMARY KEY(doctor,date,time));
  CREATE TABLE IF NOT EXISTS visit_results(appointment TEXT PRIMARY KEY,summary TEXT NOT NULL,prescription TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS visit_reviews(
    appointment TEXT PRIMARY KEY REFERENCES visit_results(appointment),
    stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), comment TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reschedule_notices(
    id INTEGER PRIMARY KEY AUTOINCREMENT, appointment TEXT NOT NULL, owner TEXT NOT NULL,
    previousDate TEXT NOT NULL, previousTime TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS notices_by_owner ON reschedule_notices(owner,id);
  CREATE TABLE IF NOT EXISTS completion_notices(
    id INTEGER PRIMARY KEY AUTOINCREMENT, appointment TEXT NOT NULL UNIQUE, owner TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS completion_by_owner ON completion_notices(owner,id);
  CREATE TRIGGER IF NOT EXISTS notify_completed_visit AFTER INSERT ON visit_results
  BEGIN
    INSERT INTO completion_notices(appointment,owner)
      SELECT id,owner FROM appointments WHERE id=NEW.appointment;
  END;
  CREATE INDEX IF NOT EXISTS appointment_doctor_date ON appointments(doctor,date,time);
  CREATE INDEX IF NOT EXISTS patient_doctor_visits ON appointments(owner,member,doctor);
  CREATE VIEW IF NOT EXISTS chat_threads AS
    SELECT a.id, a.owner, a.member, a.doctor,
      (SELECT first.id FROM appointments first
       WHERE first.owner=a.owner AND first.member=a.member AND first.doctor=a.doctor
       ORDER BY first.rowid LIMIT 1) AS threadId
    FROM appointments a;
  BEGIN IMMEDIATE;
  DROP VIEW IF EXISTS appointment_chat_access;
  CREATE VIEW appointment_chat_access AS
    SELECT a.id, a.owner, a.doctor, EXISTS (
      SELECT 1 FROM appointments visit
      WHERE visit.owner=a.owner AND visit.member=a.member AND visit.doctor=a.doctor
        AND (visit.status IN ('pending','confirmed') OR
          EXISTS (SELECT 1 FROM visit_results result WHERE result.appointment=visit.id))
    ) AS canChat FROM appointments a;
  COMMIT;
  CREATE VIEW IF NOT EXISTS clinic_visits AS SELECT a.id,a.owner,a.doctor,a.date,a.time,a.member,
    CASE WHEN r.appointment IS NOT NULL THEN 'completed' ELSE a.status END AS status,
    COALESCE(p.name,CASE WHEN a.member='self' THEN u.name END,CASE WHEN a.member='self' THEN 'Người khám trên thiết bị' ELSE 'Thành viên gia đình' END) AS patientName
    FROM appointments a LEFT JOIN appointment_people p ON p.appointment=a.id
    LEFT JOIN accounts u ON u.id=a.owner LEFT JOIN visit_results r ON r.appointment=a.id;`);
 const visitQuery = `SELECT v.id,v.doctor,v.date,v.time,v.status,v.patientName,c.canChat,t.threadId,r.stars,r.comment,n.note`;
 const visitTables = ` FROM clinic_visits v JOIN appointment_chat_access c ON c.id=v.id
   JOIN chat_threads t ON t.id=v.id
   LEFT JOIN appointment_notes n ON n.appointment=v.id
   LEFT JOIN visit_reviews r ON r.appointment=v.id`;
 const listDoctor=db.prepare(visitQuery + ",d.note AS doctorNote" + visitTables + " LEFT JOIN doctor_visit_notes d ON d.appointment=v.id WHERE v.doctor=? ORDER BY v.date,v.time,v.id");
 const listPatient=db.prepare(visitQuery + ",v.member,a.request" + visitTables + " JOIN appointments a ON a.id=v.id WHERE v.owner=? ORDER BY v.date,v.time,v.id");
 async function review(req,id,owner,reply) {
   const visit = db.prepare("SELECT status FROM clinic_visits WHERE id=? AND owner=?").get(id,owner);
   if (!visit) return reply(404,{error:"Không tìm thấy lịch khám."});
   if (visit.status !== "completed") return reply(409,{error:"Chỉ có thể đánh giá sau khi bác sĩ xác nhận đã khám xong."});
   let body;
   try { body=await readBody(req,8000); } catch { return reply(400,{error:"Đánh giá không hợp lệ."}); }
   const {stars,comment=""} = body || {};
   if (!Number.isInteger(stars) || stars<1 || stars>5 || typeof comment!=="string" || comment.length>1000)
     return reply(400,{error:"Chọn từ 1 đến 5 sao và nhập tối đa 1000 ký tự nhận xét."});
   const text=comment.trim();
   const saved=db.prepare("INSERT INTO visit_reviews VALUES(?,?,?) ON CONFLICT(appointment) DO NOTHING").run(id,stars,text);
   if (!saved.changes) {
     const previous=db.prepare("SELECT stars,comment FROM visit_reviews WHERE appointment=?").get(id);
     if (previous.stars!==stars || previous.comment!==text) return reply(409,{error:"Lịch khám này đã được đánh giá."});
   }
   return reply(200,listPatient.all(owner));
 }
 function hours(doctor,date){
   const booked=new Set(db.prepare("SELECT time FROM appointments WHERE doctor=? AND date=? AND status IN ('pending','confirmed')").all(doctor,date).map(r=>r.time));
   const closed=new Set(db.prepare("SELECT time FROM closed_hours WHERE doctor=? AND date=?").all(doctor,date).map(r=>r.time));
   return times.map(time=>({time,state:booked.has(time)?"booked":closed.has(time)?"closed":"open",past:Date.parse(date+"T"+time+":00+07:00")<=Date.now()}));
 }
 async function staff(req,url,doctor,reply){
   if(!doctor)return reply(403,{error:"Chức năng này dành cho bác sĩ."});
   const notePath = /^\/api\/doctor\/appointments\/([a-zA-Z0-9-]+)\/note$/.exec(url.pathname);
   if (notePath && req.method === "PUT") {
     const id = notePath[1];
     if (!db.prepare("SELECT 1 FROM appointments WHERE id=? AND doctor=?").get(id,doctor))
       return reply(404,{error:"Không tìm thấy lịch khám của bạn."});
     let body;
     try { body = await readBody(req,16000); } catch { return reply(400,{error:"Ghi chú không hợp lệ."}); }
     if (typeof body?.note !== "string" || body.note.length > 1000 || typeof body.previous !== "string")
       return reply(400,{error:"Ghi chú của bác sĩ tối đa 1000 ký tự."});
     const text = body.note.trim();
     const saved = db.prepare(`INSERT INTO doctor_visit_notes(appointment,note) VALUES(?,?)
       ON CONFLICT(appointment) DO UPDATE SET note=excluded.note
       WHERE doctor_visit_notes.note=? OR doctor_visit_notes.note=excluded.note`).run(id,text,body.previous);
     if (!saved.changes) return reply(409,{error:"Ghi chú đã thay đổi. Mở lại lịch khám để xem bản mới."});
     return reply(200,listDoctor.all(doctor));
   }
   if (url.pathname === "/api/doctor/profile" && req.method === "PUT") {
     let input;
     try { input = await readBody(req,8000); } catch { return reply(400,{error:"Thông tin hồ sơ không hợp lệ."}); }
     const {name,title,years,bio,version} = input || {};
     if (typeof name !== "string" || !name.trim() || name.trim().length > 80 ||
         !titles.has(title) || !Number.isInteger(years) || years < 0 || years > 80 ||
         typeof bio !== "string" || bio.length > 600 || !Number.isSafeInteger(version) || version < 0)
       return reply(400,{error:"Kiểm tra họ tên, học hàm/học vị, số năm kinh nghiệm (0–80) và giới thiệu (tối đa 600 ký tự)."});
     db.exec("BEGIN IMMEDIATE");
     try {
       const existing = db.prepare("SELECT version FROM doctor_profiles WHERE doctor=?").get(doctor);
       if ((existing?.version ?? 0) !== version) {
         db.exec("ROLLBACK"); return reply(409,{error:"Hồ sơ đã thay đổi. Đóng và mở lại biểu mẫu để cập nhật."});
       }
       db.prepare(`INSERT INTO doctor_profiles VALUES(?,?,?,?,?,?) ON CONFLICT(doctor) DO UPDATE SET
         name=excluded.name,title=excluded.title,years=excluded.years,bio=excluded.bio,version=excluded.version`)
         .run(doctor,name.trim(),title,years,bio.trim(),version+1);
       db.prepare("UPDATE accounts SET name=? WHERE id=(SELECT account FROM doctor_accounts WHERE doctor=?)").run(name.trim(),doctor);
       db.exec("COMMIT");
     } catch(e) { db.exec("ROLLBACK"); throw e; }
     return reply(200,{id:doctor,name:name.trim(),title,years,bio:bio.trim(),version:version+1});
   }
   const edit = /^\/api\/doctor\/appointments\/([a-zA-Z0-9-]+)\/(reschedule|decline)$/.exec(url.pathname);
   if (edit && req.method === "PUT") {
     const [, id, action] = edit;
     let body;
     try { body = await readBody(req); } catch { return reply(400, {error: "Dữ liệu không hợp lệ."}); }
     const {date, time, previousDate, previousTime} = body || {};
     if (action === "reschedule" && (!validDate(date) || !times.includes(time) ||
         Date.parse(date + "T" + time + ":00+07:00") <= Date.now())) {
       return reply(400, {error: "Hãy chọn giờ khám mới trong tương lai."});
     }
     db.exec("BEGIN IMMEDIATE");
     try {
       const visit = db.prepare("SELECT date,time,status FROM clinic_visits WHERE id=? AND doctor=?").get(id, doctor);
       if (!visit) {
         db.exec("ROLLBACK"); return reply(404, {error: "Không tìm thấy lịch khám của bạn."});
       }
       if (visit.status === "confirmed") {
         db.exec("ROLLBACK"); return reply(409, {error: "Lịch đã được xác nhận. Chỉ có thể đổi hoặc từ chối lịch đang chờ xác nhận."});
       }
       const editable = visit.status === "pending" &&
         Date.parse(visit.date + "T" + visit.time + ":00+07:00") > Date.now();
       if (action === "decline" && visit.status === "declined" ||
           action === "reschedule" && editable && visit.date === date && visit.time === time) {
         db.exec("COMMIT"); return reply(200, listDoctor.all(doctor));
       }
       if (!editable || visit.date !== previousDate || visit.time !== previousTime) {
         db.exec("ROLLBACK"); return reply(409, {error: "Lịch đã thay đổi hoặc đã qua giờ khám. Hãy mở lại lịch."});
       }
       if (action === "decline") {
         db.prepare("UPDATE appointments SET status='declined' WHERE id=?").run(id);
       } else {
         if (!hours(doctor,date).some(h => h.time === time && h.state === "open" && !h.past)) {
           db.exec("ROLLBACK"); return reply(409, {error: "Khung giờ này không còn trống."});
         }
         db.prepare("UPDATE appointments SET date=?, time=? WHERE id=?").run(date,time,id);
         db.prepare(`INSERT INTO reschedule_notices(appointment,owner,previousDate,previousTime,date,time)
           SELECT id,owner,?,?,?,? FROM appointments WHERE id=?`).run(visit.date,visit.time,date,time,id);
       }
       db.exec("COMMIT");
     } catch (e) {
       db.exec("ROLLBACK");
       if (String(e.message).includes("UNIQUE")) return reply(409, {error: "Người khám đã có lịch trong khung giờ này."});
       throw e;
     }
     return reply(200, listDoctor.all(doctor));
   }
   const confirm = /^\/api\/doctor\/appointments\/([a-zA-Z0-9-]+)\/confirm$/.exec(url.pathname);
   if (confirm && req.method === "PUT") {
     const now = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 16);
     const visit = db.prepare("SELECT date,time,status FROM clinic_visits WHERE id=? AND doctor=?").get(confirm[1], doctor);
     if (!visit) return reply(404, {error: "Không tìm thấy lịch khám của bạn."});
     if (url.searchParams.has("date") && (visit.date !== url.searchParams.get("date") || visit.time !== url.searchParams.get("time")))
       return reply(409, {error: "Giờ hẹn đã thay đổi. Hãy mở lại lịch."});
     if (visit.status !== "confirmed") {
       const changed = db.prepare("UPDATE appointments SET status='confirmed' WHERE id=? AND doctor=? AND status='pending' AND date=? AND time=? AND (date||'T'||time)>?").run(confirm[1], doctor, visit.date, visit.time, now);
       if (!changed.changes) return reply(409, {error: "Lịch đã hủy hoặc đã qua giờ khám."});
     }
     return reply(200, listDoctor.all(doctor));
   }
   if(url.pathname==="/api/doctor/appointments" && req.method==="GET")return reply(200,listDoctor.all(doctor));
   if(url.pathname==="/api/doctor/hours" && req.method==="GET"){
     const date=url.searchParams.get("date");
     if(!validDate(date))return reply(400,{error:"Chọn ngày trong 30 ngày tới."});
     return reply(200,hours(doctor,date));
   }
   const match=/^\/api\/doctor\/appointments\/([a-zA-Z0-9-]+)\/result$/.exec(url.pathname);
   if(match && req.method==="GET"){
     const result=db.prepare("SELECT r.summary,r.prescription FROM visit_results r JOIN appointments a ON a.id=r.appointment WHERE a.id=? AND a.doctor=?").get(match[1],doctor);
     return result?reply(200,result):reply(404,{error:"Chưa có kết quả cho lịch khám này."});
   }
   if(req.method!=="PUT" || (url.pathname!=="/api/doctor/hours" && !match))return reply(404,{error:"Không tìm thấy."});
   let body;try{body=await readBody(req)}catch{return reply(400,{error:"Dữ liệu không hợp lệ hoặc quá dài."})}
   if(url.pathname==="/api/doctor/hours"){
     const {date,time,open}=body||{};
     if(!validDate(date)||!times.includes(time)||typeof open!=="boolean"||Date.parse(date+"T"+time+":00+07:00")<=Date.now())return reply(400,{error:"Hãy chọn một khung giờ trong tương lai."});
     db.exec("BEGIN IMMEDIATE");
     try{
       if(db.prepare("SELECT 1 FROM appointments WHERE doctor=? AND date=? AND time=? AND status IN ('pending','confirmed')").get(doctor,date,time)){
         db.exec("ROLLBACK");return reply(409,{error:"Khung giờ đã có người đặt."});
       }
       if(open)db.prepare("DELETE FROM closed_hours WHERE doctor=? AND date=? AND time=?").run(doctor,date,time);
       else db.prepare("INSERT OR IGNORE INTO closed_hours VALUES(?,?,?)").run(doctor,date,time);
       db.exec("COMMIT");
     }catch(e){db.exec("ROLLBACK");throw e}
     return reply(200,hours(doctor,date));
   }
   const summary=body?.summary,prescription=body?.prescription??"";
   if(typeof summary!=="string"||!summary.trim()||summary.length>2500||typeof prescription!=="string"||prescription.length>2000)return reply(400,{error:"Nhập kết quả khám hợp lệ trước khi lưu."});
   const visit=db.prepare("SELECT date,status FROM appointments WHERE id=? AND doctor=?").get(match[1],doctor);
   if(!visit)return reply(404,{error:"Không tìm thấy lịch khám của bạn."});
   if(visit.status!=="confirmed"||visit.date>dateKey())return reply(409,{error:"Chỉ ghi kết quả cho lịch còn hiệu lực từ ngày khám."});
   const saved=db.prepare(`INSERT INTO visit_results(appointment,summary,prescription)
      SELECT id,?,? FROM appointments WHERE id=? AND doctor=? AND status='confirmed'
      ON CONFLICT(appointment) DO NOTHING`).run(summary.trim(),prescription.trim(),match[1],doctor);
   if(!saved.changes){
     const old=db.prepare("SELECT summary,prescription FROM visit_results WHERE appointment=?").get(match[1]);
     if(!old||old.summary!==summary.trim()||old.prescription!==prescription.trim())return reply(409,{error:"Lịch đã thay đổi. Hãy tải lại để xem kết quả đã lưu."});
   }
   return reply(200,listDoctor.all(doctor));
 }
 function patientResult(id,owner,reply){
   const result=db.prepare("SELECT r.summary,r.prescription FROM visit_results r JOIN appointments a ON a.id=r.appointment WHERE a.id=? AND a.owner=?").get(id,owner);
   return result?reply(200,result):reply(404,{error:"Không tìm thấy kết quả của lịch hẹn này."});
 }
 return {staff,patientResult,review,hours,list:owner=>listPatient.all(owner)};
}
module.exports={clinic};
