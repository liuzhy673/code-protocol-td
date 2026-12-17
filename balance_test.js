#!/usr/bin/env node
/* ============================================================================
 * CODE: PROTOCOL — 本地数值平衡一键检验脚本（零依赖，直接 `node balance_test.js` 运行）
 *
 * 常用用法：
 *   node balance_test.js                          # 检验当前 js/stages.js 里的数值配置
 *   node balance_test.js --aoe-cap=4              # 临时将所有群伤上限设为 4 人并测试
 *   node balance_test.js --aoe-cap=5              # 临时将所有群伤上限设为 5 人并测试
 *   node balance_test.js --sweep-cap              # 自动横向对比群伤上限 3 / 4 / 5 / 6 / 8 / 无上限
 *   node balance_test.js --set cannonShellDmg=54  # 临时覆盖 BALANCE_CONFIG 中任意字段
 * ============================================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = __dirname;

function parseArgs(argv) {
  const overrides = {};
  let sweepCap = false;
  let quiet = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--sweep-cap") sweepCap = true;
    else if (arg === "--quiet") quiet = true;
    else if (arg.startsWith("--aoe-cap=")) {
      const cap = Number(arg.split("=")[1]);
      if (!Number.isNaN(cap)) {
        overrides.cannonMaxTargets = cap;
        overrides.lavaPoolMaxTargets = cap;
        overrides.vanguardBlastMaxTargets = cap;
        overrides.iceSlowMaxTargets = cap;
        overrides.lightningMaxTargets = cap;
      }
    } else if (arg === "--set" && argv[i + 1]) {
      const [k, v] = argv[++i].split("=");
      if (k && v !== undefined && !Number.isNaN(Number(v))) overrides[k] = Number(v);
    }
  }
  return { overrides, sweepCap, quiet };
}

function makeSandbox(overrides = {}) {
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
  if (sandbox.BALANCE_CONFIG) {
    Object.assign(sandbox.BALANCE_CONFIG, overrides);
  }
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/td_engine.js"), "utf8"), sandbox);
  return { sandbox, fakeCanvas };
}

function runStageSim(stageIdx, strategyFn, overrides = {}) {
  const { sandbox, fakeCanvas } = makeSandbox(overrides);
  const stage = sandbox.STAGES[stageIdx];
  let result = null;
  let gold = stage.startGold || 0;

  const classes = {};
  sandbox.BASE_CLASSES.forEach((bid) => {
    const sch = sandbox.CLASS_SCHEMAS[bid];
    const src = stage.defaultClasses[bid] || { primary: [] };
    classes[bid] = {
      primary: Array.from({ length: sch.primaryMethod.slots }, (_, i) => src.primary[i] || null),
    };
  });

  const engine = new sandbox.TDEngine(fakeCanvas, {
    onVictory: () => { result = "WIN"; },
    onDefeat: () => { result = "LOSE"; },
  });
  engine.loadStage(stage, classes, null);

  const api = {
    stage,
    engine,
    classes,
    prtsPlans: sandbox.PRTS_PLANS,
    getGold: () => gold,
    setClass(bid, primary) {
      const sch = sandbox.CLASS_SCHEMAS[bid];
      const allowed = sch.primaryMethod.chipPalette || [];
      for (const c of primary) {
        if (c && !allowed.includes(c)) throw new Error(`ILLEGAL CHIP ${c} for ${bid}`);
      }
      classes[bid].primary = [...primary];
      engine.syncConfig(classes, bid);
    },
    override(subId, primary) {
      const sch = sandbox.CLASS_SCHEMAS[subId];
      if (!sch || !sch.parent) throw new Error(`NOT A SUBCLASS: ${subId}`);
      const pSch = sandbox.CLASS_SCHEMAS[sch.parent];
      const allowed = pSch.primaryMethod.chipPalette || [];
      for (const c of primary) {
        if (c && !allowed.includes(c)) throw new Error(`ILLEGAL CHIP ${c} for override ${subId}`);
      }
      classes[subId] = { primary: [...primary] };
      engine.syncConfig(classes, subId);
    },
    deploy(padId, cid, autoSell = false) {
      const pad = engine.pads.find((p) => p.id === padId);
      const sch = sandbox.CLASS_SCHEMAS[cid];
      if (!stage.unlockedClasses.includes(cid)) throw new Error(`LOCKED CLASS ${cid} in stage ${stage.id}`);
      if (stage.hasEconomy) {
        if (pad.tower) {
          if (autoSell) this.sell(padId);
          else throw new Error(`ECONOMY NO SWITCH on pad ${padId}; sell first!`);
        }
        if (gold < sch.cost) return false;
        gold -= sch.cost;
      }
      engine.deployOnPad(padId, cid, true);
      return true;
    },
    sell(padId) {
      const pad = engine.pads.find((p) => p.id === padId);
      if (!pad || !pad.tower) return;
      const val = Math.round(sandbox.CLASS_SCHEMAS[pad.tower.classId].cost * 0.5);
      engine.sellOnPad(padId);
      if (stage.hasEconomy) gold += val;
    },
  };

  for (let w = 0; w < stage.waves.length; w++) {
    if (strategyFn) strategyFn(w, api);
    engine.startWave(w);
    let steps = 0;
    while (engine.waveActive && !engine.ended && steps < 9000) {
      engine.update(0.04, 0.04);
      steps++;
    }
    if (steps >= 9000) {
      return { res: "TIMEOUT", hp: engine.coreHp, maxHp: engine.maxCoreHp, wave: w + 1, gold };
    }
    if (engine.ended) break;
    if (stage.hasEconomy) {
      const st = Array.isArray(stage.waveStipends) && stage.waveStipends[w] != null ? stage.waveStipends[w] : (stage.waveStipend || 0);
      gold += st;
    }
  }

  return {
    res: result || (engine.coreHp > 0 ? "WIN" : "LOSE"),
    hp: engine.coreHp,
    maxHp: engine.maxCoreHp,
    wave: engine.waveIdx + 1,
    gold,
  };
}

function runSuite(overrides = {}, quiet = false) {
  const results = [];
  const log = (cat, name, out, expect) => {
    const pass = out.res === expect;
    results.push({ cat, name, out, expect, pass });
    if (!quiet) {
      const tag = pass ? "PASS" : "FAIL <<<";
      console.log(`[${tag.padEnd(8)}] ${name.padEnd(48)} => ${out.res.padEnd(5)} (期望:${expect.padEnd(4)}) HP:${out.hp}/${out.maxHp} W:${out.wave}`);
    }
  };

  if (!quiet) {
    const { sandbox } = makeSandbox(overrides);
    const b = sandbox.BALANCE_CONFIG || {};
    console.log("=====================================================================================");
    console.log(`🎛️ 当前平衡参数: 炮台上限=${b.cannonMaxTargets} | 熔岩上限=${b.lavaPoolMaxTargets} | 寒冰上限=${b.iceSlowMaxTargets} | 蓝盾减伤=${Math.round((b.blueShieldDR || 0.4) * 100)}%`);
    console.log("=====================================================================================");
    console.log("\n【一、主线 7 关与核心 OOP 教学校验】");
  }

  log("main", "S1 默认开战（体验 def on_fire）", runStageSim(0, null, overrides), "WIN");

  log("main", "S2 默认全弓箭（物理打不动铁骑）", runStageSim(1, null, overrides), "LOSE");
  log("main", "S2 全法师（法术打不动紫晶魔偶）", runStageSim(1, (w, a) => {
    if (w === 0) { a.deploy(0, "mage"); a.deploy(1, "mage"); a.deploy(2, "mage"); a.deploy(3, "mage"); }
  }, overrides), "LOSE");
  log("main", "S2 上路法师 + 下路弓箭（魔武分流）", runStageSim(1, (w, a) => {
    if (w === 0) { a.deploy(0, "mage"); a.deploy(1, "mage"); }
  }, overrides), "WIN");

  log("main", "S3 默认全弓箭（防不住虫群海）", runStageSim(2, null, overrides), "LOSE");
  log("main", "S3 四大基础类协同（兵+炮+法+弓）", runStageSim(2, (w, a) => {
    if (w === 0) { a.deploy(0, "barracks"); a.deploy(1, "cannon"); a.deploy(2, "mage"); a.deploy(3, "cannon"); }
  }, overrides), "WIN");

  log("main", "S4 默认基础类（无破盾无子类）", runStageSim(3, null, overrides), "LOSE");
  log("main", "S4 仅基础类+EMP（不换继承子类）", runStageSim(3, (w, a) => {
    if (w === 0) { a.setClass("archer", ["emp", "shot", "shot"]); a.setClass("mage", ["emp", "arcane", "arcane"]); }
  }, overrides), "LOSE");
  log("main", "S4 继承子类组合 A（冰+雷+狙+贯穿）", runStageSim(3, (w, a) => {
    if (w === 0) {
      a.setClass("archer", ["emp", "shot", "shot"]); a.setClass("mage", ["emp", "arcane", "arcane"]);
      a.deploy(0, "ice_mage"); a.deploy(1, "lightning_mage"); a.deploy(2, "sniper_archer"); a.deploy(3, "pierce_archer");
    }
  }, overrides), "WIN");
  log("main", "S4 继承+重写 Override（重狙纯实弹 · 速射/法破盾）", runStageSim(3, (w, a) => {
    if (w === 0) {
      a.setClass("archer", ["emp", "shot", "shot"]); a.setClass("mage", ["emp", "arcane", "arcane"]);
      a.override("sniper_archer", ["shot", "shot", "shot"]);
      a.deploy(0, "ice_mage"); a.deploy(1, "lightning_mage"); a.deploy(2, "sniper_archer"); a.deploy(3, "rapid_archer");
    }
  }, overrides), "WIN");
  log("main", "S4 条件分支芯片 if_emp + target_mode='shield'", runStageSim(3, (w, a) => {
    if (w === 0) {
      a.setClass("archer", ["if_emp", "shot", "shot"]); a.setClass("mage", ["if_emp_arc", "arcane", "arcane"]);
      a.classes.archer.targetMode = "shield"; a.classes.mage.targetMode = "shield";
      a.engine.syncConfig(a.classes, "ALL");
      a.deploy(0, "ice_mage"); a.deploy(1, "lightning_mage"); a.deploy(2, "sniper_archer"); a.deploy(3, "pierce_archer");
    }
  }, overrides), "WIN");

  log("main", "S5 默认基础兵+炮+法（顶不住巨兽）", runStageSim(4, null, overrides), "LOSE");
  log("main", "S5 继承子类组合 A（重盾+多兵+集束+震荡+火法）", runStageSim(4, (w, a) => {
    if (w === 0) {
      a.setClass("barracks", ["gear_shield", "gear_emp"]);
      a.deploy(0, "legion_barracks"); a.engine.setBarracksRally(0, 300, 155, true);
      a.deploy(1, "cluster_cannon");
      a.deploy(2, "fortress_barracks"); a.engine.setBarracksRally(2, 670, 270, true);
      a.deploy(3, "quake_cannon"); a.deploy(4, "fire_mage");
    }
  }, overrides), "WIN");
  log("main", "S5 继承子类组合 B（爆破+重盾+集束+焦土+雷法）", runStageSim(4, (w, a) => {
    if (w === 0) {
      a.setClass("barracks", ["gear_shield", "gear_emp"]);
      a.deploy(0, "vanguard_barracks"); a.deploy(1, "cluster_cannon"); a.deploy(2, "fortress_barracks"); a.deploy(3, "lava_cannon"); a.deploy(4, "lightning_mage");
    }
  }, overrides), "WIN");

  log("main", "S6 默认挂机（必败）", runStageSim(5, null, overrides), "LOSE");
  log("main", "S6 纯物理堆塔（必败）", runStageSim(5, (w, a) => {
    if (w === 0) { a.setClass("archer", ["emp", "shot", "shot"]); a.deploy(1, "cluster_cannon"); a.deploy(5, "pierce_archer"); }
    if (w === 1) { a.deploy(2, "rapid_archer"); }
    if (w === 2) { a.deploy(3, "sniper_archer"); a.deploy(6, "lava_cannon"); }
  }, overrides), "LOSE");
  log("main", "S6 正规 OOP 物法双线协同（稳赢）", runStageSim(5, (w, a) => {
    if (w === 0) { a.deploy(1, "lava_cannon"); a.deploy(5, "lightning_mage"); }
    else if (w === 1) { a.setClass("mage", ["emp", "arcane", "arcane"]); a.setClass("archer", ["emp", "shot", "shot"]); a.deploy(3, "sniper_archer"); }
    else if (w === 2) {
      a.deploy(6, "fortress_barracks"); a.engine.setBarracksRally(6, 560, 345, true);
      a.deploy(2, "legion_barracks"); a.engine.setBarracksRally(2, 560, 195, true);
    }
    else if (w === 3) { a.sell(0); a.deploy(0, "pierce_archer"); a.sell(4); a.deploy(4, "fire_mage"); }
  }, overrides), "WIN");

  log("main", "S7 默认挂机（必败）", runStageSim(6, null, overrides), "LOSE");
  log("main", "S7 纯物理堆塔（必败）", runStageSim(6, (w, a) => {
    if (w === 0) { a.setClass("archer", ["emp", "shot", "shot"]); a.deploy(1, "cluster_cannon"); a.deploy(3, "lava_cannon"); }
    if (w === 1) { a.deploy(4, "sniper_archer"); }
    if (w === 2) { a.deploy(5, "pierce_archer"); }
    if (w === 3) { a.deploy(6, "fortress_barracks"); }
    if (w === 4) { a.deploy(7, "quake_cannon"); }
  }, overrides), "LOSE");
  log("main", "S7 纯法术堆塔（必败）", runStageSim(6, (w, a) => {
    if (w === 0) { a.setClass("mage", ["emp", "arcane", "arcane"]); a.deploy(1, "lightning_mage"); a.deploy(3, "fire_mage"); }
    if (w === 1) { a.deploy(4, "ice_mage"); }
    if (w === 2) { a.deploy(5, "fire_mage"); }
    if (w === 3) { a.deploy(6, "lightning_mage"); }
    if (w === 4) { a.deploy(7, "ice_mage"); }
  }, overrides), "LOSE");
  log("main", "S7 忘记装任何 EMP 破盾（必败）", runStageSim(6, (w, a) => {
    if (w === 0) { a.deploy(1, "lava_cannon"); a.deploy(3, "lightning_mage"); }
    if (w === 1) { a.deploy(4, "sniper_archer"); }
    if (w === 2) { a.deploy(5, "fire_mage"); }
    if (w === 3) { a.deploy(6, "fortress_barracks"); }
    if (w === 4) { a.deploy(7, "ice_mage"); }
  }, overrides), "LOSE");
  log("main", "S7 顶配满编 OOP 阵容但全程 0 个 EMP（必败）", runStageSim(6, (w, a) => {
    const steps = (a.prtsPlans && a.prtsPlans[7] && a.prtsPlans[7][w]) || [];
    for (const act of steps) {
      if (act.op === "setClass" || act.op === "override") continue; // 刻意跳过所有 EMP 配装，验证不破盾绝对赢不了！
      else if (act.op === "sell") a.sell(act.padId);
      else if (act.op === "deploy") a.deploy(act.padId, act.classId);
    }
  }, overrides), "LOSE");
  log("main", "S7 只造基础父类不造子类（必败）", runStageSim(6, (w, a) => {
    if (w === 0) {
      a.setClass("archer", ["emp", "shot", "shot"]); a.setClass("mage", ["emp", "arcane", "arcane"]); a.setClass("cannon", ["emp_shell", "shell"]);
      a.deploy(1, "cannon"); a.deploy(3, "mage"); a.deploy(4, "barracks"); a.deploy(5, "mage");
    }
    if (w === 1) { a.deploy(6, "barracks"); a.deploy(7, "cannon"); }
  }, overrides), "LOSE");
  log("main", "S7 正规全套 OOP 终极协同（稳赢）", runStageSim(6, (w, a) => {
    if (w === 0) { a.deploy(1, "lava_cannon"); a.deploy(3, "lightning_mage"); }
    else if (w === 1) {
      a.setClass("archer", ["emp", "shot", "shot"]); a.setClass("mage", ["emp", "arcane", "arcane"]); a.setClass("cannon", ["emp_shell", "shell"]);
      a.deploy(4, "sniper_archer"); a.deploy(5, "fire_mage");
    } else if (w === 2) { a.deploy(6, "fortress_barracks"); a.engine.setBarracksRally(6, 740, 270, true); }
    else if (w === 3) { a.deploy(7, "ice_mage"); a.sell(0); a.deploy(0, "cluster_cannon"); }
    else if (w === 4) { a.sell(2); a.deploy(2, "fire_mage"); }
    else if (w === 5) { a.setClass("barracks", ["gear_shield", "gear_emp"]); a.sell(1); a.deploy(1, "quake_cannon"); }
  }, overrides), "WIN");

  if (!quiet) console.log("\n【二、反偷鸡压力测试（以下无脑堆塔全部必须 LOSE！）】");
  log("cheese", "S7 偷鸡: 全焦土炮 + 寒冰法 + 重盾营 (带EMP)", runStageSim(6, (w, a) => {
    if (w === 0) { a.setClass("cannon", ["emp_shell", "shell"]); a.setClass("mage", ["emp", "arcane", "arcane"]); a.deploy(1, "lava_cannon", true); a.deploy(3, "ice_mage", true); }
    if (w === 1) { a.deploy(4, "lava_cannon", true); a.deploy(5, "lava_cannon", true); }
    if (w === 2) { a.deploy(6, "fortress_barracks", true); }
    if (w === 3) { a.deploy(7, "ice_mage", true); a.deploy(0, "lava_cannon", true); }
    if (w === 4) { a.deploy(2, "lava_cannon", true); }
  }, overrides), "LOSE");
  log("cheese", "S7 偷鸡: 全焦土炮 + 寒冰法 + 重盾营 (无EMP)", runStageSim(6, (w, a) => {
    if (w === 0) { a.deploy(1, "lava_cannon", true); a.deploy(3, "ice_mage", true); }
    if (w === 1) { a.deploy(4, "lava_cannon", true); a.deploy(5, "lava_cannon", true); }
    if (w === 2) { a.deploy(6, "fortress_barracks", true); }
    if (w === 3) { a.deploy(7, "ice_mage", true); a.deploy(0, "lava_cannon", true); }
    if (w === 4) { a.deploy(2, "lava_cannon", true); }
  }, overrides), "LOSE");
  log("cheese", "S7 偷鸡: 震荡炮 + 焦土炮 + 寒冰法 + 重盾营", runStageSim(6, (w, a) => {
    if (w === 0) { a.setClass("cannon", ["emp_shell", "shell"]); a.setClass("mage", ["emp", "arcane", "arcane"]); a.deploy(1, "lava_cannon", true); a.deploy(3, "ice_mage", true); }
    if (w === 1) { a.deploy(4, "quake_cannon", true); a.deploy(5, "lava_cannon", true); }
    if (w === 2) { a.deploy(6, "fortress_barracks", true); }
    if (w === 3) { a.deploy(7, "ice_mage", true); a.deploy(0, "quake_cannon", true); }
    if (w === 4) { a.deploy(2, "lava_cannon", true); }
  }, overrides), "LOSE");
  log("cheese", "S7 偷鸡: 全烈焰法 + 寒冰法 + 重盾营", runStageSim(6, (w, a) => {
    if (w === 0) { a.setClass("mage", ["emp", "arcane", "arcane"]); a.deploy(1, "fire_mage", true); a.deploy(3, "fire_mage", true); }
    if (w === 1) { a.deploy(4, "ice_mage", true); a.deploy(5, "fire_mage", true); }
    if (w === 2) { a.deploy(6, "fortress_barracks", true); }
    if (w === 3) { a.deploy(7, "ice_mage", true); a.deploy(0, "fire_mage", true); }
    if (w === 4) { a.deploy(2, "fire_mage", true); }
  }, overrides), "LOSE");
  log("cheese", "S7 偷鸡: 全速射弓 + 寒冰法 + 重盾营", runStageSim(6, (w, a) => {
    if (w === 0) { a.setClass("archer", ["emp", "shot", "shot"]); a.setClass("mage", ["emp", "arcane", "arcane"]); a.deploy(1, "rapid_archer", true); a.deploy(3, "ice_mage", true); }
    if (w === 1) { a.deploy(4, "rapid_archer", true); a.deploy(5, "rapid_archer", true); }
    if (w === 2) { a.deploy(6, "fortress_barracks", true); }
    if (w === 3) { a.deploy(7, "ice_mage", true); a.deploy(0, "rapid_archer", true); }
    if (w === 4) { a.deploy(2, "rapid_archer", true); }
  }, overrides), "LOSE");
  log("cheese", "S7 作者实测: 寒冰+烈焰+重盾+爆破(拉集结点·无EMP)", runStageSim(6, (w, a) => {
    // 玩家原话阵容：减速(寒冰)+烈焰+后面俩兵营(重盾+爆破)拉到汇合口死守，全程不装 EMP！
    if (w === 0) { a.deploy(1, "lava_cannon", true); a.deploy(3, "fire_mage", true); }
    if (w === 1) { a.deploy(4, "ice_mage", true); a.deploy(5, "fire_mage", true); }
    if (w === 2) {
      a.deploy(6, "fortress_barracks", true); a.engine.setBarracksRally(6, 755, 270, true);
      a.deploy(7, "vanguard_barracks", true); a.engine.setBarracksRally(7, 775, 270, true);
    }
    if (w === 3) { a.deploy(0, "cluster_cannon", true); }
    if (w === 4) { a.deploy(2, "fire_mage", true); }
  }, overrides), "LOSE");
  log("cheese", "S6 偷鸡: 全焦土炮 + 寒冰法 + 重盾营 (带EMP)", runStageSim(5, (w, a) => {
    if (w === 0) { a.setClass("cannon", ["emp_shell", "shell"]); a.setClass("mage", ["emp", "arcane", "arcane"]); a.deploy(1, "lava_cannon", true); a.deploy(5, "ice_mage", true); }
    if (w === 1) { a.deploy(3, "lava_cannon", true); }
    if (w === 2) { a.deploy(6, "fortress_barracks", true); a.deploy(2, "lava_cannon", true); }
    if (w === 3) { a.deploy(0, "lava_cannon", true); a.deploy(4, "ice_mage", true); }
  }, overrides), "LOSE");

  if (!quiet) console.log("\n【三、PRTS 自动代打全 7 关校验（全部必须 WIN！）】");
  for (let sIdx = 0; sIdx < 7; sIdx++) {
    const out = runStageSim(sIdx, (w, a) => {
      const steps = (a.prtsPlans && a.prtsPlans[a.stage.id] && a.prtsPlans[a.stage.id][w]) || [];
      for (const act of steps) {
        if (act.op === "setClass") a.setClass(act.classId, act.primary);
        else if (act.op === "override") a.override(act.classId, act.primary);
        else if (act.op === "sell") a.sell(act.padId);
        else if (act.op === "deploy") a.deploy(act.padId, act.classId);
        else if (act.op === "rally") a.engine.setBarracksRally(act.padId, act.x, act.y, true);
      }
    }, overrides);
    log("prts", `PRTS 自动代打 STAGE 0${sIdx + 1}`, out, "WIN");
  }

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass);
  if (!quiet) {
    console.log("\n=====================================================================================");
    console.log(`结果汇总: ${passed} / ${results.length} 通过` + (failed.length ? `（失败 ${failed.length} 项）` : " ✅ 全部数值平衡完美通过！"));
    if (failed.length > 0) {
      console.log("未通过项:");
      failed.forEach((f) => console.log(`  - ${f.name} (实际:${f.out.res}, 期望:${f.expect}, HP:${f.out.hp}/${f.out.maxHp}, W:${f.out.wave})`));
    }
    console.log("=====================================================================================");
  }
  return { passed, total: results.length, failed };
}

const { overrides, sweepCap, quiet } = parseArgs(process.argv.slice(2));
if (sweepCap) {
  console.log("🔍 正在横向对比不同「群伤命中上限」对全 7 关平衡的影响...\n");
  for (const cap of [3, 4, 5, 6, 8, 999]) {
    const ov = {
      ...overrides,
      cannonMaxTargets: cap,
      lavaPoolMaxTargets: cap,
      vanguardBlastMaxTargets: cap,
      iceSlowMaxTargets: cap,
      lightningMaxTargets: cap,
    };
    const r = runSuite(ov, true);
    const label = cap === 999 ? "无上限(999)" : `上限 ${cap} 人`;
    const failTxt = r.failed.length === 0 ? "✅ 全部通过！" : `❌ 失败 ${r.failed.length} 项: ${r.failed.map((f) => f.name.split("（")[0]).join(" / ")}`;
    console.log(`${label.padEnd(14)} => ${String(r.passed).padStart(2)}/${r.total}  ${failTxt}`);
  }
} else {
  const r = runSuite(overrides, quiet);
  if (r.failed.length > 0) process.exit(1);
}
