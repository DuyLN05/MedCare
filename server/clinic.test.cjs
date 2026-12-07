const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createApi, dateKey } = require("./api.cjs");
const { provisionDemoDoctors, profiles } = require("../scripts/demo-doctors.cjs");

test("only the assigned doctor can confirm a pending appointment", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "medcare-confirm-"));
  const filename = join(dir, "booking.sqlite");
  const api = createApi(filename);
  const db = new DatabaseSync(filename);
  provisionDemoDoctors(db);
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
    name: "Test Patient", email: "patient@example.test", password: "patient-test123"
  })).json()).token;
  const [doctor, other] = await Promise.all(profiles.map(async profile =>
    (await (await call("auth/login", "POST", "", profile)).json()).token
  ));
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
  assert.equal(visit.note,note);
  assert.equal(visit.canChat,1);
  const chatPath = "appointments/"+visit.id+"/messages";
  for (const participant of [patient,doctor]) {
    assert.equal((await call(chatPath,"GET",participant)).status,200);
  }
  const path = "doctor/appointments/" + visit.id + "/confirm";
  assert.equal((await call(path, "PUT", patient)).status, 403);
  assert.equal((await call(path, "PUT", other)).status, 404);
  const [waiting] = await (await call("doctor/appointments", "GET", doctor)).json();
  assert.equal(waiting.status, "pending");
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
  const move = {previousDate: body.date, previousTime: body.time, date: dateKey(2), time:"13:30"};
  assert.equal((await call(appointmentPath+"/reschedule","PUT",other,move)).status,404);
  assert.equal((await call(appointmentPath+"/decline","PUT",patient,move)).status,403);
  const hours = {date:move.date,time:move.time,open:false};
  assert.equal((await call("doctor/hours","PUT",doctor,hours)).status,200);
  assert.equal((await call(appointmentPath+"/reschedule","PUT",doctor,move)).status,409);
  assert.equal(await (await call("reschedule-notices","GET",patient)).json(),null);
  await call("doctor/hours","PUT",doctor,{...hours,open:true});
  assert.equal((await call(appointmentPath+"/reschedule","PUT",doctor,move)).status,200);
  const [moved] = await (await call("appointments","GET",patient)).json();
  assert.deepEqual([moved.date,moved.time,moved.status],[move.date,move.time,"pending"]);
  await t.test("rescheduling notifies only the patient on login until acknowledged", async () => {
    const login = await call("auth/login","POST","",{email:"patient@example.test",password:"patient-test123"});
    const returning = (await login.json()).token;
    const notices = "reschedule-notices";
    const notice = await (await call(notices,"GET",returning)).json();
    assert.deepEqual([notice.previousDate,notice.previousTime,notice.date,notice.time],
      [body.date,body.time,move.date,move.time]);
    assert.equal(notice.doctor,body.doctor);
    const stranger = (await (await call("auth/register","POST","",{
      name:"Test Other",email:"other@example.test",password:"other-test123"
    })).json()).token;
    assert.equal(await (await call(notices,"GET",stranger)).json(),null);
    await call(notices+"/"+notice.id,"DELETE",stranger);
    assert.equal((await (await call(notices,"GET",returning)).json()).id,notice.id);
    await call(appointmentPath+"/reschedule","PUT",doctor,move);
    assert.equal(await (await call(notices+"/"+notice.id,"DELETE",returning)).json(),null);
    assert.equal(await (await call(notices,"GET",patient)).json(),null);
  });
  assert.equal((await call(path+"?date="+body.date+"&time="+body.time,"PUT",doctor)).status,409);
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await call(path, "PUT", doctor)).status, 200);
  }
  const [confirmed] = await (await call("appointments", "GET", patient)).json();
  assert.equal(confirmed.status, "confirmed");
  assert.equal(confirmed.canChat,1);
  assert.equal((await call(appointmentPath+"/decline","PUT",doctor,move)).status,409);
  const decline = {previousDate:moved.date,previousTime:moved.time};
  assert.equal((await call(appointmentPath+"/decline","PUT",doctor,decline)).status,409);
  assert.equal((await call(appointmentPath+"/reschedule","PUT",doctor,{...decline,date:body.date,time:body.time})).status,409);
  const pending = await (await call("appointments","POST",patient,{...body,request:"another-visit"})).json();
  const second = pending.find(v=>v.id!==visit.id);
  assert.equal((await call("doctor/appointments/"+second.id+"/decline","PUT",doctor,{previousDate:second.date,previousTime:second.time})).status,200);
  assert.equal((await call("appointments/" + second.id, "DELETE", patient)).status, 404);
  const visits = await (await call("appointments","GET",patient)).json();
  assert.equal(visits.find(v=>v.id===second.id).status,"declined");
  assert.deepEqual(visits.find(v=>v.id===visit.id), confirmed);
  const available = await (await call("slots?doctor="+body.doctor+"&date="+moved.date,"GET",patient)).json();
  assert.equal(available.find(h=>h.time===moved.time).available,false);
  assert.equal((await call("doctor/appointments/"+second.id+"/confirm", "PUT", doctor)).status, 409);
  await t.test("finishing a visit delivers one private completion notice", async (t) => {
    const fixture = new DatabaseSync(filename);
    const owner = fixture.prepare("SELECT owner FROM appointments WHERE id=?").get(visit.id).owner;
    fixture.prepare("INSERT INTO appointments VALUES(?,?,?,?,?,?,'confirmed',?)")
      .run("finished-test",owner,body.doctor,dateKey(-1),"09:00","self","past-visit");
    fixture.close();
    const resultPath = "doctor/appointments/finished-test/result";
    const result = {summary:"Đã hoàn tất buổi khám.", prescription:"Nội dung đơn giả để kiểm thử."};
    const reviewPath="appointments/finished-test/review";
    const feedback={stars:4,comment:"Bác sĩ giải thích rõ."};
    assert.equal((await call(reviewPath,"PUT",patient,feedback)).status,409);
    assert.equal((await call(resultPath,"PUT",other,result)).status,404);
    const inbox = "appointment-notices";
    assert.equal(await (await call(inbox,"GET",patient)).json(),null);
    assert.equal((await call(resultPath,"PUT",doctor,result)).status,200);
    const notice = await (await call(inbox,"GET",patient)).json();
    assert.equal(notice.kind,"completed");
    assert.equal(notice.patientName,"Test Patient");
    const stranger = (await (await call("auth/login","POST","",{email:"other@example.test",password:"other-test123"})).json()).token;
    await t.test("the saved visit retains its result and prescription after a conflicting retry", async () => {
      assert.equal((await call(resultPath, "PUT", doctor, {...result, summary:"Bản khác"})).status, 409);
      assert.deepEqual(await (await call("appointments/finished-test/result","GET",patient)).json(), result);
    });
    await t.test("only the patient can rate a completed visit, once", async () => {
      assert.equal((await call(reviewPath,"PUT",stranger,feedback)).status,404);
      assert.equal((await call(reviewPath,"PUT",doctor,feedback)).status,403);
      assert.equal((await call(reviewPath,"PUT",patient,{stars:6})).status,400);
      for (let i=0;i<2;i++) {
        const saved = await call(reviewPath,"PUT",patient,feedback);
        assert.equal(saved.status,200);
        assert.equal((await saved.json()).find(a=>a.id==="finished-test").stars,4);
      }
      assert.equal((await call(reviewPath,"PUT",patient,{stars:5})).status,409);
      const list=await (await call("doctor/appointments","GET",doctor)).json();
      assert.equal(list.find(a=>a.id==="finished-test").comment,feedback.comment);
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
    assert.equal(all.find(v=>v.id==="finished-test").canChat,1);
    assert.equal(all.find(v=>v.id===visit.id).canChat,1);
    for (const [member,doctorId] of [["mother",body.doctor],["self",profiles[1].doctor]]) {
      const booking = {...body,member,doctor:doctorId,date:dateKey(3),request:"isolated-"+member};
      const created = await (await call("appointments","POST",patient,booking)).json();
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
    const sent = await (await call(chat,"POST",patient,first)).json();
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
    assert.equal(response.sender,"doctor");
    assert.deepEqual((await (await call(chat+"?after="+sent.id,"GET",patient)).json()).messages,[response]);
    assert.deepEqual((await (await call(chat+"?before="+response.id,"GET",patient)).json()).messages,[sent]);
    await t.test("later appointments reuse the conversation and retain older messages and read markers", async () => {
      const previous = all.find(v=>v.id==="finished-test");
      assert.equal(previous.threadId,all.find(v=>v.id===visit.id).threadId);
      const otherVisitChat = "appointments/"+previous.id+"/messages";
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
});
