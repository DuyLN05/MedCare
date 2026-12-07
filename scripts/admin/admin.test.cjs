const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createDemo } = require("./server.cjs");

test("local administrator scope and related CRUD", async t => {
  const server = createDemo(":memory:", "demo-test");
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  let cookie = "";
  function request(path,method="GET",body) {
    return fetch(origin+path,{ method,headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify(body) });
  }
  assert.equal((await request("/admin/patients")).status,401);
  const login = await request("/admin/login","POST",{identifier:"admin@medcare.test",password:"demo-test"});
  assert.equal(login.status,200);
  cookie=login.headers.get("set-cookie").split(";")[0];
  for (const route of ["/api/appointments","/api/doctor/visits","/api/chat","/api/prescriptions","/api/results"])
    assert.equal((await request(route)).status,404);
  const entries = {};
  async function create(kind,data) {
    const path="/admin/"+kind;
    assert.equal((await request(path,"POST",data)).status,200);
    const row=(await (await request(path)).json()).find(rec=>rec.name===data.name);
    assert.ok(row);
    assert.equal(row.verifier,undefined);
    entries[kind]=path+"/"+encodeURIComponent(row.id);
    assert.equal((await request(entries[kind],"PUT",{...data,name:data.name+" mới"})).status,200);
    assert.ok((await (await request(path)).json()).some(rec=>rec.name===data.name+" mới"));
    return row.id;
  }
  const specialty=await create("specialties",{name:"Chuyên khoa demo"});
  const profile=await create("profiles",{name:"Bác sĩ demo",title:"BS",years:5,specialty,bio:""});
  const account={name:"Tài khoản demo",identifier:"patient@medcare.test",password:"demo-account"};
  await create("patients",account);
  assert.equal((await request("/admin/patients","POST",account)).status,409);
  await create("doctors",{...account,identifier:"0912345678",profile});
  assert.equal((await request(entries.specialties,"DELETE",{})).status,409);
  assert.equal((await request(entries.profiles,"DELETE",{})).status,409);
  for (const kind of ["patients","doctors","profiles","specialties"]) {
    assert.equal((await request(entries[kind],"DELETE",{})).status,200);
    assert.equal((await request(entries[kind],"DELETE",{})).status,404);
  }
  assert.equal((await request("/admin/logout","POST",{})).status,200);
  assert.equal((await request("/admin/doctors")).status,401);
});
