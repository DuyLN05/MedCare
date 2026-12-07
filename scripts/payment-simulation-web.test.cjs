const test=require("node:test"),assert=require("node:assert/strict");
const {spawn}=require("node:child_process"),{once}=require("node:events");
const {mkdtempSync,rmSync,existsSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {chromium}=require(process.env.MEDCARE_PLAYWRIGHT || "playwright");

test("payment simulation: three outcomes on a phone viewport without VNPay", {timeout:90000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),"medcare-demo-pay-"));
  const now="2026-12-07T07:00:00+07:00";
  const server=spawn(process.execPath,["-e",'Date.now=()=>Date.parse(process.env.TEST_NOW);require("./scripts/payment-demo.cjs").startPaymentDemo()'],{
    env:{...process.env,MEDCARE_DATA_DIR:dir,PORT:"0",TEST_NOW:now,VNP_HASH_SECRET:"",VNP_TMN_CODE:"",MEDCARE_PUBLIC_ORIGIN:""},stdio:["ignore","pipe","inherit"]});
  t.after(async()=>{const stopped=once(server,"close");server.kill();await stopped;rmSync(dir,{recursive:true})});
  const [line]=await once(server.stdout,"data"),base=String(line).match(/http:\/\/localhost:\d+/)[0];
  assert.ok(!existsSync(join(dir,"booking.sqlite")));
  const browser=await chromium.launch({executablePath:process.env.MEDCARE_BROWSER||undefined});t.after(()=>browser.close());
  const api=(url,token,method="GET")=>fetch(base+"/api/"+url,{method,headers:{Authorization:"Bearer "+token}});
  let previousToken;
  for(const [index,[button,state]] of [["Thất bại","failed"],["Hết hạn","expired"],["Thành công","paid"]].entries()){
    const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage();
    await page.clock.setFixedTime(new Date(now));await page.goto(base);
    const tap=name=>page.getByRole("button",{name,exact:true}).last().click();
    const email="demo"+index+"@example.test",password="testing123";
    const registered=await fetch(base+"/api/auth/register",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:"Demo "+index,email,password})});
    const {token}=await registered.json();
    await page.getByLabel("Email hoặc số điện thoại",{exact:true}).fill(email);
    await page.getByLabel("Mật khẩu",{exact:true}).fill(password);await tap("Đăng nhập");await tap("Bác sĩ");
    await page.getByLabel("Tìm bác sĩ",{exact:true}).fill("nguyen minh chau");
    await tap("Đặt lịch");await tap("08:00");await tap("Giữ chỗ và thanh toán");
    await page.getByText("Chọn kết quả mô phỏng",{exact:true}).waitFor();
    if(index===0){
      await page.setViewportSize({width:1440,height:800});
      for(const name of ["Thành công","Thất bại","Hết hạn"]){
        const box=await page.getByRole("button",{name,exact:true}).boundingBox();
        assert.ok(box && box.y>=0 && box.y+box.height<=800);
      }
      await tap("Xem mã giao dịch");await page.getByText(/^demo-[a-f0-9]{32}$/).waitFor();
      await tap("Ẩn mã giao dịch");
      await page.setViewportSize({width:390,height:844});
    }
    const [visit]=await (await api("appointments",token)).json();
    if(previousToken)assert.equal((await api("payments/"+visit.id+"/simulate/success",previousToken,"POST")).status,404);
    previousToken=token;
    assert.equal((await api("payments/"+visit.id+"/checkout",token,"POST")).status,409);
    await tap(button);
    await page.getByText(state==="paid"?"Đã thanh toán. Lịch hẹn đang chờ phòng khám xác nhận.":"Đã hủy giữ chỗ. Bạn có thể đặt lại khung giờ này.",{exact:true}).waitFor();
    const [after]=await (await api("appointments",token)).json();
    assert.equal(after.payment.state,state);assert.equal(after.status,state==="paid"?"pending":"cancelled");
    const repeat={paid:"success",expired:"timeout",failed:"failure"}[state];
    assert.equal((await api("payments/"+visit.id+"/simulate/"+repeat,token,"POST")).status,200);
    assert.equal((await api("payments/"+visit.id+"/simulate/"+(state==="paid"?"timeout":"success"),token,"POST")).status,409);
    const [other]=await (await api("slots?doctor=chau&date=2026-12-07",token)).json();
    assert.equal(other.available,state!=="paid");
    if(state==="paid"){
      const staff=await browser.newPage();
      await staff.clock.setFixedTime(new Date(now));await staff.goto(base);
      await staff.getByLabel("Email hoặc số điện thoại",{exact:true}).fill("troly@example.test");
      await staff.getByLabel("Mật khẩu",{exact:true}).fill("troly1234");
      await staff.getByRole("button",{name:"Đăng nhập",exact:true}).click();
      await staff.getByRole("button",{name:"Chờ xác nhận",exact:true}).click();
      await staff.getByText("Demo "+index,{exact:true}).waitFor();
      await staff.getByRole("button",{name:"Xác nhận lịch",exact:true}).click();
      await staff.getByText("Demo "+index,{exact:true}).waitFor({state:"hidden"});
      const [approved]=await (await api("appointments",token)).json();
      assert.equal(approved.status,"confirmed");assert.equal(approved.payment.state,"paid");
      await staff.close();
    }
    await ctx.close();
  }
});
