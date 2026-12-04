async function readBody(req,limit=24000) {
  let size=0;const chunks=[];
  for await (const chunk of req){size+=chunk.length;if(size>limit)throw new Error("size");chunks.push(chunk)}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function clinic(db,{times,dateKey,validDate}){
 db.exec(`CREATE TABLE IF NOT EXISTS appointment_people(appointment TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS closed_hours(doctor TEXT NOT NULL,date TEXT NOT NULL,time TEXT NOT NULL,PRIMARY KEY(doctor,date,time));
  CREATE TABLE IF NOT EXISTS visit_results(appointment TEXT PRIMARY KEY,summary TEXT NOT NULL,prescription TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS appointment_doctor_date ON appointments(doctor,date,time);
  CREATE VIEW IF NOT EXISTS clinic_visits AS SELECT a.id,a.owner,a.doctor,a.date,a.time,a.member,
    CASE WHEN r.appointment IS NOT NULL THEN 'completed' ELSE a.status END AS status,
    COALESCE(p.name,CASE WHEN a.member='self' THEN u.name END,CASE WHEN a.member='self' THEN 'Người khám trên thiết bị' ELSE 'Thành viên gia đình' END) AS patientName
    FROM appointments a LEFT JOIN appointment_people p ON p.appointment=a.id
    LEFT JOIN accounts u ON u.id=a.owner LEFT JOIN visit_results r ON r.appointment=a.id;`);
 const listDoctor=db.prepare("SELECT id,doctor,date,time,status,patientName FROM clinic_visits WHERE doctor=? ORDER BY date,time,id");
 const listPatient=db.prepare("SELECT id,doctor,date,time,member,status,patientName FROM clinic_visits WHERE owner=? ORDER BY date,time,id");
 function hours(doctor,date){
   const booked=new Set(db.prepare("SELECT time FROM appointments WHERE doctor=? AND date=? AND status='confirmed'").all(doctor,date).map(r=>r.time));
   const closed=new Set(db.prepare("SELECT time FROM closed_hours WHERE doctor=? AND date=?").all(doctor,date).map(r=>r.time));
   return times.map(time=>({time,state:booked.has(time)?"booked":closed.has(time)?"closed":"open",past:Date.parse(date+"T"+time+":00+07:00")<=Date.now()}));
 }
 async function staff(req,url,doctor,reply){
   if(!doctor)return reply(403,{error:"Chức năng này dành cho bác sĩ."});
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
       if(db.prepare("SELECT 1 FROM appointments WHERE doctor=? AND date=? AND time=? AND status='confirmed'").get(doctor,date,time)){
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
 return {staff,patientResult,hours,list:owner=>listPatient.all(owner)};
}
module.exports={clinic};
