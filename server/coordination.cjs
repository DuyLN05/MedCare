const {slotMinutes,absenceGraceMinutes}=require("./working-hours.cjs");
const absenceDelay=(slotMinutes+absenceGraceMinutes)*60000;
const start = (date,time) => Date.parse(date+"T"+time+":00+07:00");

function fail(status,message) {
  throw Object.assign(new Error(message),{status});
}
async function input(req) {
  const chunks=[];
  let bytes=0;
  for await (const chunk of req) {
    bytes+=chunk.length;
    if(bytes>8192) fail(413,"Dữ liệu quá dài.");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString() || "{}") ?? {}; }
  catch { fail(400,"Dữ liệu không hợp lệ."); }
}
function coordination(db,{dateKey,validDate,practice,periods,payment}) {
  db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS proposals(
      id INTEGER PRIMARY KEY, appointment TEXT NOT NULL, previousDate TEXT NOT NULL, previousTime TEXT NOT NULL,
      date TEXT NOT NULL,time TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS appointment_proposals ON proposals(appointment,id);
    CREATE TABLE IF NOT EXISTS proposal_notice_reads(
      proposal INTEGER PRIMARY KEY REFERENCES proposals(id));
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending_proposal ON proposals(appointment) WHERE status='pending';
    CREATE TABLE IF NOT EXISTS busy_requests(id INTEGER PRIMARY KEY,doctor TEXT NOT NULL,date TEXT NOT NULL,
      time TEXT NOT NULL,reason TEXT NOT NULL,handled INTEGER NOT NULL DEFAULT 0, UNIQUE(doctor,date,time));
    CREATE TABLE IF NOT EXISTS scheduling_events(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,
      target TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TRIGGER IF NOT EXISTS invalidate_proposal AFTER UPDATE OF status ON appointments
      WHEN NEW.status NOT IN ('pending','confirmed') BEGIN
      UPDATE proposals SET status='withdrawn' WHERE appointment=NEW.id AND status='pending'; END;
    CREATE TRIGGER IF NOT EXISTS audit_booking AFTER INSERT ON appointments BEGIN
      INSERT INTO scheduling_events(actor,action,target) VALUES(NEW.owner,\'book\',NEW.id); END;
    CREATE TRIGGER IF NOT EXISTS audit_cancellation AFTER UPDATE OF status ON appointments WHEN NEW.status=\'cancelled\' AND OLD.status<>NEW.status BEGIN
      INSERT INTO scheduling_events(actor,action,target) VALUES(NEW.owner,\'cancel\',NEW.id); END;
    CREATE TRIGGER IF NOT EXISTS audit_start AFTER UPDATE OF status ON appointments WHEN NEW.status=\'in_progress\' AND OLD.status<>NEW.status BEGIN
      INSERT INTO scheduling_events(actor,action,target) SELECT account,\'start\',NEW.id FROM doctor_accounts WHERE doctor=NEW.doctor; END;
    CREATE TRIGGER IF NOT EXISTS audit_completion AFTER INSERT ON visit_results BEGIN
      INSERT INTO scheduling_events(actor,action,target) SELECT d.account,'complete',NEW.appointment
      FROM appointments a JOIN doctor_accounts d ON d.doctor=a.doctor WHERE a.id=NEW.appointment; END;
    COMMIT;`);
  const pending=db.prepare("SELECT id,date,time,reason FROM proposals WHERE appointment=? AND status='pending'");
  const lastResponse=db.prepare("SELECT id,status,date,time FROM proposals WHERE appointment=? ORDER BY id DESC LIMIT 1");
  const assigned=db.prepare("SELECT doctor FROM assistant_assignments WHERE account=? AND active=1 ORDER BY doctor");
  const event=db.prepare("INSERT INTO scheduling_events(actor,action,target) VALUES(?,?,?)");
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try { const result=fn(); db.exec("COMMIT"); return result; }
    catch(e) { db.exec("ROLLBACK"); throw e; }
  }
  transaction(()=>{
    periods.migrateLegacy();
    // Earlier versions retained confirmed status when patients chose a different slot.
    db.prepare(`UPDATE appointments AS a SET status='pending'
      WHERE a.status='confirmed' AND (a.date||'T'||a.time)>?
        AND EXISTS (SELECT 1 FROM proposals p JOIN scheduling_events e
          ON e.action='alternative' AND e.target=CAST(p.id AS TEXT)
          WHERE p.appointment=a.id AND p.status='alternative_accepted'
            AND NOT EXISTS (SELECT 1 FROM proposals newer WHERE newer.appointment=a.id AND newer.id>p.id)
            AND NOT EXISTS (SELECT 1 FROM scheduling_events c WHERE c.target=a.id AND c.action='confirm' AND c.id>e.id))
        AND NOT EXISTS (SELECT 1 FROM visit_results r WHERE r.appointment=a.id)`)
      .run(new Date(Date.now()+7*3600000).toISOString().slice(0,16));
    db.exec("UPDATE proposals SET status='alternative_requested' WHERE status='alternative_accepted'");
  });
  function future(doctor,date,time) {
    if(!validDate(date)||!practice.workTimes(doctor,date).includes(time)||start(date,time)<=Date.now()) fail(409,"Chọn khung giờ làm việc trong tương lai.");
  }
  function reason(body) {
    if(typeof body.reason!=="string" || body.reason.length>500) fail(400,"Ghi chú tối đa 500 ký tự.");
    return body.reason.trim();
  }
  function available(doctor,date,time) {
    future(doctor,date,time);
    if(!practice.hours(doctor,date).some(h=>h.time===time && h.state==="open"))
      fail(409,"Giờ đề xuất không còn trống. Lịch cũ được giữ nguyên. Vui lòng chọn giờ khác.");
  }
  function dashboard(doctor,date) {
    const visits=db.prepare(`SELECT v.id,v.patientName,v.status,v.doctor,v.date,v.time,u.email AS contact,
      EXISTS(SELECT 1 FROM closed_hours h WHERE h.doctor=v.doctor AND h.date=v.date AND h.time=v.time) AS closed
      FROM clinic_visits v LEFT JOIN accounts u ON u.id=v.owner WHERE v.doctor=? ORDER BY v.date,v.time`).all(doctor);
    return {visits:visits.map(v=>({...v,payment:payment.info(v),...practice.impact(v),proposal:pending.get(v.id),lastResponse:lastResponse.get(v.id),canAbsent:v.status==="confirmed" && start(v.date,v.time)+absenceDelay<=Date.now()})),
      hours:practice.hours(doctor,date)};
  }
  async function assistant(req,url,actor,reply) {
    if(url.pathname==="/api/assistant/doctors" && req.method==="GET")return reply(200,assigned.all(actor).map(r=>r.doctor));
    const doctor=url.searchParams.get("doctor"), date=url.searchParams.get("date");
    const path=url.pathname.slice("/api/assistant/".length);
    const body=["PUT","POST"].includes(req.method)?await input(req):{};
    const data=transaction(()=>{
      if(!assigned.all(actor).some(r=>r.doctor===doctor))fail(403,"Bác sĩ ngoài phạm vi phân công.");
      if(path==="busy" || path.startsWith("busy/"))return managePeriod(path,req.method,doctor,body,actor);
      if(!validDate(date))fail(400,"Chọn ngày trong 30 ngày tới.");
      if(req.method==="GET" && path==="schedule")return dashboard(doctor,date);
      if(req.method!=="PUT")fail(404,"Không tìm thấy thao tác.");
      if(path==="hours"){
        const {date:day,time,open}=body;
        future(doctor,day,time);
        if(typeof open!=="boolean")fail(400,"Trạng thái khung giờ không hợp lệ.");
        if(open && periods.blocks(doctor,day)(time))
          fail(409,"Giờ đã khóa theo yêu cầu báo bận.");
        const change=open?db.prepare("DELETE FROM closed_hours WHERE doctor=? AND date=? AND time=?").run(doctor,day,time):
          db.prepare("INSERT OR IGNORE INTO closed_hours VALUES(?,?,?)").run(doctor,day,time);
        if(change.changes)event.run(actor,path,doctor+"/"+day+"/"+time);
      } else {
        const match=/^appointments\/([\w-]+)\/(confirm|decline|absent|propose|cancel|refund)$/.exec(path);
        if(!match)fail(404,"Không tìm thấy thao tác.");
        const [,id,action]=match,visit=db.prepare("SELECT * FROM clinic_visits WHERE doctor=? AND id=?").get(doctor,id);
        if(!visit)fail(404,"Không tìm thấy lịch của bác sĩ.");
        if(body.previousDate!==undefined && (body.previousDate!==visit.date || body.previousTime!==visit.time))fail(409,"Lịch đã đổi giờ. Hãy làm mới trước khi tiếp tục.");
        if(!["cancel","refund"].includes(action) && db.prepare("SELECT 1 FROM deposit_orders WHERE appointment=? AND cancelRequested=1").get(id))
          fail(409,"Cần xử lý yêu cầu hủy trước.");
        if(action==="cancel")payment.cancelVisit(visit,actor,true);
        else if(action==="refund"){
          const ref=db.prepare("SELECT ref FROM payments WHERE appointment=? AND current=1").get(id)?.ref;
          if(!ref)fail(404,"Không tìm thấy khoản hoàn.");
          payment.refund(ref,actor);
        }else if(action==="propose"){
          if(!["pending","confirmed"].includes(visit.status))fail(409,"Lịch không còn cho phép đổi giờ.");
          available(doctor,body.date,body.time);
          const note=reason(body),old=pending.get(id);
          if(old?.date!==body.date || old?.time!==body.time || old?.reason!==note){
            const previous=lastResponse.get(id)?.id ?? null;
            if(body.previousProposalId!==previous)fail(409,"Đề nghị đã thay đổi. Hãy làm mới lịch trước khi gửi.");
            db.prepare("UPDATE proposals SET status='replaced' WHERE appointment=? AND status='pending'").run(id);
            db.prepare("INSERT INTO proposals(appointment,previousDate,previousTime,date,time,actor,reason,status) VALUES(?,?,?,?,?,?,?,'pending')")
              .run(id,visit.date,visit.time,body.date,body.time,actor,note);
            event.run(actor,action,id);
          }
        } else {
          if((action==="confirm" || action==="decline") && pending.get(id))fail(409,"Đang chờ bệnh nhân phản hồi đề nghị đổi giờ.");
          const rules={confirm:["pending","confirmed"],decline:["pending","declined"],absent:["confirmed","absent"]};
          const [from,to]=rules[action];
          if(visit.status!==to && !(action==="confirm" && visit.status==="awaiting_payment")){
            if(visit.status!==from)fail(409,"Trạng thái lịch đã thay đổi.");
            if(action==="confirm")future(doctor,visit.date,visit.time);
            if(action==="decline" && start(visit.date,visit.time)<=Date.now())fail(409,"Lịch đã bắt đầu.");
            if(action==="confirm" && (practice.impact(visit).affected || periods.blocks(doctor,visit.date)(visit.time) || db.prepare("SELECT 1 FROM closed_hours WHERE doctor=? AND date=? AND time=?").get(doctor,visit.date,visit.time)))
              fail(409,"Khung giờ đã đóng. Cần điều phối.");
            if(action==="decline" && (periods.flags(visit).affected || body.reason!==undefined)){
              const note=reason(body);
              if(!note)fail(400,"Nhập lý do từ chối để bệnh nhân biết.");
              db.prepare("INSERT INTO decline_reasons VALUES(?,?)").run(id,note);
            }
            if(action==="absent" && start(visit.date,visit.time)+absenceDelay>Date.now())fail(409,"Khung giờ chưa kết thúc.");
            const status=action==="confirm"?payment.approve(visit):to;
            db.prepare("UPDATE appointments SET status=? WHERE id=?").run(status,id);
            if(action==="decline")payment.queueRefund(id,actor);
            event.run(actor,action,id);
          }
        }
      }
      return dashboard(doctor,date);
    });
    return reply(200,data);
  }
  function managePeriod(path,method,doctor,body,actor){
    const list=()=>({periods:periods.list(doctor),leadHours:periods.leadHours});
    if(path==="busy" && method==="GET")return list();
    if(path==="busy/preview" && method==="POST")return periods.preview(doctor,body,practice,Date.now()).summary;
    if(path==="busy" && method==="PUT"){
      periods.save(doctor,body,practice,actor,event);
    }else{
      const match=/^busy\/(\d+)$/.exec(path);
      if(!match || method!=="DELETE")fail(404,"Không tìm thấy thao tác.");
      periods.withdraw(doctor,match[1],actor,event);
    }
    return list();
  }
  async function respond(req,id,action,owner,reply,list) {
    const choice=action==="alternative"?await input(req):null;
    transaction(()=>{
      const p=db.prepare(`SELECT p.*,a.doctor,a.status AS visitStatus,a.date AS currentDate,a.time AS currentTime FROM proposals p
        JOIN clinic_visits a ON a.id=p.appointment WHERE p.id=? AND a.owner=?`).get(id,owner);
      if(!p)fail(404,"Không tìm thấy đề nghị.");
      if(p.status!=="pending" || !["pending","confirmed"].includes(p.visitStatus) || p.previousDate!==p.currentDate || p.previousTime!==p.currentTime)
        fail(409,"Đề nghị không còn hiệu lực.");
      if(action!=="reject"){
        const date=action==="alternative"?choice.date:p.date,time=action==="alternative"?choice.time:p.time;
        if(typeof date!=="string" || typeof time!=="string")fail(400,"Chọn ngày và giờ khám.");
        available(p.doctor,date,time);
        const status=action==="alternative"?"pending":payment.approve({id:p.appointment,date,time});
        try { db.prepare("UPDATE appointments SET date=?,time=?,status=? WHERE id=?").run(date,time,status,p.appointment); }
        catch(e){if(String(e.message).includes("UNIQUE"))fail(409,"Người khám đã có lịch ở giờ mới. Lịch cũ được giữ nguyên."); throw e;}
      }
      db.prepare("UPDATE proposals SET status=? WHERE id=?").run(action==="alternative"?"alternative_requested":action==="accept"?"accepted":"rejected",id);
      event.run(owner,action,String(id));
    });
    return reply(200,list(owner));
  }
  return {assistant,respond,pending};
}
module.exports={coordination,input};
