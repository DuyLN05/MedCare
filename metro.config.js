const { getDefaultConfig } = require("expo/metro-config");
const { localApi } = require("./server/api.cjs");
const { adminPage } = require("./server/admin-page.cjs");
const { ensurePreviewAccounts } = require("./scripts/demo-doctors.cjs");
const config = getDefaultConfig(__dirname);
const enhance = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const original = enhance ? enhance(middleware, server) : middleware;
  if(process.env.MEDCARE_PAYMENT_MODE==="simulation") require("./scripts/payment-demo.cjs").preparePaymentDemo();
  else ensurePreviewAccounts();
  const api = localApi();
  return (req, res, next) =>
    api.handler(req, res, () => adminPage(req,res,() => original(req, res, next)));
};
config.resolver.blockList = [
  /[/\\]\.medcare[/\\]/,
  /[/\\]\.checks[/\\]/,
  /[/\\]\.npm-cache[/\\]/,
];
module.exports = config;
