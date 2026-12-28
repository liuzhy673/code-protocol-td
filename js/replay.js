/* ============================================================================
 * CODE: PROTOCOL — 确定性伪随机、逐波加密检查点核验 & 整局回放防作弊核心
 * 同时兼容浏览器 (window.ReplayKit)、Node.js (module.exports) 与 Cloudflare Workers
 * ============================================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ReplayKit = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this), function () {
  const FIXED_DT = 0.04; // 25Hz fixed physics tick (matches TDEngine.startLoop & balance_test.js)
  const MAX_CORE_HP_CAP = 25;
  const PATCH_DMG_INC = 0.15; // 备战补丁每次永久加算 +15%
  const TOKEN_PREFIX = "CP1.";
  const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /* ===== Deterministic 32-bit PRNG (Mulberry32) ===== */
  function mixSeed(seed, a, b) {
    let h = (seed | 0) ^ Math.imul((a | 0) + 1, 0x9e3779b1) ^ Math.imul((b | 0) + 1, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rollDraftChoices(pool, seed, waveNum, rerolls) {
    const arr = (pool || []).slice();
    const rng = mulberry32(mixSeed(seed, waveNum, rerolls));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr.slice(0, 3);
  }

  /* ===== Base64URL Encode / Decode (UTF-8 safe, Browser + Node + Worker) ===== */
  function toBase64Url(str) {
    let b64;
    if (typeof Buffer !== "undefined") {
      b64 = Buffer.from(str, "utf8").toString("base64");
    } else {
      const bytes = new TextEncoder().encode(str);
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function fromBase64Url(b64url) {
    let b64 = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    if (typeof Buffer !== "undefined") {
      return Buffer.from(b64, "base64").toString("utf8");
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function encodeReplay(payload) {
    return TOKEN_PREFIX + toBase64Url(JSON.stringify(payload));
  }

  function decodeReplay(token) {
    if (typeof token === "object" && token !== null) return token;
    const raw = String(token || "").trim();
    if (!raw.startsWith(TOKEN_PREFIX) || raw.length > 65536) {
      throw new Error("回放码格式错误或长度超限");
    }
    const json = fromBase64Url(raw.slice(TOKEN_PREFIX.length));
    const obj = JSON.parse(json);
    if (!obj || typeof obj !== "object" || obj.v !== 1 || !Number.isInteger(obj.s) || obj.s <= 0 || !Array.isArray(obj.w)) {
      throw new Error("回放码数据结构不合法");
    }
    return obj;
  }

  function getBaseFamily(classId, CLASS_SCHEMAS) {
    const sch = hasOwn(CLASS_SCHEMAS, classId) ? CLASS_SCHEMAS[classId] : null;
    return sch && sch.parent ? sch.parent : classId;
  }

  function cloneCleanClasses(src, BASE_CLASSES, CLASS_SCHEMAS, CHIPS, TARGET_MODES, stageId, unlockedSet) {
    const validTargets = new Set((TARGET_MODES || []).map((m) => m.id));
    const classes = Object.create(null);
    if (!src || typeof src !== "object") throw new Error("缺失兵种蓝图配置");

    for (const [cid, val] of Object.entries(src)) {
      if (FORBIDDEN_KEYS.has(cid) || !hasOwn(CLASS_SCHEMAS, cid) || !unlockedSet.has(cid)) {
        throw new Error(`非法兵种类配置: ${cid}`);
      }
      const sch = CLASS_SCHEMAS[cid];
      const pSch = sch.parent ? CLASS_SCHEMAS[sch.parent] : sch;
      const slotsCount = pSch.primaryMethod.slots;
      const palette = pSch.primaryMethod.chipPalette || [];
      const arr = val && Array.isArray(val.p) ? val.p : (val && Array.isArray(val.primary) ? val.primary : null);
      if (!arr || arr.length !== slotsCount) {
        throw new Error(`非法槽位数组: ${cid}`);
      }
      const cleaned = arr.map((chipId) => {
        if (chipId === null || chipId === undefined) return null;
        if (typeof chipId !== "string" || !palette.includes(chipId)) {
          throw new Error(`非法芯片 ${String(chipId)} 装入 ${cid}`);
        }
        const cObj = hasOwn(CHIPS, chipId) ? CHIPS[chipId] : null;
        if (!cObj || (cObj.minStage && cObj.minStage > stageId)) {
          throw new Error(`未解锁芯片 ${chipId}`);
        }
        return chipId;
      });
      const entry = { primary: cleaned };
      const tm = val.t || val.targetMode;
      if (tm !== undefined && tm !== null) {
        if (typeof tm !== "string" || !validTargets.has(tm)) {
          throw new Error(`非法寻敌策略: ${String(tm)}`);
        }
        entry.targetMode = tm;
      }
      classes[cid] = entry;
    }

    // Ensure all 4 base classes exist
    for (const bid of BASE_CLASSES) {
      if (!hasOwn(classes, bid)) {
        throw new Error(`缺少基础父类配置: ${bid}`);
      }
    }
    return classes;
  }

  function exportCompactClasses(classes) {
    const out = {};
    for (const [cid, val] of Object.entries(classes || {})) {
      if (!val || !Array.isArray(val.primary)) continue;
      out[cid] = { p: [...val.primary] };
      if (val.targetMode) out[cid].t = val.targetMode;
    }
    return out;
  }

  function makeInitialCheckpoint(env, seed, sid, nowMs) {
    const baseStage = env.STAGES.find((s) => s.id === 8);
    const defaultCls = {};
    env.BASE_CLASSES.forEach((cid) => {
      const sch = env.CLASS_SCHEMAS[cid];
      const src = baseStage.defaultClasses[cid] || { primary: [] };
      defaultCls[cid] = {
        p: Array.from({ length: sch.primaryMethod.slots }, (_, i) => src.primary[i] || null),
      };
    });
    const pads = baseStage.pads.map((p) => ({
      id: p.id,
      c: p.prebuilt || null,
      r: null,
    }));
    return {
      v: 2,
      sid,
      s: seed,
      iat: nowMs,
      la: nowMs,
      w: 0,
      hp: baseStage.coreHp || 18,
      g: baseStage.startGold || 240,
      pc: 0,
      pk: 0,
      ts: 0, // total simulated combat seconds verified so far
      rb: {
        shieldBreakArc: 0,
        killHasteBonus: 0,
        executeBonus: 0,
        allDmgMul: 1,
        archerDmgMul: 1,
        mageDmgMul: 1,
        barracksHpMul: 1,
        cannonCapBonus: 0,
        empOverloadBonus: 0,
      },
      pads,
      cls: defaultCls,
      wt: [], // wave timing telemetry [{w, sim, real}]
    };
  }

  /* ===== Authoritative Single-Wave Checkpoint Verifier (Used by Cloudflare Worker) ===== */
  function verifySingleWaveCheckpoint(cp, waveAction, env) {
    const {
      STAGES,
      BASE_CLASSES,
      CLASS_SCHEMAS,
      CHIPS,
      TARGET_MODES,
      ROGUELIKE_AUGMENTS,
      generateEndlessWave,
      TDEngine,
      fakeCanvas,
    } = env;

    if (!cp || cp.v !== 2 || !Number.isInteger(cp.w) || cp.w < 0 || cp.w >= 200) {
      throw new Error("检查点波次状态异常");
    }
    if (!Number.isInteger(cp.s) || cp.s <= 0 || !Number.isInteger(cp.hp) || cp.hp <= 0 || cp.hp > MAX_CORE_HP_CAP) {
      throw new Error("检查点生命或种子异常");
    }
    if (!Number.isInteger(cp.g) || cp.g < 0 || !Number.isInteger(cp.pc) || cp.pc < 0) {
      throw new Error("检查点军费状态异常");
    }

    const baseStage = STAGES.find((s) => s.id === 8);
    const unlockedSet = new Set(baseStage.unlockedClasses || []);
    const wIdx = cp.w;

    // Build wave list up to wIdx + 1
    const waves = [];
    for (let i = 0; i <= wIdx + 1; i++) waves.push(generateEndlessWave(i));

    const stage = {
      ...baseStage,
      pads: baseStage.pads.map((p) => ({ ...p, prebuilt: null })),
      waves,
    };

    let classes = cloneCleanClasses(cp.cls, BASE_CLASSES, CLASS_SCHEMAS, CHIPS, TARGET_MODES, stage.id, unlockedSet);
    const engine = new TDEngine(fakeCanvas, { headless: true });
    engine.loadStage(stage, classes, null);
    engine.coreHp = cp.hp;
    engine.rogueBuffs = { ...engine.makeDefaultRogueBuffs(), ...(cp.rb || {}) };

    // Restore exact authoritative pads from signed checkpoint
    for (const sp of cp.pads || []) {
      if (sp.c) {
        engine.deployOnPad(sp.id, sp.c, true);
        if (sp.r && Array.isArray(sp.r) && sp.r.length === 2) {
          engine.setBarracksRally(sp.id, sp.r[0], sp.r[1], true);
        }
      }
    }

    let gold = cp.g;
    let patchCount = cp.pc;

    const rec = waveAction || {};
    const prep = Array.isArray(rec.pr) ? rec.pr : [];
    if (prep.length > 60) throw new Error("单波备战操作数超限");

    // 1. Validate & execute prep actions
    for (const act of prep) {
      if (!Array.isArray(act) || act.length === 0 || typeof act[0] !== "string") {
        throw new Error("非法备战操作格式");
      }
      const op = act[0];
      if (op === "d") {
        if (act.length !== 3) throw new Error("部署指令参数数量错误");
        const padId = act[1];
        const cid = act[2];
        if (!Number.isInteger(padId) || typeof cid !== "string" || FORBIDDEN_KEYS.has(cid) || !hasOwn(CLASS_SCHEMAS, cid) || !unlockedSet.has(cid)) {
          throw new Error(`第 ${wIdx + 1} 波非法部署参数`);
        }
        const pad = engine.pads.find((p) => p.id === padId);
        const sch = CLASS_SCHEMAS[cid];
        if (!pad || pad.tower) throw new Error(`第 ${wIdx + 1} 波高台 #${padId} 不可部署`);
        if (gold < sch.cost) throw new Error(`第 ${wIdx + 1} 波军费不足部署 ${cid} (${gold} < ${sch.cost})`);
        gold -= sch.cost;
        engine.deployOnPad(padId, cid, true);
      } else if (op === "s") {
        if (act.length !== 2 || !Number.isInteger(act[1])) throw new Error("卖出指令参数错误");
        const pad = engine.pads.find((p) => p.id === act[1]);
        if (!pad || !pad.tower) throw new Error(`第 ${wIdx + 1} 波无法卖出空高台 #${act[1]}`);
        const val = Math.round(CLASS_SCHEMAS[pad.tower.classId].cost * 0.5);
        engine.sellOnPad(act[1]);
        gold += val;
      } else if (op === "r") {
        if (act.length !== 4 || !Number.isInteger(act[1])) throw new Error("驻守指令参数错误");
        const rx = Number(act[2]);
        const ry = Number(act[3]);
        if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx < 0 || rx > 900 || ry < 0 || ry > 540) {
          throw new Error("驻守坐标越界");
        }
        if (!engine.setBarracksRally(act[1], rx, ry, true)) {
          throw new Error(`第 ${wIdx + 1} 波高台 #${act[1]} 非兵营不可调驻守`);
        }
      } else if (op === "p") {
        const cost = 120 + patchCount * 40;
        if (gold < cost) throw new Error(`第 ${wIdx + 1} 波军费不足买补丁 (${gold} < ${cost})`);
        gold -= cost;
        patchCount++;
        engine.rogueBuffs.allDmgMul = +((engine.rogueBuffs.allDmgMul || 1) + PATCH_DMG_INC).toFixed(3);
      } else if (op === "h") {
        if (gold < 180 || engine.coreHp >= MAX_CORE_HP_CAP) {
          throw new Error(`第 ${wIdx + 1} 波不可修复核心 (gold=${gold}, hp=${engine.coreHp})`);
        }
        gold -= 180;
        engine.coreHp = Math.min(MAX_CORE_HP_CAP, engine.coreHp + 1);
      } else {
        throw new Error(`未知备战指令: ${op}`);
      }
    }

    // 2. Apply & validate committed class config
    if (rec.c) {
      classes = cloneCleanClasses(rec.c, BASE_CLASSES, CLASS_SCHEMAS, CHIPS, TARGET_MODES, stage.id, unlockedSet);
    }
    engine.syncConfig(classes, "ALL");

    // 3. Authoritative deterministic simulation of ONLY Wave wIdx
    engine.startWave(wIdx);
    let steps = 0;
    while (engine.waveActive && !engine.ended && steps < 9000) {
      engine.update(FIXED_DT, FIXED_DT);
      steps++;
    }
    if (steps >= 9000) throw new Error(`第 ${wIdx + 1} 波模拟超时`);
    const waveSimSec = +(steps * FIXED_DT).toFixed(2);
    const cleared = !engine.ended && engine.coreHp > 0;
    if (!cleared) {
      return { cleared: false, waveNum: wIdx + 1, waveSimSec, hpAfter: engine.coreHp };
    }

    // 4. Grant stipend & replay deterministic draft choices
    gold += 125 + wIdx * 18;
    const dr = Array.isArray(rec.dr) ? rec.dr : [];
    if (dr.length > 20) throw new Error("单波抽卡操作数超限");

    let rerolls = 0;
    const picked = new Set();
    let choices = rollDraftChoices(ROGUELIKE_AUGMENTS, cp.s, wIdx + 1, rerolls);
    const picksAdded = [];

    for (const dAct of dr) {
      if (!Array.isArray(dAct) || dAct.length === 0 || typeof dAct[0] !== "string") {
        throw new Error("非法抽卡操作格式");
      }
      if (dAct[0] === "rr") {
        if (picked.size > 0) throw new Error("选卡后禁止刷新");
        const rrCost = 60 + rerolls * 30;
        if (gold < rrCost) throw new Error(`军费不足刷新 (${gold} < ${rrCost})`);
        gold -= rrCost;
        rerolls++;
        choices = rollDraftChoices(ROGUELIKE_AUGMENTS, cp.s, wIdx + 1, rerolls);
      } else if (dAct[0] === "pk") {
        const idx = dAct[1];
        if (!Number.isInteger(idx) || idx < 0 || idx >= choices.length || picked.has(idx)) {
          throw new Error(`非法选卡索引: ${String(idx)}`);
        }
        if (picked.size > 0) {
          const extraCost = picked.size === 1 ? 160 : 240;
          if (gold < extraCost) throw new Error(`军费不足加购协议 (${gold} < ${extraCost})`);
          gold -= extraCost;
        }
        picked.add(idx);
        const aug = choices[idx];
        aug.apply(engine.rogueBuffs, {
          grantSupply: (goldAmt, hpAmt) => {
            gold += goldAmt;
            engine.coreHp = Math.min(MAX_CORE_HP_CAP, engine.coreHp + hpAmt);
          },
        });
        picksAdded.push(aug.code);
      } else {
        throw new Error(`未知抽卡指令: ${dAct[0]}`);
      }
    }

    if (picked.size === 0) {
      throw new Error(`第 ${wIdx + 1} 波通关后必须完成至少 1 次三选一协议`);
    }

    const nextPads = engine.pads.map((p) => ({
      id: p.id,
      c: p.tower ? p.tower.classId : null,
      r: p.tower && p.tower.rally ? [Math.round(p.tower.rally.x), Math.round(p.tower.rally.y)] : null,
    }));

    const nextCp = {
      v: 2,
      sid: cp.sid,
      s: cp.s,
      iat: cp.iat,
      la: cp.la, // caller updates la = Date.now()
      w: wIdx + 1,
      hp: engine.coreHp,
      g: gold,
      pc: patchCount,
      pk: (cp.pk || 0) + picksAdded.length,
      ts: +((cp.ts || 0) + waveSimSec).toFixed(2),
      rb: { ...engine.rogueBuffs },
      pads: nextPads,
      cls: exportCompactClasses(classes),
      wt: Array.isArray(cp.wt) ? cp.wt.slice(-24) : [],
    };

    return { cleared: true, waveNum: wIdx + 1, waveSimSec, nextCp, picksAdded };
  }

  /* ===== Full-Run Offline Replay Verifier (Local verify_replay.js & Local Mode) ===== */
  function verifyEndlessReplay(tokenOrObj, env) {
    let payload;
    try {
      payload = decodeReplay(tokenOrObj);
    } catch (err) {
      return { ok: false, error: err.message, verifiedWaves: 0, tampered: true };
    }
    if (payload.w.length === 0 || payload.w.length > 200) {
      return { ok: false, error: "波次记录数量超出合法范围 (1~200)", verifiedWaves: 0, tampered: true };
    }

    let cp = makeInitialCheckpoint(env, payload.s, "local", 0);
    let verifiedWaves = 0;
    const picks = [];
    const waveLog = [];

    try {
      for (let wIdx = 0; wIdx < payload.w.length; wIdx++) {
        const rec = payload.w[wIdx] || {};
        // Last recorded wave may be the wave the player died on (no draft pick)
        const isLast = wIdx === payload.w.length - 1;
        const hasDraft = Array.isArray(rec.dr) && rec.dr.length > 0;

        if (!hasDraft && isLast) {
          // Run combat only to check whether player died or stopped here
          const testRec = { pr: rec.pr, c: rec.c, dr: [["pk", 0]] };
          const r = verifySingleWaveCheckpoint(cp, testRec, env);
          if (!r.cleared) {
            waveLog.push({ wave: wIdx + 1, cleared: false, hpAfter: r.hpAfter, simSec: r.waveSimSec });
            break;
          }
          // Cleared last wave without draft
          verifiedWaves = wIdx + 1;
          cp = r.nextCp;
          waveLog.push({ wave: wIdx + 1, cleared: true, hpAfter: cp.hp, simSec: r.waveSimSec });
          break;
        }

        const r = verifySingleWaveCheckpoint(cp, rec, env);
        if (!r.cleared) {
          waveLog.push({ wave: wIdx + 1, cleared: false, hpAfter: r.hpAfter, simSec: r.waveSimSec });
          break;
        }
        verifiedWaves = wIdx + 1;
        cp = r.nextCp;
        picks.push(...r.picksAdded);
        waveLog.push({ wave: wIdx + 1, cleared: true, hpAfter: cp.hp, simSec: r.waveSimSec });
      }
    } catch (err) {
      return {
        ok: false,
        error: err.message,
        verifiedWaves,
        claimedWaves: typeof payload.cw === "number" ? payload.cw : null,
        tampered: true,
        waveLog,
      };
    }

    const claimedWaves = typeof payload.cw === "number" ? payload.cw : null;
    const tampered = claimedWaves !== null && claimedWaves !== verifiedWaves;
    const towers = (cp.pads || []).filter((p) => p.c).map((p) => p.c);

    return {
      ok: !tampered,
      error: tampered ? `声称通关 ${claimedWaves} 波，但官方引擎实测仅守住 ${verifiedWaves} 波（疑似改参数）` : null,
      verifiedWaves,
      claimedWaves,
      tampered,
      finalCoreHp: cp.hp,
      finalGold: cp.g,
      patchCount: cp.pc,
      picks,
      towers,
      seed: payload.s,
      waveLog,
    };
  }

  return {
    FIXED_DT,
    MAX_CORE_HP_CAP,
    PATCH_DMG_INC,
    TOKEN_PREFIX,
    mixSeed,
    mulberry32,
    rollDraftChoices,
    encodeReplay,
    decodeReplay,
    makeInitialCheckpoint,
    verifySingleWaveCheckpoint,
    verifyEndlessReplay,
  };
});
