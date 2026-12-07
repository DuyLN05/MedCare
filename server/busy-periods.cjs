const {createHash}=require("node:crypto");
const {slotMinutes}=require("./working-hours.cjs");
const instant=(date,time)=>Date.parse(date+"T"+time+":00+07:00");
const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const overlaps=(a,b,c,d)=>a<d && c<b;
function reject(status,message){throw Object.assign(new Error(message),{status})}

function busyPeriods(db,{dateKey,validDate}){
  const leadHours=Number(process.env.MEDCARE_BUSY_NOTICE_HOURS ?? 24);
  if(!Number.isFinite(leadHours)||leadHours<=0)throw new Error("MEDCARE_BUSY_NOTICE_HOURS phải lớn hơn 0.");
  db.exec(`CREATE TABLE IF NOT EXISTS busy_periods(
    id INTEGER PRIMARY KEY,doctor TEXT NOT NULL,date TEXT NOT NULL,startTime TEXT NOT NULL,endTime TEXT NOT NULL,
    reason TEXT NOT NULL, request TEXT NOT NULL,withdrawn INTEGER NOT NULL DEFAULT 0, UNIQUE(doctor,request));
    CREATE INDEX IF NOT EXISTS busy_by_day ON busy_periods(doctor,date,withdrawn);
    CREATE TABLE IF NOT EXISTS busy_impacts(period INTEGER NOT NULL,appointment TEXT NOT NULL,urgent INTEGER NOT NULL,
      PRIMARY KEY(period,appointment));
    CREATE INDEX IF NOT EXISTS impacts_by_visit ON busy_impacts(appointment);
    CREATE TABLE IF NOT EXISTS decline_reasons(appointment TEXT PRIMARY KEY,reason TEXT NOT NULL);`);
  const byDay=db.prepare("SELECT startTime,endTime FROM busy_periods WHERE doctor=? AND date=? AND withdrawn=0");
  const active=db.prepare("SELECT id,date,startTime,endTime FROM busy_periods WHERE doctor=? AND withdrawn=0 AND date>=? ORDER BY date,startTime,id");
  function blocks(doctor,date){
    const ranges=byDay.all(doctor,date).map(r=>[instant(date,r.startTime),instant(date,r.endTime)]);
    return time=>{
      const beginning=instant(date,time);
      return ranges.some(([a,b])=>overlaps(a,b,beginning,beginning+slotMinutes*60000));
    };
  }
  const affected=db.prepare(`SELECT MAX(i.urgent) AS urgent FROM busy_impacts i JOIN busy_periods b ON b.id=i.period
    WHERE i.appointment=? AND b.withdrawn=0 AND b.date=? AND ?<b.endTime AND time(?, '+' || ? || ' minutes')>b.startTime||':00'`);
  function flags(v){
    if(!["awaiting_payment","pending","confirmed"].includes(v.status))return {};
    const {urgent}=affected.get(v.id,v.date,v.time,v.time,slotMinutes);
    return urgent===null?{}:{affected:true,urgent:!!urgent};
  }
  function preview(doctor,body,practice,now){
    const {date,startTime,endTime}=body;
    if(!validDate(date)||typeof startTime!=="string"||typeof endTime!=="string"||!clock.test(startTime)||!clock.test(endTime)||startTime>=endTime)
      reject(400,"Chọn ngày và khoảng giờ hợp lệ theo giờ Việt Nam.");
    const a=instant(date,startTime),b=instant(date,endTime);
    if(b<=now)reject(409,"Khoảng bận đã kết thúc.");
    const intersects=time=>{const c=instant(date,time);return overlaps(a,b,c,c+slotMinutes*60000)};
    if(!practice.workTimes(doctor,date).some(intersects))reject(400,"Khoảng bận nằm ngoài lịch làm việc.");
    const visits=db.prepare("SELECT id,date,time,status,patientName FROM clinic_visits WHERE doctor=? AND date=? AND status IN ('awaiting_payment','pending','confirmed') ORDER BY time,id")
      .all(doctor,date).filter(v=>instant(date,v.time)>now && intersects(v.time))
      .map(v=>({...v,urgent:v.status==="confirmed" && instant(date,v.time)-now<leadHours*3600000}));
    const confirmed=visits.filter(v=>v.status==="confirmed").length;
    const version=createHash("sha256").update(JSON.stringify([doctor,date,startTime,endTime,visits])).digest("hex");
    return {visits,summary:{pending:visits.length-confirmed,confirmed,nearest:visits[0]??null,urgent:visits.some(v=>v.urgent),leadHours,version}};
  }
  function save(doctor,body,practice,actor,event){
    if(typeof body.request!=="string" || !/^[\w-]{8,80}$/.test(body.request))reject(400,"Thiếu mã yêu cầu báo bận.");
    const reason=body.reason??"";
    if(typeof reason!=="string" || reason.length>500)reject(400,"Lý do nội bộ tối đa 500 ký tự.");
    const existing=db.prepare("SELECT * FROM busy_periods WHERE doctor=? AND request=?").get(doctor,body.request);
    if(existing){
      if(existing.date!==body.date || existing.startTime!==body.startTime || existing.endTime!==body.endTime || existing.reason!==reason.trim())
        reject(409,"Mã yêu cầu đã dùng cho khoảng bận khác.");
      return;
    }
    const {visits,summary}=preview(doctor,body,practice,Date.now());
    if(body.version!==summary.version || (summary.urgent && body.confirmUrgent!==true))
      reject(409,"Hãy xem lại tác động và xác nhận báo bận trước khi lưu.");
    const id=db.prepare("INSERT INTO busy_periods(doctor,date,startTime,endTime,reason,request) VALUES(?,?,?,?,?,?)")
      .run(doctor,body.date,body.startTime,body.endTime,reason.trim(),body.request).lastInsertRowid;
    const add=db.prepare("INSERT INTO busy_impacts VALUES(?,?,?)");
    for(const v of visits)add.run(id,v.id,Number(v.urgent));
    event.run(actor,"busy",String(id));
  }
  function withdraw(doctor,id,actor,event){
    const found=db.prepare("SELECT withdrawn FROM busy_periods WHERE doctor=? AND id=?").get(doctor,id);
    if(!found)reject(404,"Không tìm thấy báo bận của bạn.");
    if(!found.withdrawn){
      db.prepare("UPDATE busy_periods SET withdrawn=1 WHERE id=?").run(id);
      event.run(actor,"withdraw-busy",String(id));
    }
  }
  function migrateLegacy(){
    // Chỉ nhập một lần. Giữ khóa cũ trong closed_hours vì bảng cũ không lưu nguồn khóa.
    const rows=db.prepare(`SELECT r.* FROM busy_requests r WHERE r.date>=? AND NOT EXISTS(
      SELECT 1 FROM busy_periods b WHERE b.doctor=r.doctor AND b.request='legacy:'||r.id)`).all(dateKey());
    const now=Date.now();
    for(const row of rows){
      const begin=instant(row.date,row.time);
      if(begin+slotMinutes*60000<=now)continue;
      const endTime=new Date(begin+slotMinutes*60000+7*3600000).toISOString().slice(11,16);
      const id=db.prepare("INSERT INTO busy_periods(doctor,date,startTime,endTime,reason,request) VALUES(?,?,?,?,?,?)")
        .run(row.doctor,row.date,row.time,endTime,row.reason,"legacy:"+row.id).lastInsertRowid;
      if(begin>now){
        const visits=db.prepare("SELECT id,status FROM clinic_visits WHERE doctor=? AND date=? AND time=? AND status IN ('awaiting_payment','pending','confirmed')").all(row.doctor,row.date,row.time);
        for(const v of visits)db.prepare("INSERT INTO busy_impacts VALUES(?,?,?)").run(id,v.id,Number(v.status==="confirmed" && begin-now<leadHours*3600000));
      }
    }
  }
  return {blocks,flags,preview,save,withdraw,migrateLegacy,list:doctor=>active.all(doctor,dateKey()),leadHours};
}
module.exports={busyPeriods};
