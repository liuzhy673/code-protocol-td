/* ============================================================================
 * CODE: PROTOCOL — 排行榜 & 首杀悬赏客户端模块（V2 逐波签名检查点防作弊）
 * ============================================================================ */
(function () {
  const LEADERBOARD_CONFIG = {
    // 已接通 Cloudflare Workers V2 零信任防作弊裁判
    API_URL: "https://code-protocol-leaderboard.emilialiu778.workers.dev",
    // 首杀悬赏目标（仅设 1 项，全网首位达标者独享，领完即止）
    BOUNTIES: [
      { id: "bounty_w10", wave: 10, title: "全网首杀 · 破境架构师", prize: "🧋 蜜桃四季春 × 1 杯（仅限第 1 人 · 领完即止）", badge: "WAVE 10+ 首杀" },
    ],
  };

  const LOCAL_KEY = "code_protocol_local_lb_v1";
  const NICK_KEY = "code_protocol_nick_v1";

  class LeaderboardClient {
    constructor() {
      this.apiUrl = (LEADERBOARD_CONFIG.API_URL || "").replace(/\/+$/, "");
      this.bounties = LEADERBOARD_CONFIG.BOUNTIES;
    }

    isCloudEnabled() {
      return this.apiUrl.length > 0;
    }

    getSavedNick() {
      try { return localStorage.getItem(NICK_KEY) || ""; } catch (_) { return ""; }
    }

    saveNick(nick) {
      try { localStorage.setItem(NICK_KEY, String(nick || "").trim().slice(0, 16)); } catch (_) {}
    }

    getLocalEntries() {
      try {
        const raw = localStorage.getItem(LOCAL_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (_) {
        return [];
      }
    }

    saveLocalEntry(entry) {
      const list = this.getLocalEntries();
      list.push({
        name: String(entry.name || "匿名架构师").trim().slice(0, 16) || "匿名架构师",
        waves: Number(entry.waves) || 0,
        hp: Number(entry.hp) || 0,
        picksCount: Number(entry.picksCount) || 0,
        token: String(entry.token || ""),
        verified: !!entry.verified,
        at: new Date().toISOString(),
      });
      list.sort((a, b) => (b.waves - a.waves) || (b.hp - a.hp));
      const trimmed = list.slice(0, 20);
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(trimmed)); } catch (_) {}
      return trimmed;
    }

    async fetchBoard() {
      if (!this.isCloudEnabled()) {
        return { mode: "local", entries: this.getLocalEntries(), firstClears: {} };
      }
      const res = await fetch(`${this.apiUrl}/api/leaderboard`, { method: "GET" });
      if (!res.ok) throw new Error(`排行榜服务响应异常 (${res.status})`);
      const data = await res.json();
      return {
        mode: "cloud",
        entries: Array.isArray(data.entries) ? data.entries : [],
        firstClears: data.firstClears || {},
      };
    }

    /* 1. Start Server-Signed Endless Session */
    async startSession() {
      if (!this.isCloudEnabled()) return null;
      const res = await fetch(`${this.apiUrl}/api/session/start`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.cp || !data.sig) {
        throw new Error(data.error || `云端会话创建失败 (${res.status})`);
      }
      return { cp: data.cp, sig: data.sig };
    }

    /* 2. Verify Single Cleared Wave & Advance Signed Checkpoint */
    async verifyWave(cp, sig, waveAction) {
      if (!this.isCloudEnabled()) return null;
      const res = await fetch(`${this.apiUrl}/api/wave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cp,
          sig,
          pr: waveAction.pr || [],
          c: waveAction.c || null,
          dr: waveAction.dr || [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.cp || !data.sig) {
        throw new Error(data.error || `第 ${(cp && cp.w || 0) + 1} 波云端验真失败 (${res.status})`);
      }
      return { verifiedWave: data.verifiedWave, cp: data.cp, sig: data.sig };
    }

    /* 3. Submit Final Signed Checkpoint + Optional Private Contact */
    async submitRun({ name, contact, checkpoint, sig, fallbackToken, meta = {} }) {
      const cleanName = String(name || "").trim().slice(0, 16) || "匿名架构师";
      const cleanContact = String(contact || "").trim().slice(0, 64);
      this.saveNick(cleanName);

      if (this.isCloudEnabled() && checkpoint && sig) {
        const res = await fetch(`${this.apiUrl}/api/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: cleanName, contact: cleanContact, cp: checkpoint, sig }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          return { ok: false, mode: "cloud", error: data.error || `提交被拒绝 (${res.status})` };
        }
        return {
          ok: true,
          mode: "cloud",
          verifiedWaves: data.verifiedWaves,
          rank: data.rank,
          wonBounty: data.wonBounty || null,
          entries: data.entries,
          firstClears: data.firstClears,
        };
      }

      if (this.isCloudEnabled()) {
        return {
          ok: false,
          mode: "cloud",
          error: "本局未连接到云端加密防作弊会话（可能开局时断网或跳过云端验真），请刷新联网重开无尽模式以参与全网榜单。",
        };
      }

      // Local-only fallback when API_URL is empty
      let verified = false;
      let waves = Number(meta.waves) || 0;
      if (window.ReplayKit && fallbackToken) {
        const v = window.ReplayKit.verifyEndlessReplay(fallbackToken, {
          STAGES: window.STAGES,
          BASE_CLASSES: window.BASE_CLASSES,
          CLASS_SCHEMAS: window.CLASS_SCHEMAS,
          CHIPS: window.CHIPS,
          TARGET_MODES: window.TARGET_MODES,
          ROGUELIKE_AUGMENTS: window.ROGUELIKE_AUGMENTS,
          generateEndlessWave: window.generateEndlessWave,
          TDEngine: window.TDEngine,
          fakeCanvas: createHeadlessCanvas(),
        });
        verified = v.ok;
        waves = v.verifiedWaves;
        if (!v.ok) {
          return { ok: false, mode: "local", error: v.error || "回放校验未通过", verifiedWaves: v.verifiedWaves };
        }
      }
      const entries = this.saveLocalEntry({
        name: cleanName,
        waves,
        hp: meta.hp || 0,
        picksCount: meta.picksCount || 0,
        token: fallbackToken || "",
        verified,
      });
      return { ok: true, mode: "local", verifiedWaves: waves, entries };
    }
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

  window.LEADERBOARD_CONFIG = LEADERBOARD_CONFIG;
  window.LeaderboardClient = LeaderboardClient;
})();
