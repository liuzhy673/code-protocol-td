/* ============================================================================
 * CODE: PROTOCOL — 确定性伪随机、操作回放编码 & 防作弊重演核验核心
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
  const FIXED_DT = 0.02; // 50Hz fixed physics tick (matches TDEngine.startLoop)
  const MAX_CORE_HP_CAP = 25;
  const TOKEN_PREFIX = "CP1.";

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
    const json = JSON.stringify(payload);
    return TOKEN_PREFIX + toBase64Url(json);
  }

  function decodeReplay(token) {
    if (typeof token === "object" && token !== null) return token;
    const raw = String(token || "").trim();
    if (!raw.startsWith(TOKEN_PREFIX)) {
      throw new Error("回放码格式错误（必须以 CP1. 开头）");
    }
    const json = fromBase64Url(raw.slice(TOKEN_PREFIX.length));
    const obj = JSON.parse(json);
    if (!obj || obj.v !== 1 || !Number.isInteger(obj.s) || !Array.isArray(obj.w)) {
      throw new Error("回放码数据结构不合法");
    }
    return obj;
  }

  function getBaseFamily(classId, CLASS_SCHEMAS) {
    const sch = CLASS_SCHEMAS[classId];
    return sch && sch.parent ? sch.parent : classId;
  }

  /* ===== Deterministic Full-Run Endless Verifier ===== */
  function verifyEndlessReplay(tokenOrObj, env) {
    let payload;
    try {
      payload = decodeReplay(tokenOrObj);
    } catch (err) {
      return { ok: false, error: err.message, verifiedWaves: 0, tampered: true };
    }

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

    const baseStage = STAGES.find((s) => s.id === 8);
    if (!baseStage) {
      return { ok: false, error: "找不到 Stage 8 无尽模式定义", verifiedWaves: 0, tampered: false };
    }
    if (payload.w.length === 0 || payload.w.length > 200) {
      return { ok: false, error: "波次记录数量超出合法范围 (1~200)", verifiedWaves: 0, tampered: true };
    }

    // Clone stage safely so repeated verifications never pollute shared stage waves
    const stage = {
      ...baseStage,
      pads: baseStage.pads.map((p) => ({ ...p })),
      waves: [generateEndlessWave(0), generateEndlessWave(1)],
    };

    const validTargets = new Set((TARGET_MODES || []).map((m) => m.id));
    const unlockedSet = new Set(stage.unlockedClasses || []);
    const classes = {};
    BASE_CLASSES.forEach((cid) => {
      const sch = CLASS_SCHEMAS[cid];
      const src = stage.defaultClasses[cid] || { primary: [] };
      classes[cid] = {
        primary: Array.from({ length: sch.primaryMethod.slots }, (_, i) => src.primary[i] || null),
      };
    });

    const engine = new TDEngine(fakeCanvas, {});
    engine.loadStage(stage, classes, null);

    let gold = stage.startGold || 240;
    let patchCount = 0;
    let verifiedWaves = 0;
    const picks = [];
    const waveLog = [];

    const applyClassesCfg = (cfg) => {
      if (!cfg || typeof cfg !== "object") return;
      // Reset any subclass overrides not present in cfg
      for (const k of Object.keys(classes)) {
        if (!BASE_CLASSES.includes(k) && !cfg[k]) {
          delete classes[k];
        }
      }
      for (const [cid, val] of Object.entries(cfg)) {
        const sch = CLASS_SCHEMAS[cid];
        if (!sch || !unlockedSet.has(cid)) {
          throw new Error(`非法兵种类配置: ${cid}`);
        }
        const isBase = !sch.parent;
        const pSch = isBase ? sch : CLASS_SCHEMAS[sch.parent];
        const slotsCount = pSch.primaryMethod.slots;
        const palette = pSch.primaryMethod.chipPalette || [];
        if (!val || !Array.isArray(val.p) || val.p.length !== slotsCount) {
          throw new Error(`非法槽位数组: ${cid}`);
        }
        const cleaned = val.p.map((chipId) => {
          if (chipId === null || chipId === undefined) return null;
          if (!palette.includes(chipId)) throw new Error(`非法芯片 ${chipId} 装入 ${cid}`);
          const cObj = CHIPS[chipId];
          if (!cObj || (cObj.minStage && cObj.minStage > stage.id)) {
            throw new Error(`未解锁芯片 ${chipId}`);
          }
          return chipId;
        });
        const entry = { primary: cleaned };
        if (val.t) {
          if (!validTargets.has(val.t)) throw new Error(`非法寻敌策略: ${val.t}`);
          entry.targetMode = val.t;
        }
        classes[cid] = entry;
      }
      engine.syncConfig(classes, "ALL");
    };

    try {
      for (let wIdx = 0; wIdx < payload.w.length; wIdx++) {
        if (engine.ended || engine.coreHp <= 0) break;
        while (stage.waves.length <= wIdx + 1) {
          stage.waves.push(generateEndlessWave(stage.waves.length));
        }
        const rec = payload.w[wIdx] || {};
        const prep = Array.isArray(rec.pr) ? rec.pr : [];
        if (prep.length > 80) throw new Error(`第 ${wIdx + 1} 波备战操作数异常`);

        // 1. Replay prep actions strictly checking gold & rules
        for (const act of prep) {
          if (!Array.isArray(act) || act.length === 0) throw new Error("非法备战操作格式");
          const op = act[0];
          if (op === "d") {
            const padId = Number(act[1]);
            const cid = String(act[2] || "");
            const pad = engine.pads.find((p) => p.id === padId);
            const sch = CLASS_SCHEMAS[cid];
            if (!pad || pad.tower || !sch || !unlockedSet.has(cid)) {
              throw new Error(`第 ${wIdx + 1} 波非法部署: pad=${padId}, cls=${cid}`);
            }
            if (gold < sch.cost) {
              throw new Error(`第 ${wIdx + 1} 波军费不足部署 ${cid} (拥有 ${gold} < 需要 ${sch.cost})`);
            }
            gold -= sch.cost;
            engine.deployOnPad(padId, cid, true);
          } else if (op === "s") {
            const padId = Number(act[1]);
            const pad = engine.pads.find((p) => p.id === padId);
            if (!pad || !pad.tower) throw new Error(`第 ${wIdx + 1} 波非法卖出空高台 #${padId}`);
            const val = Math.round(CLASS_SCHEMAS[pad.tower.classId].cost * 0.5);
            engine.sellOnPad(padId);
            gold += val;
          } else if (op === "r") {
            const padId = Number(act[1]);
            const rx = Number(act[2]);
            const ry = Number(act[3]);
            if (!Number.isFinite(rx) || !Number.isFinite(ry)) throw new Error("非法驻守坐标");
            if (!engine.setBarracksRally(padId, rx, ry, true)) {
              throw new Error(`第 ${wIdx + 1} 波非法调整非兵营驻守点 #${padId}`);
            }
          } else if (op === "p") {
            const cost = 120 + patchCount * 40;
            if (gold < cost) throw new Error(`第 ${wIdx + 1} 波军费不足购买伤害补丁 (${gold} < ${cost})`);
            gold -= cost;
            patchCount++;
            engine.rogueBuffs.allDmgMul = +((engine.rogueBuffs.allDmgMul || 1) + 0.08).toFixed(3);
          } else if (op === "h") {
            if (gold < 180 || engine.coreHp >= MAX_CORE_HP_CAP) {
              throw new Error(`第 ${wIdx + 1} 波非法修复核心 (gold=${gold}, hp=${engine.coreHp})`);
            }
            gold -= 180;
            engine.coreHp = Math.min(MAX_CORE_HP_CAP, engine.coreHp + 1);
          } else {
            throw new Error(`未知备战指令: ${op}`);
          }
        }

        // 2. Apply committed class & chip configuration for this wave
        if (rec.c) applyClassesCfg(rec.c);

        // 3. Run deterministic combat simulation at FIXED_DT = 0.02
        engine.startWave(wIdx);
        let steps = 0;
        while (engine.waveActive && !engine.ended && steps < 18000) {
          engine.update(FIXED_DT, FIXED_DT);
          steps++;
        }
        if (steps >= 18000) {
          throw new Error(`第 ${wIdx + 1} 波战斗模拟超时`);
        }

        const cleared = !engine.ended && engine.coreHp > 0;
        waveLog.push({ wave: wIdx + 1, cleared, hpAfter: engine.coreHp, goldAfter: gold, steps });
        if (!cleared) break;

        verifiedWaves = wIdx + 1;
        // Stipend after clearing wave wIdx (matches ProtocolApp.getWaveStipend)
        gold += 125 + wIdx * 18;

        // 4. Replay Roguelike Draft choices for this cleared wave (if any / if continuing)
        const dr = Array.isArray(rec.dr) ? rec.dr : [];
        if (dr.length > 30) throw new Error(`第 ${wIdx + 1} 波抽卡操作数异常`);
        let rerolls = 0;
        const picked = new Set();
        let choices = rollDraftChoices(ROGUELIKE_AUGMENTS, payload.s, wIdx + 1, rerolls);

        for (const dAct of dr) {
          if (!Array.isArray(dAct) || dAct.length === 0) throw new Error("非法抽卡操作格式");
          if (dAct[0] === "rr") {
            if (picked.size > 0) throw new Error(`第 ${wIdx + 1} 波选卡后禁止刷新`);
            const rrCost = 60 + rerolls * 30;
            if (gold < rrCost) throw new Error(`第 ${wIdx + 1} 波军费不足刷新 (${gold} < ${rrCost})`);
            gold -= rrCost;
            rerolls++;
            choices = rollDraftChoices(ROGUELIKE_AUGMENTS, payload.s, wIdx + 1, rerolls);
          } else if (dAct[0] === "pk") {
            const idx = Number(dAct[1]);
            if (!Number.isInteger(idx) || idx < 0 || idx >= choices.length || picked.has(idx)) {
              throw new Error(`第 ${wIdx + 1} 波非法选卡索引: ${idx}`);
            }
            if (picked.size > 0) {
              const extraCost = picked.size === 1 ? 160 : 240;
              if (gold < extraCost) throw new Error(`第 ${wIdx + 1} 波军费不足加购协议 (${gold} < ${extraCost})`);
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
            picks.push(aug.code);
            if (aug.id === "buff_barracks") {
              engine.pads.forEach((p) => {
                if (p.tower && getBaseFamily(p.tower.classId, CLASS_SCHEMAS) === "barracks") {
                  engine.respawnAllSoldiersForPad(p);
                }
              });
            }
          } else {
            throw new Error(`未知抽卡指令: ${dAct[0]}`);
          }
        }

        // If continuing to next wave, player must have made at least 1 draft pick
        if (wIdx + 1 < payload.w.length && picked.size === 0) {
          throw new Error(`第 ${wIdx + 1} 波结算后缺少三选一协议记录`);
        }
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
    const towers = engine.pads.filter((p) => p.tower).map((p) => p.tower.classId);

    return {
      ok: !tampered,
      error: tampered ? `声称通关 ${claimedWaves} 波，但官方引擎实测仅守住 ${verifiedWaves} 波（疑似改参数）` : null,
      verifiedWaves,
      claimedWaves,
      tampered,
      finalCoreHp: engine.coreHp,
      finalGold: gold,
      patchCount,
      picks,
      towers,
      seed: payload.s,
      waveLog,
    };
  }

  return {
    FIXED_DT,
    MAX_CORE_HP_CAP,
    TOKEN_PREFIX,
    mixSeed,
    mulberry32,
    rollDraftChoices,
    encodeReplay,
    decodeReplay,
    verifyEndlessReplay,
  };
});
