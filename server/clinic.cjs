const catalog = require("../shared/catalog.json");
const {prescription:buildPrescription}=require("./prescription.cjs");
const titles = new Set(catalog.map(d => d.title));
async function readBody(req,limit=24000) {
  let size=0;const chunks=[];
  for await (const chunk of req){size+=chunk.length;if(size>limit)throw new Error("size");chunks.push(chunk)}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

// Tickets belong to one doctor's calendar day. Keep earlier issues so moving or
// cancelling a visit never hands its number to a different patient.
const issueTicket = `
  INSERT INTO appointment_queue(appointment,doctor,date,queueNumber)
  VALUES(NEW.id,NEW.doctor,NEW.date,(
    SELECT coalesce(max(queueNumber),0)+1 FROM appointment_queue
    WHERE doctor=NEW.doctor AND date=NEW.date
  ))
  ON CONFLICT(appointment,doctor,date) DO NOTHING;`;

function clinic(db,{times,dateKey,validDate,periods,official,coverage}){
 db.exec(`CREATE TABLE IF NOT EXISTS agreed_work_periods(doctor TEXT NOT NULL, weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
    first_slot TEXT NOT NULL, last_slot TEXT NOT NULL, PRIMARY KEY(doctor,weekday,first_slot));
  CREATE TABLE IF NOT EXISTS appointment_people(appointment TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS appointment_notes(appointment TEXT PRIMARY KEY, note TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS doctor_visit_notes(appointment TEXT PRIMARY KEY, note TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS doctor_profiles(doctor TEXT PRIMARY KEY,name TEXT NOT NULL,title TEXT NOT NULL,
    years INTEGER NOT NULL,bio TEXT NOT NULL,version INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS closed_hours(doctor TEXT NOT NULL,date TEXT NOT NULL,time TEXT NOT NULL,PRIMARY KEY(doctor,date,time));
  CREATE TABLE IF NOT EXISTS visit_results(appointment TEXT PRIMARY KEY,summary TEXT NOT NULL,prescription TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS prescription_details(appointment TEXT PRIMARY KEY REFERENCES visit_results(appointment),items TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS visit_reviews(
    appointment TEXT PRIMARY KEY REFERENCES visit_results(appointment),
    stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), comment TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reschedule_notices(
    id INTEGER PRIMARY KEY AUTOINCREMENT, appointment TEXT NOT NULL, owner TEXT NOT NULL,
    previousDate TEXT NOT NULL, previousTime TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS notices_by_owner ON reschedule_notices(owner,id);
  CREATE TABLE IF NOT EXISTS appointment_decisions(
    id INTEGER PRIMARY KEY AUTOINCREMENT, appointment TEXT NOT NULL, owner TEXT NOT NULL,
    kind TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS decisions_by_owner ON appointment_decisions(owner,id);
  CREATE TRIGGER IF NOT EXISTS notify_appointment_decision AFTER UPDATE OF status ON appointments
  WHEN OLD.status='pending' AND NEW.status IN ('confirmed','declined')
  BEGIN
    INSERT INTO appointment_decisions(appointment,owner,kind,date,time)
      VALUES(NEW.id,NEW.owner,NEW.status,NEW.date,NEW.time);
  END;
  CREATE TRIGGER IF NOT EXISTS notify_deposit_due AFTER UPDATE OF status ON appointments
  WHEN OLD.status='pending' AND NEW.status='awaiting_payment'
  BEGIN INSERT INTO appointment_decisions(appointment,owner,kind,date,time) VALUES(NEW.id,NEW.owner,'awaiting_payment',NEW.date,NEW.time); END;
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
  CREATE TABLE IF NOT EXISTS appointment_queue(
    appointment TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    doctor TEXT NOT NULL, date TEXT NOT NULL, queueNumber INTEGER NOT NULL CHECK(queueNumber>0),
    PRIMARY KEY(appointment,doctor,date), UNIQUE(doctor,date,queueNumber));
  CREATE TRIGGER IF NOT EXISTS queue_on_booking AFTER INSERT ON appointments
    BEGIN ${issueTicket} END;
  CREATE TRIGGER IF NOT EXISTS queue_on_reschedule AFTER UPDATE OF doctor,date ON appointments
    WHEN OLD.doctor<>NEW.doctor OR OLD.date<>NEW.date
    BEGIN ${issueTicket} END;
  -- Assign existing visits once in original insertion order, after any issued numbers.
  INSERT INTO appointment_queue(appointment,doctor,date,queueNumber)
    SELECT a.id,a.doctor,a.date,
      coalesce((SELECT max(q.queueNumber) FROM appointment_queue q
        WHERE q.doctor=a.doctor AND q.date=a.date),0)
      + row_number() OVER (PARTITION BY a.doctor,a.date ORDER BY a.rowid)
    FROM appointments a WHERE NOT EXISTS (
      SELECT 1 FROM appointment_queue q WHERE q.appointment=a.id AND q.doctor=a.doctor AND q.date=a.date);
  DROP VIEW IF EXISTS appointment_chat_access;
  CREATE VIEW appointment_chat_access AS
    SELECT a.id, a.owner, a.doctor, EXISTS (
      SELECT 1 FROM appointments visit
      WHERE visit.owner=a.owner AND visit.member=a.member AND visit.doctor=a.doctor
        AND (visit.status IN ('awaiting_payment','pending','confirmed','in_progress') OR
          EXISTS (SELECT 1 FROM visit_results result WHERE result.appointment=visit.id))
    ) AS canChat FROM appointments a;
  DROP VIEW IF EXISTS clinic_visits;
  CREATE VIEW clinic_visits AS SELECT a.id,a.owner,a.doctor,a.date,a.time,a.member,
    CASE WHEN a.status NOT IN ('cancelled','declined','absent') THEN q.queueNumber END AS queueNumber,
    CASE WHEN r.appointment IS NOT NULL THEN 'completed' ELSE a.status END AS status,
    COALESCE(p.name,CASE WHEN a.member='self' THEN u.name END,CASE WHEN a.member='self' THEN 'Người khám trên thiết bị' ELSE 'Thành viên gia đình' END) AS patientName
    FROM appointments a LEFT JOIN appointment_people p ON p.appointment=a.id
    LEFT JOIN accounts u ON u.id=a.owner LEFT JOIN visit_results r ON r.appointment=a.id
    LEFT JOIN appointment_queue q ON q.appointment=a.id AND q.doctor=a.doctor AND q.date=a.date;
  COMMIT;`);
 const visitQuery = `SELECT v.id,v.doctor,v.date,v.time,v.queueNumber,v.status,v.patientName,c.canChat,t.threadId,r.stars,r.comment,n.note`;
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
 function workTimes(doctor,date){return times.filter(time=>official(doctor,date,time))}
 function impact(v){
   const flags=periods.flags(v);
   if(flags.affected || !["awaiting_payment","pending","confirmed"].includes(v.status) || Date.parse(v.date+"T"+v.time+":00+07:00")<=Date.now())return flags;
   return coverage(v.doctor,v.date)(v.time)?{}:{affected:true,urgent:false};
 }
 function hours(doctor,date){
   const booked=new Set(db.prepare("SELECT time FROM appointments WHERE doctor=? AND date=? AND status IN ('awaiting_payment','pending','confirmed','in_progress')").all(doctor,date).map(r=>r.time));
   const closed=new Set(db.prepare("SELECT time FROM closed_hours WHERE doctor=? AND date=?").all(doctor,date).map(r=>r.time));
   const blocked=periods.blocks(doctor,date);
   const sufficient=coverage(doctor,date);
   return workTimes(doctor,date).map(time=>({time,busy:blocked(time),state:closed.has(time)||blocked(time)||!sufficient(time)?"closed":booked.has(time)?"booked":"open",past:Date.parse(date+"T"+time+":00+07:00")<=Date.now()}));
 }
 async function saveProfile(req,doctor,reply){
     let input;
     try { input = await readBody(req,8000); } catch { return reply(400,{error:"Thông tin hồ sơ không hợp lệ."}); }
     return writeProfile(input,doctor,reply);
 }
 function writeProfile(input,doctor,reply,writeExtras){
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
       if (writeExtras) writeExtras();
       db.exec("COMMIT");
     } catch(e) { db.exec("ROLLBACK"); throw e; }
     return reply(200,{id:doctor,name:name.trim(),title,years,bio:bio.trim(),version:version+1});
 }
 function withItems(id,result){
   const row=db.prepare("SELECT items FROM prescription_details WHERE appointment=?").get(id);
   return row?{...result,items:JSON.parse(row.items)}:result;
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
   if (url.pathname === "/api/doctor/profile" && req.method === "PUT") return saveProfile(req,doctor,reply);
   if (req.method==="PUT" && (url.pathname==="/api/doctor/hours" || /\/(confirm|decline|reschedule)$/.test(url.pathname)))
     return reply(403,{error:"Chỉ trợ lý được phân công có thể điều phối lịch."});
   if(url.pathname==="/api/doctor/appointments" && req.method==="GET")return reply(200,listDoctor.all(doctor));
   if(url.pathname==="/api/doctor/hours" && req.method==="GET"){
     const date=url.searchParams.get("date");
     if(!validDate(date))return reply(400,{error:"Chọn ngày trong 30 ngày tới."});
     return reply(200,hours(doctor,date));
   }
   const begin=/^\/api\/doctor\/appointments\/([\w-]+)\/start$/.exec(url.pathname);
   if(begin && req.method==="PUT"){
     const started=db.prepare("UPDATE appointments SET status='in_progress' WHERE doctor=? AND id=? AND status='confirmed' AND date=? AND NOT EXISTS (SELECT 1 FROM deposit_orders o WHERE o.appointment=appointments.id AND o.cancelRequested=1) AND NOT EXISTS (SELECT 1 FROM visit_results WHERE appointment=appointments.id)").run(doctor,begin[1],dateKey());
     if(!started.changes){
       const visit=db.prepare("SELECT status FROM clinic_visits WHERE doctor=? AND id=?").get(doctor,begin[1]);
       if(!visit)return reply(404,{error:"Không tìm thấy lịch khám."});
       if(visit.status!=="in_progress")return reply(409,{error:"Chỉ bắt đầu khám với lịch đã xác nhận trong ngày khám."});
     }
     return reply(200,listDoctor.all(doctor));
   }
   const match=/^\/api\/doctor\/appointments\/([a-zA-Z0-9-]+)\/(result|exam-result)$/.exec(url.pathname);
   if(match && match[2]==="result" && req.method==="GET"){
     const result=db.prepare("SELECT r.summary,r.prescription FROM visit_results r JOIN appointments a ON a.id=r.appointment WHERE a.id=? AND a.doctor=?").get(match[1],doctor);
     return result?reply(200,withItems(match[1],result)):reply(404,{error:"Chưa có kết quả cho lịch khám này."});
   }
   if(req.method!=="PUT" || !match)return reply(404,{error:"Không tìm thấy."});
   let body;try{body=await readBody(req)}catch{return reply(400,{error:"Dữ liệu không hợp lệ hoặc quá dài."})}
   const structured=match[2]==="exam-result";
   const rx=structured?buildPrescription(body):null;
   if(structured && !rx)return reply(400,{error:"Kiểm tra thuốc, số lượng và cách dùng trong đơn."});
   const summary=typeof body?.summary==="string"?body.summary.trim():"", prescription=rx?.text ?? body?.prescription ?? "";
   if(typeof summary!=="string" || !summary || summary.length>2500 || typeof prescription!=="string" || (!structured && prescription.length>2000))return reply(400,{error:"Nhập kết quả khám hợp lệ trước khi lưu."});
   db.exec("BEGIN IMMEDIATE");
   try{
     const visit=db.prepare("SELECT date,status FROM appointments WHERE id=? AND doctor=?").get(match[1],doctor);
     const existing=visit && db.prepare("SELECT summary,prescription FROM visit_results WHERE appointment=?").get(match[1]);
     if(!visit){db.exec("ROLLBACK");return reply(404,{error:"Không tìm thấy lịch khám của bạn."})}
     if(existing){
       if(existing.summary!==summary || existing.prescription!==prescription.trim() || (structured && JSON.stringify(withItems(match[1],existing).items ?? [])!==JSON.stringify(rx.items))){db.exec("ROLLBACK");return reply(409,{error:"Buổi khám đã có kết quả được xác nhận."})}
     }else{
       if(visit.status!=="in_progress" || visit.date>dateKey()){db.exec("ROLLBACK");return reply(409,{error:"Cần bắt đầu khám trước khi lưu kết quả."})}
       db.prepare("INSERT INTO visit_results VALUES(?,?,?)").run(match[1],summary,prescription.trim());
       if(structured && rx.items.length)db.prepare("INSERT INTO prescription_details VALUES(?,?)").run(match[1],JSON.stringify(rx.items));
     }
     db.exec("COMMIT");
   }catch(e){db.exec("ROLLBACK");throw e}
   return reply(200,listDoctor.all(doctor));
 }
 function patientResult(id,owner,reply){
   const result=db.prepare("SELECT r.summary,r.prescription FROM visit_results r JOIN appointments a ON a.id=r.appointment WHERE a.id=? AND a.owner=?").get(id,owner);
   return result?reply(200,withItems(id,result)):reply(404,{error:"Không tìm thấy kết quả của lịch hẹn này."});
 }
 return {workTimes,impact,staff,writeProfile,patientResult,review,hours,list:owner=>listPatient.all(owner)};
}
module.exports={clinic};
