const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require(process.env.MEDCARE_PLAYWRIGHT || "playwright");
const { createServer } = require("node:http");
const { DatabaseSync } = require("node:sqlite");
const { randomBytes, scryptSync } = require("node:crypto");
const path = require("node:path");
const { createApi, dateKey } = require("../server/api.cjs");
const { adminPage } = require("../server/admin-page.cjs");

test("admin workspace, responsive layouts and the simulated refund flow", async t => {
  const db = new DatabaseSync(":memory:");
  const email = "admin@example.test", password = randomBytes(16).toString("hex");
  const salt = randomBytes(16).toString("hex");
  const api = createApi(db, { email, verifier: salt + ":" + scryptSync(password, salt, 64).toString("hex") });
  const server = createServer((req, res) => api.handler(req, res,
    () => adminPage(req, res, () => res.writeHead(404).end())));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.close(); api.close(); });
  const browser = await chromium.launch({ executablePath: process.env.MEDCARE_BROWSER || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "vi-VN", reducedMotion: "reduce" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const byId = id => page.locator("#" + id);
  const click = id => byId(id).click();
  const visible = text => page.getByText(text, {exact: true}).first().waitFor();
  async function checkLayout(name, widths = [1440, 360]) {
    for (const width of widths) {
      await page.setViewportSize({width, height: width < 600 ? 800 : 900});
      assert.equal(await page.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("dialog[open], #cards .edit")].every(el=>el.scrollWidth <= el.clientWidth)
      ),true,name + " " + width);
      if (process.env.MEDCARE_ADMIN_PREVIEW) {
        await page.screenshot({ path: path.join(process.env.MEDCARE_ADMIN_PREVIEW, name + width + ".png") });
      }
    }
    await page.setViewportSize({width:1440,height:900});
  }
  await page.goto("http://127.0.0.1:" + server.address().port + "/admin");
  await checkLayout("login");
  await page.locator(".reveal").click();
  assert.equal(await byId("password").getAttribute("type"),"text");
  await page.locator(".reveal").click();
  await byId("email").fill(email);
  await byId("password").fill(password);
  await click("signIn");
  await byId("workspace").waitFor();
  await checkLayout("list",[1440,1120,921,768,390,320]);
  await click("gridView");
  await checkLayout("grid");
  await click("listView");
  await click("next");
  await visible("Trang 2 / 5");
  await byId("search").fill("ten khong ton tai");
  await page.getByRole("button",{name:"Xóa bộ lọc"}).click();
  await byId("search").fill("nguyen hoang gia");
  assert.equal(await page.locator("#cards article").count(),1);
  await page.locator("#cards .edit").click();
  await checkLayout("editor");
  await click("cancel");
  await click("add");
  await byId("name").fill("Hồ sơ thử nghiệm");
  await byId("years").fill("3");
  await byId("file").setInputFiles(path.join(__dirname,"../assets/doctor-1.jpg"));
  await click("save");
  await visible("Đã lưu hồ sơ của Hồ sơ thử nghiệm.");
  await byId("search").fill("ho so thu nghiem");
  await page.locator("#cards .edit").click();
  await byId("removePhoto").click();
  await byId("name").fill("Hồ sơ đã sửa");
  await click("save");
  await visible("Đã lưu hồ sơ của Hồ sơ đã sửa.");
  await byId("search").fill("ho so da sua");
  await page.locator("#cards .erase").click();
  await click("delete");
  await visible("Đã xóa hồ sơ.");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM doctor_portraits").get().n,0);

  await click("staffTab");
  await page.locator(".coverage-group").first().waitFor();
  await checkLayout("staff",[1440,1090,768,360,320]);
  await click("nextDay");
  assert.equal(await byId("rosterDate").inputValue(),dateKey(1));
  await byId("coverageSpec").selectOption("Tim mạch");
  await page.getByRole("button",{name:"Chỉnh định mức Tim mạch · Sáng",exact:true}).click();
  assert.equal(await byId("ruleSpec").inputValue(),"Tim mạch");
  await byId("ruleMin").fill("2");
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Lưu định mức"}).click();
  await visible("Đã lưu định mức.");

  await click("financeTab");
  await visible("Chưa có giao dịch.");
  await checkLayout("emptyFinance");
  db.prepare("INSERT INTO appointments VALUES('visit','demo','chau',?,'15:30','self','in_progress','booking')").run(dateKey());
  db.exec(`INSERT INTO appointment_people VALUES('visit','Bệnh nhân thử nghiệm');
    INSERT INTO visit_results VALUES('visit','Demo','');
    INSERT INTO deposit_orders(appointment,amount,insured) VALUES('visit',150000,0);`);
  db.prepare("INSERT INTO payments(ref,appointment,amount,state,created,expires) VALUES(?,'visit',150000,'paid',?,?)")
    .run("demo-" + "a".repeat(32),Date.now(),Date.now());
  await click("reloadFinance");
  await visible("Quyết toán sau khám");
  await checkLayout("payment",[1440,1110,360,320]);
  await page.getByLabel("Tổng chi phí (VNĐ)").fill("120000");
  await byId("paymentSearch").fill("invalid");
  await visible("Không tìm thấy giao dịch");
  await byId("paymentSearch").fill("benh nhan");
  assert.equal(await page.getByLabel("Tổng chi phí (VNĐ)").inputValue(),"120000");
  await page.getByRole("button",{name:"Quyết toán và tính tiền hoàn"}).click();
  await page.getByRole("button",{name:"Hoàn mô phỏng 30.000 ₫"}).click();
  await visible("Đã hoàn mô phỏng 30.000 ₫.");
  assert.equal(await byId("netRevenue").innerText(),"120.000 ₫");
  await click("logout");
  await byId("gate").waitFor();
  assert.equal(await byId("transactions").innerText(),"");
  assert.deepEqual(errors,[]);
});
