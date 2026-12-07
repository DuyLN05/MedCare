const {randomUUID,randomBytes}=require("node:crypto");
const {deposits}=require("./deposits.cjs");
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const paymentWindow=15*60*1000;
const visitStart=v=>Date.parse(v.date+"T"+v.time+":00+07:00");

function payments(db,canBook){
  // The original table definition is also the input to the deposit migration.
  db.exec(`CREATE TABLE IF NOT EXISTS payments(appointment TEXT PRIMARY KEY REFERENCES appointments(id),ref TEXT UNIQUE NOT NULL,
    amount INTEGER NOT NULL,state TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,
    gatewayNo TEXT UNIQUE,refundRequest TEXT,eligible INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS payment_events(id INTEGER PRIMARY KEY,ref TEXT NOT NULL,actor TEXT NOT NULL,event TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS payment_reads(owner TEXT,notice TEXT,PRIMARY KEY(owner,notice));
    CREATE UNIQUE INDEX IF NOT EXISTS payment_doctor_slot ON appointments(doctor,date,time)
      WHERE status IN ('awaiting_payment','pending','confirmed','in_progress');
    CREATE UNIQUE INDEX IF NOT EXISTS payment_member_slot ON appointments(owner,member,date,time)
      WHERE status IN ('awaiting_payment','pending','confirmed','in_progress');`);
  const deposit=deposits(db);
  const current=id=>db.prepare("SELECT * FROM payments WHERE appointment=? AND current=1").get(id);
  const byRef=ref=>db.prepare("SELECT * FROM payments WHERE ref=?").get(ref);
  const log=(ref,actor,event)=>db.prepare("INSERT INTO payment_events(ref,actor,event,created) VALUES(?,?,?,?)").run(ref,actor,event,Date.now());
  function transaction(fn){
    db.exec("BEGIN IMMEDIATE");
    try{const result=fn();db.exec("COMMIT");return result}catch(e){db.exec("ROLLBACK");throw e}
  }
  function reserve(id,insured){
    const {amount,reviewHours}=deposit.policy();
    db.prepare("INSERT INTO deposit_orders(appointment,amount,insured,reviewHours) VALUES(?,?,?,?)").run(id,amount,Number(insured),reviewHours);
  }
  function approve(v){
    if(!deposit.order(v.id) || current(v.id)?.state==="paid")return "confirmed";
    db.prepare("UPDATE deposit_orders SET expires=? WHERE appointment=?").run(Date.now()+paymentWindow,v.id);
    return "awaiting_payment";
  }
  function closeAttempt(p,state,actor){
    if(p?.state!=="processing")return;
    db.prepare("UPDATE mock_attempts SET outcome=?,finished=? WHERE ref=?").run(state,Date.now(),p.ref);
    db.prepare("UPDATE payments SET state=? WHERE ref=?").run(state,p.ref);
    log(p.ref,actor,state);
  }
  function expire(){
    const overdue=db.prepare(`SELECT o.appointment FROM deposit_orders o JOIN appointments a ON a.id=o.appointment
      WHERE a.status='awaiting_payment' AND o.expires<=?`);
    if(!overdue.get(Date.now()))return;
    transaction(()=>{
      for(const {appointment:id} of overdue.all(Date.now())){
        closeAttempt(current(id),"expired","system");
        db.prepare("UPDATE appointments SET status='cancelled' WHERE id=?").run(id);
        log(id,"system","hold_expired");
      }
    });
  }
  const historySql=`SELECT p.ref,p.amount,p.state,p.refundAmount,p.created,m.finished,
    COALESCE(m.method,CASE WHEN p.ref LIKE 'demo-%' THEN 'Mock Payment' ELSE 'Lịch sử trước nâng cấp' END) AS method,
    COALESCE(m.outcome,p.state) AS outcome FROM payments p LEFT JOIN mock_attempts m ON m.ref=p.ref`;
  function info(v){
    const order=deposit.order(v.id),p=current(v.id);
    const attempts=db.prepare(historySql+" WHERE p.appointment=? ORDER BY p.created DESC,p.rowid DESC").all(v.id);
    if(!order && !attempts.length)return null;
    const expired=v.status==="cancelled" && db.prepare("SELECT 1 FROM payment_events WHERE ref=? AND event='hold_expired'").get(v.id);
    return {simulated:p?p.ref.startsWith("demo-"):!!order,deposit:!!order,ref:p?.ref??"",amount:order?.amount??attempts[0].amount,
      state:expired?"expired":p?.state??(v.status==="cancelled"||v.status==="declined"?"cancelled":"due"),
      expires:order?.expires??0,reviewHours:order?.reviewHours,cancelRequested:!!order?.cancelRequested,
      insured:!!order?.insured,refundAmount:p?.refundAmount??0,bill:deposit.bill(v.id),attempts};
  }
  function owned(id,owner){
    const v=db.prepare("SELECT * FROM clinic_visits WHERE id=? AND owner=?").get(id,owner);
    if(!v)fail(404,"Không tìm thấy lịch hẹn của bạn.");
    return v;
  }
  function payable(v){
    const o=deposit.order(v.id);
    if(v.status!=="awaiting_payment" || !o?.expires || o.expires<=Date.now())
      fail(409,"Lịch chưa được duyệt hoặc đã hết hạn thanh toán.");
    return o;
  }
  function checkout(id,owner){
    return transaction(()=>{
      const o=payable(owned(id,owner)),p=current(id);
      if(p?.state==="processing"){
        const active=db.prepare("SELECT ref,ticket FROM mock_attempts WHERE ref=? AND outcome IS NULL").get(p.ref);
        if(active)return active;
      }
      if(p && !["failed","cancelled"].includes(p.state))fail(409,"Giao dịch đã đóng.");
      if(p)db.prepare("UPDATE payments SET current=0 WHERE ref=?").run(p.ref);
      const ref="demo-"+randomUUID().replaceAll("-",""),ticket=randomBytes(32).toString("hex");
      db.prepare("INSERT INTO payments(ref,appointment,amount,state,created,expires) VALUES(?,?,?,'processing',?,?)").run(ref,id,o.amount,Date.now(),o.expires);
      db.prepare("INSERT INTO mock_attempts(ref,ticket) VALUES(?,?)").run(ref,ticket);
      log(ref,owner,"processing");
      return {ref,ticket};
    });
  }
  function resolve(id,owner,data){
    const {ref,ticket,outcome}=data??{},states={success:"paid",failure:"failed",cancel:"cancelled"};
    if(typeof ref!=="string" || typeof ticket!=="string" || typeof outcome!=="string" || !Object.hasOwn(states,outcome))fail(400,"Phiên hoặc kết quả mô phỏng không hợp lệ.");
    transaction(()=>{
      const v=owned(id,owner),p=byRef(ref);
      const session=db.prepare("SELECT outcome FROM mock_attempts WHERE ref=? AND ticket=?").get(ref,ticket);
      if(!p || p.appointment!==id || !session)fail(403,"Phiên thanh toán không hợp lệ.");
      const state=states[outcome];
      if(session.outcome===state)return;
      if(session.outcome || !p.current || p.state!=="processing")fail(409,"Giao dịch đã kết thúc.");
      payable(v);
      if(state==="paid" && !canBook(v))fail(409,"Ca khám hiện không đủ điều kiện. Vui lòng liên hệ trợ lý.");
      closeAttempt(p,state,owner);
      if(state==="paid")db.prepare("UPDATE appointments SET status='confirmed' WHERE id=?").run(id);
    });
  }
  // Patient and assistant entry points hold a write transaction, including the refund decision.
  function cancelVisit(v,actor,staff=false){
    const o=deposit.order(v.id),p=current(v.id);
    if(!["awaiting_payment","pending","confirmed"].includes(v.status) || (!staff && visitStart(v)<=Date.now()))
      fail(409,"Lịch không còn được hủy.");
    if(!o && v.status==="confirmed" && !staff)fail(409,"Vui lòng liên hệ phòng khám để hủy lịch cũ.");
    if(!staff && p?.state==="paid" && o && visitStart(v)-Date.now()<o.reviewHours*3600000){
      db.prepare("UPDATE deposit_orders SET cancelRequested=1 WHERE appointment=?").run(v.id);
      if(!o.cancelRequested){
        db.prepare("UPDATE proposals SET status='withdrawn' WHERE appointment=? AND status='pending'").run(v.id);
        log(p.ref,actor,"cancel_requested");
      }
      return;
    }
    if(staff && !o?.cancelRequested)fail(409,"Lịch chưa có yêu cầu hủy.");
    db.prepare("UPDATE appointments SET status='cancelled' WHERE id=?").run(v.id);
    db.prepare("UPDATE deposit_orders SET cancelRequested=0 WHERE appointment=?").run(v.id);
    closeAttempt(p,"cancelled",actor);
    queueRefund(v.id,actor);
  }
  function queueRefund(id,actor){
    const p=current(id);
    if(p?.state!=="paid" || !p.ref.startsWith("demo-"))return;
    db.prepare("UPDATE payments SET state='refund_pending',eligible=1,refundAmount=amount WHERE ref=?").run(p.ref);
    log(p.ref,actor,"refund_pending");
  }
  function refund(ref,actor){
    const p=byRef(ref);
    if(!p || !ref.startsWith("demo-"))fail(404,"Không tìm thấy khoản hoàn mô phỏng.");
    if(p.state==="refunded")return;
    if(p.state!=="refund_pending" || !p.eligible || p.refundAmount<=0)fail(409,"Chưa có khoản hoàn được ghi nhận.");
    db.prepare("UPDATE payments SET state='refunded',eligible=0 WHERE ref=?").run(ref);
    log(ref,actor,"refunded");
  }
  function report(){
    const rows=db.prepare(`SELECT p.ref,p.appointment,p.amount,p.state,p.refundAmount,p.created,o.insured,v.status AS appointmentStatus,
      v.doctor,v.date,v.time,v.patientName,b.balance FROM payments p JOIN clinic_visits v ON v.id=p.appointment
      LEFT JOIN deposit_orders o ON o.appointment=v.id LEFT JOIN visit_bills b ON b.appointment=v.id
      WHERE p.ref LIKE 'demo-%' ORDER BY p.created DESC,p.rowid DESC`).all();
    const net=rows.reduce((sum,p)=>sum+(["paid","refund_pending","refunded"].includes(p.state)?p.amount:0)-(p.state==="refunded"?p.refundAmount:0),0);
    return {rows,policy:deposit.policy(),net,events:db.prepare("SELECT * FROM payment_events ORDER BY id DESC").all()};
  }
  function setPolicy(data,actor){
    const {amount,reviewHours}=data??{};
    if(!Number.isSafeInteger(amount)||amount<1||amount>999999999 || !Number.isInteger(reviewHours)||reviewHours<0||reviewHours>720)
      fail(400,"Nhập tiền cọc và ngưỡng duyệt hủy từ 0 đến 720 giờ.");
    transaction(()=>{
      db.prepare("UPDATE deposit_policy SET amount=?,reviewHours=? WHERE id=1").run(amount,reviewHours);
      log("policy",actor,"policy:"+amount+"/"+reviewHours);
    });
  }
  return {policy:deposit.policy,reserve,approve,expire,info,checkout,resolve,report,setPolicy,queueRefund,cancelVisit,refund,
    cancel:(id,owner)=>transaction(()=>cancelVisit(owned(id,owner),owner)),
    adminRefund:(ref,actor)=>transaction(()=>refund(ref,actor)),
    settle:(ref,data,actor)=>transaction(()=>deposit.settle(byRef(ref),data,actor,log))};
}
module.exports={payments};
