const { DatabaseSync } = require("node:sqlite");
const { randomUUID, createHash } = require("node:crypto");
const { profileAuth } = require("./profile-auth.cjs");
const { accounts } = require("./accounts.cjs");
const {clinic}=require("./clinic.cjs");
const {appointmentChat}=require("./chat.cjs");
const {doctorDirectory} = require("./doctor-directory.cjs");

const {times}=require("./working-hours.cjs");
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
function createApi(filename, adminConfig = {email:process.env.MEDCARE_PROFILE_ADMIN_EMAIL,verifier:process.env.MEDCARE_PROFILE_ADMIN_VERIFIER}) {
  const adminAuth = profileAuth(adminConfig);
  const db = filename instanceof DatabaseSync ? filename : new DatabaseSync(filename);
  db.exec("PRAGMA busy_timeout=5000");
  try{require("./roster-backup.cjs").backupBeforeRoster(db,filename)}catch(e){db.close();throw e}
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, doctor TEXT NOT NULL, date TEXT NOT NULL,
      time TEXT NOT NULL, member TEXT NOT NULL, status TEXT NOT NULL, request TEXT NOT NULL,
      UNIQUE(owner,request));
    BEGIN IMMEDIATE;
    UPDATE appointments SET status='confirmed' WHERE status='checked_in';
    DROP INDEX IF EXISTS active_doctor_slot;
    DROP INDEX IF EXISTS active_member_slot;
    CREATE UNIQUE INDEX IF NOT EXISTS occupied_doctor_slot ON appointments(doctor,date,time) WHERE status IN ('pending','confirmed','in_progress');
    CREATE UNIQUE INDEX IF NOT EXISTS occupied_member_slot ON appointments(owner,member,date,time) WHERE status IN ('pending','confirmed','in_progress');
    DROP INDEX IF EXISTS doctor_slot;
    DROP INDEX IF EXISTS member_slot;
    COMMIT;
  `);
  const auth = accounts(db, adminConfig.email, adminAuth.login);
  const chat = appointmentChat(db);
  const periods=require("./busy-periods.cjs").busyPeriods(db,{dateKey,validDate});
  const practice=clinic(db,{times,dateKey,validDate,periods,official:(...args)=>roster.official(...args),coverage:(...args)=>roster.coverage(...args)});
  const directory=doctorDirectory(db,practice);
  const payment=require("./payments.cjs").payments(db,directory);
  const roster=require('./roster.cjs').roster(db,{directory,periods,dateKey,validDate});
  const flow=require("./coordination.cjs").coordination(db,{dateKey,validDate,practice,periods});
  const list=owner=>practice.list(owner).map(v=>({...v,payment:payment.info(v.id),...practice.impact(v),declineReason:v.status==="declined"?db.prepare("SELECT reason FROM decline_reasons WHERE appointment=?").get(v.id)?.reason:undefined,proposal:flow.pending.get(v.id) ?? null}));
  db.exec("CREATE TABLE IF NOT EXISTS staffing_notice_reads(appointment TEXT PRIMARY KEY REFERENCES appointments(id),date TEXT NOT NULL,time TEXT NOT NULL)");
  function staffingNotice(owner){
    for(const v of db.prepare("SELECT id,date,time,doctor,patientName,status FROM clinic_visits WHERE owner=? AND date>=? AND status IN ('pending','confirmed') ORDER BY date,time").all(owner,dateKey())){
      if(!practice.impact(v).affected){
        db.prepare("DELETE FROM staffing_notice_reads WHERE appointment=?").run(v.id);continue;
      }
      if(!db.prepare("SELECT 1 FROM staffing_notice_reads WHERE appointment=? AND date=? AND time=?").get(v.id,v.date,v.time))
        return {id:"staffing-"+v.id,kind:"affected",doctor:v.doctor,date:v.date,time:v.time,patientName:v.patientName};
    }
    return null;
  }
  const slots=(doctor,date)=>practice.hours(doctor,date).map(s=>({time:s.time,available:s.state==="open" && !s.past}));
  const canConfirmPayment=v=>directory.active(v.doctor) && practice.hours(v.doctor,v.date).some(h=>h.time===v.time && !h.past && h.state==="booked");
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
      payment.expire();
      if(req.method==="GET" && url.pathname==="/api/payments/return"){
        res.writeHead(303,{Location:"/#appointments","Cache-Control":"no-store","Referrer-Policy":"no-referrer"});res.end();return;
      }
      if(req.method==="GET" && url.pathname==="/api/payments/ipn")
        return reply(200,payment.ipn(url.searchParams,canConfirmPayment));
      if (url.pathname.startsWith("/api/auth/"))
        return await auth.handle(req, url.pathname, reply);
      if (url.pathname.startsWith("/api/admin/")) {
        if (!await adminAuth.authorize(req,url.pathname,reply)) return;
        if(url.pathname==="/api/admin/payments" && req.method==="GET")return reply(200,payment.report());
        const reconcile=/^\/api\/admin\/payments\/([a-f0-9]{32})\/reconcile$/.exec(url.pathname);
        if((url.pathname==="/api/admin/payments/fee" && req.method==="PUT") || (reconcile && req.method==="POST")){
          const chunks=[];let bytes=0;
          for await(const chunk of req){bytes+=chunk.length;if(bytes>2048)return reply(413,{error:"Dữ liệu quá dài."});chunks.push(chunk)}
          let data;try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{return reply(400,{error:"Dữ liệu không hợp lệ."})}
          if(reconcile){payment.settleRefund(reconcile[1],data,adminConfig.email);return reply(200,{ok:true})}
          payment.setFee(data?.doctor,data?.amount,adminConfig.email);return reply(200,{ok:true});
        }
        const refund=/^\/api\/admin\/payments\/((?:demo-)?[a-f0-9]{32})\/refund$/.exec(url.pathname);
        if(refund && req.method==="POST"){await payment.refund(refund[1],adminConfig.email,req.socket.localAddress);return reply(200,{ok:true})}
        if(['/api/admin/staffing','/api/admin/roster'].includes(url.pathname))return await roster.route(req,url,'admin',adminConfig.email,null,reply);
        const collection=url.pathname==="/api/admin/profiles";
        if (collection && req.method==="GET") return reply(200,{titles:directory.titles,specialties:directory.specialties,profiles:directory.list()});
        const id=url.pathname.match(/^\/api\/admin\/profiles\/([\w-]+)$/)?.[1];
        if ((collection && req.method==="POST") || (id && ["PUT","DELETE"].includes(req.method)))
          return await directory.mutate(req,id,reply);
        return reply(404,{error:"Không tìm thấy hồ sơ hoặc chức năng."});
      }
      const portrait=url.pathname.match(/^\/api\/doctor-images\/([\w-]+)$/);
      if (req.method==="GET" && portrait) return directory.photo(req,res,portrait[1]);
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      const named = /^mc_[a-f0-9]{64}$/.test(token);
      if (!named && !/^[a-f0-9]{64}$/.test(token))
        return reply(401, { error: "Phiên làm việc không hợp lệ." });
      const owner = named
        ? auth.owner(token)
        : createHash("sha256").update(token).digest("hex");
      if (!owner) return reply(401, { error: "Phiên đăng nhập đã kết thúc." });
      const doctorId=named?db.prepare("SELECT doctor FROM doctor_accounts WHERE account=?").get(owner)?.doctor:null;
      if (url.pathname === "/api/directory" && req.method === "GET") return reply(200,directory.list());
      if (url.pathname === "/api/doctor-ratings" && req.method === "GET")
        return reply(200,db.prepare(`SELECT a.doctor AS id,COUNT(*) AS count,SUM(r.stars) AS total
          FROM visit_reviews r JOIN appointments a ON a.id=r.appointment GROUP BY a.doctor`).all());
      if (url.pathname === "/api/doctor-profiles" && req.method === "GET")
        return reply(200,db.prepare("SELECT doctor AS id,name,title,years,bio,version FROM doctor_profiles").all());
      const assistant=named && db.prepare("SELECT 1 FROM assistant_accounts WHERE account=?").get(owner);
      if(url.pathname.startsWith("/api/assistant/")) {
        if(!assistant)return reply(403,{error:"Cần tài khoản trợ lý."});
        if(['/api/assistant/roster','/api/assistant/roster/alerts'].includes(url.pathname))return await roster.route(req,url,'assistant',owner,null,reply);
        return await flow.assistant(req,url,owner,reply);
      }
      if(assistant)return reply(403,{error:"Chức năng ngoài phạm vi điều phối."});
      const conversation = /^\/api\/appointments\/([a-zA-Z0-9-]+)\/messages$/.exec(url.pathname);
      if (["/api/chat/unread","/api/chat/inbox"].includes(url.pathname)) return await chat(req,url,null,owner,doctorId,reply);
      if (conversation) return await chat(req,url,conversation[1],owner,doctorId,reply);
      if(["/api/doctor/roster","/api/doctor/roster/alerts","/api/doctor/roster/preview"].includes(url.pathname) && doctorId)return await roster.route(req,url,"doctor",owner,doctorId,reply);
      if(url.pathname.startsWith("/api/doctor/"))return await practice.staff(req,url,doctorId,reply);
      if(doctorId)return reply(403,{error:"Hãy sử dụng không gian bác sĩ."});
      if (url.pathname === "/api/session" && req.method === "POST") {
        if (named) return reply(200, list(owner));
        db.exec("BEGIN IMMEDIATE");
        try {
          const added = db
            .prepare("INSERT OR IGNORE INTO sessions(id) VALUES(?)")
            .run(owner).changes;
          if (added && directory.active("chau") && !payment.fee("chau")) {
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
      const responsePath=/^\/api\/proposals\/(\d+)\/(accept|reject|alternative)$/.exec(url.pathname);
      if(responsePath && req.method==="PUT")return await flow.respond(req,responsePath[1],responsePath[2],owner,reply,list);
      if(url.pathname==="/api/payment-quote" && req.method==="GET")return reply(200,{simulated:payment.demo,amount:payment.fee(url.searchParams.get("doctor")||"")});
      const simulation=/^\/api\/payments\/([\w-]+)\/simulate\/(success|failure|timeout)$/.exec(url.pathname);
      if(simulation && req.method==="POST"){
        payment.simulate(simulation[1],owner,simulation[2],canConfirmPayment);
        return reply(200,list(owner));
      }
      const payPath=/^\/api\/payments\/([\w-]+)\/(checkout|refund)$/.exec(url.pathname);
      if(payPath && req.method==="POST"){
        if(payPath[2]==="checkout")return reply(200,payment.checkout(payPath[1],owner,req.socket.remoteAddress));
        payment.requestRefund(payPath[1],owner);return reply(200,list(owner));
      }
      const resultPath=/^\/api\/appointments\/([a-zA-Z0-9-]+)\/result$/.exec(url.pathname);
      const reviewPath=/^\/api\/appointments\/([a-zA-Z0-9-]+)\/review$/.exec(url.pathname);
      if (reviewPath && req.method==="PUT") return await practice.review(req,reviewPath[1],owner,(status,data)=>reply(status,status===200?list(owner):data));
      const noticePath = /^\/api\/(?:reschedule-notices|appointment-notices)(?:\/(\d+))?$/.exec(url.pathname);
      const combined = url.pathname.startsWith("/api/appointment-notices");
      const paymentRead=/^\/api\/appointment-notices\/(payment-\d+|remind-(?:day|hour)-[\w-]+)$/.exec(url.pathname);
      if(paymentRead && req.method==="DELETE")db.prepare("INSERT OR IGNORE INTO payment_reads VALUES(?,?)").run(owner,paymentRead[1]);
      const proposalRead=/^\/api\/appointment-notices\/proposal-(\d+)$/.exec(url.pathname);
      if(proposalRead && req.method==="DELETE")
        db.prepare(`INSERT OR IGNORE INTO proposal_notice_reads(proposal) SELECT p.id FROM proposals p
          JOIN appointments a ON a.id=p.appointment WHERE p.id=? AND a.owner=?`).run(proposalRead[1],owner);
      const decision=/^\/api\/appointment-notices\/decision-(\d+)$/.exec(url.pathname);
      if(decision && req.method==="DELETE")
        db.prepare("DELETE FROM appointment_decisions WHERE owner=? AND id=?").run(owner,decision[1]);
      const affected=/^\/api\/appointment-notices\/staffing-([\w-]+)$/.exec(url.pathname);
      if(affected && req.method==="DELETE"){
        db.prepare("INSERT OR REPLACE INTO staffing_notice_reads SELECT id,date,time FROM appointments WHERE owner=? AND id=?").run(owner,affected[1]);
      }
      const completion = /^\/api\/appointment-notices\/completed-(\d+)$/.exec(url.pathname);
      if (completion && req.method === "DELETE") {
        db.prepare("DELETE FROM completion_notices WHERE owner=? AND id=?").run(owner, completion[1]);
      }
      if (((affected || completion || decision || proposalRead || paymentRead) && req.method==="DELETE") || (noticePath && ((!noticePath[1] && req.method === "GET") || (noticePath[1] && req.method === "DELETE")))) {
        if (noticePath?.[1]) db.prepare("DELETE FROM reschedule_notices WHERE owner=? AND id=?").run(owner,noticePath[1]);
        const next = db.prepare(`SELECT n.id,n.previousDate,n.previousTime,n.date,n.time,v.doctor,v.patientName
          FROM reschedule_notices n JOIN clinic_visits v ON v.id=n.appointment
          WHERE n.owner=? ORDER BY n.id LIMIT 1`).get(owner);
        if (!combined) return reply(200,next ?? null);
        const proposal=db.prepare(`SELECT 'proposal-' || p.id AS id, 'proposal' AS kind,p.id AS proposalId,
          p.previousDate,p.previousTime,p.date,p.time,p.reason,v.patientName,v.doctor
          FROM proposals p JOIN clinic_visits v ON v.id=p.appointment
          WHERE v.owner=? AND p.status='pending' AND v.status IN ('pending','confirmed')
          AND v.date=p.previousDate AND v.time=p.previousTime
          AND NOT EXISTS(SELECT 1 FROM proposal_notice_reads r WHERE r.proposal=p.id)
          ORDER BY p.id LIMIT 1`).get(owner);
        if(proposal) return reply(200,proposal);
        const finance=db.prepare(`SELECT 'payment-'||e.id AS id,'payment' AS kind,e.event,p.amount,p.ref,v.date,v.time,v.patientName,v.doctor
          FROM payment_events e JOIN payments p ON p.ref=e.ref JOIN clinic_visits v ON v.id=p.appointment
          WHERE v.owner=? AND e.event IN ('paid','failed','expired','refund_pending','refunded')
          AND NOT EXISTS(SELECT 1 FROM payment_reads r WHERE r.owner=v.owner AND r.notice='payment-'||e.id)
          ORDER BY e.id LIMIT 1`).get(owner);
        if(finance)return reply(200,finance);
        const reminder=db.prepare(`WITH upcoming AS (SELECT v.*,unixepoch(v.date||'T'||v.time||':00+07:00')*1000-? AS remaining
          FROM clinic_visits v WHERE v.owner=? AND v.status='confirmed'), reminders AS
          (SELECT 'remind-'||(CASE WHEN remaining<=3600000 THEN 'hour' ELSE 'day' END)||'-'||id||'-'||replace(date,'-','')||replace(time,':','') AS notice,*
           FROM upcoming WHERE remaining>0 AND remaining<=86400000)
          SELECT notice AS id,'reminder' AS kind,remaining,date,time,patientName,doctor FROM reminders
          WHERE NOT EXISTS(SELECT 1 FROM payment_reads r WHERE r.owner=reminders.owner AND r.notice=reminders.notice)
          ORDER BY remaining LIMIT 1`).get(Date.now(),owner);

        if (next) return reply(200,{...next,kind:"rescheduled"});
        const done = db.prepare(`SELECT 'completed-' || n.id AS id, 'completed' AS kind,
          v.date,v.time,v.doctor,v.patientName,v.id AS appointment FROM completion_notices n
          JOIN clinic_visits v ON v.id=n.appointment WHERE n.owner=? ORDER BY n.id LIMIT 1`).get(owner);
        const priorityNotice=done ?? staffingNotice(owner);
        if(priorityNotice) return reply(200,priorityNotice);
        const decisionNotice=db.prepare(`SELECT 'decision-' || n.id AS id,n.kind,n.date,n.time,
          v.patientName,v.doctor,r.reason FROM appointment_decisions n
          JOIN clinic_visits v ON v.id=n.appointment
          LEFT JOIN decline_reasons r ON r.appointment=n.appointment AND n.kind='declined'
          WHERE n.owner=? ORDER BY n.id LIMIT 1`).get(owner);
        return reply(200,decisionNotice ?? reminder ?? null);
      }
      if(resultPath && req.method==="GET")return practice.patientResult(resultPath[1],owner,reply);
      if (url.pathname === "/api/appointments" && req.method === "GET")
        return reply(200, list(owner));
      if (url.pathname === "/api/slots" && req.method === "GET") {
        const doctor = url.searchParams.get("doctor"),
          date = url.searchParams.get("date");
        if (!directory.active(doctor) || !validDate(date))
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
          !directory.active(doctor) ||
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
          if(!practice.workTimes(doctor,date).includes(time)){db.exec("ROLLBACK");return reply(409,{error:"Ca chưa được công bố hoặc đã đóng."})}
          if(!slots(doctor,date).some(slot=>slot.time===time && slot.available)){
            db.exec("ROLLBACK");return reply(409,{error:"Khung giờ này không còn nhận lịch."});
          }
          const id=randomUUID();
          const amount=payment.fee(doctor);
          if((amount || body.expectedAmount!==undefined) && body.expectedAmount!==amount){
            db.exec("ROLLBACK");return reply(409,{error:"Giá khám đã thay đổi. Vui lòng kiểm tra lại phí khám trước khi gửi."});
          }
          db.prepare("INSERT INTO appointments VALUES(?,?,?,?,?,?,?,?)").run(id,owner,doctor,date,time,member,amount?"awaiting_payment":"pending",request);
          if(amount)payment.start(id,amount,owner,Date.parse(date+"T"+time+":00+07:00"));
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
        const id=url.pathname.split("/").pop();
        if(payment.info(id)){payment.cancel(id,owner);return reply(200,list(owner))}
        const result = db
          .prepare(
            "UPDATE appointments SET status='cancelled' WHERE id=? AND owner=? AND status='pending' AND NOT EXISTS (SELECT 1 FROM visit_results WHERE appointment=appointments.id) AND (date||'T'||time)>?",
          )
          .run(
            url.pathname.split("/").pop(),
            owner,
            new Date(Date.now() + zoneOffset).toISOString().slice(0, 16),
          );
        if(!result.changes && db.prepare("SELECT 1 FROM appointments WHERE id=? AND owner=? AND status='confirmed'").get(id,owner))
          return reply(409,{error:"Phòng khám đã xác nhận lịch hẹn. Bạn không thể hủy lịch này."});
        return result.changes
          ? reply(200, list(owner))
          : reply(404, { error: "Lịch hẹn không tồn tại hoặc đã qua." });
      }
      return reply(404, { error: "Không tìm thấy." });
    } catch(e) {
      if(e.status) return reply(e.status,{error:e.message});
      return reply(500, { error: "Máy chủ chưa thể xử lý yêu cầu." });
    }
  }
  const expiryTimer=typeof filename === "string" ? setInterval(()=>{
    try{payment.expire()}catch{console.error("MedCare: chưa giải phóng được giữ chỗ hết hạn.")}
  },30000) : null;
  expiryTimer?.unref();
  return {handler,close:()=>{clearInterval(expiryTimer);db.close()}};
}
function localDatabasePath() {
  const fs = require("node:fs"),
    path = require("node:path");
  const dir =
    process.env.MEDCARE_DATA_DIR || path.join(__dirname, "..", ".medcare");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir,process.env.MEDCARE_PAYMENT_MODE==="simulation"?"payment-simulation.sqlite":"booking.sqlite");
}
function localApi(){ return createApi(localDatabasePath()); }
module.exports = { createApi, localApi, localDatabasePath, dateKey };
