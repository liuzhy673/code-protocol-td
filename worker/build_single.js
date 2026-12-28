const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const shim = fs.readFileSync(path.join(root, "worker/shim.js"), "utf8");
const stages = fs.readFileSync(path.join(root, "js/stages.js"), "utf8");
const engine = fs.readFileSync(path.join(root, "js/td_engine.js"), "utf8");
const replay = fs.readFileSync(path.join(root, "js/replay.js"), "utf8");
let worker = fs.readFileSync(path.join(root, "worker/leaderboard_worker.js"), "utf8");

worker = worker
  .replace(/import\s+"\.\/shim\.js";\r?\n/, "")
  .replace(/import\s+"\.\.\/js\/stages\.js";\r?\n/, "")
  .replace(/import\s+"\.\.\/js\/td_engine\.js";\r?\n/, "")
  .replace(/import\s+ReplayKit\s+from\s+"\.\.\/js\/replay\.js";\r?\n/, "const ReplayKit = globalThis.ReplayKit;\n");

const bundled = [
  "/* CODE: PROTOCOL — 单文件 Cloudflare Worker 防作弊裁判（直接全选粘贴进 Cloudflare 网页编辑器即可） */",
  shim,
  stages,
  engine,
  replay,
  worker,
].join("\n\n");

const outPath = path.join(root, "worker/dist_single_worker.mjs");
fs.writeFileSync(outPath, bundled, "utf8");
console.log("Generated:", outPath, `(${(bundled.length / 1024).toFixed(1)} KB)`);
