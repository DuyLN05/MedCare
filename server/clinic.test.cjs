const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createApi, dateKey } = require("./api.cjs");
const { provisionDemoDoctors, profiles } = require("../scripts/demo-doctors.cjs");
const { scryptSync, randomBytes } = require("node:crypto");

test("profile admin edits reach the mobile directory and preserve concurrent changes", async t => {
  const password = randomBytes(20).toString("hex"), email = "admin@medcare.test";
  const salt = randomBytes(16).toString("hex");
  const storage=new DatabaseSync(":memory:");
  const api = createApi(storage,{email,verifier:salt+":"+scryptSync(password,salt,64).toString("hex")});
  const server = http.createServer(api.handler);
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve)); api.close();});
  const root = "http://127.0.0.1:"+server.address().port+"/api/";
  const login = password => fetch(root+"admin/login",{method:"POST",body:JSON.stringify({email,password})});
  assert.equal((await login("wrong")).status,401);
  const admin = {Authorization:"Bearer "+(await (await login(password)).json()).token};
  const account=await fetch(root+"auth/register",{method:"POST",body:JSON.stringify({name:"Test",email:"directory@example.test",password:randomBytes(16).toString("hex")})});
  const patient = {Authorization:"Bearer "+(await account.json()).token};
  const url = root+"admin/profiles";
  assert.equal((await fetch(url,{headers:patient})).status,401);
  const {profiles} = await (await fetch(url,{headers:admin})).json();
  const doctor = {...profiles[0],name:"Bác sĩ kiểm thử"};
  const update = {method:"PUT",headers:admin,body:JSON.stringify(doctor)};
  assert.equal((await fetch(url+"/"+doctor.id,update)).status,200);
  assert.equal((await fetch(url+"/"+doctor.id,update)).status,409);
  const mobile = await (await fetch(root+"doctor-profiles",{headers:patient})).json();
  assert.equal(mobile.find(d=>d.id===doctor.id).name,doctor.name);
  const draft={...doctor,name:"Bác sĩ mới",version:0};
  const create=await fetch(url,{method:"POST",headers:admin,body:JSON.stringify(draft)});
  assert.equal(create.status,200);
  const created=await create.json();
  const directory=()=>fetch(root+"directory",{headers:patient}).then(r=>r.json());
  assert.ok((await directory()).some(d=>d.id===created.id));
  const remove=()=>fetch(url+"/"+created.id,{method:"DELETE",headers:admin,body:JSON.stringify({version:created.version})});
  const date=dateKey(2);
  await fetch(root+"session",{method:"POST",headers:patient});
  storage.prepare("INSERT INTO agreed_work_periods VALUES(?,?,?,?)").run(created.id,new Date(date).getUTCDay(),"08:00","10:30");
  const booking=await fetch(root+"appointments",{method:"POST",headers:patient,body:JSON.stringify({
    doctor:created.id,date,time:"08:00",member:"self",request:"directory-test"
  })});
  assert.equal(booking.status,201);
  assert.equal((await remove()).status,409);
  const unused=await (await fetch(url,{method:"POST",headers:admin,body:JSON.stringify(draft)})).json();
  assert.equal((await fetch(url+"/"+unused.id,{method:"DELETE",headers:admin,body:JSON.stringify({version:unused.version})})).status,200);
  assert.ok(!(await directory()).some(d=>d.id===unused.id));
  assert.equal((await fetch(root+"chat/unread",{headers:admin})).status,401);
  assert.equal((await fetch(root+"admin/logout",{method:"POST",headers:admin})).status,200);
  assert.equal((await fetch(url,{headers:admin})).status,401);
});

test("assistant coordination, patient consent and doctor completion", async (t) => {
  t.mock.method(Date,"now",()=>Date.parse("2026-12-07T07:00:00+07:00"));
  const dir = mkdtempSync(join(tmpdir(), "medcare-confirm-"));
  const filename = join(dir, "booking.sqlite");
  const api = createApi(filename);
  const db = new DatabaseSync(filename);
  provisionDemoDoctors(db);require("../scripts/test-work-hours.cjs").allowTestHours(db);
  db.close();
  const server = http.createServer(api.handler);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    api.close();
    rmSync(dir, { recursive: true });
  });
  const call = (path, method, token, body) => fetch(
    "http://127.0.0.1:" + server.address().port + "/api/" + path,
    { method, headers: { Authorization: "Bearer " + token }, body: JSON.stringify(body) }
  );
  const patient = (await (await call("auth/register", "POST", "", {
    assistant:true,doctorId:"chau",name: "Test Patient", email: "patient@example.test", password: "patient-test123"
  })).json()).token;
  const [doctor, other] = await Promise.all(profiles.map(async profile =>
    (await (await call("auth/login", "POST", "", profile)).json()).token
  ));
  const assistant=(await (await call("auth/login","POST","",{email:"troly@example.test",password:"troly1234"})).json()).token;
  const body = { doctor: profiles[0].doctor, date: dateKey(1), time: "09:30", member: "self", request: "confirm-test" };
  await t.test("doctor profile edits are scoped to the signed-in doctor and visible to patients", async () => {
    const profile = {name:"Bác sĩ thử nghiệm",title:"BS",years:8,bio:"Giới thiệu thử nghiệm",version:0};
    assert.equal((await call("doctor/profile","PUT",patient,profile)).status,403);
    assert.equal((await call("doctor/profile","PUT",doctor,{...profile,years:-1})).status,400);
    const edited = await call("doctor/profile","PUT",doctor,{...profile,id:profiles[1].doctor});
    assert.equal(edited.status,200);
    const saved = await edited.json();
    assert.deepEqual(saved,{...profile,id:body.doctor,version:1});
    assert.deepEqual(await (await call("doctor-profiles","GET",patient)).json(),[saved]);
    assert.equal((await call("doctor/profile","PUT",doctor,profile)).status,409);
  });
  assert.equal((await call("appointments","POST",patient,{...body,note:"x".repeat(1001)})).status,400);
  const note = "Tôi sẽ mang theo kết quả lần trước.";
  const booked = await call("appointments", "POST", patient, {...body,note:"  "+note+"  "});
  assert.equal(booked.status, 201);
  const [visit] = await booked.json();
  assert.equal(visit.status, "pending");
  assert.equal(visit.queueNumber,1);
  assert.equal(visit.note,note);
  assert.equal(visit.canChat,1);
  const chatPath = "appointments/"+visit.id+"/messages";
  for (const participant of [patient,doctor]) {
    assert.equal((await call(chatPath,"GET",participant)).status,200);
  }
  const path = "doctor/appointments/" + visit.id + "/confirm";
  assert.equal((await call(path, "PUT", patient)).status, 403);
  assert.equal((await call(path, "PUT", other)).status, 403);
  const [waiting] = await (await call("doctor/appointments", "GET", doctor)).json();
  assert.equal(waiting.status, "pending");
  assert.equal(waiting.queueNumber,visit.queueNumber);
  assert.equal(waiting.note,note);
  const appointmentPath = "doctor/appointments/" + visit.id;
  await t.test("doctor notes are editable by the assigned doctor and separate from patient notes", async () => {
    const path = appointmentPath+"/note";
    const draft = {previous:"",note:"Xem lại hồ sơ trước buổi khám."};
    assert.equal((await call(path,"PUT",patient,draft)).status,403);
    assert.equal((await call(path,"PUT",other,draft)).status,404);
    const saved = await (await call(path,"PUT",doctor,draft)).json();
    assert.equal(saved.find(v=>v.id===visit.id).doctorNote,draft.note);
    const patientVisit = (await (await call("appointments","GET",patient)).json()).find(v=>v.id===visit.id);
    assert.equal(patientVisit.note,note);
    assert.equal(patientVisit.doctorNote,undefined);
    assert.equal((await call(path,"PUT",doctor,{previous:"",note:"Khác"})).status,409);
    assert.equal((await call(path,"PUT",doctor,{previous:draft.note,note:""})).status,200);
  });

  const q="?doctor=chau&date="+dateKey();
  const schedule=(operation,data={},token=assistant)=>call("assistant/"+operation+q,"PUT",token,data);
  const change=(action,data={})=>schedule("appointments/"+visit.id+"/"+action,data);
  const current=async()=> (await (await call("appointments","GET",patient)).json()).find(v=>v.id===visit.id);
  const stranger=(await (await call("auth/register","POST","",{name:"Test Other",email:"other@example.test",password:"other-test123"})).json()).token;
  assert.equal((await call(path,"PUT",doctor)).status,403);
  assert.equal((await call("assistant/schedule?doctor=anh&date="+dateKey(),"GET",assistant)).status,403);
  const snapshot=await (await call("assistant/schedule"+q,"GET",assistant)).json();
  assert.deepEqual(Object.keys(snapshot.visits[0]).sort(),["id","patientName","status","doctor","date","time","queueNumber","contact","closed","canAbsent","payment"].sort());
  assert.equal(snapshot.visits[0].queueNumber,visit.queueNumber);
  for(const endpoint of ["doctor/appointments","appointments","appointments/"+visit.id+"/result",chatPath])
    assert.equal((await call(endpoint,"GET",assistant)).status,403);
  for(const token of [doctor,patient])assert.equal((await schedule("appointments/"+visit.id+"/check-in",{},token)).status,403);
  assert.equal((await schedule("hours",{date:body.date,time:"11:45",open:true})).status,409);
  assert.equal((await change("check-in")).status,404);
  assert.equal((await call(appointmentPath+"/start","PUT",doctor)).status,409);
  assert.equal((await change("confirm")).status,200);
  assert.equal((await current()).status,"awaiting_payment");
  const checkout=await (await call("payments/"+visit.id+"/checkout","POST",patient)).json();
  assert.equal((await call("payments/"+visit.id+"/resolve","POST",patient,{...checkout,outcome:"success"})).status,200);
  assert.equal((await current()).status,"confirmed");
  assert.equal((await current()).queueNumber,visit.queueNumber);
  assert.equal((await change("confirm")).status,200);
  const confirmed=await (await call("appointment-notices","GET",patient)).json();
  assert.equal(confirmed.event,"paid");
  assert.equal(confirmed.time,body.time);
  assert.equal(await (await call("appointment-notices/"+confirmed.id,"DELETE",patient)).json(),null);
  assert.equal((await change("absent")).status,409);
  assert.equal((await call(appointmentPath+"/start","PUT",doctor)).status,409);
  const result={summary:"Kết quả thử",prescription:"Đơn thử"};
  assert.equal((await call(appointmentPath+"/result","PUT",assistant,result)).status,403);
  assert.equal((await call(appointmentPath+"/result","PUT",doctor,result)).status,409);
  const plan=new DatabaseSync(filename);
  try{
    plan.prepare("INSERT OR REPLACE INTO agreed_work_periods VALUES(?,?,?,?)").run("chau",new Date(body.date+"T12:00:00Z").getUTCDay(),"08:00","10:30");
    assert.equal((await schedule("hours",{date:body.date,time:"14:00",open:true})).status,409);
    assert.equal((await call("appointments","POST",patient,{...body,time:"14:00",request:"outside-agreement"})).status,409);
  }finally{plan.close()}
  const move={date:dateKey(),time:"13:30",reason:"Đổi ca"};
  let previousProposalId=null;
  const offer=async(data)=>{
    assert.equal((await change("propose",{...data,previousProposalId})).status,200);
    previousProposalId=(await current()).proposal.id;
    return previousProposalId;
  };
  const answer=(id,action,token=patient)=>call("proposals/"+id+"/"+action,"PUT",token);
  const original=await offer(move);
  assert.equal((await change("confirm")).status,409);
  assert.equal((await change("decline")).status,409);
  const inboxFor=async(token)=> (await call("appointment-notices","GET",token)).json();
  const notice=await inboxFor(patient);
  assert.equal(notice.proposalId,original);
  assert.equal(notice.previousTime,body.time);
  assert.equal(notice.time,move.time);
  assert.equal(notice.reason,move.reason);
  await call("appointment-notices/"+notice.id,"DELETE",stranger);
  assert.deepEqual(await inboxFor(patient),notice);
  await call("appointment-notices/"+notice.id,"DELETE",patient);
  assert.equal(await inboxFor(patient),null);
  assert.equal((await current()).proposal.id,original);
  assert.equal((await answer(original,"accept",stranger)).status,404);
  assert.equal((await answer(original,"reject")).status,200);
  assert.equal((await current()).date,body.date);
  assert.equal((await change("propose",{...move,previousProposalId:null})).status,409);
  const replaced=await offer(move);
  const latest=await offer({...move,time:"14:00"});
  assert.equal((await inboxFor(patient)).proposalId,latest);
  assert.equal((await answer(replaced,"accept")).status,409);
  await call("appointments","POST",stranger,{...body,date:move.date,time:"14:00",request:"competing-visit"});
  assert.equal((await answer(latest,"accept")).status,409);
  const alternative=(id,token)=>call("proposals/"+id+"/alternative","PUT",token,{date:move.date,time:"14:00"});
  assert.equal((await alternative(latest,stranger)).status,404);
  assert.equal((await alternative(replaced,patient)).status,409);
  assert.equal((await alternative(latest,patient)).status,409);
  assert.equal((await current()).proposal.id,latest);
  assert.equal((await current()).time,body.time);
  assert.equal((await current()).date,body.date);
  assert.equal((await current()).queueNumber,1);
  assert.equal((await call("proposals/"+latest+"/alternative","PUT",patient,{date:move.date,time:"15:30"})).status,200);
  assert.equal((await current()).status,"pending");
  assert.equal((await current()).queueNumber,2);
  const accepted=await offer(move);
  assert.equal((await answer(accepted,"accept")).status,200);
  assert.equal((await answer(accepted,"accept")).status,409);
  assert.equal((await current()).time,move.time);
  assert.equal((await current()).status,"confirmed");
  assert.equal((await current()).queueNumber,2);
  const automatic=await inboxFor(patient);
  assert.equal(automatic.kind,"confirmed");
  await call("appointment-notices/"+automatic.id,"DELETE",patient);
  const reminder=await inboxFor(patient);
  assert.equal(reminder.kind,"reminder");
  assert.equal(reminder.queueNumber,2);
  const legacyBusy=new DatabaseSync(filename);
  try{
    const period=legacyBusy.prepare("INSERT INTO busy_periods(doctor,date,startTime,endTime,request,reason) VALUES(?,?,?,'14:00','legacy-clinic','')").run(body.doctor,move.date,move.time);
    legacyBusy.prepare("INSERT INTO busy_impacts VALUES(?,?,1)").run(period.lastInsertRowid,visit.id);
  }finally{legacyBusy.close()}
  const handled=await (await call("assistant/schedule"+q,"GET",assistant)).json();
  assert.equal(handled.visits.find(v=>v.id===visit.id).affected,true);
  assert.equal((await current()).status,"confirmed");
  assert.equal((await call(appointmentPath+"/start","PUT",other)).status,404);
  assert.equal((await call(appointmentPath+"/result","PUT",doctor,result)).status,409);
  assert.equal((await call(appointmentPath+"/start","PUT",doctor)).status,200);
  assert.equal((await change("absent")).status,409);
  assert.equal((await change("propose",move)).status,409);
  assert.equal((await call(appointmentPath+"/start","PUT",doctor)).status,200);
  assert.equal((await current()).status,"in_progress");
  const fresh=await (await call("appointments","POST",patient,{...body,request:"cancel-race"})).json();
  const second=fresh.find(v=>v.request==="cancel-race");
  const proposed=await (await schedule("appointments/"+second.id+"/propose",{...move,time:"15:00",previousProposalId:null})).json();
  const race=proposed.visits.find(v=>v.id===second.id).proposal;
  const [cancel,accept]=await Promise.all([call("appointments/"+second.id,"DELETE",patient),answer(race.id,"accept")]);
  assert.equal(cancel.status,200);
  assert.ok([200,409].includes(accept.status));
  assert.equal((await schedule("appointments/"+second.id+"/confirm")).status,409);
  const oldFixture=new DatabaseSync(filename);
  oldFixture.prepare("INSERT INTO appointments SELECT ?,owner,doctor,?,time,member,?,? FROM appointments WHERE id=?").run("missed",dateKey(-1),"confirmed","missed",visit.id);
  oldFixture.close();
  assert.equal((await schedule("appointments/missed/absent")).status,200);
  assert.equal((await call("doctor/appointments/missed/start","PUT",doctor)).status,409);
  const elsewhere=await (await call("appointments","POST",patient,{...body,doctor:"anh",time:"10:30",request:"outside-doctor"})).json();
  const outside=elsewhere.find(v=>v.request==="outside-doctor");
  assert.equal((await schedule("appointments/"+outside.id+"/confirm",{doctor:"chau"})).status,404);
  assert.equal((await call("appointments/"+outside.id,"DELETE",patient)).status,200);
  const declineList=await (await call("appointments","POST",patient,{...body,time:"10:00",request:"decline-case"})).json();
  const declined=declineList.find(v=>v.request==="decline-case");
  assert.equal((await schedule("appointments/"+declined.id+"/decline",{reason:"Phòng khám tạm nghỉ."})).status,200);
  const denied=await (await call("appointment-notices","GET",patient)).json();
  assert.equal(denied.kind,"declined");
  assert.equal(denied.reason,"Phòng khám tạm nghỉ.");
  await call("appointment-notices/"+denied.id,"DELETE",patient);
  assert.equal((await schedule("appointments/"+declined.id+"/confirm")).status,409);
  const final=await (await call("appointments","GET",patient)).json();
  assert.equal(final.find(v=>v.id===second.id).proposal,null);
  await t.test("finishing a visit delivers one private completion notice", async (t) => {

    const resultPath = appointmentPath+"/result";
    const result = {summary:"Đã hoàn tất buổi khám.", prescription:"Nội dung đơn giả để kiểm thử."};
    const reviewPath="appointments/"+visit.id+"/review";
    const feedback={stars:4,comment:"Bác sĩ giải thích rõ."};
    assert.equal((await call(reviewPath,"PUT",patient,feedback)).status,409);
    assert.equal((await call(resultPath,"PUT",other,result)).status,404);
    const storage=new DatabaseSync(filename);
    try{
      storage.exec("CREATE TRIGGER simulated_save_failure BEFORE INSERT ON visit_results BEGIN SELECT RAISE(ABORT,\'test\'); END");
      assert.equal((await call(resultPath,"PUT",doctor,result)).status,500);
      assert.equal((await current()).status,"in_progress");
      storage.exec("DROP TRIGGER simulated_save_failure");
    }finally{storage.close()}
    const inbox = "appointment-notices";
    assert.equal(await (await call(inbox,"GET",patient)).json(),null);
    assert.equal((await call(resultPath,"PUT",doctor,result)).status,200);
    const notice = await (await call(inbox,"GET",patient)).json();
    assert.equal(notice.kind,"completed");
    assert.equal(notice.patientName,"Test Patient");
    const stranger = (await (await call("auth/login","POST","",{email:"other@example.test",password:"other-test123"})).json()).token;
    await t.test("the saved visit retains its result and prescription after a conflicting retry", async () => {
      assert.equal((await call(resultPath, "PUT", doctor, {...result, summary:"Bản khác"})).status, 409);
      assert.deepEqual(await (await call("appointments/"+visit.id+"/result","GET",patient)).json(), result);
    });
    await t.test("only the patient can rate a completed visit, once", async () => {
      assert.equal((await call(reviewPath,"PUT",stranger,feedback)).status,404);
      assert.equal((await call(reviewPath,"PUT",doctor,feedback)).status,403);
      assert.equal((await call(reviewPath,"PUT",patient,{stars:6})).status,400);
      for (let i=0;i<2;i++) {
        const saved = await call(reviewPath,"PUT",patient,feedback);
        assert.equal(saved.status,200);
        assert.equal((await saved.json()).find(a=>a.id===visit.id).stars,4);
      }
      assert.equal((await call(reviewPath,"PUT",patient,{stars:5})).status,409);
      const list=await (await call("doctor/appointments","GET",doctor)).json();
      assert.equal(list.find(a=>a.id===visit.id).comment,feedback.comment);
      assert.deepEqual(await (await call("doctor-ratings","GET",patient)).json(),[{id:body.doctor,count:1,total:4}]);
    });
    assert.equal(await (await call(inbox+"/"+notice.id,"DELETE",stranger)).json(),null);
    assert.deepEqual(await (await call(inbox,"GET",patient)).json(),notice);
    assert.equal(await (await call(inbox+"/"+notice.id,"DELETE",patient)).json(),null);
    assert.equal((await call(resultPath,"PUT",doctor,result)).status,200);
    assert.equal(await (await call(inbox,"GET",patient)).json(),null);
  });
  await t.test("appointment chat is private, ordered and safe to retry", async (t) => {
    const all = await (await call("appointments","GET",patient)).json();
    assert.equal(all.find(v=>v.id===visit.id).canChat,1);
    assert.equal(all.find(v=>v.id===visit.id).canChat,1);
    for (const [member,doctorId] of [["mother",body.doctor],["self",profiles[1].doctor]]) {
      const booking = {...body,member,doctor:doctorId,date:dateKey(3),request:"isolated-"+member};
      if(member!=="self"){
        assert.equal((await call("appointments","POST",patient,booking)).status,400);
        const legacy=new DatabaseSync(filename);
        legacy.prepare("INSERT INTO appointments SELECT ?,owner,?,?,?,?,'pending',? FROM appointments WHERE id=?")
          .run("family-history",doctorId,booking.date,booking.time,member,booking.request,visit.id);
        legacy.close();
      }else assert.equal((await call("appointments","POST",patient,booking)).status,201);
      const created = await (await call("appointments","GET",patient)).json();
      const separate = created.find(v=>v.member===member && v.doctor===doctorId && v.date===booking.date);
      assert.equal(separate.canChat,1);
      const messages = "appointments/"+separate.id+"/messages";
      const assigned = doctorId===body.doctor ? doctor : other;
      assert.deepEqual((await (await call(messages,"GET",assigned)).json()).messages,[]);
      assert.equal((await call(messages,"POST",patient,{request:"pre-visit",text:"Chào bác sĩ"})).status,200);
      assert.equal((await call(messages,"POST",assigned,{request:"pre-reply",text:"Chào bạn"})).status,200);
      assert.equal((await (await call(messages,"GET",patient)).json()).messages.length,2);
      assert.equal((await call("appointments/"+separate.id,"DELETE",patient)).status,200);
      assert.equal((await call(messages,"GET",patient)).status,403);
    }
    const chat = "appointments/"+visit.id+"/messages";
    const stranger = (await (await call("auth/register","POST","",{
      name:"Another patient",email:"chat-test@example.test",password:"another-test123"
    })).json()).token;
    const first = {request:"chat-first",text:"Chào bác sĩ"};
    for (const outsider of [stranger,other]) {
      assert.equal((await call(chat,"GET",outsider)).status,404);
      assert.equal((await call(chat,"POST",outsider,first)).status,404);
    }
    const inbox=async token=>(await call("chat/inbox","GET",token)).json();
    assert.deepEqual(await inbox(doctor),[]);
    const sent = await (await call(chat,"POST",patient,first)).json();
    assert.deepEqual((await inbox(doctor)).map(row=>[row.threadId,row.unread]),[[visit.id,1]]);
    assert.deepEqual(await inbox(other),[]);
    const unread = async token => (await call("chat/unread","GET",token)).json();
    assert.deepEqual(await unread(patient),[]);
    assert.deepEqual(await unread(doctor),[visit.id]);
    assert.deepEqual(await unread(other),[]);
    assert.deepEqual(await unread(stranger),[]);
    assert.equal(sent.sender,"patient");
    assert.deepEqual(await (await call(chat,"POST",patient,first)).json(),sent);
    assert.equal((await call(chat,"POST",patient,{...first,text:"Khác"})).status,409);
    assert.equal((await call(chat,"POST",doctor,{...first,text:"  "})).status,400);
    assert.deepEqual((await (await call(chat,"GET",doctor)).json()).messages,[sent]);
    const response = await (await call(chat,"POST",doctor,{request:"chat-reply",text:"Chào bạn"})).json();
    assert.deepEqual(await unread(patient),[visit.id]);
    assert.equal((await call(chat+"?readThrough="+sent.id,"PUT",stranger)).status,404);
    assert.equal((await call(chat+"?readThrough="+sent.id,"PUT",patient)).status,200);
    assert.deepEqual(await unread(patient),[visit.id]);
    assert.equal((await call(chat+"?readThrough="+response.id,"PUT",patient)).status,200);
    assert.deepEqual(await unread(patient),[]);
    assert.deepEqual(await unread(doctor),[visit.id]);
    assert.equal((await call(chat+"?readThrough="+sent.id,"PUT",doctor)).status,200);
    assert.deepEqual(await unread(doctor),[]);
    assert.deepEqual((await inbox(doctor)).map(row=>[row.threadId,row.unread]),[[visit.id,0]]);
    assert.equal(response.sender,"doctor");
    assert.deepEqual((await (await call(chat+"?after="+sent.id,"GET",patient)).json()).messages,[response]);
    assert.deepEqual((await (await call(chat+"?before="+response.id,"GET",patient)).json()).messages,[sent]);
    await t.test("later appointments reuse the conversation and retain older messages and read markers", async () => {
      const previous = all.find(v=>v.id===visit.id);
      assert.equal(previous.threadId,all.find(v=>v.id===visit.id).threadId);
      const fixtureVisit=new DatabaseSync(filename);
      fixtureVisit.prepare("INSERT INTO appointments SELECT ?,owner,doctor,date,time,member,?,? FROM appointments WHERE id=?").run("legacy-thread","cancelled","legacy-thread",visit.id);
      fixtureVisit.close();
      const otherVisitChat = "appointments/legacy-thread/messages";
      assert.deepEqual(await (await call(otherVisitChat,"POST",patient,first)).json(),sent);
      const fixture = new DatabaseSync(filename);
      fixture.prepare("INSERT INTO chat_messages(appointment,sender,request,text,createdAt) VALUES(?,?,?,?,?)")
        .run(previous.id,"doctor","legacy-msg","Tin nhắn từ lịch cũ",new Date().toISOString());
      fixture.close();
      const history = (await (await call(chat,"GET",patient)).json()).messages;
      assert.equal(history.length,3);
      assert.equal(history[2].text,"Tin nhắn từ lịch cũ");
      assert.deepEqual((await (await call(otherVisitChat,"GET",doctor)).json()).messages,history);
      assert.deepEqual(await unread(patient),[previous.threadId]);
      assert.equal((await call(chat+"?readThrough="+history[2].id,"PUT",patient)).status,200);
      assert.deepEqual(await unread(patient),[]);
    });
    await t.test("photo messages are private, retryable and load separately from history", async () => {
      const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC90AAAAASUVORK5CYII=";
      for (const [sender,recipient,text] of [[patient,doctor,""],[doctor,patient,"Ảnh kèm ghi chú"]]) {
        const payload = {request:"photo-test",image,text};
        const result = await call(chat,"POST",sender,payload);
        assert.equal(result.status,200);
        const photo = await result.json();
        assert.equal(photo.hasImage,1);
        assert.equal(photo.text,text);
        assert.deepEqual(await (await call(chat,"POST",sender,payload)).json(),photo);
        const path = chat+"?image="+photo.id;
        assert.equal((await call(path,"GET",stranger)).status,404);
        assert.deepEqual(await (await call(path,"GET",recipient)).json(),{image});
        const history = await (await call(chat+"?after="+(photo.id-1),"GET",recipient)).json();
        assert.deepEqual(history.messages,[photo]);
        assert.equal("image" in photo,false);
      }
      assert.equal((await call(chat,"POST",patient,{request:"bad-photo",image:"data:image/png;base64,YWJj"})).status,400);
    });
  });
  await t.test("structured prescription is authorized, validated, atomic and retryable", async () => {
    const storage=new DatabaseSync(filename);
    const id="structured-rx";
    const path="doctor/appointments/"+id+"/exam-result";
    const line={id:"paracetamol-500",quantity:2,dose:1,frequency:2,note:""};
    const payload={summary:"Kết quả thử nghiệm",items:[line]};
    const save=(token,body)=>call(path,"PUT",token,body);
    try {
      storage.prepare("INSERT INTO appointments SELECT ?,owner,doctor,?,time,member,'in_progress',? FROM appointments WHERE id=?").run(id,"2020-01-02",id,visit.id);
      assert.equal((await save(assistant,payload)).status,403);
      assert.equal((await save(other,payload)).status,404);
      for(const items of [[line,line],[{...line,id:"unknown"}],[{...line,quantity:0}],[{...line,dose:0}]]){
        assert.equal((await save(doctor,{...payload,items})).status,400);
      }
      storage.exec("CREATE TRIGGER fail_rx BEFORE INSERT ON prescription_details BEGIN SELECT RAISE(ABORT,'test'); END");
      assert.equal((await save(doctor,payload)).status,500);
      assert.equal(storage.prepare("SELECT status FROM appointments WHERE id=?").get(id).status,"in_progress");
      assert.equal(storage.prepare("SELECT 1 FROM visit_results WHERE appointment=?").get(id),undefined);
      storage.exec("DROP TRIGGER fail_rx");
      for(let i=0;i<2;i++)assert.equal((await save(doctor,payload)).status,200);
      assert.equal((await save(doctor,{...payload,items:[]})).status,409);
      const result=await (await call("appointments/"+id+"/result","GET",patient)).json();
      assert.equal(result.items[0].name,"Paracetamol");
      assert.equal(result.items[0].quantity,2);
      assert.match(result.prescription,/500 mg/);
    } finally {storage.close()}
  });

});
