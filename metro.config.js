const { getDefaultConfig } = require("expo/metro-config");
const { localApi } = require("./server/api.cjs");
const { ensurePreviewAccounts } = require("./scripts/demo-doctors.cjs");
const config = getDefaultConfig(__dirname);
const enhance = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const original = enhance ? enhance(middleware, server) : middleware;
  ensurePreviewAccounts();
  const api = localApi();
  return (req, res, next) =>
    api.handler(req, res, () => original(req, res, next));
};
config.resolver.blockList = [
  /[/\\]\.medcare[/\\]/,
  /[/\\]\.checks[/\\]/,
  /[/\\]\.npm-cache[/\\]/,
];
module.exports = config;
