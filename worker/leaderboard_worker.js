/* ============================================================================
 * CODE: PROTOCOL — 零信任防作弊 Cloudflare Worker 裁判（V2 逐波 HMAC 签名检查点）
 *
 * 五层防线（即使攻击者看完整个开源仓库也无法伪造）：
 *   1. 256-bit HMAC 密钥自动生成并仅存于私有 LB_KV (_hmac_secret_v1)，仓库零密钥
 *   2. 服务端签发真随机 seed 与单次会话 sid (/api/session/start)，堵死离线刷神图种子
 *   3. 逐波服务端权威重演 (/api/wave)：绝不信浏览器传来的血量/军费/伤害/波次，
 *      每波仅在云端跑 1 波物理 (~2-8ms CPU，完全贴合免费版 CPU 限制) 并签发新检查点
 *   4. 最小真实耗时反外挂校验：每波实耗时间 >= waveSimSec / 2.25（游戏最高 2× 速），
 *      堵死离线脚本 1 秒刷穿 10 波
 *   5. 仅单次使用 sid 提交 (/api/submit) + 严苛防 XSS/原型污染 + 联系方式仅存私有 KV
 * ============================================================================ */
import "./shim.js";
import "../js/stages.js";
import "../js/td_engine.js";
import ReplayKit from "../js/replay.js";

const BOUNTY_WAVES = [
  { id: "bounty_w10", wave: 10, prize: "🧋 蜜桃四季春 × 1 杯" },
];

const MAX_BODY_BYTES = 24576; // 24 KB hard limit per request
const MAX_SESSION_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_SPEED_FACTOR = 2.25; // Max game speed is 2.0x; allow 12.5% timer jitter margin

let cachedHmacKey = null;

function toHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function getOrCreateHmacKey(env) {
  if (cachedHmacKey) return cachedHmacKey;
  let secretHex = await env.LB_KV.get("_hmac_secret_v1");
  if (!secretHex || secretHex.length < 64) {
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    secretHex = toHex(raw);
    await env.LB_KV.put("_hmac_secret_v1", secretHex);
  }
  const keyBytes = fromHex(secretHex);
  cachedHmacKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  return cachedHmacKey;
}

async function signCheckpoint(key, cp) {
  const msg = new TextEncoder().encode(JSON.stringify(cp));
  const sigBuf = await crypto.subtle.sign("HMAC", key, msg);
  return toHex(new Uint8Array(sigBuf));
}

async function verifyCheckpointSig(key, cp, sigHex) {
  if (!cp || typeof cp !== "object" || typeof sigHex !== "string" || !/^[0-9a-f]{64}$/.test(sigHex)) {
    return false;
  }
  const msg = new TextEncoder().encode(JSON.stringify(cp));
  return crypto.subtle.verify("HMAC", key, fromHex(sigHex), msg);
}

function makeClaimCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "CLAIM-";
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  for (let i = 0; i < 6; i++) out += chars[buf[i] % chars.length];
  return out;
}

function randomSeed32() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] % 0x7ffffffd) + 1;
}

function cleanText(raw, maxLen) {
  return String(raw || "")
    .replace(/[<>"'`&\x00-\x1f\x7f]/g, "")
    .trim()
    .slice(0, maxLen);
}

function createHeadlessCanvas() {
  const noop = () => {};
  const fakeCtx = new Proxy({}, {
    get: (_t, prop) => (prop === "canvas" ? { width: 900, height: 540 } : noop),
    set: () => true,
  });
  return {
    width: 900,
    height: 540,
    style: {},
    getContext: () => fakeCtx,
    addEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 540 }),
  };
}

function getOfficialEnv() {
  const win = globalThis.window;
  return {
    STAGES: win.STAGES,
    BASE_CLASSES: win.BASE_CLASSES,
    CLASS_SCHEMAS: win.CLASS_SCHEMAS,
    CHIPS: win.CHIPS,
    TARGET_MODES: win.TARGET_MODES,
    ROGUELIKE_AUGMENTS: win.ROGUELIKE_AUGMENTS,
    generateEndlessWave: win.generateEndlessWave,
    TDEngine: win.TDEngine,
    fakeCanvas: createHeadlessCanvas(),
  };
}

function sanitizeBoardForPublic(board) {
  const pubFirst = {};
  for (const [id, info] of Object.entries(board.firstClears || {})) {
    if (!info) continue;
    // STRICT: never expose private contact, claimCode, sid, or waveTimings to public!
    pubFirst[id] = {
      name: cleanText(info.name, 16) || "匿名架构师",
      waves: Number(info.waves) || 0,
      at: info.at,
    };
  }
  const pubEntries = (board.entries || []).map((e) => ({
    name: cleanText(e.name, 16) || "匿名架构师",
    waves: Number(e.waves) || 0,
    hp: Number(e.hp) || 0,
    picksCount: Number(e.picksCount) || 0,
    verified: true,
    at: e.at,
  }));
  return { entries: pubEntries, firstClears: pubFirst };
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  };
}

async function readJsonSafe(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new Error("请求体过大");
  if (!text) return {};
  return JSON.parse(text);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = corsHeaders(request.headers.get("Origin"));

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return new Response(
        JSON.stringify({ ok: true, engine: "CODE:PROTOCOL", mode: "signed-wave-checkpoint-v2", bountyWave: 10 }),
        { status: 200, headers }
      );
    }

    if (url.pathname === "/api/leaderboard" && request.method === "GET") {
      const raw = (await env.LB_KV.get("board_v1", "json")) || { entries: [], firstClears: {} };
      return new Response(JSON.stringify(sanitizeBoardForPublic(raw)), { status: 200, headers });
    }

    /* ===== 1. Start Verified Endless Session (Server-Issued Seed + Signed Checkpoint) ===== */
    if (url.pathname === "/api/session/start" && request.method === "POST") {
      try {
        const key = await getOrCreateHmacKey(env);
        const simEnv = getOfficialEnv();
        const seed = randomSeed32();
        const sid = crypto.randomUUID();
        const now = Date.now();
        const cp = ReplayKit.makeInitialCheckpoint(simEnv, seed, sid, now);
        const sig = await signCheckpoint(key, cp);
        return new Response(JSON.stringify({ ok: true, cp, sig }), { status: 200, headers });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers });
      }
    }

    /* ===== 2. Verify Single Cleared Wave & Issue Next Signed Checkpoint ===== */
    if (url.pathname === "/api/wave" && request.method === "POST") {
      try {
        const body = await readJsonSafe(request);
        const { cp, sig, pr, c, dr } = body;
        const key = await getOrCreateHmacKey(env);

        const validSig = await verifyCheckpointSig(key, cp, sig);
        if (!validSig) {
          return new Response(JSON.stringify({ ok: false, error: "检查点签名非法或已被篡改" }), { status: 403, headers });
        }

        const now = Date.now();
        if (typeof cp.iat !== "number" || now - cp.iat > MAX_SESSION_AGE_MS || now < cp.la - 5000) {
          return new Response(JSON.stringify({ ok: false, error: "会话已过期或时间戳异常" }), { status: 403, headers });
        }

        const simEnv = getOfficialEnv();
        const res = ReplayKit.verifySingleWaveCheckpoint(cp, { pr, c, dr }, simEnv);
        if (!res.cleared) {
          return new Response(
            JSON.stringify({ ok: false, error: `官方引擎重演未通过第 ${res.waveNum} 波（剩余核心生命 ${res.hpAfter}）` }),
            { status: 422, headers }
          );
        }

        // Anti-speedhack / Anti-bot wall-clock check: cannot beat a wave faster than 2.25x real speed!
        const elapsedMs = now - cp.la;
        const minExpectedMs = Math.floor((res.waveSimSec / MAX_SPEED_FACTOR) * 1000);
        if (elapsedMs < minExpectedMs) {
          return new Response(
            JSON.stringify({
              ok: false,
              error: `检测到异常加速/脚本提交（第 ${res.waveNum} 波耗时 ${(elapsedMs / 1000).toFixed(1)}s < 合法最短 ${(minExpectedMs / 1000).toFixed(1)}s）`,
            }),
            { status: 422, headers }
          );
        }

        const nextCp = res.nextCp;
        nextCp.la = now;
        nextCp.wt = [...(nextCp.wt || []), { w: res.waveNum, sim: res.waveSimSec, real: +(elapsedMs / 1000).toFixed(1) }].slice(-24);
        const nextSig = await signCheckpoint(key, nextCp);

        return new Response(
          JSON.stringify({ ok: true, verifiedWave: nextCp.w, cp: nextCp, sig: nextSig }),
          { status: 200, headers }
        );
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 422, headers });
      }
    }

    /* ===== 3. Final Leaderboard & First-Clear Bounty Submission (Signed Checkpoint ONLY!) ===== */
    if (url.pathname === "/api/submit" && request.method === "POST") {
      try {
        const body = await readJsonSafe(request);
        const { cp, sig } = body;
        const name = cleanText(body.name, 16) || "匿名架构师";
        const contact = cleanText(body.contact, 64);

        const key = await getOrCreateHmacKey(env);
        const validSig = await verifyCheckpointSig(key, cp, sig);
        if (!validSig) {
          return new Response(JSON.stringify({ ok: false, error: "提交拒绝：缺少合法的服务端逐波签名检查点" }), { status: 403, headers });
        }

        if (!Number.isInteger(cp.w) || cp.w < 1) {
          return new Response(JSON.stringify({ ok: false, error: "至少需要通过云端引擎验真守住第 1 波才能上榜" }), { status: 422, headers });
        }

        const now = Date.now();
        if (now - cp.iat > MAX_SESSION_AGE_MS) {
          return new Response(JSON.stringify({ ok: false, error: "会话已超过 2 小时有效期，无法提交" }), { status: 403, headers });
        }

        const totalMinMs = Math.floor(((cp.ts || 0) / MAX_SPEED_FACTOR) * 1000);
        if (now - cp.iat < totalMinMs) {
          return new Response(JSON.stringify({ ok: false, error: "总对局耗时异常（疑似加速脚本）" }), { status: 422, headers });
        }

        const board = (await env.LB_KV.get("board_v1", "json")) || { entries: [], firstClears: {}, usedSids: [] };
        if (!Array.isArray(board.entries)) board.entries = [];
        if (!board.firstClears || typeof board.firstClears !== "object") board.firstClears = {};
        if (!Array.isArray(board.usedSids)) board.usedSids = [];

        if (board.usedSids.includes(cp.sid)) {
          return new Response(JSON.stringify({ ok: false, error: "该局成绩已提交过，禁止重复刷榜" }), { status: 409, headers });
        }

        const nowIso = new Date(now).toISOString();
        const record = {
          name,
          waves: cp.w,
          hp: cp.hp,
          picksCount: cp.pk || 0,
          verified: true,
          sid: cp.sid,
          at: nowIso,
        };

        board.usedSids.push(cp.sid);
        if (board.usedSids.length > 500) board.usedSids = board.usedSids.slice(-500);

        board.entries.push(record);
        board.entries.sort((a, b) => (b.waves - a.waves) || (b.hp - a.hp));
        board.entries = board.entries.slice(0, 50);

        let wonBounty = null;
        for (const b of BOUNTY_WAVES) {
          if (cp.w >= b.wave && !board.firstClears[b.id]) {
            const claimCode = makeClaimCode();
            // Private fields (contact, claimCode, waveTimings) stored ONLY in LB_KV!
            board.firstClears[b.id] = {
              name,
              contact: contact || "(未填写，等待凭兑奖码联系)",
              waves: cp.w,
              at: nowIso,
              claimCode,
              sid: cp.sid,
              waveTimings: cp.wt || [],
            };
            wonBounty = { id: b.id, wave: b.wave, prize: b.prize, claimCode, hasContact: !!contact };
          }
        }

        await env.LB_KV.put("board_v1", JSON.stringify(board));
        const rank = board.entries.findIndex((e) => e.sid === cp.sid) + 1;
        const pub = sanitizeBoardForPublic(board);

        return new Response(
          JSON.stringify({
            ok: true,
            verifiedWaves: cp.w,
            rank: rank || null,
            wonBounty,
            entries: pub.entries,
            firstClears: pub.firstClears,
          }),
          { status: 200, headers }
        );
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 400, headers });
      }
    }

    return new Response(JSON.stringify({ ok: false, error: "Not Found" }), { status: 404, headers });
  },
};
