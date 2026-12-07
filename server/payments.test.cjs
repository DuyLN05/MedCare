const test=require("node:test"), assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {randomBytes,scryptSync,createHmac}=require("node:crypto");
const http=require("node:http");
const {createApi,dateKey}=require("./api.cjs");
test("VNPay Sandbox booking and reconciliation with isolated signed fixtures",async t=>{
  const db=new DatabaseSync(":memory:"),secret=randomBytes(32).toString("hex"),terminal="TESTONLY";
  process.env.VNP_TMN_CODE=terminal;process.env.VNP_HASH_SECRET=secret;process.env.MEDCARE_PUBLIC_ORIGIN="https://test.invalid";
  const now=Date.parse("2026-12-07T07:00:00+07:00");let clock=now;
  t.mock.method(Date,"now",()=>clock);
  const password=randomBytes(16).toString("hex"),salt=randomBytes(16).toString("hex");
  const api=createApi(db,{email:"admin@test.invalid",verifier:salt+":"+scryptSync(password,salt,64).toString("hex")});
  require("../scripts/test-work-hours.cjs").allowTestHours(db);
  require("../scripts/demo-doctors.cjs").provisionDemoDoctors(db);
  const server=http.createServer(api.handler);
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));t.after(async()=>{await new Promise(ok=>server.close(ok));api.close()});
  const base="http://127.0.0.1:"+server.address().port+"/api/";
  const call=(path,token,method="GET",body)=>fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"manual"});
  const login=async(email,password)=>(await (await call("auth/login","","POST",{email,password})).json()).token;
  const patient=async n=>(await (await call("auth/register","","POST",{name:"Test Patient "+n,email:n+"@example.test",password:"testing123"})).json()).token;
  const a=await patient("one"),b=await patient("two"),assistant=await login("troly@example.test","troly1234");
  const admin=(await (await call("admin/login","","POST",{email:"admin@test.invalid",password})).json()).token;
  assert.ok(admin && assistant && a && b);
  assert.equal((await call("admin/payments/fee",admin,"PUT",{doctor:"chau",amount:200000})).status,200);
  const day=dateKey(3);
  const booking=(request,time,token=a,extra={})=>call("appointments",token,"POST",{doctor:"chau",date:day,time,member:"self",request,expectedAmount:200000,...extra});
  const list=async(token=a)=>(await call("appointments",token)).json();
  const row=async(id,token=a)=>(await list(token)).find(a=>a.id===id);
  let number=10000;
  function callback(p,success,overrides={}){
    const fields={vnp_TmnCode:terminal,vnp_TxnRef:p.ref,vnp_Amount:String(p.amount*100),vnp_TransactionNo:String(++number),
      vnp_ResponseCode:success?"00":"24",vnp_TransactionStatus:success?"00":"02",...overrides};
    const params=new URLSearchParams(fields);params.sort();
    params.set("vnp_SecureHash",createHmac("sha512",secret).update(params.toString()).digest("hex"));
    return "payments/ipn?"+params;
  }
  const notify=async path=>(await call(path,"")).json();
  const create=async(req,time)=>{const res=await booking(req,time);assert.equal(res.status,201);return (await res.json()).find(v=>v.request===req)};
  let paid;
  await t.test("authenticated quote, racing bookings and mandatory server price",async()=>{
    assert.equal((await booking("badprice","08:00",a,{expectedAmount:1})).status,409);
    const race=await Promise.all([booking("racefirst","08:00"),booking("racesecond","08:00",b)]);
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
  });
  await t.test("signed IPN confirms without browser and replay does not duplicate revenue",async()=>{
    paid=await create("paid-one","08:30");
    assert.equal((await call("payments/"+paid.id+"/simulate/success",a,"POST")).status,404);
    assert.equal(paid.status,"awaiting_payment");
    const checkout=await (await call("payments/"+paid.id+"/checkout",a,"POST")).json();
    assert.equal(new URL(checkout.url).hostname,"sandbox.vnpayment.vn");
    assert.equal((await call("payments/"+paid.id+"/checkout",b,"POST")).status,404);
    assert.equal((await call("payments/return?vnp_ResponseCode=00","")).status,303);
    assert.equal((await row(paid.id)).status,"awaiting_payment");
    const ipn=callback(paid.payment,true);
    assert.equal((await notify(ipn.replace("vnp_Amount=20000000","vnp_Amount=1"))).RspCode,"97");
    assert.equal((await notify(callback(paid.payment,true,{vnp_Amount:"1"}))).RspCode,"04");
    assert.equal((await notify(ipn)).RspCode,"00");assert.equal((await notify(ipn)).RspCode,"02");
    assert.equal((await row(paid.id)).status,"pending");
    assert.equal((await (await call("admin/payments",admin)).json()).net,200000);
  });
  await t.test("failure and timeout release slots; late success requests refund",async()=>{
    const failed=await create("failed-one","09:00");
    await notify(callback(failed.payment,false));assert.equal((await row(failed.id)).payment.state,"failed");
    const retry=await create("retry-one","09:00");
    clock+=16*60000;
    assert.equal((await row(retry.id)).payment.state,"expired");
    await create("new-owner","09:00");
    await notify(callback(retry.payment,true));
    assert.equal((await row(retry.id)).status,"cancelled");assert.equal((await row(retry.id)).payment.state,"refund_pending");
  });
  await t.test("cancellation and refund requests are scoped, eligible and idempotent",async()=>{
    assert.equal((await call("appointments/"+paid.id,a,"DELETE")).status,200);
    const path="payments/"+paid.id+"/refund";
    assert.equal((await call(path,b,"POST")).status,404);
    for(let i=0;i<2;i++)assert.equal((await call(path,a,"POST")).status,200);
    assert.equal((await row(paid.id)).payment.state,"refund_pending");
    assert.equal(db.prepare("SELECT count(*) AS n FROM payment_events WHERE ref=? AND event='refund_pending'").get(paid.payment.ref).n,1);
  });
  await t.test("exact 24-hour refund cutoff, and 24-hour and one-hour reminders",async()=>{
    const initial=clock;
    const early=await create("cutoff-early","13:30"),late=await create("cutoff-late","14:00");
    await notify(callback(early.payment,true));await notify(callback(late.payment,true));
    const approved=await create("reminder-approved","14:30");
    await notify(callback(approved.payment,true));
    assert.equal((await call("assistant/appointments/"+approved.id+"/confirm?doctor=chau&date="+day,assistant,"PUT",{})).status,200);
    assert.equal((await call("appointments/"+approved.id,a,"DELETE")).status,409);
    assert.equal((await row(approved.id)).payment.state,"paid");
    assert.equal((await row(approved.id)).status,"confirmed");
    clock=Date.parse(day+"T13:30:00+07:00")-86400000;
    async function readReminders(){
      let n=await (await call("appointment-notices",a)).json();const reminders=[];
      while(n){if(n.kind==="reminder")reminders.push(n);n=await (await call("appointment-notices/"+n.id,a,"DELETE")).json()}
      return reminders;
    }
    await call("appointments/"+early.id,a,"DELETE");
    assert.equal((await call("payments/"+early.id+"/refund",a,"POST")).status,200);
    clock=Date.parse(day+"T14:30:00+07:00")-86400000;
    assert.ok((await readReminders()).some(n=>n.time==="14:30" && n.remaining===86400000));
    clock=Date.parse(day+"T14:30:00+07:00")-3600000;
    assert.ok((await readReminders()).some(n=>n.time==="14:30" && n.remaining===3600000));
    assert.deepEqual(await readReminders(),[]);
    await call("appointments/"+late.id,a,"DELETE");
    assert.equal((await call("payments/"+late.id+"/refund",a,"POST")).status,409);
    clock=initial;
  });
  await t.test("assistant can mark a paid no-show but cannot change payments",async()=>{
    const visit=await create("absent-one","10:00");await notify(callback(visit.payment,true));
    assert.equal((await call("assistant/appointments/"+visit.id+"/confirm?doctor=chau&date="+day,assistant,"PUT",{})).status,200);
    clock=Date.parse(day+"T12:00:00+07:00");
    assert.equal((await call("assistant/appointments/"+visit.id+"/absent?doctor=chau&date="+day,assistant,"PUT",{})).status,200);
    assert.equal((await row(visit.id)).status,"absent");assert.equal((await row(visit.id)).payment.state,"paid");
    assert.equal((await call("admin/payments",assistant)).status,401);
    assert.equal((await call("admin/payments/"+paid.payment.ref+"/refund",assistant,"POST")).status,401);
  });
  await t.test("refund approval requires signed gateway evidence and tolerates lost response",async sub=>{
    const admin=(await (await call("admin/login","","POST",{email:"admin@test.invalid",password})).json()).token;
    const original=global.fetch;let sends=0;
    sub.mock.method(global,"fetch",(url,options)=>{
      if(!String(url).startsWith("https://sandbox.vnpayment.vn/"))return original(url,options);
      sends++;
      const command=JSON.parse(options.body);
      assert.equal(command.vnp_TransactionType,"02");
      assert.equal(command.vnp_Amount,20000000);
      throw new Error("simulated timeout");
    });
    const path="admin/payments/"+paid.payment.ref;
    assert.equal((await call(path+"/refund",admin,"POST")).status,409);
    assert.equal((await call(path+"/refund",admin,"POST")).status,409);
    assert.equal(sends,1);
    assert.equal((await call(path+"/reconcile",admin,"POST",{})).status,409);
    const proof={vnp_ResponseId:"123",vnp_Command:"refund",vnp_ResponseCode:"00",vnp_Message:"Success",vnp_TmnCode:terminal,
      vnp_TxnRef:paid.payment.ref,vnp_Amount:20000000,vnp_BankCode:"TEST",vnp_PayDate:"20261210110000",vnp_TransactionNo:"56789",
      vnp_TransactionType:"02",vnp_TransactionStatus:"00",vnp_OrderInfo:"MedCare refund "+paid.payment.ref};
    proof.vnp_SecureHash=createHmac("sha512",secret).update(Object.values(proof).join("|")).digest("hex");
    assert.equal((await call(path+"/reconcile",admin,"POST",proof)).status,200);
    assert.equal((await row(paid.id)).payment.state,"refunded");
    assert.equal((await call(path+"/refund",admin,"POST")).status,409);
  });
});
