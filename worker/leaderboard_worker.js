/* ============================================================================
 * CODE: PROTOCOL — Cloudflare Worker 防作弊排行榜裁判后端（零 eval 原生打包）
 *
 * 原理：浏览器绝不提交“分数”，只提交 { name, token }（确定性操作回放码 CP1.xxx）。
 * Worker 使用随包编译的官方 stages.js + td_engine.js + replay.js 在云端重演整局战斗，
 * 仅以云端实测的 verifiedWaves 写入 KV 排行榜与首杀悬赏榜 —— 彻底堵死 F12 改参数！
 * ============================================================================ */
import "./shim.js";
import "../js/stages.js";
import "../js/td_engine.js";
import ReplayKit from "../js/replay.js";

const BOUNTY_WAVES = [
  { id: "bounty_w10", wave: 10, prize: "🧋 蜜桃四季春 × 1 杯" },
];

function makeClaimCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "CLAIM-";
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  for (let i = 0; i < 6; i++) out += chars[buf[i] % chars.length];
  return out;
}

async function sha256Hex(str) {
  const data = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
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
    pubFirst[id] = { name: info.name, waves: info.waves, at: info.at };
  }
  const pubEntries = (board.entries || []).map((e) => ({
    name: e.name,
    waves: e.waves,
    hp: e.hp,
    picksCount: e.picksCount,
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
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = corsHeaders(request.headers.get("Origin"));

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return new Response(JSON.stringify({ ok: true, engine: "CODE:PROTOCOL", mode: "deterministic-replay" }), { status: 200, headers });
    }

    if (url.pathname === "/api/leaderboard" && request.method === "GET") {
      const raw = (await env.LB_KV.get("board_v1", "json")) || { entries: [], firstClears: {} };
      return new Response(JSON.stringify(sanitizeBoardForPublic(raw)), { status: 200, headers });
    }

    if (url.pathname === "/api/submit" && request.method === "POST") {
      try {
        const body = await request.json();
        const name = String(body.name || "匿名架构师").trim().slice(0, 16) || "匿名架构师";
        const token = String(body.token || "").trim();
        if (!token || token.length > 65536) {
          return new Response(JSON.stringify({ ok: false, error: "回放码无效或过长" }), { status: 400, headers });
        }

        const simEnv = getOfficialEnv();
        const verdict = ReplayKit.verifyEndlessReplay(token, simEnv);
        if (!verdict.ok || verdict.verifiedWaves < 1) {
          return new Response(
            JSON.stringify({ ok: false, error: verdict.error || "回放校验未通过或不足 1 波" }),
            { status: 422, headers }
          );
        }

        const tokenHash = await sha256Hex(token);
        const board = (await env.LB_KV.get("board_v1", "json")) || { entries: [], firstClears: {} };
        if (!Array.isArray(board.entries)) board.entries = [];
        if (!board.firstClears || typeof board.firstClears !== "object") board.firstClears = {};

        // Prevent duplicate replay flooding
        const dupIdx = board.entries.findIndex((e) => e.tokenHash === tokenHash);
        if (dupIdx !== -1) {
          const pub = sanitizeBoardForPublic(board);
          return new Response(
            JSON.stringify({
              ok: true,
              duplicate: true,
              verifiedWaves: verdict.verifiedWaves,
              rank: dupIdx + 1,
              wonBounty: null,
              entries: pub.entries,
              firstClears: pub.firstClears,
            }),
            { status: 200, headers }
          );
        }

        const now = new Date().toISOString();
        const record = {
          name,
          waves: verdict.verifiedWaves,
          hp: verdict.finalCoreHp,
          picksCount: verdict.picks.length,
          verified: true,
          tokenHash,
          at: now,
        };

        board.entries.push(record);
        board.entries.sort((a, b) => (b.waves - a.waves) || (b.hp - a.hp));
        board.entries = board.entries.slice(0, 50);

        let wonBounty = null;
        for (const b of BOUNTY_WAVES) {
          if (verdict.verifiedWaves >= b.wave && !board.firstClears[b.id]) {
            const claimCode = makeClaimCode();
            board.firstClears[b.id] = { name, waves: verdict.verifiedWaves, at: now, claimCode, token };
            wonBounty = { id: b.id, wave: b.wave, prize: b.prize, claimCode };
          }
        }

        await env.LB_KV.put("board_v1", JSON.stringify(board));
        const rank = board.entries.findIndex((e) => e.tokenHash === tokenHash) + 1;
        const pub = sanitizeBoardForPublic(board);

        return new Response(
          JSON.stringify({
            ok: true,
            verifiedWaves: verdict.verifiedWaves,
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
