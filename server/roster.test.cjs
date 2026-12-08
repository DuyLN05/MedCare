const test=require("node:test");
const assert=require("node:assert/strict");
const http=require("node:http");
const {DatabaseSync}=require("node:sqlite");
const {randomUUID,randomBytes,scryptSync}=require("node:crypto");
const {mkdtempSync,rmSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {createApi,dateKey}=require("./api.cjs");
const {profiles,provisionDemoDoctors}=require("../scripts/demo-doctors.cjs");

test("staffing coordination on two API connections",async t=>{
  t.mock.method(Date,"now",()=>Date.parse("2026-12-07T07:00:00+07:00"));
  const dir=mkdtempSync(join(tmpdir(),"roster-")),file=join(dir,"test.sqlite"),salt=randomBytes(16).toString("hex");
  const config={email:"admin@example.test",verifier:salt+":"+scryptSync("admin-test",salt,64).toString("hex")};
  const api=createApi(file,config),server=http.createServer(api.handler);
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  const second=require("node:child_process").spawn(process.execPath,["-e",
    'Date.now=()=>Date.parse("2026-12-07T07:00:00+07:00");const api=require("./server/api.cjs").createApi(process.argv[1]);const s=require("node:http").createServer(api.handler);s.listen(0,"127.0.0.1",()=>console.log(s.address().port))',file],{stdio:["ignore","pipe","inherit"]});
  const {once}=require("node:events");
  const ports=[server.address().port,Number(String((await once(second.stdout,"data"))[0]).trim())];
  const db=new DatabaseSync(file);provisionDemoDoctors(db);
  t.after(async()=>{const stopped=once(second,"close");second.kill();await stopped;await new Promise(ok=>server.close(ok));api.close();db.close();rmSync(dir,{recursive:true})});
  async function call(path,method,token,data,status=200,index=0){
    const response=await fetch("http://127.0.0.1:"+ports[index]+"/api/"+path,{method,headers:{Authorization:"Bearer "+token},body:data===undefined?undefined:JSON.stringify(data)});
    const value=await response.json();assert.equal(response.status,status,path+" "+JSON.stringify(value));return value;
  }
  const login=async creds=>(await call("auth/login","POST","",creds)).token;
  const [a,b,assistant]=await Promise.all([...profiles.slice(0,2),{email:"troly@example.test",password:"troly1234"}].map(login));
  const patient=(await call("auth/register","POST","",{name:"P thử",email:"p@example.test",password:"patientpass"},201)).token;
  const extra=await call("auth/register","POST","",{name:"Trợ lý hai",email:"second@example.test",password:"secondpass"},201);
  db.prepare("INSERT INTO assistant_accounts VALUES(?)").run(extra.id);
  const admin=(await call("admin/login","POST","",{email:config.email,password:"admin-test"})).token;
  const aid=db.prepare("SELECT account FROM assistant_specialties WHERE specialty='Tim mạch'").get().account;
  db.prepare("INSERT INTO directory_entries VALUES('anh','Tim mạch',0)").run();
  const assign=db.prepare("INSERT INTO assistant_specialties VALUES(?,?)");
  assign.run(extra.id,"Tim mạch");
  const outside=await login({email:"trolytoan@xample.test",password:"trolytoan123"});
  const day=dateKey(1),next=dateKey(2),later=dateKey(3),shift="am";
  const query=(date)=>"?date="+date+"&days=1";
  const view=(token=a,date=day,role="doctor")=>call(role+"/roster"+query(date),"GET",token);
  const slot=(id,date)=>call("slots?doctor="+id+"&date="+date,"GET",patient);
  const ask=(token,date,kind="work",options={},status=200)=>call("doctor/roster","POST",token,{kind,cells:[{date,shift}],reason:"Lý do nội bộ",token:randomUUID(),...options},status);
  const book=(date,status)=>call("appointments","POST",patient,{doctor:"chau",date,time:"08:00",member:"self",request:randomUUID()},status);
  const review=(id,token=assistant,action="approve",options={},status=200,idx=0)=>call("assistant/roster","PUT",token,{id,action,...options},status,idx);
  const last=async(token,date)=>(await view(token,date)).requests.at(-1).id;
  const legacyLeave=(doctor,date)=>Number(db.prepare("INSERT INTO roster_requests(doctor,date,shift,kind,reason,status,token) VALUES(?,?,'am','leave','Cũ','pending',?)").run(doctor,date,randomUUID()).lastInsertRowid);
  const rule=(date,min)=>call("admin/staffing","PUT",admin,{specialty:"Tim mạch",weekday:new Date(date).getUTCDay(),shift,minimum:min,target:min,active:true});
  await t.test("no volunteers: no slots, bookings or cross-role administration",async()=>{
    assert.equal((await view()).cells[0].count,0);assert.deepEqual(await slot("chau",day),[]);await book(day,409);
    await call("assistant/roster","GET",patient,undefined,403);await call("doctor/roster","GET",assistant,undefined,403);
    await call("admin/staffing","PUT",assistant,{},401);
  });
  await t.test("duplicate registration, role scope and minimum before publication",async()=>{
    await rule(day,2);const token=randomUUID();
    await ask(a,day,"work",{token});await ask(a,day,"work",{token});await ask(a,day,"work",{},409);
    await ask(b,day);const first=await last(a,day),second=await last(b,day);
    await review(second,outside,"approve",{},403);await review(first);
    assert.equal((await view()).requests[0].status,"ready");await book(day,409);
    await review(second,extra.token);assert.ok((await slot("chau",day))[0].available);
  });
  await t.test("assistant removes an assignment below minimum and another doctor registers for the vacancy",async()=>{
    const [v]=await book(day,201);
    await call("assistant/appointments/"+v.id+"/confirm?doctor=chau&date="+day,"PUT",assistant,{});
    const ticket=await call("payments/"+v.id+"/checkout","POST",patient);
    await call("payments/"+v.id+"/resolve","POST",patient,{...ticket,outcome:"success"});
    await ask(a,day,"leave",{},400);
    const remove=async(token,id,version,status=200)=>call("assistant/roster","PUT",token,{action:"remove",doctor:id,date:day,shift,version},status);
    const va=(await view()).cells[0].versions.chau, vb=(await view(b)).cells[0].versions.anh;
    await remove(outside,"chau",va,403);
    await call("doctor/roster","PUT",a,{action:"remove",doctor:"chau",date:day,shift,version:va},403);
    await remove(assistant,"chau",va);
    const remaining=(await view(a)).cells[0];
    assert.equal(remaining.count,1);
    assert.deepEqual(remaining.members,["anh"]);
    const affected=(await call("appointments","GET",patient)).find(x=>x.id===v.id);
    assert.ok(affected.affected);assert.equal(affected.status,"confirmed");
    assert.equal((await slot("chau",day)).length,0);
    await remove(extra.token,"anh",vb);
    assert.equal((await view()).cells[0].count,0);
    await rule(day,1);
    await ask(b,day);await review(await last(b,day),extra.token);
    await remove(extra.token,"anh",vb,409);
    assert.ok((await slot("anh",day))[0].available);
  });
  await t.test("reject, revise and cancel requests; batch failures roll back",async()=>{
    await ask(a,next);await review(await last(a,next),assistant,"rejected",{feedback:"Đổi ngày"});
    await ask(a,next);await review(await last(a,next),assistant,"adjust",{feedback:"Đổi ca"});
    await ask(a,next);await call("doctor/roster","PUT",a,{id:await last(a,next),action:"cancel"});
    const before=(await view(a,next)).requests.length;
    await ask(a,next,"work",{cells:[{date:next,shift},{date:"bad",shift}]},400);
    assert.equal((await view(a,next)).requests.length,before);
  });
  await t.test("emergency after confirmation notifies patient, retains original time and locks stale booking",async()=>{
    await ask(a,next);await review(await last(a,next));const v=(await book(next,201)).find(v=>v.date===next);
    await call("assistant/appointments/"+v.id+"/confirm?doctor=chau&date="+next,"PUT",assistant,{});
    const ticket=await call("payments/"+v.id+"/checkout","POST",patient);
    await call("payments/"+v.id+"/resolve","POST",patient,{...ticket,outcome:"success"});
    legacyLeave("chau",next);
    await ask(a,next,"urgent",{},409);
    const preview=()=>call("doctor/roster/preview","POST",a,{cells:[{date:next,shift}]});
    const previous=await preview();
    assert.equal(previous[0].confirmed,1);
    await call("appointments","POST",patient,{doctor:"chau",date:next,time:"09:00",member:"self",request:randomUUID()},201);
    await ask(a,next,"urgent",{impacts:previous},409);
    assert.equal((await view(a,next)).requests.at(-1).status,"pending");
    const impacts=await preview();
    assert.deepEqual([impacts[0].pending,impacts[0].confirmed,impacts[0].nearest],[1,1,"08:00"]);
    await ask(a,next,"urgent",{impacts});
    const u=await last(a,next);
    const visit=(await call("appointments","GET",patient)).find(x=>x.id===v.id);
    assert.equal(visit.affected,true);assert.equal(visit.status,"confirmed");assert.equal(visit.time,"08:00");
    await book(next,409);
    let n=await call("appointment-notices","GET",patient);
    while(n&&(n.date!==next || n.kind!=="affected"))n=await call("appointment-notices/"+n.id,"DELETE",patient);
    assert.equal(n.kind,"affected");assert.ok(!JSON.stringify(n).includes("nội bộ"));
    const after=await call("appointment-notices/"+n.id,"DELETE",patient);assert.notEqual(after?.id,n.id);
    const get=async()=>(await view(assistant,next,"assistant")).requests.find(r=>r.id===u);
    assert.ok((await get()).candidates.some(d=>d.id==="anh"));
    db.prepare("INSERT INTO appointments VALUES('conflict','other','anh',?,'09:00','self','confirmed','conflict')").run(next);
    assert.ok(!(await get()).candidates.some(d=>d.id==="anh"));
    db.prepare("UPDATE appointments SET status='cancelled' WHERE id='conflict'").run();
    await review(u,assistant,"invite",{replacement:"anh"});await review(u);
    await call("doctor/roster","PUT",b,{id:u,action:"accepted"});
    await review(u);
    assert.equal((await get()).status,"approved");assert.ok((await slot("anh",next))[0].available);
  });
  await t.test("two-way swap exchanges official shifts with consent and legacy agreements persist",async()=>{
    const back=dateKey(4);
    db.prepare("INSERT INTO agreed_work_periods VALUES('anh',?,'13:30','16:00')").run(new Date(back).getUTCDay());
    await ask(a,later);await review(await last(a,later));
    await ask(a,later,"swap",{replacement:"anh",returnDate:back,returnShift:"pm"});
    const id=await last(a,later);
    await call("doctor/roster","PUT",b,{id,action:"accepted"});await review(id,extra.token,"cover");await review(id);
    assert.ok((await slot("anh",later))[0].available);assert.ok((await slot("chau",back))[0].available);
    assert.equal((await slot("anh",back)).length,0);
    assert.equal(db.prepare("SELECT count(*) n FROM agreed_work_periods").get().n,1);
    assert.ok(db.prepare("SELECT 1 FROM scheduling_events WHERE actor=? AND action='roster-approved'").get(aid));
  });
  await t.test("assistant exchange of two shifts requires both doctors and the covering assistant",async()=>{
    const source=dateKey(5),back=dateKey(6);
    await ask(a,source);await review(await last(a,source));
    await ask(b,back);await review(await last(b,back),extra.token);
    const id=legacyLeave("chau",source);
    await review(id,assistant,"inviteSwap",{replacement:"anh",returnDate:back,returnShift:"am"});
    await call("doctor/roster","PUT",b,{id,action:"accepted"});await review(id,extra.token,"cover");await review(id);
    assert.equal((await view(a,source)).requests.at(-1).status,"coordination");
    await call("doctor/roster","PUT",a,{id,action:"accept-exchange"});await review(id);
    assert.ok((await slot("chau",back))[0].available);assert.ok((await slot("anh",source))[0].available);
  });
  await t.test("an active minimum closes even later slots when part of the shift is short",async()=>{
    const date=dateKey(7);
    await ask(a,date);await review(await last(a,date));await rule(date,1);
    db.prepare("INSERT INTO closed_hours VALUES('chau',?,'08:00')").run(date);
    assert.ok((await slot("chau",date)).every(s=>!s.available));
  });

  await t.test("hospital duties can be approved but never accept patient bookings",async()=>{
    const date=dateKey(12),cells=["evening","night"].map(shift=>({date,shift}));
    await ask(a,date,"work",{cells});
    for(const r of (await view(a,date)).requests)await review(r.id);
    const board=await view(a,date);
    for(const cell of cells){
      assert.ok(board.cells.find(c=>c.shift===cell.shift).members.includes("chau"));
      await call("admin/staffing","PUT",admin,{specialty:"Tim mạch",weekday:new Date(date).getUTCDay(),shift:cell.shift,minimum:1,target:null,active:true});
    }
    assert.ok((await slot("chau",date)).every(s=>s.time<"17:00"&&s.time>="08:00"));
    for(const [d,time] of [[date,"17:00"],[date,"22:00"],[dateKey(13),"02:30"]])
      await call("appointments","POST",patient,{doctor:"chau",date:d,time,member:"self",request:randomUUID()},400);
    const impacts=await call("doctor/roster/preview","POST",a,{cells});
    assert.ok(impacts.every(i=>i.pending===0&&i.confirmed===0));
    await ask(a,date,"urgent",{cells,impacts});
    assert.equal(db.prepare("SELECT count(*) n FROM busy_periods WHERE doctor='chau' AND date=?").get(date).n,0);
  });

});
