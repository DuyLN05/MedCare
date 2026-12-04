const test = require("node:test"),
  assert = require("node:assert/strict"),
  http = require("node:http");
const { createApi, dateKey } = require("./api.cjs");

test("Account sign-in isolates appointments and revokes only the signed-out session", async (t) => {
  const store = createApi(":memory:"),
    server = http.createServer(store.handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });
  function call(path, method = "POST", body, token) {
    return fetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  const user = {
    name: "Mai An",
    email: " MAI@example.test ",
    password: "sample-password-A",
  };
  const registered = await call("auth/register", "POST", user);
  assert.equal(registered.status, 201);
  const first = await registered.json();
  assert.equal(first.email, "mai@example.test");
  assert.equal(
    (
      await call("auth/register", "POST", {
        ...user,
        email: "mai@example.test",
      })
    ).status,
    409,
  );
  assert.equal(
    (await call("auth/login", "POST", { ...user, password: "wrong" })).status,
    401,
  );
  const second = await (await call("auth/login", "POST", user)).json();
  assert.equal(first.id, second.id);
  assert.notEqual(first.token, second.token);
  const other = await (
    await call("auth/register", "POST", {
      ...user,
      email: "other@example.test",
    })
  ).json();
  assert.deepEqual(
    await (await call("session", "POST", undefined, first.token)).json(),
    [],
  );
  const booked = await call(
    "appointments",
    "POST",
    {
      doctor: "anh",
      date: dateKey(2),
      time: "10:30",
      member: "self",
      request: "check-account-owner",
    },
    first.token,
  );
  assert.equal(booked.status, 201);
  const [entry] = await booked.json();
  assert.equal(
    (
      await (await call("appointments", "GET", undefined, second.token)).json()
    )[0].id,
    entry.id,
  );
  assert.deepEqual(
    await (await call("appointments", "GET", undefined, other.token)).json(),
    [],
  );
  assert.equal(
    (await call("appointments/" + entry.id, "DELETE", undefined, other.token))
      .status,
    404,
  );
  assert.equal(
    (await call("auth/logout", "POST", undefined, first.token)).status,
    200,
  );
  assert.equal(
    (await call("session", "POST", undefined, first.token)).status,
    401,
  );
  assert.equal(
    (await call("appointments", "GET", undefined, second.token)).status,
    200,
  );
});
