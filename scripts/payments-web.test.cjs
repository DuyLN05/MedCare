const test=require("node:test"),assert=require("node:assert/strict");
const {chromium}=require(process.env.MEDCARE_PLAYWRIGHT || "playwright");
const {spawn}=require("node:child_process"),{once}=require("node:events"),{mkdtempSync,rmSync}=require("node:fs");
const {join}=require("node:path"),{tmpdir}=require("node:os"),{randomBytes,scryptSync}=require("node:crypto");
test("patient checkout and admin transaction history with an existing fee",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"medcare-pay-web-")),salt=randomBytes(16).toString("hex"),password=randomBytes(16).toString("hex");
  require("./test-work-hours.cjs").fileFixture(join(dir,"booking.sqlite"));
  const now="2026-12-07T07:00:00+07:00",email="admin@example.test";
  const child=spawn(process.execPath,["-e",'Date.now=()=>Date.parse(process.env.TEST_NOW);require("./scripts/demo-doctors.cjs").ensurePreviewAccounts();require("./server/start.cjs")'],{env:{...process.env,
    MEDCARE_DATA_DIR:dir,TEST_NOW:now,PORT:"0",MEDCARE_BIND_HOST:"127.0.0.1",VNP_TMN_CODE:"TESTONLY",VNP_HASH_SECRET:randomBytes(32).toString("hex"),MEDCARE_PUBLIC_ORIGIN:"https://test.invalid",
    MEDCARE_PROFILE_ADMIN_EMAIL:email,MEDCARE_PROFILE_ADMIN_VERIFIER:salt+":"+scryptSync(password,salt,64).toString("hex")},stdio:["ignore","pipe","inherit"]});
  t.after(async()=>{const stopped=once(child,"close");child.kill();await stopped;rmSync(dir,{recursive:true})});
  const [line]=await once(child.stdout,"data"),url=String(line).match(/http:\/\/localhost:\d+/)[0];
  const browser=await chromium.launch({executablePath:process.env.MEDCARE_BROWSER||undefined});t.after(()=>browser.close());
  const admin=await browser.newPage();await admin.goto(url+"/admin");
  await admin.locator("#email").fill(email);await admin.locator("#password").fill(password);await admin.locator("#login button").click();
  const fixture=new (require("node:sqlite").DatabaseSync)(join(dir,"booking.sqlite"));
  try{fixture.prepare("INSERT OR REPLACE INTO visit_fees(doctor,amount) VALUES(?,?)").run("chau",150000)}finally{fixture.close()}
  await admin.locator("#financeTab").click();
  await admin.getByRole("heading",{name:"Danh sách giao dịch"}).waitFor();
  assert.equal(await admin.getByRole("heading",{name:"Giá khám theo bác sĩ"}).count(),0);
  const patient=await browser.newPage({viewport:{width:390,height:844}});
  await patient.clock.setFixedTime(new Date(now));await patient.goto(url);
  const btn=name=>patient.getByRole("button",{name,exact:true}).last();
  await patient.getByLabel("Email hoặc số điện thoại",{exact:true}).fill("benhnhan@example.test");
  await patient.getByLabel("Mật khẩu",{exact:true}).fill("benhnhan123");await btn("Đăng nhập").click();
  await btn("Bác sĩ").click();await patient.getByLabel("Tìm bác sĩ",{exact:true}).fill("nguyen minh chau");
  await patient.route("**/api/payment-quote?**",route=>route.fulfill({status:503,json:{error:"Máy chủ tạm gián đoạn."}}),{times:1});
  await patient.route("**/api/slots?**",route=>route.abort("failed"),{times:1});
  await btn("Đặt lịch").click();
  await btn("Tải lại phí khám").waitFor();
  await btn("Tải lại khung giờ").click();
  await btn("08:00").click();
  assert.ok(await btn("Gửi yêu cầu đặt lịch").isDisabled());
  assert.equal(await btn("Tải lại khung giờ").count(),0);
  await btn("Tải lại phí khám").click();
  await patient.getByText("Phí khám · 150.000 ₫",{exact:true}).waitFor();
  await btn("Giữ chỗ và thanh toán").click();await patient.getByText("Chờ thanh toán",{exact:true}).waitFor();
  let checkout=false;
  await patient.route("https://sandbox.vnpayment.vn/**",async route=>{
    const target=new URL(route.request().url());checkout=target.searchParams.get("vnp_Amount")==="15000000";
    await route.fulfill({status:200,contentType:"text/plain",body:"Sandbox checkout intercepted by test"});
  });
  await btn("Thanh toán qua VNPay").click();await patient.waitForURL("https://sandbox.vnpayment.vn/**");assert.ok(checkout);
  await patient.goto(url+"/#appointments");await btn("Lịch sử giao dịch").click();await patient.getByText(/150.000 ₫ · Đang chờ thanh toán/).waitFor();
  await admin.locator("#reloadFinance").click();await admin.locator("#transactions").getByText(/150.000 ₫/).waitFor();
});
