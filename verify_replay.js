#!/usr/bin/env node
/* ============================================================================
 * CODE: PROTOCOL — 官方防作弊回放码本地验真脚本（零依赖 Node.js）
 *
 * 用法：
 *   node verify_replay.js "CP1.eyJ2IjoxLC..."   # 验真玩家发来的回放码
 *   node verify_replay.js --file replay.txt     # 从文件读取回放码验真
 *   node verify_replay.js --self-test           # 自检：验证正常通关通过 + 模拟3种F12作弊全部拦截
 *   node verify_replay.js --probe-scaling       # 查看无尽模式 1~100 波怪物血量倍率曲线
 * ============================================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ReplayKit = require("./js/replay.js");

const ROOT = __dirname;

function loadOfficialEnv() {
  const noop = () => {};
  const audioProxy = new Proxy({}, { get: () => noop });
  const fakeCtx = new Proxy({}, {
    get: (_t, prop) => (prop === "canvas" ? { width: 900, height: 540 } : noop),
    set: () => true,
  });
  const fakeCanvas = {
    width: 900,
    height: 540,
    style: {},
    getContext: () => fakeCtx,
    addEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 540 }),
  };

  const sandbox = {
    console, Math, Date, Array, Object, Map, Set, Number, String, Boolean, JSON, Infinity,
    performance: { now: () => 0 },
    requestAnimationFrame: noop,
    window: null,
  };
  sandbox.window = sandbox;
  sandbox.TacAudio = audioProxy;

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/stages.js"), "utf8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/td_engine.js"), "utf8"), sandbox);

  return {
    STAGES: sandbox.STAGES,
    BASE_CLASSES: sandbox.BASE_CLASSES,
    CLASS_SCHEMAS: sandbox.CLASS_SCHEMAS,
    CHIPS: sandbox.CHIPS,
    TARGET_MODES: sandbox.TARGET_MODES,
    ROGUELIKE_AUGMENTS: sandbox.ROGUELIKE_AUGMENTS,
    generateEndlessWave: sandbox.generateEndlessWave,
    TDEngine: sandbox.TDEngine,
    fakeCanvas,
  };
}

function probeScaling() {
  const env = loadOfficialEnv();
  const waves = [1, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100];
  console.log("=== PROTOCOL ∞ 无尽怪物血量膨胀曲线（玩家伤害已改为纯加算）===");
  for (const w of waves) {
    const data = env.generateEndlessWave(w - 1);
    const boss = data.spawns.find((s) => s.type === "boss");
    const bossTxt = boss ? ` | 🐲巨龙 ×${boss.count} (单只HP≈${Math.round(env.STAGES[7] ? 1850 * data.hpScale : 0)})` : "";
    console.log(`  WAVE ${String(w).padStart(3)}: hpScale = ${String(data.hpScale).padStart(7)}x${bossTxt}`);
  }
}

function runSelfTest() {
  const env = loadOfficialEnv();
  const seed = 20261228;
  const stage = {
    ...env.STAGES.find((s) => s.id === 8),
    pads: env.STAGES.find((s) => s.id === 8).pads.map((p) => ({ ...p })),
    waves: [env.generateEndlessWave(0), env.generateEndlessWave(1)],
  };

  // Build a real 4-wave playthrough & record exact replay payload
  const payload = { v: 1, s: seed, cw: 0, w: [] };
  const classes = {};
  env.BASE_CLASSES.forEach((cid) => {
    const sch = env.CLASS_SCHEMAS[cid];
    const src = stage.defaultClasses[cid] || { primary: [] };
    classes[cid] = { primary: Array.from({ length: sch.primaryMethod.slots }, (_, i) => src.primary[i] || null) };
  });
  const engine = new env.TDEngine(env.fakeCanvas, { headless: true });
  engine.loadStage(stage, classes, null);
  let gold = stage.startGold;
  let patchCount = 0;

  const snapCfg = () => {
    const c = {};
    for (const [k, v] of Object.entries(classes)) {
      c[k] = { p: [...v.primary], ...(v.targetMode ? { t: v.targetMode } : {}) };
    }
    return c;
  };

  let cleared = 0;
  for (let w = 0; w < 5; w++) {
    while (stage.waves.length <= w + 1) stage.waves.push(env.generateEndlessWave(stage.waves.length));
    const pr = [];
    const tryDeploy = (padId, cid) => {
      const sch = env.CLASS_SCHEMAS[cid];
      const pad = engine.pads.find((p) => p.id === padId);
      if (pad && !pad.tower && gold >= sch.cost) {
        gold -= sch.cost;
        engine.deployOnPad(padId, cid, true);
        pr.push(["d", padId, cid]);
      }
    };

    if (w === 0) {
      tryDeploy(1, "lava_cannon");
      tryDeploy(3, "lightning_mage");
    } else if (w === 1) {
      tryDeploy(4, "sniper_archer");
      tryDeploy(5, "fire_mage");
    } else if (w === 2) {
      tryDeploy(6, "fortress_barracks");
      engine.setBarracksRally(6, 740, 270, true);
      pr.push(["r", 6, 740, 270]);
      tryDeploy(7, "ice_mage");
    } else if (w === 3) {
      const pCost = 120 + patchCount * 40;
      if (gold >= pCost) {
        gold -= pCost;
        patchCount++;
        engine.rogueBuffs.allDmgMul = +(engine.rogueBuffs.allDmgMul + 0.15).toFixed(3);
        pr.push(["p"]);
      }
      classes.fire_mage = { primary: ["arcane", "arcane", "arcane"], targetMode: "strongest" };
      engine.syncConfig(classes, "fire_mage");
    }

    const wRec = { pr, c: snapCfg(), dr: [] };
    payload.w.push(wRec);
    engine.startWave(w);
    let steps = 0;
    while (engine.waveActive && !engine.ended && steps < 18000) {
      engine.update(ReplayKit.FIXED_DT, ReplayKit.FIXED_DT);
      steps++;
    }
    if (engine.ended || engine.coreHp <= 0) break;
    cleared = w + 1;
    gold += 125 + w * 18;

    // Draft deterministically (on wave 2 test a reroll!)
    let rerolls = 0;
    if (w === 1 && gold >= 60) {
      gold -= 60;
      rerolls++;
      wRec.dr.push(["rr"]);
    }
    const choices = ReplayKit.rollDraftChoices(env.ROGUELIKE_AUGMENTS, seed, w + 1, rerolls);
    wRec.dr.push(["pk", 0]);
    choices[0].apply(engine.rogueBuffs, {
      grantSupply: (g, h) => {
        gold += g;
        engine.coreHp = Math.min(25, engine.coreHp + h);
      },
    });
  }
  payload.cw = cleared;

  const token = ReplayKit.encodeReplay(payload);
  console.log(`[1] 正常对局测试: 实际守住 ${cleared} 波, 回放码长度 ${token.length} 字符`);
  const vClean = ReplayKit.verifyEndlessReplay(token, env);
  const ok1 = vClean.ok && vClean.verifiedWaves === cleared && vClean.finalCoreHp > 0;
  console.log(`    -> 验真结果: ${ok1 ? "PASS ✅" : "FAIL ❌"} (verifiedWaves=${vClean.verifiedWaves}, lastClearedHp=${vClean.finalCoreHp}, lastClearedGold=${vClean.finalGold})`);

  // Hack 1: F12 inflate claimed wave to 100
  const fakeWaveToken = ReplayKit.encodeReplay({ ...payload, cw: 100 });
  const vHack1 = ReplayKit.verifyEndlessReplay(fakeWaveToken, env);
  const ok2 = !vHack1.ok && vHack1.tampered && vHack1.verifiedWaves === cleared;
  console.log(`[2] 模拟 F12 虚报波次=100: ${ok2 ? "PASS ✅ 已精准拦截" : "FAIL ❌"} (${vHack1.error})`);

  // Hack 2: F12 infinite gold deploy on wave 0
  const badGoldPayload = JSON.parse(JSON.stringify(payload));
  badGoldPayload.w[0].pr.push(["d", 4, "fire_mage"], ["d", 5, "cluster_cannon"], ["d", 6, "fortress_barracks"]);
  const vHack2 = ReplayKit.verifyEndlessReplay(ReplayKit.encodeReplay(badGoldPayload), env);
  const ok3 = !vHack2.ok && vHack2.tampered;
  console.log(`[3] 模拟 F12 改无限军费造塔: ${ok3 ? "PASS ✅ 已精准拦截" : "FAIL ❌"} (${vHack2.error})`);

  // Hack 3: Illegal chip injection
  const badChipPayload = JSON.parse(JSON.stringify(payload));
  badChipPayload.w[0].c.archer.p = ["shell", "shell", "shell"];
  const vHack3 = ReplayKit.verifyEndlessReplay(ReplayKit.encodeReplay(badChipPayload), env);
  const ok4 = !vHack3.ok && vHack3.tampered;
  console.log(`[4] 模拟 F12 注入非法芯片: ${ok4 ? "PASS ✅ 已精准拦截" : "FAIL ❌"} (${vHack3.error})`);

  if (!(ok1 && ok2 && ok3 && ok4)) {
    process.exit(1);
  }
  console.log("\n✅ 全部 4 项防作弊回放自检 PASS！");
}

function verifyTokenArg(rawToken) {
  const env = loadOfficialEnv();
  const t0 = Date.now();
  const res = ReplayKit.verifyEndlessReplay(rawToken, env);
  const ms = Date.now() - t0;

  console.log("============================================================");
  console.log("  CODE: PROTOCOL — 官方防作弊回放验真报告");
  console.log("============================================================");
  console.log(`  裁决结果 : ${res.ok ? "✅ VERIFIED（合法通关）" : "❌ REJECTED（校验失败 / 疑似篡改）"}`);
  console.log(`  实测波次 : WAVE ${res.verifiedWaves}${res.claimedWaves !== null ? ` (提交声称: WAVE ${res.claimedWaves})` : ""}`);
  if (res.error) console.log(`  失败原因 : ${res.error}`);
  if (res.finalCoreHp !== undefined) {
    console.log(`  终局状态 : ❤️ ${res.finalCoreHp} HP | 🪙 ${res.finalGold} 军费 | ⚡ 补丁 ×${res.patchCount}`);
    console.log(`  终局阵容 : ${(res.towers || []).join(", ") || "无"}`);
    console.log(`  肉鸽协议 : ${(res.picks || []).join(" · ") || "无"}`);
  }
  console.log(`  重演耗时 : ${ms} ms`);
  console.log("============================================================");
  process.exit(res.ok ? 0 : 1);
}

async function runRedTeamSuite() {
  const mod = await import("file:///" + path.join(ROOT, "worker/dist_single_worker.mjs").replace(/\\/g, "/"));
  const kvStore = new Map();
  const env = {
    LB_KV: {
      get: async (k, type) => {
        if (!kvStore.has(k)) return null;
        const val = kvStore.get(k);
        return type === "json" ? JSON.parse(val) : val;
      },
      put: async (k, v) => { kvStore.set(k, v); },
    },
  };
  const req = (pathname, method = "GET", body = null) =>
    mod.default.fetch(
      new Request("https://lb.test" + pathname, {
        method,
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : null,
      }),
      env
    );

  const checks = [];
  const assert = (label, pass, detail = "") => {
    checks.push({ label, pass });
    console.log(`[${pass ? "PASS ✅" : "FAIL ❌"}] ${label}${detail ? " — " + detail : ""}`);
  };

  // 0. Health check
  const h = await req("/api/health");
  const hj = await h.json();
  assert("0. Worker V2 健康检查", h.status === 200 && hj.mode === "signed-wave-checkpoint-v2");

  // 1. Start real server-issued session
  const sRes = await req("/api/session/start", "POST");
  const sJson = await sRes.json();
  assert("1. 服务端签发真随机种子 + HMAC 初始检查点 (0 KV 写入排行榜)", sRes.status === 200 && sJson.ok && sJson.cp.w === 0 && /^[0-9a-f]{64}$/.test(sJson.sig));

  // Attack 1: Forged direct /api/submit claiming wave=100
  const a1 = await req("/api/submit", "POST", { name: "Hacker1", cp: { ...sJson.cp, w: 100 }, sig: sJson.sig });
  assert("2. 拦截攻击[篡改 cp.w=100 保留原签名]", a1.status === 403, `HTTP ${a1.status}`);

  // Attack 2: Forged random 64-hex signature
  const a2 = await req("/api/submit", "POST", { name: "Hacker2", cp: { ...sJson.cp, w: 20 }, sig: "a".repeat(64) });
  assert("3. 拦截攻击[伪造 64 位十六进制签名]", a2.status === 403, `HTTP ${a2.status}`);

  // Attack 3: Tamper gold in checkpoint before /api/wave
  const a3 = await req("/api/wave", "POST", { cp: { ...sJson.cp, g: 99999 }, sig: sJson.sig, pr: [], c: sJson.cp.cls, dr: [["pk", 0]] });
  assert("4. 拦截攻击[F12 篡改检查点军费 g=99999]", a3.status === 403, `HTTP ${a3.status}`);

  // Attack 4: Speedhack bot — submit valid Wave 1 build IMMEDIATELY (< 1s elapsed!)
  const w1Pr = [["d", 1, "cluster_cannon"], ["d", 3, "lightning_mage"]];
  const a4 = await req("/api/wave", "POST", { cp: sJson.cp, sig: sJson.sig, pr: w1Pr, c: sJson.cp.cls, dr: [["pk", 0]] });
  const a4j = await a4.json();
  assert("5. 拦截攻击[外挂脚本 0 秒速通 Wave 1 反加速校验]", a4.status === 422 && a4j.error.includes("异常加速"), a4j.error);

  // Attack 5: Prototype pollution / illegal chip injection
  const pollCfg = JSON.parse(JSON.stringify(sJson.cp.cls));
  pollCfg.archer.p = ["shell", "shell", "shell"];
  const a5 = await req("/api/wave", "POST", { cp: sJson.cp, sig: sJson.sig, pr: w1Pr, c: pollCfg, dr: [["pk", 0]] });
  assert("6. 拦截攻击[注入非法芯片 shell 到 Archer]", a5.status === 422, `HTTP ${a5.status}`);

  // Attack 6: Overspending gold in prep
  const overPr = [["d", 1, "cluster_cannon"], ["d", 3, "lightning_mage"], ["d", 4, "fire_mage"], ["d", 5, "ice_mage"]];
  const a6 = await req("/api/wave", "POST", { cp: sJson.cp, sig: sJson.sig, pr: overPr, c: sJson.cp.cls, dr: [["pk", 0]] });
  assert("7. 拦截攻击[超出军费部署 4 座塔]", a6.status === 422, `HTTP ${a6.status}`);

  // Attack 7: Out-of-bounds barracks rally coordinate
  const badRally = [["d", 6, "fortress_barracks"], ["r", 6, 999999, -500]];
  const a7 = await req("/api/wave", "POST", { cp: sJson.cp, sig: sJson.sig, pr: badRally, c: sJson.cp.cls, dr: [["pk", 0]] });
  assert("8. 拦截攻击[兵营驻守点越界坐标]", a7.status === 422, `HTTP ${a7.status}`);

  // Attack 8: Legit Wave 1 with realistic elapsed time + XSS attempt + private contact check + duplicate submit rejection
  const realNow = Date.now;
  let fakeClock = realNow();
  Date.now = () => fakeClock;
  try {
    const s2 = await (await req("/api/session/start", "POST")).json();
    fakeClock += 20000; // simulate 20s real play for Wave 1
    const wRes = await req("/api/wave", "POST", { cp: s2.cp, sig: s2.sig, pr: w1Pr, c: s2.cp.cls, dr: [["pk", 0]] });
    const wJson = await wRes.json();
    assert("9. 正常玩家合规打过 Wave 1 签发新检查点", wRes.status === 200 && wJson.ok && wJson.cp.w === 1, `hp=${wJson.cp && wJson.cp.hp}, g=${wJson.cp && wJson.cp.g}`);

    const sub1 = await req("/api/submit", "POST", {
      name: "<script>alert(1)</script>小明",
      contact: "QQ:123456789",
      cp: wJson.cp,
      sig: wJson.sig,
    });
    const sub1j = await sub1.json();
    const safeName = sub1j.entries && sub1j.entries[0] && sub1j.entries[0].name;
    assert("10. 合法提交上榜 + 过滤 XSS 标签与长度限幅", sub1.status === 200 && sub1j.ok && !!safeName && !/[<>]/.test(safeName) && safeName.length <= 16, `name=${safeName}`);

    // Duplicate replay submit must be rejected with 409!
    const dup = await req("/api/submit", "POST", { name: "Clone", contact: "", cp: wJson.cp, sig: wJson.sig });
    assert("11. 拦截攻击[同一会话重复刷榜提交]", dup.status === 409, `HTTP ${dup.status}`);

    // Public leaderboard MUST NOT leak private contact or HMAC secret
    const pub = await (await req("/api/leaderboard")).text();
    assert("12. 隐私审计[公开榜单零泄露联系方式/HMAC密钥]", !pub.includes("123456789") && !pub.includes("_hmac_secret"));
  } finally {
    Date.now = realNow;
  }

  const failed = checks.filter((c) => !c.pass);
  console.log(`\n=== 红蓝对抗测试汇总: ${checks.length - failed.length} / ${checks.length} PASS ===`);
  if (failed.length > 0) process.exit(1);
}

const args = process.argv.slice(2);
if (args.includes("--red-team")) {
  runRedTeamSuite().catch((e) => { console.error(e); process.exit(1); });
} else if (args.includes("--self-test")) {
  runSelfTest();
} else if (args.includes("--probe-scaling")) {
  probeScaling();
} else if (args[0] === "--file" && args[1]) {
  verifyTokenArg(fs.readFileSync(args[1], "utf8").trim());
} else if (args[0]) {
  verifyTokenArg(args[0]);
} else {
  console.log("用法:");
  console.log('  node verify_replay.js "CP1...."      # 验真玩家回放码');
  console.log("  node verify_replay.js --self-test     # 运行防作弊自检");
  console.log("  node verify_replay.js --probe-scaling # 查看无尽难度曲线");
}
