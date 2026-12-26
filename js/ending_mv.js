/* 第 7 关通关彩蛋 MV 播放器：
 * 0 ~ 24.0s：真实逐帧换头实拍视频 (assets/ending_dance.mp4) + 真《忘川彼岸DJ》MP3 (assets/wangchuan.mp3) + 动态字幕弹幕
 * 24.0 ~ 25.8s：丝滑黑场转场「……咳咳，天台舞跳完了，下面说点正经的。」
 * 25.8 ~ 47.0s：BGM 柔和续播 + 科普核心回顾 (def/class/inheritance/main) + 为什么要设计这么难 + 全 13 子类巡礼谢幕 */
(function () {
  const VIDEO_END = 24.0;
  const BRAKE_END = 25.8;
  const DURATION = 47.0;

  const DANMAKU_POOL = [
    "恭喜架构师！！终极巨龙当场退役！！",
    "《忘川彼岸》一响，领航员天台起舞！！",
    "这换头毫无违和感哈哈哈哈哈哈",
    "AUTO-PILOT：这位领航员我真管不了了",
    "红色彼岸花，代码遍地撒 ♪",
    "卧槽真打过第七关了？！大佬牛逼！",
    "精神状态极其稳定 ✦",
    "def on_fire() 启动！！",
    "意大利面巨龙：你礼貌吗",
    "是谁忘记装 EMP 破盾我不说",
  ];

  const LYRICS = [
    { t0: 0.0, t1: 6.0, mode: "video", tag: "🎵 《忘川彼岸 DJ》 · 领航员实拍彩蛋", main: "恭喜架构师突破终极防线！领航员 ADA 已亲自登上天台为你献舞 ♪", sub: "（真·实拍视频逐帧换头 · 献给坚持到终章的你）" },
    { t0: 6.0, t1: 12.0, mode: "video", tag: "🎵 《忘川彼岸 DJ》 · 领航员实拍彩蛋", main: "一花一叶一代码，从 def 到继承树，终于拿下巨龙 Boss！", sub: "★ 物理方形 · 法术六边 · 父类一改全家族破盾 ★" },
    { t0: 12.0, t1: 18.0, mode: "video", tag: "🎵 《忘川彼岸 DJ》 · 领航员实拍彩蛋", main: "谁会在乎 Bug 在哭泣啊，今天通关必须狠狠庆祝 ♪", sub: "（可随时点右上角「⏩ 跳到科普尾声」查看设计者寄语）" },
    { t0: 18.0, t1: VIDEO_END, mode: "video", tag: "🎵 《忘川彼岸 DJ》 · 领航员实拍彩蛋", main: "再见啦意大利面巨龙，今晚加鸡腿 🍗🎉🔥", sub: "马上进入本作品 CS 科普尾声..." },

    { t0: VIDEO_END, t1: BRAKE_END, mode: "brake", tag: "⚡ 频道切换", main: "……咳咳，天台舞跳完了，下面说点正经的。", sub: "切换至 AUTO-PILOT 科普总结频道 ✦" },

    { t0: BRAKE_END, t1: 30.6, mode: "recap", tag: "CHAPTER 01 · 这篇科普到底讲了什么？", main: "def 把重复指令封装成函数，class 让物伤与法伤职责分明", sub: "不再把所有逻辑揉成一团「意大利面代码」" },
    { t0: 30.6, t1: 35.4, mode: "recap", tag: "CHAPTER 01 · 这篇科普到底讲了什么？", main: "class Sub(Parent) 继承复用父类，一处修改 ⚡EMP 全家族生效！", sub: "最后在 main() 中清晰实例化部署 —— 这就是面向对象代码思维" },

    { t0: 35.4, t1: 39.2, mode: "why", tag: "CHAPTER 02 · 为什么要设计得这么难？", main: "也许你会问：为什么后面几关，要设计得让人反复碰壁？", sub: "如果全造焦土炮、寒冰法或随便乱放就能赢，你就不会看底层结构" },
    { t0: 39.2, t1: 42.6, mode: "why", tag: "CHAPTER 02 · 为什么要设计得这么难？", main: "正是在一次次重来与推演里，当你突然悟懂「父类与子类分工」——", sub: "那一刻，你不是在背语法，而是真正理解了这篇科普想传达的东西！" },

    { t0: 42.6, t1: DURATION + 1, mode: "finale", tag: "FIN · 感谢游玩", main: "CODE : PROTOCOL — 代码防线协议 · 完美通关 🏆", sub: "写代码是用优雅的结构守护世界 · 感谢体验本次 CS 科普期末作品 ✦" },
  ];

  class EndingMVPlayer {
    constructor(canvas, progressFill, timeLabel) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.progressFill = progressFill;
      this.timeLabel = timeLabel;
      this.videoEl = document.getElementById("mv-video");
      this.audioEl = document.getElementById("mv-audio");

      this.running = false;
      this.muted = false;
      this.startTime = 0;
      this.elapsed = 0;
      this.rafId = null;

      this.danmaku = DANMAKU_POOL.map((text, idx) => ({
        text,
        y: 56 + (idx % 5) * 44,
        speed: 125 + (idx % 3) * 28,
        startT: 1.0 + idx * 1.9,
        color: ["#ffffff", "#fef08a", "#67e8f9", "#f9a8d4", "#a7f3d0"][idx % 5],
      }));
      this.stars = Array.from({ length: 75 }, () => ({
        x: Math.random() * 840,
        y: Math.random() * 472,
        r: 0.9 + Math.random() * 2,
        sp: 14 + Math.random() * 30,
        phase: Math.random() * Math.PI * 2,
      }));
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.audioEl) this.audioEl.muted = this.muted;
      return this.muted;
    }

    skipToRecap() {
      if (!this.running) return;
      const targetT = VIDEO_END;
      this.startTime = performance.now() - targetT * 1000;
      this.elapsed = targetT;
      if (this.videoEl) {
        this.videoEl.pause();
        this.videoEl.classList.add("hidden");
      }
      if (this.audioEl) {
        try { this.audioEl.currentTime = targetT; } catch {}
      }
    }

    start() {
      this.stop();
      this.running = true;
      this.elapsed = 0;
      this.startTime = performance.now();

      if (this.videoEl) {
        this.videoEl.classList.remove("hidden");
        this.videoEl.muted = true;
        try { this.videoEl.currentTime = 0; } catch {}
        this.videoEl.play().catch(() => {});
      }
      if (this.audioEl) {
        this.audioEl.muted = this.muted;
        this.audioEl.volume = 0.92;
        try { this.audioEl.currentTime = 0; } catch {}
        this.audioEl.play().catch(() => {});
      }

      const loop = (now) => {
        if (!this.running) return;
        this.elapsed = Math.min(DURATION, (now - this.startTime) / 1000);

        // Keep video synced during Phase 1, then smoothly hide video at VIDEO_END
        if (this.videoEl) {
          if (this.elapsed < VIDEO_END) {
            this.videoEl.classList.remove("hidden");
          } else if (!this.videoEl.classList.contains("hidden")) {
            this.videoEl.pause();
            this.videoEl.classList.add("hidden");
          }
        }

        // Smooth audio volume ducking during calm CS recap + gentle fade-out at end
        if (this.audioEl && !this.muted) {
          if (this.elapsed < VIDEO_END) {
            this.audioEl.volume = 0.92;
          } else if (this.elapsed < DURATION - 3.0) {
            this.audioEl.volume = 0.48;
          } else {
            const rem = Math.max(0, (DURATION - this.elapsed) / 3.0);
            this.audioEl.volume = 0.48 * rem;
          }
        }

        this.render(this.elapsed);

        if (this.progressFill) this.progressFill.style.width = `${(this.elapsed / DURATION) * 100}%`;
        if (this.timeLabel) {
          const cur = Math.floor(this.elapsed);
          this.timeLabel.textContent = `00:${String(cur).padStart(2, "0")} / 00:${Math.floor(DURATION)}`;
        }

        if (this.elapsed < DURATION) {
          this.rafId = requestAnimationFrame(loop);
        } else {
          this.running = false;
          if (this.audioEl) this.audioEl.pause();
        }
      };
      this.rafId = requestAnimationFrame(loop);
    }

    stop() {
      this.running = false;
      if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
      if (this.videoEl) {
        this.videoEl.pause();
        this.videoEl.classList.add("hidden");
      }
      if (this.audioEl) {
        this.audioEl.pause();
      }
    }

    render(t) {
      const ctx = this.ctx;
      const W = 840;
      const H = 472;
      const curLyric = LYRICS.find((l) => t >= l.t0 && t < l.t1) || LYRICS[LYRICS.length - 1];
      const mode = curLyric.mode;

      ctx.clearRect(0, 0, W, H);
      ctx.save();

      /* ===== PHASE 1 (0 ~ 24s): Transparent HUD + Danmaku OVER real composited <video>! ===== */
      if (mode === "video") {
        // Flying Bilibili-style celebratory Danmaku!
        ctx.save();
        ctx.font = '800 18px "Microsoft YaHei", sans-serif';
        ctx.textAlign = "left";
        for (const d of this.danmaku) {
          if (t < d.startT) continue;
          const dx = W + 20 - (t - d.startT) * d.speed;
          if (dx < -420) continue;
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = "rgba(0, 0, 0, 0.82)";
          ctx.strokeText(d.text, dx, d.y);
          ctx.fillStyle = d.color;
          ctx.fillText(d.text, dx, d.y);
        }
        ctx.restore();

        // Smooth fade-to-black during last 0.7s of video
        if (t > VIDEO_END - 0.7) {
          const fade = Math.min(1, (t - (VIDEO_END - 0.7)) / 0.7);
          ctx.fillStyle = `rgba(6, 9, 17, ${fade})`;
          ctx.fillRect(0, 0, W, H);
        }
      }

      /* ===== TRANSITION (24.0 ~ 25.8s) ===== */
      else if (mode === "brake") {
        ctx.fillStyle = "#060911";
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
        for (let i = 0; i < 6; i++) ctx.fillRect(0, ((t * 320 + i * 79) % H), W, 3);
        ctx.textAlign = "center";
        ctx.font = '900 28px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = "#f8fafc";
        ctx.fillText("……咳咳，天台舞跳完了，下面说点正经的。", W / 2, H / 2 - 18);
        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.fillStyle = "#7dd3fc";
        ctx.fillText("SWITCHING CHANNEL ➜ CS SCIENCE RECAP", W / 2, H / 2 + 24);
      }

      /* ===== PHASE 2 (25.8 ~ 47.0s): CS Recap, Philosophy & Tower Parade ===== */
      else {
        const grad = ctx.createLinearGradient(0, 0, W, H);
        if (mode === "recap") { grad.addColorStop(0, "#091829"); grad.addColorStop(1, "#0f293a"); }
        else if (mode === "why") { grad.addColorStop(0, "#1c1030"); grad.addColorStop(1, "#2a1228"); }
        else { grad.addColorStop(0, "#0b172a"); grad.addColorStop(1, "#1e293b"); }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        for (const s of this.stars) {
          const sx = (s.x - t * s.sp + W * 20) % W;
          const alpha = 0.35 + 0.55 * Math.abs(Math.sin(t * 2.2 + s.phase));
          ctx.fillStyle = `rgba(224, 242, 254, ${alpha})`;
          ctx.beginPath(); ctx.arc(sx, s.y, s.r, 0, Math.PI * 2); ctx.fill();
        }

        if (mode === "recap") {
          const pillars = [
            { ico: "⚡", code: "def on_fire()", title: "函数封装", desc: "重复指令打包循环", col: "#22d3ee" },
            { ico: "🔮", code: "class Character", title: "类与多态", desc: "物理/法术职责清晰", col: "#c084fc" },
            { ico: "🧬", code: "class Sub(Base)", title: "继承复用", desc: "改父类全子类进化", col: "#facc15" },
            { ico: "🚀", code: "def main()", title: "主程实例化", desc: "高台部署协同作战", col: "#34d399" },
          ];
          const localT = t - BRAKE_END;
          pillars.forEach((p, idx) => {
            const reveal = Math.min(1, Math.max(0, (localT - idx * 1.2) * 1.5));
            if (reveal <= 0) return;
            const x = 68 + idx * 184;
            const y = 104 + (1 - reveal) * 26 + Math.sin(t * 2.8 + idx) * 4;
            ctx.save();
            ctx.globalAlpha = reveal;
            ctx.fillStyle = "rgba(12, 19, 36, 0.92)";
            ctx.strokeStyle = p.col;
            ctx.lineWidth = 2.4;
            ctx.beginPath(); ctx.roundRect(x, y, 164, 182, 14); ctx.fill(); ctx.stroke();
            ctx.font = "36px sans-serif"; ctx.textAlign = "center";
            ctx.fillText(p.ico, x + 82, y + 52);
            ctx.font = '800 13.5px "JetBrains Mono", monospace'; ctx.fillStyle = p.col;
            ctx.fillText(p.code, x + 82, y + 88);
            ctx.font = '900 17px "Microsoft YaHei", sans-serif'; ctx.fillStyle = "#fff";
            ctx.fillText(p.title, x + 82, y + 122);
            ctx.font = '600 13px "Microsoft YaHei", sans-serif'; ctx.fillStyle = "#cbd5e1";
            ctx.fillText(p.desc, x + 82, y + 150);
            ctx.restore();
          });
        } else if (mode === "why") {
          ctx.save();
          ctx.fillStyle = "rgba(15, 22, 40, 0.86)";
          ctx.strokeStyle = "rgba(250, 204, 21, 0.68)";
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.roundRect(84, 78, W - 168, 220, 18); ctx.fill(); ctx.stroke();

          ctx.textAlign = "center";
          ctx.font = '900 22px "Microsoft YaHei", sans-serif';
          ctx.fillStyle = "#fef08a";
          ctx.fillText("💡 为什么这篇科普要设计得这么难通关？", W / 2, 124);

          const lines = [
            "如果全造焦土炮、寒冰法或随便乱放就能赢，",
            "你就只会把它当成普通塔防，而不会停下来研究每座塔的底层结构；",
            "正是在一次次卡关、回溯、反复推演物法克制与父类继承的过程中，",
            "你亲手体会到了「为什么写代码需要函数、类与继承」—— 这就是本作品的初心。",
          ];
          ctx.font = '700 16px "Microsoft YaHei", sans-serif';
          lines.forEach((ln, idx) => {
            const a = Math.min(1, Math.max(0, (t - 35.6 - idx * 1.1) * 1.4));
            ctx.fillStyle = `rgba(241, 245, 249, ${a})`;
            ctx.fillText(ln, W / 2, 168 + idx * 30);
          });
          ctx.restore();
        } else {
          const parade = [
            "rapid_archer", "sniper_archer", "stun_archer", "pierce_archer",
            "lightning_mage", "fire_mage", "ice_mage",
            "legion_barracks", "fortress_barracks", "vanguard_barracks",
            "lava_cannon", "quake_cannon", "cluster_cannon",
          ];
          if (window.GameSprites && window.CLASS_SCHEMAS) {
            const scrollX = (t - 42.6) * 62;
            parade.forEach((cid, idx) => {
              const sch = window.CLASS_SCHEMAS[cid];
              if (!sch) return;
              const px = ((idx * 92 - scrollX) % (parade.length * 92) + parade.length * 92) % (parade.length * 92) - 40;
              if (px < -40 || px > W + 40) return;
              const py = 224 + Math.sin(t * 3 + idx) * 7;
              window.GameSprites.drawTowerModel(
                ctx,
                { id: idx, x: px, y: py },
                { classId: cid, angle: -0.3 + Math.sin(t * 2 + idx) * 0.25, recoil: 0, charge: 1, chargeMax: 1, castCount: 2, cannonTimer: 0.2, cannonCd: 1.9 },
                sch,
                t,
                []
              );
              ctx.font = '800 12px "Microsoft YaHei", sans-serif';
              ctx.fillStyle = sch.color;
              ctx.textAlign = "center";
              ctx.fillText(sch.cn, px, py + 42);
            });
          }
          ctx.textAlign = "center";
          ctx.font = '900 34px "JetBrains Mono", monospace';
          ctx.fillStyle = "#38bdf8";
          ctx.fillText("CODE : PROTOCOL", W / 2, 108);
          ctx.font = '800 18px "Microsoft YaHei", sans-serif';
          ctx.fillStyle = "#fef08a";
          ctx.fillText("✦ 感谢通关 · 愿你的代码优雅永不过期 ✦", W / 2, 144);
        }
      }

      // Top Tag & Bottom Subtitle Bar
      if (mode !== "brake") {
        ctx.save();
        ctx.fillStyle = "rgba(9, 14, 26, 0.78)";
        ctx.strokeStyle = mode === "video" ? "rgba(250, 204, 21, 0.65)" : "rgba(56, 189, 248, 0.65)";
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.roundRect(18, 14, 345, 30, 99); ctx.fill(); ctx.stroke();
        ctx.font = '800 13px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = mode === "video" ? "#fef08a" : "#7dd3fc";
        ctx.textAlign = "left";
        ctx.fillText(curLyric.tag, 34, 34);

        ctx.fillStyle = mode === "video" ? "rgba(7, 11, 20, 0.72)" : "rgba(7, 11, 20, 0.88)";
        ctx.strokeStyle = "rgba(250, 204, 21, 0.55)";
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.roundRect(38, H - 102, W - 76, 80, 13); ctx.fill(); ctx.stroke();

        ctx.textAlign = "center";
        ctx.font = '900 20px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = "#fef08a";
        ctx.fillText(curLyric.main, W / 2, H - 64);

        ctx.font = '700 14.5px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = "#dbe7f8";
        ctx.fillText(curLyric.sub, W / 2, H - 36);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  window.EndingMVPlayer = EndingMVPlayer;
})();
