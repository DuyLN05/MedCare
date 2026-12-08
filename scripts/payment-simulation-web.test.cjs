const test=require("node:test"),assert=require("node:assert/strict");
const {spawn}=require("node:child_process"),{once}=require("node:events");
const {mkdtempSync,rmSync,existsSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {chromium}=require(process.env.MEDCARE_PLAYWRIGHT || "playwright");

test("payment simulation: three outcomes on a phone viewport with assistant approval", {timeout:90000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),"medcare-demo-pay-"));
  const now="2026-12-07T07:00:00+07:00";
  const server=spawn(process.execPath,["-e",'Date.now=()=>Date.parse(process.env.TEST_NOW);require("./scripts/payment-demo.cjs").startPaymentDemo()'],{
    env:{...process.env,MEDCARE_DATA_DIR:dir,PORT:"0",TEST_NOW:now,MEDCARE_CHAU_PASSWORD_ROTATION:""},stdio:["ignore","pipe","inherit"]});
  t.after(async()=>{const stopped=once(server,"close");server.kill();await stopped;rmSync(dir,{recursive:true})});
  const [line]=await once(server.stdout,"data"),base=String(line).match(/http:\/\/localhost:\d+/)[0];
  assert.ok(!existsSync(join(dir,"booking.sqlite")));
  const browser=await chromium.launch({executablePath:process.env.MEDCARE_BROWSER||undefined});t.after(()=>browser.close());
  const api=async(path,token,method="GET",body)=>{
    const r=await fetch(base+"/api/"+path,{method,headers:{Authorization:"Bearer "+token},body:JSON.stringify(body)});
    const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data;
  };
  const patient=await browser.newPage({viewport:{width:390,height:844}});
  patient.setDefaultTimeout(9000);await patient.clock.setFixedTime(new Date(now));await patient.goto(base);
  const tap=name=>patient.getByRole("button",{name,exact:true}).last().click();
  const {randomBytes}=require("node:crypto"),password=randomBytes(12).toString("hex"),email="checkout@example.test";
  const {token}=await api("auth/register","","POST",{name:"Demo Patient",email,password});
  await patient.getByLabel("Email hoặc số điện thoại",{exact:true}).fill(email);
  await patient.getByLabel("Mật khẩu",{exact:true}).fill(password);
  await tap("Đăng nhập");await tap("Bác sĩ");
  await patient.getByLabel("Tìm bác sĩ",{exact:true}).fill("nguyen hoang gia");
  await tap("Đặt lịch");await tap("08:00");await tap("Gửi yêu cầu đặt lịch");
  await patient.getByText("Chờ trợ lý xác nhận",{exact:true}).waitFor();
  const [visit]=await api("appointments",token);
  assert.equal(visit.payment.attempts.length,0);
  const {token:staff}=await api("auth/login","","POST",require("./demo-doctors.cjs").assistant);
  await api("assistant/appointments/"+visit.id+"/confirm?doctor=chau&date="+visit.date,staff,"PUT",{});
  await tap("Xem lịch hẹn của tôi");
  await tap("Xem lịch và đặt cọc mô phỏng");
  await patient.getByText("Đây là môi trường thanh toán mô phỏng phục vụ trình diễn đồ án. Không có giao dịch tiền thật được thực hiện.").waitFor();
  await tap("Mở thanh toán mô phỏng");await tap("Giả lập thanh toán thất bại");
  await tap("Thử thanh toán lại");await tap("Hủy thanh toán");
  await tap("Mở thanh toán mô phỏng");await tap("Thanh toán thành công (Demo)");
  await patient.getByText("Thanh toán thành công",{exact:true}).waitFor();
  const [after]=await api("appointments",token);
  assert.equal(after.status,"confirmed");
  assert.deepEqual(after.payment.attempts.map(p=>p.outcome),["paid","cancelled","failed"]);
  assert.ok(await patient.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
