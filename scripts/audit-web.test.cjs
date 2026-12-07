const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { once } = require("node:events");
const { chromium } = require(process.env.MEDCARE_PLAYWRIGHT || "playwright");
const { dateKey } = require("../server/api.cjs");

test("Patient booking retry, family records, offline unlock and account switch", {timeout: 100000}, async t => {
  const dataDir = mkdtempSync(join(tmpdir(), "medcare-browser-"));
  require("./test-work-hours.cjs").fileFixture(join(dataDir,"booking.sqlite"));
  const server = spawn(process.execPath, ["server/start.cjs"], {
    env: {...process.env, PORT:"0", MEDCARE_BIND_HOST:"127.0.0.1",
      MEDCARE_DATA_DIR:dataDir},
    stdio:["ignore","pipe","inherit"]
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, "data");
  const url = String(line).match(/http:\/\/localhost:\d+/)[0];
  const browser = await chromium.launch({executablePath:process.env.MEDCARE_BROWSER || undefined});
  t.after(() => browser.close());
  const ctx = await browser.newContext({viewport:{width:390,height:844}});
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", err => errors.push(err.message));
  const button = name => p.getByRole("button", {name, exact:true}).last();
  const click = name => button(name).click();
  const field = name => p.getByLabel(name,{exact:true}).last();
  const text = name => p.getByText(name,{exact:true}).last();
  await p.goto(url);
  await click("Tạo tài khoản");
  await field("Họ và tên").fill("Người thử email");
  const email = "registration@example.test";
  await field("Email hoặc số điện thoại").fill(email);
  await field("Mật khẩu").fill("email-test-password");
  const registration = p.waitForRequest(r => r.url() === url + "/api/auth/register");
  await click("Tạo tài khoản");
  assert.equal((await registration).postDataJSON().email, email);
  await click("Tài khoản cá nhân");
  await click("Hồ sơ gia đình");
  await click("Thêm thành viên");
  await field("Họ và tên").fill("Thành viên thử");
  await field("Năm sinh").fill("2001");
  await click("Lưu thành viên");
  await text("Thành viên thử").waitFor();
  await click("Bác sĩ");
  await text("60 bác sĩ phù hợp").waitFor();
  await click("Lọc");
  await click("Tim mạch");
  await click("4.9 trở lên");
  await p.getByRole("button",{name:/^Xem \d+ bác sĩ$/}).click();
  const catalog = require("../shared/catalog.json");
  const expected = catalog.filter(d => d.specialty === "Tim mạch" && d.rating >= 4.9).length;
  await text(expected + " bác sĩ phù hợp").waitFor();
  await button("Lọc (2)").click();
  await click("Xóa bộ lọc");
  await click("Xem 60 bác sĩ");
  await field("Tìm bác sĩ").fill("nguyen thanh tung");
  await text("1 bác sĩ phù hợp").waitFor();
  await click("Đặt lịch");
  await click("Thành viên thử");
  const [, month, day] = dateKey(1).split("-");
  await p.getByRole("button",{name:new RegExp(day+"/"+month+"$")}).click();
  await click("08:00");
  const [, laterMonth, laterDay] = dateKey(2).split("-");
  await p.getByRole("button",{name:new RegExp(laterDay+"/"+laterMonth+"$")}).click();
  assert.ok(await button("Gửi yêu cầu đặt lịch").isDisabled());
  await p.getByRole("button",{name:new RegExp(day+"/"+month+"$")}).click();
  await click("08:00");
  let originalRequest;
  await p.route("**/api/appointments", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const payload = route.request().postDataJSON();
    if (originalRequest) {
      assert.deepEqual(payload, originalRequest);
      return route.continue();
    }
    originalRequest = payload;
    assert.equal((await route.fetch()).status(), 201);
    await route.abort("failed");
  });
  await click("Gửi yêu cầu đặt lịch");
  await click("Thử lại yêu cầu vừa gửi");
  await text("Đã gửi yêu cầu đặt lịch").waitFor();
  await click("Xem lịch hẹn của tôi");
  const visit = p.getByRole("button",{name:/Nguyễn Thanh Tùng.*Thành viên thử/});
  assert.equal(await visit.count(), 1);
  await visit.click();
  await click("Hủy lịch hẹn");
  await click("Xác nhận hủy");
  await click("Đã hủy");
  await visit.waitFor();
  await click("Sổ y bạ");
  await field("Mã PIN mới").fill("738204");
  await field("Nhập lại mã PIN").fill("738204");
  await click("Tạo mã PIN và mở sổ");
  await click("Đơn thuốc");
  await click("Thành viên thử");
  await click("Thêm hồ sơ");
  await field("Tên hồ sơ").fill("Đơn thử của mẹ");
  await field("Tên thuốc và cách dùng theo đơn").fill("Nội dung chép từ đơn thử");
  const chooser = p.waitForEvent("filechooser");
  await click("Chọn ảnh");
  await (await chooser).setFiles("assets/icon.png");
  await text("Bỏ ảnh").waitFor();
  await click("Lưu hồ sơ");
  await text("Đơn thử của mẹ").waitFor();
  await p.evaluate(() => navigator.serviceWorker.ready);
  await ctx.setOffline(true);
  await p.reload();
  await field("Mã PIN").fill("000000");
  await click("Mở khóa");
  await text("Mã PIN chưa đúng hoặc dữ liệu không đọc được.").waitFor();
  assert.equal(await text("Đơn thử của mẹ").count(), 0);
  await field("Mã PIN").fill("738204");
  await click("Mở khóa");
  await click("Người thử email");
  assert.equal(await text("Đơn thử của mẹ").count(), 0);
  await click("Thành viên thử");
  await text("Đơn thử của mẹ").click();
  await text("Nội dung chép từ đơn thử").waitFor();
  await p.waitForFunction(() => Array.from(document.images).some(img =>
    img.src.startsWith("data:image") && img.complete && img.naturalWidth > 0));
  assert.equal(await button("Chỉnh sửa").count(),0);
  await click("Xóa");
  await click("Giữ lại");
  await text("Nội dung chép từ đơn thử").waitFor();
  await p.keyboard.press("Escape");
  await click("Khóa sổ");
  assert.equal(await text("Đơn thử của mẹ").count(), 0);
  await ctx.setOffline(false);
  await click("Tài khoản cá nhân");
  await click("Đăng xuất");
  await p.goto(url + "/#records");
  await button("Đăng nhập").waitFor();
  await click("Tạo tài khoản");
  await field("Họ và tên").fill("Người thử mới");
  await field("Email hoặc số điện thoại").fill("0912 345 678");
  await field("Mật khẩu").fill("Audit-test-2026");
  await click("Tạo tài khoản");
  await click("Sổ y bạ");
  await field("Mã PIN mới").waitFor();
  assert.equal(await text("Đơn thử của mẹ").count(), 0);
  await click("Cỡ chữ");
  await click("Chữ lớn");
  await click("Xong");
  await p.setViewportSize({width:320,height:650});
  await click("Bác sĩ");
  await text("60 bác sĩ phù hợp").waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Seed a confirmed appointment today so the doctor can start the visit.
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(join(dataDir, "booking.sqlite"));
  try {
    require("../scripts/demo-doctors.cjs").provisionDemoDoctors(db);
    const {id} = db.prepare("SELECT id FROM accounts WHERE email=?").get("+84912345678");
    db.prepare("INSERT INTO appointments VALUES(?,?,?,?,?,?,?,?)").run(
      "audit-visit", id, "chau", dateKey(), "08:00", "self", "confirmed", "audit-confirmed");
  } finally { db.close(); }
  const demoToken = require("node:crypto").randomBytes(32).toString("hex");
  const demo = await fetch(url + "/api/session", {
    method:"POST", headers:{Authorization:"Bearer " + demoToken}
  });
  assert.equal(demo.status, 200);
  // Pre-upgrade device bookings retain access to their chat history.
  const legacy=new DatabaseSync(join(dataDir,"booking.sqlite"));
  try{
    const owner=require("node:crypto").createHash("sha256").update(demoToken).digest("hex");
    legacy.prepare("INSERT INTO appointments VALUES(?,?,?,?,?,?,?,?)").run("old-device",owner,"chau",dateKey(2),"09:30","self","pending","device-test");
  }finally{legacy.close()}
  const assistant=await browser.newPage({viewport:{width:320,height:650}});
  await assistant.goto(url);
  await assistant.getByLabel("Email hoặc số điện thoại",{exact:true}).fill("troly@example.test");
  await assistant.getByLabel("Mật khẩu",{exact:true}).fill("troly1234");
  const assist=name=>assistant.getByRole("button",{name,exact:true}).click();
  await assist("Đăng nhập");
  await assistant.getByRole("button",{name:"Khung giờ",exact:true}).waitFor();
  assert.equal(await assistant.getByRole("button",{name:"Đã đến",exact:true}).count(),0);
  await assist("Khung giờ");
  await assist("Ngày sau");
  await assist("08:00 · Đóng giờ");
  await assist("08:00 · Mở lại");
  await assist("Đăng xuất");
  await assistant.close();
  const doctor = await browser.newPage({viewport:{width:390,height:844}});
  doctor.setDefaultTimeout(8000);
  doctor.on("pageerror", err => errors.push(err.message));
  const doctorClick = name => doctor.getByRole("button",{name,exact:true}).last().click();
  await doctor.goto(url);
  await doctor.getByLabel("Email hoặc số điện thoại",{exact:true}).fill("hoanggia@example.test");
  await doctor.getByLabel("Mật khẩu",{exact:true}).fill("medcare-local-demo");
  const login = doctor.waitForRequest(r => r.url() === url + "/api/auth/login");
  await doctorClick("Đăng nhập");
  assert.equal((await login).postDataJSON().email, "hoanggia@example.test");
  await doctor.getByRole("button",{name:/Mở tin nhắn/}).click();
  await doctor.getByText("Chưa có bệnh nhân nào nhắn tin.",{exact:true}).waitFor();
  const demoHeaders={Authorization:"Bearer "+demoToken,"Content-Type":"application/json"};
  const demoVisits=await (await fetch(url+"/api/appointments",{headers:demoHeaders})).json();
  const chatVisit=demoVisits.find(v=>v.doctor==="chau" && v.canChat);
  assert.ok(chatVisit);
  assert.equal((await fetch(url+"/api/appointments/"+chatVisit.id+"/messages",{
    method:"POST",headers:demoHeaders,body:JSON.stringify({request:"audit-patient-chat",text:"Chào bác sĩ"})
  })).status,200);
  const unnamed = doctor.getByRole("button",{name:/Người khám trên thiết bị, Lịch khám/});
  await unnamed.first().waitFor();
  assert.equal(await unnamed.count(), 1);
  const labels = await unnamed.evaluateAll(rows => rows.map(row => row.getAttribute("aria-label")));
  await unnamed.first().click();
  await doctor.getByText(labels[0].split(", ")[1],{exact:true}).waitFor();
  const [chatChooser] = await Promise.all([
    doctor.waitForEvent("filechooser"),
    doctorClick("Chọn ảnh để gửi")
  ]);
  await chatChooser.setFiles("assets/icon.png");
  await doctorClick("Gửi tin nhắn");
  const composer = doctor.getByLabel("Nội dung tin nhắn",{exact:true});
  await composer.fill("Bản nháp kiểm tra");
  await doctor.setViewportSize({width:390,height:440});
  for (const control of [composer,doctor.getByRole("button",{name:"Gửi tin nhắn",exact:true})]) {
    const box = await control.boundingBox();
    assert.ok(box && box.y >= 0 && box.y+box.height <= 441);
  }
  await doctorClick("Xem ảnh");
  await doctor.getByLabel("Ảnh tin nhắn phóng to",{exact:true}).waitFor();
  await doctorClick("Đóng ảnh");
  await doctorClick("Phóng to ảnh trong tin nhắn");
  await doctor.getByLabel("Ảnh tin nhắn phóng to",{exact:true}).waitFor();
  await doctor.keyboard.press("Escape");
  await composer.waitFor();
  assert.equal(await composer.inputValue(),"Bản nháp kiểm tra");
  await doctor.setViewportSize({width:390,height:844});
  await doctorClick("Quay lại");
  await doctorClick("Đóng");
  assert.equal(await doctor.getByRole("button",{name:"Báo bận",exact:true}).count(),0);
  await doctorClick("Tài khoản");
  await doctor.getByText("Tài khoản bác sĩ",{exact:true}).waitFor();
  await doctor.setViewportSize({width:360,height:780});
  await doctorClick("Cỡ chữ");
  await doctorClick("Chữ lớn");
  await doctorClick("Xong");
  for(const width of [360,1280]){
    await doctor.setViewportSize({width,height:780});
    for(const name of ["Chỉnh sửa hồ sơ cá nhân","Đăng xuất tài khoản"]){
      const box=await doctor.getByRole("button",{name,exact:true}).boundingBox();
      assert.ok(box && box.x>=0 && box.x+box.width<=width+1);
    }
  }
  await doctor.setViewportSize({width:390,height:844});
  await doctorClick("Chỉnh sửa hồ sơ cá nhân");
  await doctor.getByLabel("Họ tên",{exact:true}).waitFor();
  await doctorClick("Đóng");
  await doctorClick("Cỡ chữ");
  await doctorClick("Tiêu chuẩn");
  await doctorClick("Xong");
  await doctorClick("Lịch khám");
  await doctorClick("Danh sách");
  await doctorClick("Tất cả");
  await doctor.getByRole("button",{name:/08:00 · Người thử mới/}).click();
  await doctorClick("Bắt đầu khám");
  await doctorClick("Xác nhận đã khám xong");
  await doctor.getByText("Vui lòng nhập kết quả khám.",{exact:true}).waitFor();
  await doctor.getByLabel("Kết quả khám",{exact:true}).fill("Kết quả kiểm thử liên thông");
  await doctorClick("Thêm thuốc");
  await doctorClick("Chọn Paracetamol 500 mg");
  await doctorClick("Tăng số lượng Paracetamol");
  await doctorClick("1 viên");
  await doctorClick("2 lần/ngày");
  await doctorClick("Xác nhận đã khám xong");
  await doctor.getByRole("button",{name:"Xuất / In đơn thuốc",exact:true}).waitFor();
  await click("Lịch hẹn");
  await click("Đã đọc");
  await click("Đã khám");
  await p.getByRole("button",{name:/Nguyễn Minh Châu.*Người thử mới/}).click();
  await click("Xem kết quả trong sổ y bạ");
  await field("Mã PIN mới").fill("625731");
  await field("Nhập lại mã PIN").fill("625731");
  await p.route("**/api/appointments/audit-visit/result", r => r.abort(), {times:1});
  await click("Tạo mã PIN và mở sổ");
  await click("Tải lại kết quả");
  await text("Kết quả kiểm thử liên thông").waitFor();
  assert.equal(await button("Chỉnh sửa").count(),0);
  await p.keyboard.press("Escape");
  await text("Đơn thuốc tim mạch").click();
  await text("1. Paracetamol 500 mg — 2 viên\n1 viên/lần · 2 lần/ngày").waitFor();
  await ctx.setOffline(true);
  const reopened = await ctx.newPage();
  await reopened.goto(url + "/#records");
  await reopened.getByLabel("Mã PIN",{exact:true}).fill("625731");
  await reopened.getByRole("button",{name:"Mở khóa",exact:true}).click();
  await reopened.getByText("Đơn thuốc tim mạch",{exact:true}).click();
  await reopened.getByText("1. Paracetamol 500 mg — 2 viên\n1 viên/lần · 2 lần/ngày",{exact:true}).waitFor();
  assert.equal(await reopened.getByRole("button",{name:"Chỉnh sửa",exact:true}).count(),0);
  await reopened.keyboard.press("Escape");
  await reopened.getByRole("button",{name:"Thêm hồ sơ",exact:true}).click();
  await reopened.getByLabel("Tên hồ sơ",{exact:true}).fill("Bản nháp đang mở");
  await p.reload();
  await field("Mã PIN").fill("625731");
  await click("Mở khóa");
  await click("Thêm hồ sơ");
  await field("Tên hồ sơ").fill("Hồ sơ mới từ tab khác");
  await click("Lưu hồ sơ");
  await text("Hồ sơ mới từ tab khác").waitFor();
  await reopened.getByRole("button",{name:"Lưu hồ sơ",exact:true}).click();
  await reopened.getByText("Phiên khác đã thay đổi hồ sơ. Hãy khóa và mở lại sổ y bạ.",{exact:true}).waitFor();
  assert.equal(await reopened.getByLabel("Tên hồ sơ",{exact:true}).inputValue(), "Bản nháp đang mở");
  await text("Hồ sơ mới từ tab khác").click();
  await click("Xóa");
  await click("Xác nhận xóa");
  await text("Hồ sơ mới từ tab khác").waitFor({state:"hidden"});
  await reopened.close();
  await ctx.setOffline(false);
  await p.reload();
  await field("Mã PIN").waitFor();
  assert.equal(await text("1. Paracetamol 500 mg — 2 viên\n1 viên/lần · 2 lần/ngày").count(), 0);
  const expiryDb = new DatabaseSync(join(dataDir, "booking.sqlite"));
  try {
    expiryDb.prepare("UPDATE account_sessions SET expires=0 WHERE account=(SELECT id FROM accounts WHERE email=?)")
      .run("+84912345678");
  } finally { expiryDb.close(); }
  await p.reload();
  await button("Đăng nhập").waitFor();
  await p.goBack();
  await button("Đăng nhập").waitFor();
  assert.deepEqual(errors, []);
});
