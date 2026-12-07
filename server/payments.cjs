const {createHmac, timingSafeEqual, randomUUID}=require("node:crypto");
const gateway="https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
const apiUrl="https://sandbox.vnpayment.vn/merchant_webapi/api/transaction";
const stamp=ms=>new Date(ms+7*3600000).toISOString().slice(0,19).replace(/\D/g,"");
const sign=(key,data)=>createHmac("sha512",key).update(data).digest("hex");
function matches(hash,expected){
  return typeof hash==="string" && /^[a-f0-9]{128}$/i.test(hash) && timingSafeEqual(Buffer.from(hash,"hex"),Buffer.from(expected,"hex"));
}
function query(fields){
  const entries=Object.entries(fields).sort(([a],[b])=>a<b?-1:a>b?1:0);
  return new URLSearchParams(entries).toString();
}
function fail(status,message){throw Object.assign(new Error(message),{status})}
function payments(db, directory, config=process.env){
  const demo=config.MEDCARE_PAYMENT_MODE==="simulation";
  const terminal=config.VNP_TMN_CODE,key=config.VNP_HASH_SECRET,origin=config.MEDCARE_PUBLIC_ORIGIN;
  const ready=!demo && Boolean(terminal && key && /^https:\/\/[\w.-]+(?::\d+)?$/.test(origin||""));
  db.exec(`CREATE TABLE IF NOT EXISTS visit_fees(doctor TEXT PRIMARY KEY,amount INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS payments(appointment TEXT PRIMARY KEY REFERENCES appointments(id),ref TEXT UNIQUE NOT NULL,
      amount INTEGER NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL,expires INTEGER NOT NULL,
      gatewayNo TEXT UNIQUE,refundRequest TEXT,eligible INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS payment_expiry ON payments(state,expires);
    CREATE TABLE IF NOT EXISTS payment_events(id INTEGER PRIMARY KEY,ref TEXT NOT NULL,actor TEXT NOT NULL,event TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS payment_reads(owner TEXT,notice TEXT,PRIMARY KEY(owner,notice));
    CREATE UNIQUE INDEX IF NOT EXISTS payment_doctor_slot ON appointments(doctor,date,time)
      WHERE status IN ('awaiting_payment','pending','confirmed','in_progress');
    CREATE UNIQUE INDEX IF NOT EXISTS payment_member_slot ON appointments(owner,member,date,time)
      WHERE status IN ('awaiting_payment','pending','confirmed','in_progress');`);
  const find=db.prepare("SELECT * FROM payments WHERE appointment=?");
  const log=(ref,actor,event)=>db.prepare("INSERT INTO payment_events(ref,actor,event,created) VALUES(?,?,?,?)").run(ref,actor,event,Date.now());
  function transaction(fn){db.exec("BEGIN IMMEDIATE");try{const value=fn();db.exec("COMMIT");return value}catch(e){db.exec("ROLLBACK");throw e}}
  const fee=doctor=>db.prepare("SELECT amount FROM visit_fees WHERE doctor=?").get(doctor)?.amount || 0;
  function expire(){
    if(!db.prepare("SELECT 1 FROM payments WHERE state='processing' AND expires<=? LIMIT 1").get(Date.now()))return;
    transaction(()=>{for(const p of db.prepare("SELECT * FROM payments WHERE state='processing' AND expires<=?").all(Date.now())){
      db.prepare("UPDATE appointments SET status='cancelled' WHERE id=? AND status='awaiting_payment'").run(p.appointment);
      db.prepare("UPDATE payments SET state='expired' WHERE ref=?").run(p.ref);log(p.ref,"system","expired");
    }});
  }
  function start(id,amount,actor,visitTime){
    if(!demo && !ready)fail(503,"Chưa cấu hình VNPay Sandbox. Vui lòng liên hệ phòng khám.");
    const ref=(demo?"demo-":"")+randomUUID().replaceAll("-",""),now=Date.now();
    db.prepare("INSERT INTO payments(appointment,ref,amount,state,created,expires) VALUES(?,?,?,'processing',?,?)")
      .run(id,ref,amount,now,Math.min(now+900000,visitTime));
    log(ref,actor,"processing");
  }
  function info(id){
    const p=find.get(id);
    return p?{simulated:p.ref.startsWith("demo-"),ref:p.ref,amount:p.amount,state:p.state,expires:p.expires,eligible:!!p.eligible}:null;
  }
  function checkout(id,owner,ip){
    const p=find.get(id);
    if(!p || !db.prepare("SELECT 1 FROM appointments WHERE owner=? AND id=? AND status='awaiting_payment'").get(owner,id))fail(404,"Không tìm thấy giao dịch đang chờ.");
    if(!ready || p.ref.startsWith("demo-") || p.state!=="processing" || p.expires<=Date.now())fail(409,"Giao dịch không còn mở.");
    const data=query({vnp_Version:"2.1.0",vnp_Command:"pay",vnp_TmnCode:terminal,vnp_Amount:p.amount*100,vnp_CreateDate:stamp(p.created),
      vnp_CurrCode:"VND",vnp_IpAddr:ip.replace(/^::ffff:/,""),vnp_Locale:"vn",vnp_OrderInfo:"MedCare "+p.ref,vnp_OrderType:"other",
      vnp_ReturnUrl:origin+"/api/payments/return",vnp_TxnRef:p.ref,vnp_ExpireDate:stamp(p.expires)});
    return {url:gateway+"?"+data+"&vnp_SecureHash="+sign(key,data)};
  }
  function ipn(params,canConfirm){
    const fields=Object.fromEntries(params),hash=fields.vnp_SecureHash;delete fields.vnp_SecureHash;delete fields.vnp_SecureHashType;
    const response=(RspCode,Message)=>({RspCode,Message});
    if(!ready || params.size!==new Set(params.keys()).size || fields.vnp_TmnCode!==terminal || !matches(hash,sign(key,query(fields))))return response("97","Invalid signature");
    return transaction(()=>{
      const p=db.prepare("SELECT * FROM payments WHERE ref=?").get(fields.vnp_TxnRef||"");
      if(!p || p.ref.startsWith("demo-"))return response("01","Order not found");
      if(fields.vnp_Amount!==String(p.amount*100))return response("04","Invalid amount");
      const success=fields.vnp_ResponseCode==="00" && fields.vnp_TransactionStatus==="00";
      if(p.gatewayNo || (!success && p.state==="failed"))return response("02","Order already confirmed");
      if(success && !/^\d{1,15}$/.test(fields.vnp_TransactionNo||""))return response("99","Invalid transaction");
      if(success && db.prepare("SELECT 1 FROM payments WHERE gatewayNo=?").get(fields.vnp_TransactionNo))
        return response("99","Transaction reference already used");
      const visit=db.prepare("SELECT * FROM appointments WHERE id=?").get(p.appointment);
      const confirm=success && visit.status==="awaiting_payment" && p.expires>Date.now() && canConfirm(visit);
      const state=success?(confirm?"paid":"refund_pending"):"failed";
      db.prepare("UPDATE payments SET state=?,gatewayNo=?,eligible=? WHERE ref=?").run(state,success?fields.vnp_TransactionNo:null,Number(success&&!confirm),p.ref);
      db.prepare("UPDATE appointments SET status=? WHERE id=? AND status='awaiting_payment'").run(confirm?"pending":"cancelled",visit.id);
      log(p.ref,"vnpay",state);return response("00","Confirm Success");
    });
  }
  function simulate(id,owner,outcome,canConfirm){
    if(!demo)fail(404,"Không có chức năng này.");
    const states={success:"paid",failure:"failed",timeout:"expired"};
    if(!Object.hasOwn(states,outcome))fail(400,"Chọn kết quả mô phỏng hợp lệ.");
    return transaction(()=>{
      const visit=db.prepare("SELECT * FROM appointments WHERE id=? AND owner=?").get(id,owner);
      const p=visit && find.get(id);
      if(!p?.ref.startsWith("demo-"))fail(404,"Không tìm thấy giao dịch mô phỏng.");
      const state=states[outcome];
      if(p.state===state)return;
      if(p.state!=="processing" || visit.status!=="awaiting_payment")fail(409,"Giao dịch này đã kết thúc.");
      if(p.expires<=Date.now())fail(409,"Đã hết thời gian giữ chỗ.");
      if(outcome==="success" && !canConfirm(visit))fail(409,"Ca khám đã đóng. Vui lòng chọn lịch khác.");
      db.prepare("UPDATE payments SET state=?,expires=CASE WHEN ?='expired' THEN ? ELSE expires END WHERE ref=?").run(state,state,Date.now(),p.ref);
      db.prepare("UPDATE appointments SET status=? WHERE id=?").run(outcome==="success"?"pending":"cancelled",id);
      log(p.ref,owner,state);
    });
  }
  function cancel(id,owner){
    return transaction(()=>{
      const v=db.prepare("SELECT * FROM appointments WHERE id=? AND owner=?").get(id,owner),p=find.get(id);
      if(v?.status==="confirmed")fail(409,"Phòng khám đã xác nhận lịch hẹn. Bạn không thể hủy lịch này.");
      if(!v || !p || !["pending","awaiting_payment"].includes(v.status))fail(409,"Lịch không còn được hủy.");
      const remaining=Date.parse(v.date+"T"+v.time+":00+07:00")-Date.now();
      if(remaining<=0)fail(409,"Đã đến giờ khám.");
      db.prepare("UPDATE appointments SET status='cancelled' WHERE id=?").run(id);
      db.prepare("UPDATE payments SET eligible=?,state=CASE WHEN state='processing' THEN 'cancelled' ELSE state END WHERE ref=?").run(Number(p.state==="paid" && remaining>=86400000),p.ref);
      log(p.ref,owner,"cancelled");
    });
  }
  function requestRefund(id,owner){
    transaction(()=>{
      const p=find.get(id);
      if(!p || !db.prepare("SELECT 1 FROM appointments WHERE id=? AND owner=? AND status='cancelled'").get(id,owner))fail(404,"Không tìm thấy lịch đã hủy.");
      if(p.state==="refund_pending")return;
      if(!p.eligible || p.state!=="paid")fail(409,"Lịch không đủ điều kiện hoàn tiền.");
      db.prepare("UPDATE payments SET state='refund_pending' WHERE ref=?").run(p.ref);log(p.ref,owner,"refund_pending");
    });
  }
  function report(){
    const rows=db.prepare("SELECT p.ref,p.amount,p.state,p.refundRequest,a.status AS appointmentStatus,a.doctor,a.date,a.time FROM payments p JOIN appointments a ON a.id=p.appointment ORDER BY p.created DESC").all();
    return {rows,fees:db.prepare("SELECT * FROM visit_fees").all(),events:db.prepare("SELECT * FROM payment_events ORDER BY id DESC").all(),
      net:db.prepare("SELECT COALESCE(SUM(amount),0) AS net FROM payments WHERE gatewayNo IS NOT NULL AND state!='refunded'").get().net};
  }
  function setFee(doctor,amount,actor){
    if(!directory.active(doctor)||!Number.isSafeInteger(amount)||amount<0||(amount>0 && amount<5000)||amount>999999999)fail(400,"Giá phải bằng 0 hoặc từ 5.000 đến 999.999.999 đồng.");
    transaction(()=>{db.prepare("INSERT OR REPLACE INTO visit_fees VALUES(?,?)").run(doctor,amount);log(doctor,actor,"fee:"+amount)});
  }
  async function refund(ref,actor,ip){
    const p=db.prepare("SELECT * FROM payments WHERE ref=?").get(ref);
    if(demo && p?.ref.startsWith("demo-") && p.eligible && p.state==="refund_pending"){
      transaction(()=>{db.prepare("UPDATE payments SET state='refunded' WHERE ref=?").run(ref);log(ref,actor,"refunded")});return;
    }
    if(!ready||p?.ref.startsWith("demo-")||!p?.eligible||p.state!=="refund_pending"||!p.gatewayNo||p.refundRequest)fail(409,"Không thể gửi hoàn tiền. Kiểm tra trạng thái đối soát.");
    const request=randomUUID().replaceAll("-","");
    transaction(()=>{
      if(!db.prepare("UPDATE payments SET refundRequest=? WHERE ref=? AND state='refund_pending' AND refundRequest IS NULL").run(request,ref).changes)fail(409,"Yêu cầu đã gửi.");
      log(ref,actor,"refund_submitted");
    });
    const data={vnp_RequestId:request,vnp_Version:"2.1.0",vnp_Command:"refund",vnp_TmnCode:terminal,vnp_TransactionType:"02",vnp_TxnRef:ref,
      vnp_Amount:p.amount*100,vnp_TransactionNo:p.gatewayNo,vnp_TransactionDate:stamp(p.created),vnp_CreateBy:"MedCareAdmin",
      vnp_CreateDate:stamp(Date.now()),vnp_IpAddr:ip,vnp_OrderInfo:"MedCare refund "+ref};
    data.vnp_SecureHash=sign(key,Object.values(data).join("|"));
    try {
      const res=await fetch(apiUrl,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error();
      const r=await res.json();
      settleRefund(ref,r,"vnpay");
    }catch{log(ref,actor,"refund_reconcile");fail(409,"Cần đối soát yêu cầu đã gửi với VNPay Sandbox.")}
  }
  function settleRefund(ref,r,actor){
    const p=db.prepare("SELECT * FROM payments WHERE ref=?").get(ref);
    if(!ready || !p?.refundRequest || p.state!=="refund_pending")fail(409,"Không có lệnh hoàn chờ đối soát.");
    const keys="ResponseId Command ResponseCode Message TmnCode TxnRef Amount BankCode PayDate TransactionNo TransactionType TransactionStatus OrderInfo".split(" ");
    if(!r || !matches(r.vnp_SecureHash,sign(key,keys.map(k=>r["vnp_"+k]??"").join("|"))) ||
       r.vnp_Command!=="refund" || r.vnp_TmnCode!==terminal || r.vnp_TxnRef!==ref ||
       Number(r.vnp_Amount)!==p.amount*100 || r.vnp_TransactionType!=="02" ||
       r.vnp_ResponseCode!=="00" || r.vnp_TransactionStatus!=="00")fail(409,"Chưa có phản hồi hoàn tiền thành công có chữ ký hợp lệ.");
    transaction(()=>{
      db.prepare("UPDATE payments SET state='refunded' WHERE ref=?").run(ref);
      log(ref,actor,"refunded");
    });
  }
  return {demo,simulate,settleRefund,fee,start,info,expire,checkout,ipn,cancel,requestRefund,report,setFee,refund};
}
module.exports={payments};
