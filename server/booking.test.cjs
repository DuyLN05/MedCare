const test = require("node:test"),
  assert = require("node:assert/strict"),
  http = require("node:http"),
  { randomBytes } = require("node:crypto");
const { createApi, dateKey } = require("./api.cjs");
test("Shared slots, private appointments, retries and cancellation", async (t) => {
  const api = require("../scripts/test-work-hours.cjs").fixtureApi(),
    server = http.createServer(api.handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    api.close();
  });
  const call = (token, path, method = "GET", data) =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
      method,
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: data ? JSON.stringify(data) : undefined,
    });
  const [a,b]=await Promise.all(["first","second"].map(async name=>{
    const response=await call("", "auth/register","POST",{name,email:name+"@example.test",password:randomBytes(16).toString("hex")});
    return (await response.json()).token;
  }));
  for (const token of [a, b])
    assert.equal((await call(token, "session", "POST")).status, 200);
  await t.test("invalid sessions and invalid dates rejected", async () => {
    assert.equal((await call("bad", "appointments")).status, 401);
    assert.equal(
      (await call(a, "slots?doctor=chau&date=2000-01-01")).status,
      400,
    );
  });
  const date = dateKey(3),
    body = {
      date,
      doctor: "anh",
      time: "08:30",
      member: "self",
      request: "request-first",
    };
  const responses = await Promise.all([
    call(a, "appointments", "POST", body),
    call(b, "appointments", "POST", body),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  const owner = responses[0].status === 201 ? a : b,
    other = owner === a ? b : a;
  const list = await (await call(owner, "appointments")).json(),
    booked = list.find((row) => row.doctor === "anh");
  assert.equal(booked.queueNumber, 1);
  await t.test(
    "same request is idempotent and a member cannot double-book",
    async () => {
      assert.equal(
        (await call(owner, "appointments", "POST", body)).status,
        200,
      );
      assert.equal(
        (
          await call(owner, "appointments", "POST", {
            ...body,
            doctor: "nam",
            request: "another-request",
          })
        ).status,
        409,
      );
      assert.equal(
        (await (await call(owner, "appointments")).json()).length,
        list.length,
      );
    },
  );
  await t.test("retry returns the current visit with its original request identifier", async () => {
    const retry = await call(owner, "appointments", "POST", body);
    const matches = (await retry.json()).filter(row => row.request === body.request);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, booked.id);
    assert.equal(matches[0].status, "pending");
    assert.equal(matches[0].queueNumber, booked.queueNumber);
  });
  await t.test(
    "availability reflects cancellation and sessions isolate records",
    async () => {
      const available = async () =>
        (
          await (await call(other, "slots?doctor=anh&date=" + date)).json()
        ).find((s) => s.time === "08:30").available;
      assert.equal(await available(), false);
      assert.equal(
        (await (await call(other, "appointments")).json()).some(
          (r) => r.id === booked.id,
        ),
        false,
      );
      assert.equal(
        (await call(other, "appointments/" + booked.id, "DELETE")).status,
        404,
      );
      assert.equal(
        (await call(owner, "appointments/" + booked.id, "DELETE")).status,
        200,
      );
      assert.equal(await available(), true);
      assert.equal((await (await call(owner,"appointments")).json())[0].queueNumber,null);
      const rebooked = await call(other, "appointments", "POST", {
        ...body,
        request: "request-after-cancel",
      });
      assert.equal(rebooked.status,201);
      assert.equal((await rebooked.json())[0].queueNumber,2);
    },
  );
  await t.test("numbers are issued by doctor and day, regardless of slot or client input",async()=>{
    async function book(token,request,options) {
      const response=await call(token,"appointments","POST",{...body,...options,request,queueNumber:999});
      assert.equal(response.status,201);
      return (await response.json()).find(row=>row.request===request).queueNumber;
    }
    const numbers=await Promise.all([
      book(owner,"earlier-slot",{time:"08:00"}),
      book(other,"later-slot",{time:"09:30"}),
    ]);
    assert.deepEqual(numbers.sort(),[3,4]);
    assert.equal(await book(owner,"other-doctor",{doctor:"nam"}),1);
    assert.equal(await book(owner,"other-date",{date:dateKey(4)}),1);
  });
});
