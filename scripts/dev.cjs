const { spawn } = require("node:child_process");
const args = process.argv.slice(2);
const port = args.includes("--port")
  ? args[args.indexOf("--port") + 1]
  : "8443";
const child = spawn(
  process.execPath,
  [
    require.resolve("expo/bin/cli"),
    "start",
    "--web",
    "--port",
    port,
    "--host",
    "lan",
  ],
  {
    stdio: "inherit",
    env: { ...process.env, BROWSER: "none", EXPO_NO_TELEMETRY: "1" },
  },
);
child.on("exit", (code) => process.exit(code ?? 1));
