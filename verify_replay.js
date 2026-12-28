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
        engine.rogueBuffs.allDmgMul = +(engine.rogueBuffs.allDmgMul + 0.08).toFixed(3);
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
  const ok1 = vClean.ok && vClean.verifiedWaves === cleared && vClean.finalCoreHp === engine.coreHp && vClean.finalGold === gold;
  console.log(`    -> 验真结果: ${ok1 ? "PASS ✅" : "FAIL ❌"} (verifiedWaves=${vClean.verifiedWaves}, hp=${vClean.finalCoreHp}/${engine.coreHp}, gold=${vClean.finalGold}/${gold})`);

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

const args = process.argv.slice(2);
if (args.includes("--self-test")) {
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
