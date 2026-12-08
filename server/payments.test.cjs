const test=require("node:test"), assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {randomBytes,scryptSync}=require("node:crypto");
const http=require("node:http");
const {createApi,dateKey}=require("./api.cjs");
test("Mock deposits through the patient, assistant and admin APIs",async t=>{
  const db=new DatabaseSync(":memory:");
  const password=randomBytes(16).toString("hex"),salt=randomBytes(16).toString("hex"),email="admin@example.test";
  let clock=Date.parse("2026-12-07T07:00:00+07:00");
  t.mock.method(Date,"now",()=>clock);
  const api=createApi(db,{email,verifier:salt+":"+scryptSync(password,salt,64).toString("hex")});
  require("../scripts/test-work-hours.cjs").allowTestHours(db);
  require("../scripts/demo-doctors.cjs").provisionDemoDoctors(db);
  const server=http.createServer(api.handler);
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  t.after(async()=>{await new Promise(ok=>server.close(ok));api.close()});
  async function call(path,token,method="GET",body,status=200){
    const response=await fetch("http://127.0.0.1:"+server.address().port+"/api/"+path,{
      method,headers:{Authorization:"Bearer "+token},body:JSON.stringify(body)});
    const data=await response.json();assert.equal(response.status,status,path+" "+JSON.stringify(data));return data;
  }
  const login=(p)=>call("auth/login","","POST",p);
  const staff=(await login(require("../scripts/demo-doctors.cjs").assistant)).token;
  const doctor=(await login(require("../scripts/demo-doctors.cjs").profiles[0])).token;
  const admin=(await call("admin/login","","POST",{email,password})).token;
  const [a,b]=await Promise.all(["one","two"].map(async name=>(await call("auth/register","","POST",{name,email:name+"@example.test",password},201)).token));
  const day=dateKey(1),query="?doctor=chau&date="+day;
  const book=async(time,extra={},token=a,date=day)=>{
    const request=randomBytes(16).toString("hex");
    const list=await call("appointments",token,"POST",{doctor:"chau",date,time,member:"self",request,...extra},201);
    return list.find(v=>v.request===request);
  };
  const row=async v=>(await call("appointments",a)).find(r=>r.id===v.id);
  const approve=(v,status=200)=>call("assistant/appointments/"+v.id+"/confirm"+query,staff,"PUT",{},status);
  const start=(v,who=a,status=200)=>call("payments/"+v.id+"/checkout",who,"POST",{},status);
  const resolve=(v,session,outcome,who=a,status=200)=>call("payments/"+v.id+"/resolve",who,"POST",{...session,outcome},status);
  const refund=(ref)=>call("admin/payments/"+ref+"/refund",admin,"POST");
  let v,paid;
  await t.test("booking locks the slot and exposes only the server deposit",async()=>{
    v=await book("08:00",{amount:1,status:"confirmed"});
    assert.equal(v.status,"pending");assert.equal(v.payment.amount,150000);assert.equal(v.payment.expires,0);
    await call("appointments",b,"POST",{doctor:"chau",date:day,time:"08:00",member:"self",request:"duplicate-slot"},409);
    await start(v,a,409);await start(v,b,404);
    await call("payments/"+v.id+"/simulate/success",a,"POST",{},404);
  });
  await t.test("assistant checks coverage and approves only assigned appointments",async()=>{
    const weekday=new Date(day).getUTCDay();
    await call("admin/staffing",admin,"PUT",{specialty:"Tim mạch",weekday,shift:"am",minimum:50,target:50,active:true});
    await approve(v,409);
    await call("admin/staffing",admin,"PUT",{specialty:"Tim mạch",weekday,shift:"am",minimum:1,target:1,active:true});
    await call("assistant/appointments/"+v.id+"/confirm"+query,a,"PUT",{},403);
    await approve(v);await approve(v);
    const held=await row(v);assert.equal(held.status,"awaiting_payment");assert.equal(held.payment.expires,clock+900000);
    assert.equal((await call("appointment-notices",a)).kind,"awaiting_payment");
    const other=await book("08:30",{doctor:"anh"});
    await call("assistant/appointments/"+other.id+"/confirm?doctor=anh&date="+day,staff,"PUT",{},403);
  });
  await t.test("fail, cancel checkout and retry within one deadline; duplicate outcomes are harmless",async()=>{
    await start(v,b,404);await start(v,doctor,403);await start(v,staff,403);
    const first=await start(v);
    assert.deepEqual(await start(v),first);
    await resolve(v,{ref:first.ref,ticket:"invalid"},"success",a,403);
    await resolve(v,first,"success",b,404);
    await resolve(v,first,"failure");await resolve(v,first,"failure");
    assert.equal((await row(v)).status,"awaiting_payment");
    clock+=1000;
    const second=await start(v);await resolve(v,second,"cancel");
    assert.equal((await row(v)).payment.state,"cancelled");assert.equal((await row(v)).status,"awaiting_payment");
    const last=await start(v);
    await Promise.all([resolve(v,last,"success"),resolve(v,last,"success")]);
    await resolve(v,first,"success",a,409);
    paid=await row(v);
    assert.equal(paid.status,"confirmed");
    assert.deepEqual(paid.payment.attempts.map(p=>p.outcome),["paid","cancelled","failed"]);
    assert.ok(paid.payment.attempts.every(p=>p.method==="Mock Payment" && p.amount===150000 && p.finished && !("ticket" in p)));
    assert.equal(new Set(paid.payment.attempts.map(p=>p.ref)).size,3);
    assert.equal((await call("admin/payments",admin)).net,150000);
    assert.equal(db.prepare("SELECT count(*) AS n FROM payment_events WHERE ref=? AND event='paid'").get(last.ref).n,1);
  });
  await t.test("expires at fifteen minutes and releases slots even with an open or failed attempt",async()=>{
    const holds=[];
    for(const [time,action] of [["09:00","none"],["09:30","failure"],["10:00","open"]]){
      const visit=await book(time);await approve(visit);const session=action==="none"?null:await start(visit);
      if(action==="failure")await resolve(visit,session,"failure");
      holds.push({visit,session});
    }
    clock+=899999;assert.equal((await row(holds[0].visit)).status,"awaiting_payment");
    clock++;
    const slots=await call("slots"+query,a);
    for(const {visit} of holds){assert.equal((await row(visit)).status,"cancelled");assert.ok(slots.find(s=>s.time===visit.time).available)}
    await resolve(holds[2].visit,holds[2].session,"success",a,409);
    assert.equal((await row(holds[1].visit)).payment.attempts[0].outcome,"failed");
    await book("09:00",{},b);
  });
  await t.test("declines notify patients and never open checkout",async()=>{
    const rejected=await book("10:30",{},b);
    await call("assistant/appointments/"+rejected.id+"/decline"+query,staff,"PUT",{reason:"Phòng khám tạm nghỉ."});
    assert.equal((await call("appointment-notices",b)).kind,"declined");
    await start(rejected,b,409);
  });
  await t.test("policy snapshot, cancellation, authorized full refund and demo revenue",async()=>{
    await call("admin/payments/policy",admin,"PUT",{amount:180000,reviewHours:48});
    assert.equal((await row(v)).payment.amount,150000);
    const late=await book("14:00");await approve(late);await resolve(late,await start(late),"success");
    const path="assistant/appointments/"+late.id+"/";
    await call("appointments/"+late.id,a,"DELETE");
    assert.equal((await row(late)).payment.cancelRequested,true);
    await call(path+"cancel"+query,staff,"PUT");assert.equal((await row(late)).payment.refundAmount,180000);
    await call(path+"refund?doctor=anh&date="+day,staff,"PUT",{},403);
    await call(path+"refund"+query,staff,"PUT");await call(path+"refund"+query,staff,"PUT");
    await call("appointments/"+v.id,a,"DELETE");
    assert.equal((await row(v)).status,"cancelled");await refund(paid.payment.ref);await refund(paid.payment.ref);
    assert.equal((await call("admin/payments",admin)).net,0);
    await call("admin/payments",staff,"GET",undefined,401);
    await call("admin/payments/policy",a,"PUT",{amount:1,reviewHours:0},401);
  });
  await t.test("verified insurance precedes deposit offset, excess refund and remaining charge",async()=>{
    for(const [time,insured,total,covered,balance,excess] of [["14:00",true,500000,420000,0,100000],["13:30",false,300000,0,120000,0]]){
      const visit=await book(time,{insured},a,dateKey());
      assert.equal(visit.payment.insured,false);
      // Exercise settlement of an insured order saved before self-service insurance was removed.
      if(insured)db.prepare("UPDATE deposit_orders SET insured=1 WHERE appointment=?").run(visit.id);
      await approve(visit);const session=await start(visit);await resolve(visit,session,"success");
      const path="admin/payments/"+session.ref+"/settle",bill={total,covered,verification:insured?"demo-verified":""};
      await call(path,admin,"POST",bill,409);
      await call("doctor/appointments/"+visit.id+"/start",doctor,"PUT",{});
      await call("doctor/appointments/"+visit.id+"/result",doctor,"PUT",{summary:"Kết quả thử nghiệm"});
      if(insured)await call(path,admin,"POST",{...bill,verification:""},409);
      await call(path,admin,"POST",bill);await call(path,admin,"POST",bill);
      const result=(await row(visit)).payment.bill;
      assert.deepEqual(result,{total,covered,applied:Math.min(180000,total-covered),balance,excess});
      if(excess){await refund(session.ref);assert.equal((await row(visit)).payment.state,"refunded")}
    }
    assert.equal((await call("admin/payments",admin)).net,260000);
  });
});
