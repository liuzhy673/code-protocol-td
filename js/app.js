/* CODE: PROTOCOL — 交互式 Python IDE 塔防主控（Character -> 4大类 -> 13子类 · 全7关 · 实时代码执行追踪 · 双人联机） */
(function () {
  const STORAGE_KEY = "code_protocol_cleared_v7";
  const ENDLESS_KEY = "code_protocol_endless_best_v1";
  const $ = (s) => document.querySelector(s);

  function getBaseFamily(classId) {
    const sch = window.CLASS_SCHEMAS[classId];
    return sch && sch.parent ? sch.parent : classId;
  }

  const FAMILY_SVG = {
    archer: `<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>`,
    mage: `<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"/><polygon points="12 7 16 12 12 17 8 12 12 7" fill="currentColor" opacity="0.35"/></svg>`,
    barracks: `<svg class="ui-ico" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="7" x2="12" y2="15"/><line x1="8" y1="11" x2="16" y2="11"/></svg>`,
    cannon: `<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="9" stroke-dasharray="4 3"/></svg>`,
  };

  const CHIP_SVG = {
    emp: `<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" opacity="0.25"/><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    if_emp: `<svg class="ui-ico" viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>`,
    if_emp_arc: `<svg class="ui-ico" viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>`,
    shot: `<svg class="ui-ico" viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/></svg>`,
    arcane: `<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9 12 2"/></svg>`,
    shell: `<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="13" r="6"/><path d="M12 7V3"/><path d="M15 4l3-1"/></svg>`,
    emp_shell: `<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" stroke-dasharray="4 3"/><polygon points="13 6 8 13 12 13 11 18 16 11 12 11 13 6"/></svg>`,
    gear_shield: `<svg class="ui-ico" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    gear_blade: `<svg class="ui-ico" viewBox="0 0 24 24"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/></svg>`,
    gear_emp: `<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  };

  const SFX_ON_SVG = `<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  const SFX_OFF_SVG = `<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

  class ProtocolApp {
    constructor() {
      this.stages = window.STAGES;
      this.cleared = this.loadCleared();
      this.bestEndlessWave = this.loadEndlessBest();
      this.roguePicks = [];
      this.roguePatchCount = 0;
      this.leaderboard = window.LeaderboardClient ? new window.LeaderboardClient() : null;
      this.replayRun = null;
      this.cloudSession = null;
      this.cloudSessionGen = 0;
      this.currentWavePrep = [];
      this.lastReplayToken = "";
      this.seenTips = new Set();
      this.stageIdx = 0;
      this.stage = null;

      this.gold = 0;
      this.waveIdx = 0;
      this.activeClassId = "archer";
      this.deployTab = "archer";
      this.classes = {};
      this.selectedPad = null;
      this.hoveredPadId = null;
      this.failedOnce = new Set();
      this.failCounts = {}; // Counts ONLY full-stage defeats from scratch (excludes wave rewinds!)
      this.currentRunCountedFail = false;
      this.lastResultWasDefeat = false;

      // Multi-wave Tactical Rewind Charges (3 retries for current wave without full stage restart!)
      this.maxRewinds = 3;
      this.rewindsLeft = 3;
      this.waveStartSnapshot = null;

      // PRTS Auto-Pilot (unlocked after 3 defeats on any stage!)
      this.prtsActive = false;
      this.prtsTimer = null;

      // Stage 7 Ending MV Player
      this.mvPlayer = window.EndingMVPlayer
        ? new window.EndingMVPlayer($("#mv-canvas"), $("#mv-progress-fill"), $("#mv-time-label"))
        : null;

      this.dragging = null;
      this.hoverPreview = null;

      this.nekoActive = false;
      this.nekoStepIdx = 0;
      this.shieldAlertedWave = -1;
      this.shieldAlertMode = null;
      this.empPulseTimer = null;

      // Dual View Mode: "code" (Interactive Python IDE) <-> "card" (Classic Tactical Cards)
      this.viewMode = this.loadViewMode();

      this.prepTimeLeft = 0;
      this.prepTimerId = null;
      this.lastTickSec = -1;

      this.coop = {
        active: false,
        role: 1,
        code: null,
        ready: { 1: false, 2: false },
        snapInterval: null,
        pingTimeout: null,
      };
      this.net = new window.CoopClient({
        onMessage: (msg) => this.handleNetMessage(msg),
        onDisconnect: () => this.handleNetDisconnect(),
      });

      this.engine = new window.TDEngine($("#td-canvas"), {
        onPadSelect: (pad) => this.handlePadSelect(pad),
        onPadHover: (padId) => this.handlePadHover(padId),
        onRallyChange: (padId, x, y) => this.handleRallyChange(padId, x, y),
        onShieldedSpawn: (enemy) => this.handleShieldedSpawn(enemy),
        onCoreHit: (hp, max) => this.updateCoreHud(hp, max),
        onWaveClear: (wIdx) => this.handleWaveClear(wIdx),
        onVictory: () => this.handleMatchEnd(true),
        onDefeat: () => this.handleMatchEnd(false),
      });

      this.bindStaticEvents();
      this.bindCoopEvents();
      this.bindTrashZone();
      this.applyViewModeUI();
      this.renderTitlePicker();
      this.renderStageTabs();
      this.loadStage(0, false);
      this.checkInviteUrl();
      this.startExecTraceLoop();

      window.addEventListener("resize", () => { if (this.nekoActive) this.positionNekoArrow(); });
      window.addEventListener("scroll", () => { if (this.nekoActive) this.positionNekoArrow(); });
    }

    isLocked() {
      return !!(this.stage && this.stage.lockInWave && this.engine.waveActive);
    }

    loadCleared() {
      try { return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")); }
      catch { return new Set(); }
    }

    saveCleared() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(this.cleared))); } catch {}
    }

    loadEndlessBest() {
      try { return Math.max(0, Number(localStorage.getItem(ENDLESS_KEY) || 0) || 0); }
      catch { return 0; }
    }

    saveEndlessBest(w) {
      if (w > this.bestEndlessWave) {
        this.bestEndlessWave = w;
        try { localStorage.setItem(ENDLESS_KEY, String(w)); } catch {}
      }
    }

    loadViewMode() {
      try {
        const v = localStorage.getItem("code_protocol_view_mode_v2");
        return v === "code" ? "code" : "card";
      } catch { return "card"; }
    }

    setViewMode(mode) {
      const next = mode === "code" ? "code" : "card";
      if (this.viewMode === next) return;
      this.viewMode = next;
      try { localStorage.setItem("code_protocol_view_mode_v2", next); } catch {}
      window.TacAudio.snap();
      this.applyViewModeUI();
      this.renderAllPanels();
      if (this.nekoActive) requestAnimationFrame(() => this.positionNekoArrow());
    }

    applyViewModeUI() {
      document.body.classList.toggle("mode-card", this.viewMode === "card");
      document.querySelectorAll("#view-mode-toggle .vm-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.vm === this.viewMode);
      });
    }

    /* ===== Lightweight 100ms Live Code Execution Highlight (Zero DOM rebuild!) ===== */
    startExecTraceLoop() {
      setInterval(() => {
        const loopLine = $("#main-loop-line");
        if (!this.engine || !this.engine.waveActive) {
          document.querySelectorAll(".exec-fire, .exec-skill, .firing-now, .pad-firing, .pad-skilling, .loop-running").forEach((el) => {
            el.classList.remove("exec-fire", "exec-skill", "firing-now", "pad-firing", "pad-skilling", "loop-running");
          });
          document.querySelectorAll(".pad-live-pill").forEach((p) => { p.textContent = ""; });
          return;
        }
        if (loopLine) loopLine.classList.add("loop-running");
        const now = this.engine.time;
        const trace = this.engine.execTrace;
        const cid = this.activeClassId;

        const fireInfo = trace.fireByClass[cid];
        const isFiring = !!(fireInfo && now - fireInfo.at < 0.28);
        const skillAt = trace.skillByClass[cid];
        const isSkilling = !!(skillAt && now - skillAt < 0.36);

        const fireLine = $("#bp-line-fire");
        if (fireLine) fireLine.classList.toggle("exec-fire", isFiring);
        const skillLine = $("#bp-line-skill");
        if (skillLine) skillLine.classList.toggle("exec-skill", isSkilling);

        const slotRow = $("#cls-primary-row");
        if (slotRow) {
          slotRow.querySelectorAll(".socket").forEach((el) => {
            const idx = Number(el.dataset.idx);
            el.classList.toggle("firing-now", isFiring && fireInfo.slotIdx === idx);
          });
        }

        document.querySelectorAll(".main-pad-line[data-pad-id]").forEach((row) => {
          const pid = Number(row.dataset.padId);
          const pInfo = trace.padPulse[pid];
          const active = pInfo && now - pInfo.at < 0.30;
          const isF = !!(active && pInfo.kind === "fire");
          const isS = !!(active && pInfo.kind === "skill");
          row.classList.toggle("pad-firing", isF);
          row.classList.toggle("pad-skilling", isS);
          const pill = row.querySelector(".pad-live-pill");
          if (pill) pill.textContent = isS ? "✨ skill!" : isF ? "⚡ firing" : "";
        });
      }, 90);
    }

    bindStaticEvents() {
      $("#btn-play-now").addEventListener("click", () => {
        window.TacAudio.deploy();
        $("#title-overlay").classList.remove("active");
        this.loadStage(0, true);
      });

      const endlessBtn = $("#btn-play-endless");
      if (endlessBtn) {
        endlessBtn.addEventListener("click", () => {
          window.TacAudio.deploy();
          $("#title-overlay").classList.remove("active");
          const eIdx = this.stages.findIndex((s) => s.isEndless);
          this.loadStage(eIdx >= 0 ? eIdx : this.stages.length - 1, true);
        });
      }

      $("#btn-open-mv-title").addEventListener("click", () => {
        window.TacAudio.snap();
        this.openEndingMV();
      });

      $("#btn-mv-close").addEventListener("click", () => {
        window.TacAudio.snap();
        this.closeEndingMV();
      });
      $("#btn-mv-replay").addEventListener("click", () => {
        window.TacAudio.snap();
        if (this.mvPlayer) this.mvPlayer.start();
      });
      $("#btn-mv-skip-dance").addEventListener("click", () => {
        window.TacAudio.snap();
        if (this.mvPlayer && this.mvPlayer.skipToRecap) this.mvPlayer.skipToRecap();
      });
      $("#btn-mv-mute").addEventListener("click", () => {
        if (!this.mvPlayer) return;
        const m = this.mvPlayer.toggleMute();
        $("#btn-mv-mute").textContent = m ? "🔇 已静音" : "🔊 声音开";
      });

      $("#btn-rewind-wave").addEventListener("click", () => {
        if (this.coop.active || !this.engine.waveActive) return;
        this.rewindCurrentWave();
      });
      $("#btn-result-rewind").addEventListener("click", () => {
        $("#result-overlay").classList.remove("active");
        this.rewindCurrentWave();
      });

      const roguePatchBtn = $("#btn-rogue-patch");
      if (roguePatchBtn) {
        roguePatchBtn.addEventListener("click", () => this.buyRoguePatch());
      }
      const rogueHealBtn = $("#btn-rogue-heal");
      if (rogueHealBtn) {
        rogueHealBtn.addEventListener("click", () => this.buyRogueHeal());
      }

      const openLb = () => {
        window.TacAudio.snap();
        this.openLeaderboardModal();
      };
      const lbTitleBtn = $("#btn-open-lb-title");
      if (lbTitleBtn) lbTitleBtn.addEventListener("click", openLb);
      const lbHudBtn = $("#btn-leaderboard");
      if (lbHudBtn) lbHudBtn.addEventListener("click", openLb);
      const lbCloseBtn = $("#btn-close-lb");
      if (lbCloseBtn) lbCloseBtn.addEventListener("click", () => $("#leaderboard-overlay").classList.remove("active"));
      const lbRefreshBtn = $("#btn-lb-refresh");
      if (lbRefreshBtn) lbRefreshBtn.addEventListener("click", () => this.renderLeaderboardModal());
      const rsSubmitBtn = $("#btn-rs-submit");
      if (rsSubmitBtn) rsSubmitBtn.addEventListener("click", () => this.submitCurrentReplay());
      const rsCopyBtn = $("#btn-rs-copy");
      if (rsCopyBtn) rsCopyBtn.addEventListener("click", () => this.copyCurrentReplay());
      const rsOpenLbBtn = $("#btn-rs-open-lb");
      if (rsOpenLbBtn) rsOpenLbBtn.addEventListener("click", openLb);

      $("#btn-prts-launch").addEventListener("click", () => {
        $("#result-overlay").classList.remove("active");
        this.startPrtsAutoPilot();
      });
      $("#btn-prts-quick").addEventListener("click", () => {
        if (this.coop.active || this.prtsActive) return;
        window.TacAudio.snap();
        this.startPrtsAutoPilot();
      });
      $("#btn-prts-stop").addEventListener("click", () => {
        window.TacAudio.snap();
        this.stopPrtsAutoPilot("已切换回架构师手动指挥！");
      });
      $("#btn-result-mv").addEventListener("click", () => {
        $("#result-overlay").classList.remove("active");
        this.openEndingMV();
      });

      $("#btn-back-title").addEventListener("click", () => {
        window.TacAudio.snap();
        this.hideNeko();
        this.stopPrepTimer();
        this.renderTitlePicker();
        $("#title-overlay").classList.add("active");
      });

      $("#btn-close-pad").addEventListener("click", () => {
        this.selectedPad = null;
        this.engine.selectedPadId = null;
        this.renderMainCode();
        this.renderPadDrawer();
      });

      document.querySelectorAll("#view-mode-toggle .vm-btn").forEach((btn) => {
        btn.addEventListener("click", () => this.setViewMode(btn.dataset.vm));
      });

      $("#btn-neko-tip").addEventListener("click", () => {
        window.TacAudio.snap();
        this.startNekoGuide(true);
      });
      $("#adjutant-dock").addEventListener("click", () => {
        window.TacAudio.snap();
        this.startNekoGuide(true);
      });
      $("#btn-neko-close").addEventListener("click", () => { window.TacAudio.snap(); this.hideNeko(); });
      $("#btn-neko-skip").addEventListener("click", () => { window.TacAudio.snap(); this.hideNeko(); });
      $("#btn-sa-equip").addEventListener("click", () => {
        window.TacAudio.snap();
        $("#shield-alert-overlay").classList.remove("active");
        this.engine.paused = false;
        this.focusBestEmpParentClass();
      });
      $("#btn-sa-proceed").addEventListener("click", () => {
        window.TacAudio.snap();
        $("#shield-alert-overlay").classList.remove("active");
        const mode = this.shieldAlertMode;
        this.shieldAlertMode = null;
        this.engine.paused = false;
        if (mode === "prewave") this.launchCurrentWave();
      });
      $("#btn-neko-prev").addEventListener("click", () => {
        window.TacAudio.snap();
        if (this.nekoStepIdx > 0) {
          this.nekoStepIdx--;
          this.renderNekoStep();
        }
      });
      $("#btn-neko-next").addEventListener("click", () => {
        window.TacAudio.snap();
        const tips = (this.stage && this.stage.nekoTips) || [];
        if (this.nekoStepIdx < tips.length - 1) {
          this.nekoStepIdx++;
          this.renderNekoStep();
        } else {
          this.hideNeko();
        }
      });

      $("#btn-guide").addEventListener("click", () => { window.TacAudio.snap(); $("#guide-overlay").classList.add("active"); });
      $("#btn-close-guide").addEventListener("click", () => { window.TacAudio.snap(); $("#guide-overlay").classList.remove("active"); });
      $("#guide-overlay").addEventListener("click", (ev) => {
        if (ev.target === $("#guide-overlay")) $("#guide-overlay").classList.remove("active");
      });

      $("#btn-speed").addEventListener("click", () => {
        const next = this.engine.speedMul === 1 ? 2 : 1;
        this.engine.speedMul = next;
        $("#btn-speed").textContent = next === 2 ? "2× ▶▶" : "1× ▶";
        window.TacAudio.snap();
      });

      $("#btn-restart").addEventListener("click", () => {
        window.TacAudio.remove();
        if (this.coop.active) {
          if (this.coop.role === 1) {
            this.net.send({ type: "coop_restart", stageIdx: this.stageIdx });
            this.startCoopMatch(this.stageIdx, 1);
          } else {
            this.showPingToast("仅 P1 房主可重开本关");
          }
          return;
        }
        this.loadStage(this.stageIdx, false);
      });

      $("#btn-mute").addEventListener("click", () => {
        window.TacAudio.enabled = !window.TacAudio.enabled;
        $("#btn-mute").innerHTML = window.TacAudio.enabled ? SFX_ON_SVG : SFX_OFF_SVG;
        $("#btn-mute").classList.toggle("muted", !window.TacAudio.enabled);
        if (window.TacAudio.enabled) window.TacAudio.snap();
      });

      const handleBgmToggle = async () => {
        if (!window.TacAudio || !window.TacAudio.bgm) return;
        const next = !window.TacAudio.bgm.active;
        await window.TacAudio.bgm.setEnabled(next);
        this.updateBgmUI();
        if (next) window.TacAudio.snap();
      };
      const hudBgmBtn = $("#btn-bgm-toggle");
      if (hudBgmBtn) {
        hudBgmBtn.addEventListener("click", handleBgmToggle);
        hudBgmBtn.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          if (window.TacAudio && window.TacAudio.bgm && window.TacAudio.bgm.active) {
            window.TacAudio.bgm.nextTrack();
            this.updateBgmUI();
            window.TacAudio.snap();
          }
        });
      }
      const titleBgmBtn = $("#btn-title-bgm");
      if (titleBgmBtn) titleBgmBtn.addEventListener("click", handleBgmToggle);
      if (window.TacAudio && window.TacAudio.bgm) {
        window.TacAudio.bgm.onTrackChange = () => this.updateBgmUI();
      }
      this.updateBgmUI();

      $("#btn-start-wave").addEventListener("click", () => {
        if (this.engine.waveActive || this.engine.ended) return;
        this.hideNeko();
        if (this.coop.active) {
          const r = this.coop.role;
          this.coop.ready[r] = !this.coop.ready[r];
          window.TacAudio.snap();
          this.net.send({ type: "set_ready", ready: this.coop.ready[r] });
          this.updateCoopHud();
          this.updateStartWaveBtn();
          if (this.coop.role === 1 && this.coop.ready[1] && this.coop.ready[2]) {
            this.launchCurrentWave();
          }
          return;
        }
        // Check for shielded enemies with ZERO EMP equipped anywhere!
        if (this.waveHasShieldedEnemies(this.waveIdx) && !this.hasAnyEmpEquipped() && this.shieldAlertedWave !== this.waveIdx) {
          this.shieldAlertedWave = this.waveIdx;
          this.openShieldAlert("prewave");
          return;
        }
        this.launchCurrentWave();
      });

      $("#btn-result-retry").addEventListener("click", () => {
        $("#result-overlay").classList.remove("active");
        window.TacAudio.snap();
        if (this.coop.active) {
          if (this.coop.role === 1) {
            this.net.send({ type: "coop_restart", stageIdx: this.stageIdx });
            this.startCoopMatch(this.stageIdx, 1);
          }
          return;
        }
        // Giving up a defeated multi-wave run to restart from Wave 1 counts as 1 full-stage defeat!
        if (this.lastResultWasDefeat && !this.currentRunCountedFail) {
          this.currentRunCountedFail = true;
          this.failCounts[this.stage.id] = (this.failCounts[this.stage.id] || 0) + 1;
        }
        this.loadStage(this.stageIdx, false);
      });

      $("#btn-result-next").addEventListener("click", () => {
        $("#result-overlay").classList.remove("active");
        window.TacAudio.deploy();
        const nextIdx = (this.stageIdx + 1) % this.stages.length;
        if (this.coop.active) {
          if (this.coop.role === 1) {
            const nextCoop = nextIdx < 5 ? 5 : nextIdx;
            this.net.send({ type: "change_stage", stageIdx: nextCoop });
            this.startCoopMatch(nextCoop, 1);
          }
          return;
        }
        this.loadStage(nextIdx, true);
      });
    }

    /* ===== 2-Player Co-op Lobby & Networking ===== */
    bindCoopEvents() {
      const openLobby = () => {
        window.TacAudio.snap();
        this.updateCoopLobbyUI();
        $("#coop-overlay").classList.add("active");
      };
      $("#btn-open-coop-title").addEventListener("click", () => {
        $("#title-overlay").classList.remove("active");
        openLobby();
      });
      $("#btn-coop").addEventListener("click", openLobby);
      $("#btn-close-coop").addEventListener("click", () => {
        window.TacAudio.snap();
        $("#coop-overlay").classList.remove("active");
      });

      $("#btn-coop-create").addEventListener("click", async () => {
        const stIdx = Number($("#coop-stage-select").value) || 5;
        this.setCoopStatus("正在连接联机服务器...", false);
        try {
          await this.net.connect();
          this.net.createRoom(stIdx);
        } catch (err) {
          this.setCoopStatus(err.message, true);
        }
      });

      $("#btn-cancel-room").addEventListener("click", () => {
        this.net.leaveRoom();
        $("#coop-waiting-box").classList.add("hidden");
        this.setCoopStatus("已取消房间", false);
      });

      $("#btn-copy-invite").addEventListener("click", () => {
        const code = this.net.roomCode || this.coop.code;
        if (!code) return;
        const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(() => {
            this.setCoopStatus(`已复制邀请链接：${url}`, false);
          }).catch(() => this.setCoopStatus(`请把房间号 ${code} 发给队友`, false));
        } else {
          this.setCoopStatus(`请把房间号 ${code} 或链接 ${url} 发给队友`, false);
        }
        window.TacAudio.snap();
      });

      $("#btn-coop-join").addEventListener("click", async () => {
        const code = $("#coop-join-input").value.trim();
        if (!/^\d{4}$/.test(code)) {
          this.setCoopStatus("请输入 4 位数字房间号", true);
          return;
        }
        this.setCoopStatus("正在加入房间...", false);
        try {
          await this.net.connect();
          this.net.joinRoom(code);
        } catch (err) {
          this.setCoopStatus(err.message, true);
        }
      });

      $("#btn-leave-coop").addEventListener("click", () => {
        this.exitCoopMode("已退出双人联机，回到单人模式");
      });

      document.querySelectorAll(".ping-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!this.coop.active) return;
          const text = btn.dataset.ping;
          window.TacAudio.snap();
          this.net.send({ type: "coop_ping", text });
          this.showPingToast(`P${this.coop.role}: ${text}`);
        });
      });
    }

    checkInviteUrl() {
      try {
        const params = new URLSearchParams(window.location.search);
        const room = params.get("room");
        if (room && /^\d{4}$/.test(room)) {
          $("#title-overlay").classList.remove("active");
          $("#coop-join-input").value = room;
          this.updateCoopLobbyUI();
          $("#coop-overlay").classList.add("active");
          this.setCoopStatus(`已填入邀请房间号 ${room}，点击「加入房间」即可开黑！`, false);
        }
      } catch {}
    }

    setCoopStatus(msg, isErr) {
      const el = $("#coop-status-msg");
      el.textContent = msg;
      el.classList.toggle("err", !!isErr);
    }

    updateCoopLobbyUI() {
      const inMatch = this.coop.active;
      $("#coop-connected-box").classList.toggle("hidden", !inMatch);
      if (inMatch) {
        $("#coop-waiting-box").classList.add("hidden");
        $("#coop-conn-info").textContent = `房间 ${this.coop.code} · 你是 P${this.coop.role} (${this.coop.role === 1 ? "青方房主" : "琥珀协防"})`;
      }
    }

    handleNetMessage(msg) {
      if (msg.type === "room_created") {
        this.coop.code = msg.code;
        this.coop.role = 1;
        $("#coop-room-code").textContent = msg.code;
        $("#coop-waiting-box").classList.remove("hidden");
        this.setCoopStatus(`房间 ${msg.code} 创建成功！把房间号或链接发给队友加入。`, false);
        return;
      }
      if (msg.type === "room_error") { this.setCoopStatus(msg.message || "加入失败", true); return; }
      if (msg.type === "peer_joined") {
        $("#coop-overlay").classList.remove("active");
        $("#coop-waiting-box").classList.add("hidden");
        this.startCoopMatch(msg.stageIdx, 1);
        this.showPingToast("🎉 P2 队友已加入！双人合作防线开始");
        return;
      }
      if (msg.type === "room_joined") {
        this.coop.code = msg.code;
        this.coop.role = 2;
        $("#coop-overlay").classList.remove("active");
        this.startCoopMatch(msg.stageIdx, 2);
        this.showPingToast(`🎉 成功加入房间 ${msg.code}（你是 P2 琥珀方）`);
        return;
      }
      if (msg.type === "peer_left") { this.exitCoopMode("队友已断开连接，已切回单人模式"); return; }
      if (!this.coop.active) return;

      if (msg.type === "sync_config") {
        const owner = msg.from || (this.coop.role === 1 ? 2 : 1);
        this.engine.syncPlayerConfig(owner, msg.classes, msg.pulseClassId || null);
        if (this.coop.role === 1) this.broadcastSnapshot();
      } else if (msg.type === "pad_action" && this.coop.role === 1) {
        const pad = this.engine.pads.find((p) => p.id === msg.padId);
        if (pad && pad.owner === 2 && !this.isLocked()) {
          if (msg.action === "deploy" || (msg.action === "switch" && !this.stage.hasEconomy)) {
            this.engine.deployOnPad(pad.id, msg.classId, false);
          } else if (msg.action === "sell") {
            this.engine.sellOnPad(pad.id);
          } else if (msg.action === "rally" && typeof msg.x === "number" && typeof msg.y === "number") {
            this.engine.setBarracksRally(pad.id, msg.x, msg.y, false);
          }
          this.broadcastSnapshot();
        }
      } else if (msg.type === "set_ready") {
        const who = msg.from || (this.coop.role === 1 ? 2 : 1);
        this.coop.ready[who] = !!msg.ready;
        this.updateCoopHud();
        this.updateStartWaveBtn();
        if (this.coop.role === 1 && this.coop.ready[1] && this.coop.ready[2] && !this.engine.waveActive) {
          this.launchCurrentWave();
        }
      } else if (msg.type === "wave_start" && this.coop.role === 2) {
        this.stopPrepTimer();
        this.engine.waveActive = true;
        this.engine.waveIdx = msg.waveIdx;
        this.engine.displayWaveIdx = msg.waveIdx;
        this.coop.ready = { 1: false, 2: false };
        this.updateCoopHud();
        this.updateBattleLockUI();
        this.updateStartWaveBtn();
        window.TacAudio.waveHorn();
      } else if (msg.type === "wave_clear" && this.coop.role === 2) {
        this.engine.waveActive = false;
        const clearedIdx = Math.max(0, (msg.nextWaveIdx || 1) - 1);
        this.waveIdx = msg.nextWaveIdx;
        this.engine.displayWaveIdx = msg.nextWaveIdx;
        this.coop.ready = { 1: false, 2: false };
        const stipend = this.getWaveStipend(clearedIdx, true);
        if (stipend > 0) { this.addGold(stipend); window.TacAudio.coin(); }
        this.updateStipendHud();
        this.updateWaveHud();
        this.updateCoopHud();
        this.updateBattleLockUI();
        this.updateStartWaveBtn();
      } else if (msg.type === "snap" && this.coop.role === 2) {
        this.engine.applySnapshot(msg.snap);
        this.updateCoreHud(this.engine.coreHp, this.engine.maxCoreHp);
        if (typeof msg.prepTimeLeft === "number") {
          this.prepTimeLeft = msg.prepTimeLeft;
          this.updateTimerVisual(this.stage.prepSeconds || 120);
        }
        if (msg.ready) { this.coop.ready = msg.ready; this.updateCoopHud(); }
        this.renderMainCode();
      } else if (msg.type === "match_end" && this.coop.role === 2) {
        this.engine.ended = true;
        this.engine.waveActive = false;
        if (msg.win) window.TacAudio.win(); else window.TacAudio.lose();
        this.showResult(!!msg.win);
      } else if (msg.type === "coop_ping") {
        window.TacAudio.snap();
        this.showPingToast(`P${msg.from}: ${msg.text}`);
      } else if ((msg.type === "coop_restart" || msg.type === "change_stage") && this.coop.role === 2) {
        $("#result-overlay").classList.remove("active");
        this.startCoopMatch(msg.stageIdx, 2);
      }
    }

    handleNetDisconnect() {
      if (this.coop.active) this.exitCoopMode("联机连接已断开，已切回单人模式");
    }

    exitCoopMode(reason) {
      if (this.coop.snapInterval) { clearInterval(this.coop.snapInterval); this.coop.snapInterval = null; }
      this.net.leaveRoom();
      this.coop.active = false;
      this.coop.code = null;
      this.coop.role = 1;
      this.coop.ready = { 1: false, 2: false };
      $("#coop-hud-bar").classList.add("hidden");
      $("#btn-coop").textContent = "👥 联机";
      $("#coop-overlay").classList.remove("active");
      this.loadStage(this.stageIdx, false);
      if (reason) this.showPingToast(reason);
    }

    startCoopMatch(stageIdx, role) {
      if (this.coop.snapInterval) { clearInterval(this.coop.snapInterval); this.coop.snapInterval = null; }
      this.coop.active = true;
      this.coop.role = role;
      this.coop.ready = { 1: false, 2: false };
      this.loadStage(stageIdx, false, { coop: true, role });

      this.gold = Math.round((this.stage.startGold || 200) * 0.72);
      this.updateGoldHud();
      this.updateStipendHud();

      $("#btn-coop").textContent = `👥 ${this.coop.code}·P${role}`;
      $("#coop-hud-bar").classList.remove("hidden");
      const rPill = $("#coop-role-pill");
      rPill.textContent = role === 1 ? "P1 青方" : "P2 琥珀方";
      rPill.classList.toggle("role-p2", role === 2);
      this.updateCoopHud();
      this.updateStartWaveBtn();
      this.updateCoopLobbyUI();

      this.net.send({ type: "sync_config", classes: this.classes });
      if (role === 1) {
        this.broadcastSnapshot();
        this.coop.snapInterval = setInterval(() => {
          if (this.coop.active && this.coop.role === 1) this.broadcastSnapshot();
        }, 50);
      }
    }

    broadcastSnapshot() {
      if (!this.coop.active || this.coop.role !== 1) return;
      this.net.send({
        type: "snap",
        snap: this.engine.exportSnapshot(),
        prepTimeLeft: this.prepTimeLeft,
        ready: this.coop.ready,
        waveIdx: this.waveIdx,
      });
    }

    updateCoopHud() {
      if (!this.coop.active) return;
      $("#coop-ready-pill").textContent = `P1 ${this.coop.ready[1] ? "✔" : "⏳"} · P2 ${this.coop.ready[2] ? "✔" : "⏳"}`;
    }

    showPingToast(text) {
      const el = $("#coop-ping-toast");
      el.textContent = text;
      el.classList.remove("hidden");
      if (this.coop.pingTimeout) clearTimeout(this.coop.pingTimeout);
      this.coop.pingTimeout = setTimeout(() => el.classList.add("hidden"), 2600);
    }

    handleMatchEnd(isWin) {
      if (this.replayRun && !this.coop.active) {
        const cfg = {};
        for (const [cid, val] of Object.entries(this.classes)) {
          if (!val || !Array.isArray(val.primary)) continue;
          cfg[cid] = { p: [...val.primary] };
          if (val.targetMode) cfg[cid].t = val.targetMode;
        }
        this.replayRun.w[this.waveIdx] = {
          pr: [...this.currentWavePrep],
          c: cfg,
          dr: [],
        };
        this.currentWavePrep = [];
      }
      if (this.coop.active && this.coop.role === 1) {
        this.broadcastSnapshot();
        this.net.send({ type: "match_end", win: isWin });
      }
      this.showResult(isWin);
    }

    /* ===== Drag-Only Chip Helpers ===== */
    bindTrashZone() {
      const trash = $("#trash-dropzone");
      trash.addEventListener("dragover", (ev) => {
        if (!this.isLocked() && this.dragging && this.dragging.fromZone) {
          ev.preventDefault();
          trash.classList.add("drag-over");
        }
      });
      trash.addEventListener("dragleave", () => trash.classList.remove("drag-over"));
      trash.addEventListener("drop", (ev) => {
        ev.preventDefault();
        trash.classList.remove("drag-over");
        if (!this.isLocked() && this.dragging && this.dragging.fromZone) {
          this.classes[this.activeClassId].primary[this.dragging.fromIdx] = null;
          window.TacAudio.remove();
          this.syncEngine(this.activeClassId);
          this.renderBlueprint();
        }
        this.clearDragState();
      });
    }

    isSubclassOverridden(classId) {
      const sch = window.CLASS_SCHEMAS[classId];
      return !!(sch && sch.parent && this.classes[classId] && Array.isArray(this.classes[classId].primary));
    }

    getEffectiveSlots(classId) {
      if (this.classes[classId] && Array.isArray(this.classes[classId].primary)) {
        return this.classes[classId].primary;
      }
      const fam = getBaseFamily(classId);
      return (this.classes[fam] && this.classes[fam].primary) || [];
    }

    getEffectiveTargetMode(classId) {
      if (this.classes[classId] && this.classes[classId].targetMode) {
        return this.classes[classId].targetMode;
      }
      const fam = getBaseFamily(classId);
      if (this.classes[fam] && this.classes[fam].targetMode) {
        return this.classes[fam].targetMode;
      }
      if (classId === "sniper_archer") return "strongest";
      if (fam === "cannon") return "first";
      return "first";
    }

    setTargetMode(classId, mode) {
      if (this.isLocked()) return;
      if (!this.classes[classId]) return;
      this.classes[classId].targetMode = mode;
      window.TacAudio.snap();
      this.syncEngine(classId);
      this.renderBlueprint();
    }

    enableSubclassOverride(subId) {
      if (this.isLocked()) return;
      const sch = window.CLASS_SCHEMAS[subId];
      if (!sch || !sch.parent) return;
      const baseCfg = this.classes[sch.parent] || { primary: [] };
      this.classes[subId] = {
        primary: [...(baseCfg.primary || [])],
        targetMode: subId === "sniper_archer" ? "strongest" : (baseCfg.targetMode || "first"),
      };
      window.TacAudio.snap();
      this.syncEngine(subId);
      this.renderTree();
      this.renderBlueprint();
      this.renderPalette();
      this.showPingToast(`已重写 ${sch.cn} 的 on_fire()！现在可单独配芯片与寻敌策略`);
    }

    revertSubclassOverride(subId) {
      if (this.isLocked()) return;
      const sch = window.CLASS_SCHEMAS[subId];
      if (!sch || !sch.parent) return;
      delete this.classes[subId];
      window.TacAudio.remove();
      this.syncEngine(subId);
      this.renderTree();
      this.renderBlueprint();
      this.renderPalette();
      this.showPingToast(`↩️ ${sch.cn} 已恢复继承父类 super().on_fire()`);
    }

    canDropInPrimary(chipId) {
      const sch = window.CLASS_SCHEMAS[this.activeClassId];
      if (!sch) return false;
      if (sch.parent) {
        if (!this.isSubclassOverridden(this.activeClassId)) return false;
        const pSch = window.CLASS_SCHEMAS[sch.parent];
        return !!(pSch && (pSch.primaryMethod.chipPalette || []).includes(chipId));
      }
      if (!sch.primaryMethod.slots) return false;
      return (sch.primaryMethod.chipPalette || []).includes(chipId);
    }

    highlightValidZones(chipId) {
      const valid = this.canDropInPrimary(chipId);
      document.querySelectorAll(".socket").forEach((el) => {
        el.classList.toggle("drag-valid", valid);
      });
    }

    clearDragState() {
      this.dragging = null;
      this.hoverPreview = null;
      document.querySelectorAll(".socket.drag-valid, .socket.drag-over").forEach((el) => {
        el.classList.remove("drag-valid", "drag-over");
      });
      $("#trash-dropzone").classList.remove("drag-over");
      $("#ide-blueprint").classList.remove("previewing");
      this.updateCodeStatusText();
    }

    updateCodeStatusText() {
      const el = $("#live-code-status");
      if (!el) return;
      const isCard = this.viewMode === "card";
      if (this.hoverPreview) {
        const c = window.CHIPS[this.hoverPreview.chipId];
        el.textContent = isCard
          ? `✨ 放入第 ${this.hoverPreview.idx + 1} 格: ${c ? c.label : ""}`
          : `✨ 预览写入第 ${this.hoverPreview.idx + 1} 格: ${c ? c.code : ""}`;
      } else if (this.dragging) {
        const c = window.CHIPS[this.dragging.chipId];
        el.textContent = `拖动 ${c ? (isCard ? c.label : c.code) : ""} 到高亮插槽...`;
      } else {
        const sch = window.CLASS_SCHEMAS[this.activeClassId];
        if (sch && sch.parent) {
          el.textContent = this.isSubclassOverridden(this.activeClassId)
            ? `✂️ 已重写 ${sch.cn} on_fire() · 可单独拖芯片`
            : `🧬 继承父类 ${window.CLASS_SCHEMAS[sch.parent].cn} 配置（可点重写独立配置）`;
        } else {
          el.textContent = isCard ? "按住下方芯片拖入攻击槽" : "拖拽芯片进代码行即改写函数";
        }
      }
    }

    /* ===== Stage Loading ===== */
    renderTitlePicker() {
      const mvBtn = $("#btn-open-mv-title");
      if (mvBtn) mvBtn.classList.toggle("hidden", !this.cleared.has(7));
      const eLbl = $("#title-endless-lbl");
      if (eLbl) eLbl.textContent = this.bestEndlessWave > 0 ? `无尽肉鸽 · 最高 W${this.bestEndlessWave}` : "无尽肉鸽 · PROTOCOL ∞";
      const box = $("#title-stage-grid");
      box.innerHTML = this.stages
        .map(
          (st, idx) => `
          <button class="title-stage-btn" data-st="${idx}">
            <span class="ts-num">${st.code}</span>
            <span class="ts-ico">${st.icon}</span>
            <span class="ts-tag">${st.concept}</span>
          </button>`
        )
        .join("");
      box.querySelectorAll("[data-st]").forEach((btn) => {
        btn.addEventListener("click", () => {
          window.TacAudio.deploy();
          $("#title-overlay").classList.remove("active");
          this.loadStage(Number(btn.dataset.st), true);
        });
      });
    }

    renderStageTabs() {
      const box = $("#stage-tabs");
      box.innerHTML = "";
      this.stages.forEach((st, idx) => {
        const b = document.createElement("button");
        b.className = "stage-tab";
        if (idx === this.stageIdx) b.classList.add("active");
        if (this.cleared.has(st.id)) b.classList.add("cleared");
        b.textContent = st.short;
        b.addEventListener("click", () => {
          window.TacAudio.snap();
          if (this.coop.active) {
            if (this.coop.role === 1 && idx >= 5) {
              this.net.send({ type: "change_stage", stageIdx: idx });
              this.startCoopMatch(idx, 1);
            } else {
              this.showPingToast(this.coop.role === 2 ? "仅 P1 房主可切换联机关卡" : "联机模式仅支持第 6~7 关防线协议");
            }
            return;
          }
          this.loadStage(idx, true);
        });
        box.appendChild(b);
      });
    }

    loadStage(idx, allowAutoNeko = true, coopOpts = null) {
      this.stopPrepTimer();
      this.stopPrtsAutoPilot();
      this.hideNeko();
      this.stageIdx = idx;
      this.stage = this.stages[idx];
      if (this.stage.isEndless && window.generateEndlessWave) {
        this.stage.waves = [window.generateEndlessWave(0), window.generateEndlessWave(1)];
      }
      this.roguePicks = [];
      this.roguePatchCount = 0;
      this.cloudSessionGen++;
      this.cloudSession = null;
      this.replayRun = this.stage.isEndless
        ? { v: 1, s: (Math.floor(Math.random() * 0x7ffffffe) + 1), w: [] }
        : null;
      this.currentWavePrep = [];
      this.lastReplayToken = "";
      if (this.stage.isEndless && !coopOpts && this.leaderboard && this.leaderboard.isCloudEnabled()) {
        this.initCloudEndlessSession(this.cloudSessionGen);
      }
      $("#rogue-draft-overlay").classList.remove("active");
      this.gold = this.stage.startGold || 0;
      this.waveIdx = 0;
      this.rewindsLeft = this.maxRewinds;
      this.waveStartSnapshot = null;
      this.currentRunCountedFail = false;
      this.lastResultWasDefeat = false;
      this.shieldAlertedWave = -1;
      this.shieldAlertMode = null;
      $("#shield-alert-overlay").classList.remove("active");
      this.activeClassId = this.stage.unlockedClasses[0] || "archer";
      this.deployTab = getBaseFamily(this.activeClassId);
      this.selectedPad = null;
      this.hoveredPadId = null;

      const dc = this.stage.defaultClasses;
      this.classes = {};
      const peerClasses = {};
      window.BASE_CLASSES.forEach((cid) => {
        const sch = window.CLASS_SCHEMAS[cid];
        const src = dc[cid] || { primary: [] };
        this.classes[cid] = {
          primary: Array.from({ length: sch.primaryMethod.slots }, (_, i) => src.primary[i] || null),
        };
        peerClasses[cid] = {
          primary: Array.from({ length: sch.primaryMethod.slots }, (_, i) => src.primary[i] || null),
        };
      });

      this.engine.loadStage(this.stage, this.classes, coopOpts ? { ...coopOpts, peerClasses } : null);

      $("#stage-code-tag").textContent = this.stage.code;
      $("#stage-concept-chip").textContent = this.stage.concept;
      $("#hud-gold-wrap").classList.toggle("hidden", !this.stage.hasEconomy);
      this.updateStipendHud();
      $("#hud-timer-wrap").classList.toggle("hidden", !this.stage.prepSeconds);

      this.updateCoreHud(this.stage.coreHp, this.stage.coreHp);
      this.updateRewindHud();
      this.renderRogueHud();
      this.updateWaveHud();
      this.updateGoldHud();
      this.updateBattleLockUI();
      this.renderStageTabs();
      this.renderAllPanels();
      this.updateStartWaveBtn();
      this.captureWaveSnapshot();

      if (this.stage.prepSeconds > 0 && (!coopOpts || coopOpts.role === 1)) {
        this.startPrepTimer(this.stage.prepSeconds);
      }

      if (allowAutoNeko && !$("#title-overlay").classList.contains("active") && !this.seenTips.has(this.stage.id)) {
        this.seenTips.add(this.stage.id);
        setTimeout(() => this.startNekoGuide(false), 180);
      } else {
        this.updateAdjutantDock();
      }
    }

    updateAdjutantDock() {
      const dock = $("#adjutant-dock");
      if (!dock) return;
      const hasTips = !!(this.stage && this.stage.nekoTips && this.stage.nekoTips.length > 0);
      const onTitle = $("#title-overlay").classList.contains("active");
      dock.classList.toggle("hidden", !hasTips || onTitle || this.nekoActive);
    }

    /* ===== Escalating Wave Stipend & Missing-EMP Shield Alert Helpers ===== */
    getWaveStipend(clearedWaveIdx, isCoop = this.coop.active) {
      if (!this.stage || !this.stage.hasEconomy) return 0;
      if (this.stage.isEndless) {
        const raw = 125 + clearedWaveIdx * 18;
        return isCoop ? Math.round(raw * 0.72) : raw;
      }
      let raw = this.stage.waveStipend || 0;
      if (Array.isArray(this.stage.waveStipends) && this.stage.waveStipends[clearedWaveIdx] != null) {
        raw = this.stage.waveStipends[clearedWaveIdx];
      }
      return isCoop ? Math.round(raw * 0.72) : raw;
    }

    updateStipendHud() {
      const el = $("#hud-stipend");
      if (!el || !this.stage || !this.stage.hasEconomy) return;
      if (!this.stage.isEndless && this.waveIdx >= this.stage.waves.length - 1) {
        el.textContent = "最终波";
      } else {
        const nextAmt = this.getWaveStipend(this.waveIdx);
        el.textContent = `下波+${nextAmt}`;
      }
    }

    getRoguePatchCost() {
      return 120 + this.roguePatchCount * 40;
    }

    initCloudEndlessSession(gen) {
      const sess = { cp: null, sig: null, pending: null, error: null, gen };
      this.cloudSession = sess;
      sess.pending = this.leaderboard
        .startSession()
        .then((res) => {
          if (this.cloudSessionGen !== gen || !res) return;
          sess.cp = res.cp;
          sess.sig = res.sig;
          if (this.replayRun) this.replayRun.s = res.cp.s;
          sess.error = null;
        })
        .catch((err) => {
          if (this.cloudSessionGen !== gen) return;
          sess.error = err.message || "云端防作弊会话连接失败";
        });
    }

    queueCloudWaveVerify(wIdx) {
      const sess = this.cloudSession;
      if (!sess || !this.leaderboard || !this.leaderboard.isCloudEnabled() || !this.replayRun) return;
      const gen = sess.gen;
      const wRec = this.replayRun.w[wIdx];
      if (!wRec) return;
      const snapshotRec = {
        pr: [...(wRec.pr || [])],
        c: wRec.c ? JSON.parse(JSON.stringify(wRec.c)) : null,
        dr: [...(wRec.dr || [])],
      };
      const prev = sess.pending || Promise.resolve();
      sess.pending = prev.then(async () => {
        if (this.cloudSessionGen !== gen || sess.error || !sess.cp || !sess.sig) return;
        try {
          const res = await this.leaderboard.verifyWave(sess.cp, sess.sig, snapshotRec);
          if (this.cloudSessionGen !== gen || !res) return;
          sess.cp = res.cp;
          sess.sig = res.sig;
        } catch (err) {
          if (this.cloudSessionGen !== gen) return;
          sess.error = err.message || `第 ${wIdx + 1} 波云端验真失败`;
        }
      });
    }

    buyRoguePatch() {
      if (!this.stage || !this.stage.isEndless || this.isLocked()) return;
      const cost = this.getRoguePatchCost();
      if (this.gold < cost) return;
      this.spendGold(cost);
      this.roguePatchCount++;
      this.engine.rogueBuffs.allDmgMul = +((this.engine.rogueBuffs.allDmgMul || 1) + 0.15).toFixed(3);
      if (this.replayRun && !this.coop.active) this.currentWavePrep.push(["p"]);
      this.roguePicks.push({
        id: `prep_patch_${this.roguePatchCount}`,
        code: `All.dmg += 15%`,
        desc: `备战热修补丁 #${this.roguePatchCount}：全家族所有炮台基础伤害永久 +15%（加算）`,
      });
      window.TacAudio.upgradePulse();
      this.renderRogueHud();
      this.showPingToast(`⚡ 全员伤害补丁 +15% 已注入！（当前加算总倍率 ${Math.round(this.engine.rogueBuffs.allDmgMul * 100)}%）`);
    }

    buyRogueHeal() {
      if (!this.stage || !this.stage.isEndless || this.isLocked()) return;
      const cost = 180;
      const maxCap = 25;
      if (this.gold < cost || this.engine.coreHp >= maxCap) return;
      this.spendGold(cost);
      this.engine.coreHp = Math.min(maxCap, this.engine.coreHp + 1);
      if (this.replayRun && !this.coop.active) this.currentWavePrep.push(["h"]);
      this.updateCoreHud(this.engine.coreHp, this.engine.maxCoreHp);
      window.TacAudio.upgradePulse();
      this.renderRogueHud();
      this.showPingToast(`❤️ 核心修复成功！当前生命 ${this.engine.coreHp}/${maxCap}`);
    }

    renderRogueHud() {
      const bar = $("#rogue-hud-bar");
      if (!bar) return;
      const isEnd = !!(this.stage && this.stage.isEndless);
      bar.classList.toggle("hidden", !isEnd);
      if (!isEnd) return;
      const bestEl = $("#rogue-best-tag");
      if (bestEl) bestEl.textContent = `🏆 最高 WAVE ${this.bestEndlessWave}`;

      const locked = this.isLocked();
      const patchBtn = $("#btn-rogue-patch");
      if (patchBtn) {
        const pCost = this.getRoguePatchCost();
        const mulPct = Math.round(((this.engine && this.engine.rogueBuffs && this.engine.rogueBuffs.allDmgMul) || 1) * 100);
        patchBtn.textContent = mulPct > 100 ? `⚡ 全员+15% (${pCost}🪙 · ${mulPct}%)` : `⚡ 全员+15% (${pCost}🪙)`;
        patchBtn.disabled = locked || this.gold < pCost;
      }
      const healBtn = $("#btn-rogue-heal");
      if (healBtn) {
        const maxCap = 25;
        const atCap = this.engine && this.engine.coreHp >= maxCap;
        healBtn.textContent = atCap ? "❤️ 核心已满(25)" : "❤️ 修核心+1 (180🪙)";
        healBtn.disabled = locked || atCap || this.gold < 180;
      }

      const list = $("#rogue-active-list");
      if (list) {
        list.innerHTML = this.roguePicks.length === 0
          ? `<span class="mono-dim">守住第 1 波解锁「肉鸽三选一」OOP 协议强化...</span>`
          : this.roguePicks.map((p) => `<span class="rogue-pill" title="${p.desc}">${p.code}</span>`).join("");
      }
    }

    openRogueDraft(clearedWaveNum) {
      let rerolls = 0;
      let pickedIndices = new Set();
      let choices = [];

      const rollChoices = () => {
        const pool = (window.ROGUELIKE_AUGMENTS || []).slice();
        if (window.ReplayKit && this.replayRun) {
          choices = window.ReplayKit.rollDraftChoices(pool, this.replayRun.s, clearedWaveNum, rerolls);
        } else {
          for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
          }
          choices = pool.slice(0, 3);
        }
        pickedIndices = new Set();
      };
      const recordDraftAct = (act) => {
        if (!this.replayRun || this.coop.active) return;
        const wRec = this.replayRun.w[clearedWaveNum - 1];
        if (wRec && Array.isArray(wRec.dr)) wRec.dr.push(act);
      };

      const finishDraft = () => {
        $("#rogue-draft-overlay").classList.remove("active");
        this.renderRogueHud();
        this.queueCloudWaveVerify(clearedWaveNum - 1);
        this.captureWaveSnapshot();
        if (this.stage.prepSeconds > 0 && (!this.coop.active || this.coop.role === 1)) {
          this.startPrepTimer(this.stage.prepSeconds);
        } else {
          this.updateStartWaveBtn();
        }
      };

      const applyAug = (aug) => {
        window.TacAudio.upgradePulse();
        aug.apply(this.engine.rogueBuffs, {
          grantSupply: (goldAmt, hpAmt) => {
            this.addGold(goldAmt);
            this.engine.coreHp = Math.min(25, this.engine.coreHp + hpAmt);
            this.updateCoreHud(this.engine.coreHp, this.engine.maxCoreHp);
          },
        });
        this.roguePicks.push(aug);
        if (aug.id === "buff_barracks") {
          this.engine.pads.forEach((p) => {
            if (p.tower && getBaseFamily(p.tower.classId) === "barracks") {
              this.engine.respawnAllSoldiersForPad(p);
            }
          });
        }
        this.renderRogueHud();
      };

      const getExtraBuyCost = () => (pickedIndices.size === 1 ? 160 : 240);
      const getRerollCost = () => 60 + rerolls * 30;

      const renderDraft = () => {
        const pickedCount = pickedIndices.size;
        const extraCost = getExtraBuyCost();
        const rerollCost = getRerollCost();

        $("#rogue-draft-sub").textContent = pickedCount === 0
          ? `已守住第 ${clearedWaveNum} 波 · 免费选择 1 项 OOP 协议（可选完再加购或先刷新）`
          : `已注入 ${pickedCount} 项协议 · 可花 ${extraCost}🪙 额外加购剩余协议，或点右下角进入备战`;
        $("#rogue-draft-gold").textContent = `🪙 当前军费: ${this.gold}`;

        const rerollBtn = $("#btn-rogue-reroll");
        if (rerollBtn) {
          rerollBtn.textContent = `🔄 刷新三选一 (${rerollCost}🪙)`;
          rerollBtn.disabled = pickedCount > 0 || this.gold < rerollCost;
          rerollBtn.classList.toggle("hidden", pickedCount > 0);
        }
        const doneBtn = $("#btn-rogue-done");
        if (doneBtn) {
          doneBtn.classList.toggle("hidden", pickedCount === 0);
        }

        const grid = $("#rogue-draft-grid");
        grid.innerHTML = choices
          .map((aug, i) => {
            const isPicked = pickedIndices.has(i);
            const isExtra = pickedCount > 0 && !isPicked;
            const cantAfford = isExtra && this.gold < extraCost;
            const cta = isPicked
              ? "✔ 已注入本局系统"
              : isExtra
                ? `🪙 ${extraCost} 额外加购此协议`
                : "▶ 免费注入协议";
            return `
              <button class="rogue-pick-btn ${isPicked ? "picked" : ""}" data-aug="${i}" ${(isPicked || cantAfford) ? "disabled" : ""}>
                <span class="rp-tag">${aug.tag}</span>
                <span class="rp-code" style="color:${aug.accent}">${aug.code}</span>
                <span class="rp-name">${aug.name}</span>
                <span class="rp-desc">${aug.desc}</span>
                <span class="rp-cta">${cta}</span>
              </button>`;
          })
          .join("");

        grid.querySelectorAll("[data-aug]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const idx = Number(btn.dataset.aug);
            const aug = choices[idx];
            if (!aug || pickedIndices.has(idx)) return;
            if (pickedIndices.size === 0) {
              pickedIndices.add(idx);
              recordDraftAct(["pk", idx]);
              applyAug(aug);
              this.showPingToast(`已注入协议：${aug.code}（${aug.name}）`);
              // If player can't afford extra buy (160 gold), close smoothly right away!
              if (this.gold < getExtraBuyCost()) {
                finishDraft();
              } else {
                renderDraft();
              }
            } else {
              const cost = getExtraBuyCost();
              if (this.gold < cost) return;
              this.spendGold(cost);
              pickedIndices.add(idx);
              recordDraftAct(["pk", idx]);
              applyAug(aug);
              this.showPingToast(`💎 额外加购成功：${aug.code}（-${cost}🪙）`);
              if (pickedIndices.size >= choices.length || this.gold < getExtraBuyCost()) {
                finishDraft();
              } else {
                renderDraft();
              }
            }
          });
        });
      };

      const rerollBtn = $("#btn-rogue-reroll");
      if (rerollBtn) {
        rerollBtn.onclick = () => {
          if (pickedIndices.size > 0) return;
          const cost = getRerollCost();
          if (this.gold < cost) return;
          this.spendGold(cost);
          rerolls++;
          recordDraftAct(["rr"]);
          rollChoices();
          renderDraft();
        };
      }
      const doneBtn = $("#btn-rogue-done");
      if (doneBtn) {
        doneBtn.onclick = () => {
          if (pickedIndices.size > 0) finishDraft();
        };
      }

      rollChoices();
      renderDraft();
      $("#rogue-draft-overlay").classList.add("active");
    }

    hasAnyEmpEquipped() {
      const empChips = new Set(["emp", "if_emp", "if_emp_arc", "emp_shell", "gear_emp"]);
      const myPads = this.engine.pads.filter((p) => p.tower && (!this.coop.active || p.owner === this.coop.role));
      for (const p of myPads) {
        const slots = this.getEffectiveSlots(p.tower.classId);
        if (slots.some((c) => empChips.has(c))) return true;
      }
      return false;
    }

    openShieldAlert(mode) {
      this.shieldAlertMode = mode;
      const isLive = mode === "live";
      const canEditNow = !isLive || !this.stage.lockInWave;
      $("#sa-title").textContent = isLive
        ? "架构师，场上已出现蓝盾单位，且未装备任何破盾芯片！"
        : "架构师，侦测到本波有蓝盾单位，但未装备破盾芯片！";
      $("#sa-body").innerHTML = isLive
        ? `场上已刷新带有 <strong>🛡️ 蓝色能量护盾</strong> 的敌军！蓝盾存在时提供 <strong>50% 伤害减免</strong>（物伤、法伤均生效，且普通攻击无法击碎蓝盾）。<br />${canEditNow ? "当前场上没有任何炮台装入 <strong>⚡EMP 破盾芯片</strong>，可在右侧拖入 1 枚破盾芯片！" : "当前处于实战战中锁定阶段，本波暂无法修改芯片，请下波备战时务必在父类装入 <strong>⚡EMP</strong>！"}`
        : `本波包含带有 <strong>🛡️ 蓝色能量护盾</strong> 的敌军！护盾存在时会提供 <strong>50% 伤害减免</strong>（物伤、法伤均生效，且普通攻击无法击碎蓝盾）。<br />当前场上<strong>没有任何炮台</strong>在 <code>on_fire()</code> 中装备 <strong>⚡EMP 破盾芯片</strong>，用 <strong>⚡EMP</strong> 破盾还会触发过载真伤，建议先拖入 1 枚再开战！`;
      $("#btn-sa-equip").classList.toggle("hidden", !canEditNow);
      $("#btn-sa-proceed").textContent = isLive ? "▶ 知道了，继续战斗" : "⚔️ 坚持直接开战";
      $("#shield-alert-overlay").classList.add("active");
    }

    handleShieldedSpawn() {
      if (this.coop.active || this.engine.ended) return;
      if (this.shieldAlertedWave === this.waveIdx) return;
      if (this.hasAnyEmpEquipped()) return;
      this.shieldAlertedWave = this.waveIdx;
      this.engine.paused = true;
      this.openShieldAlert("live");
    }

    focusBestEmpParentClass() {
      const deployedFams = Array.from(
        new Set(this.engine.pads.filter((p) => p.tower).map((p) => getBaseFamily(p.tower.classId)))
      );
      const preferred = ["archer", "mage", "cannon", "barracks"].find((f) => deployedFams.includes(f)) || "archer";
      this.activeClassId = preferred;
      this.renderTree();
      this.renderBlueprint();
      this.renderPalette();

      // Pulse EMP chip to guide player's eyes right to it!
      if (this.empPulseTimer) clearTimeout(this.empPulseTimer);
      document.querySelectorAll('#chip-palette [data-chip="emp"], #chip-palette [data-chip="emp_shell"], #chip-palette [data-chip="gear_emp"]').forEach((el) => {
        el.classList.add("emp-attention");
      });
      this.empPulseTimer = setTimeout(() => {
        document.querySelectorAll(".drag-chip.emp-attention").forEach((el) => el.classList.remove("emp-attention"));
      }, 4200);
    }

    handleRallyChange(padId, x, y) {
      if (this.replayRun && !this.coop.active) {
        this.currentWavePrep.push(["r", padId, Math.round(x), Math.round(y)]);
      }
      if (this.coop.active && this.coop.role === 2) {
        this.net.send({ type: "pad_action", action: "rally", padId, x, y });
      } else if (this.coop.active && this.coop.role === 1) {
        this.broadcastSnapshot();
      }
      this.showPingToast("🚩 士兵小队已前往新驻守点！");
      this.renderPadDrawer();
    }

    /* ===== PRTS Gemini Adjutant Game-Style Spotlight Tutorial ===== */
    startNekoGuide(force = false) {
      const tips = (this.stage && this.stage.nekoTips) || [];
      if (tips.length === 0) return;
      if (!force && this.engine.waveActive) return;
      this.nekoActive = true;
      this.nekoStepIdx = 0;
      $("#neko-coach").classList.remove("hidden");
      $("#neko-arrow-svg").classList.remove("hidden");
      $("#neko-spotlight-layer").classList.remove("hidden");
      this.updateAdjutantDock();
      this.renderNekoStep();
    }

    hideNeko() {
      this.nekoActive = false;
      $("#neko-coach").classList.add("hidden");
      $("#neko-arrow-svg").classList.add("hidden");
      $("#neko-spotlight-layer").classList.add("hidden");
      this.updateAdjutantDock();
    }

    renderNekoStep() {
      const tips = (this.stage && this.stage.nekoTips) || [];
      const tip = tips[this.nekoStepIdx];
      if (!tip) { this.hideNeko(); return; }
      $("#neko-step-pill").textContent = `${this.nekoStepIdx + 1} / ${tips.length}`;
      $("#neko-text").innerHTML = tip.text;
      const prevBtn = $("#btn-neko-prev");
      if (prevBtn) prevBtn.classList.toggle("hidden", this.nekoStepIdx === 0);
      $("#btn-neko-next").textContent = this.nekoStepIdx < tips.length - 1 ? "下一步 ➜" : "明白，开始作战 ✦";
      requestAnimationFrame(() => this.positionNekoArrow());
    }

    resolveTipRect(tip) {
      // Support exact Canvas targets (portal / pad) OR DOM selectors!
      if (tip.canvasTarget && this.stage) {
        const canvas = $("#td-canvas");
        if (!canvas) return null;
        const cRect = canvas.getBoundingClientRect();
        const scaleX = cRect.width / 900;
        const scaleY = cRect.height / 540;
        let cx = 450, cy = 270, rad = 36;
        if (tip.canvasTarget.kind === "portal") {
          const path = this.stage.paths[tip.canvasTarget.idx || 0] || this.stage.paths[0];
          if (path && path[0]) { cx = path[0].x; cy = path[0].y; rad = 38; }
        } else if (tip.canvasTarget.kind === "pad") {
          const pad = this.engine.pads[tip.canvasTarget.idx || 0] || this.engine.pads[0];
          if (pad) { cx = pad.x; cy = pad.y; rad = 38; }
        }
        const sx = cRect.left + cx * scaleX;
        const sy = cRect.top + cy * scaleY;
        const rx = rad * scaleX;
        const ry = rad * scaleY;
        return { left: sx - rx, top: sy - ry, width: rx * 2, height: ry * 2, isCircle: true };
      }

      if (tip.target) {
        const el = document.querySelector(tip.target);
        if (!el || el.offsetParent === null) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left - 6, top: r.top - 6, width: r.width + 12, height: r.height + 12, isCircle: false };
      }
      return null;
    }

    positionNekoArrow() {
      if (!this.nekoActive) return;
      const tips = (this.stage && this.stage.nekoTips) || [];
      const tip = tips[this.nekoStepIdx];
      if (!tip) return;

      const card = $("#neko-coach");
      const pathEl = $("#neko-arrow-path");
      const ringEl = $("#neko-target-ring");
      const spotRing = $("#neko-spot-ring");
      const pointer = $("#neko-bounce-pointer");

      const tRect = this.resolveTipRect(tip);
      if (!tRect) {
        pathEl.setAttribute("d", "");
        ringEl.setAttribute("cx", "-100");
        spotRing.style.display = "none";
        pointer.style.display = "none";
        return;
      }

      const tx = tRect.left + tRect.width / 2;
      const ty = tRect.top + tRect.height / 2;

      // Spotlight box & bouncing pointer!
      spotRing.style.display = "block";
      spotRing.style.left = `${tRect.left.toFixed(1)}px`;
      spotRing.style.top = `${tRect.top.toFixed(1)}px`;
      spotRing.style.width = `${tRect.width.toFixed(1)}px`;
      spotRing.style.height = `${tRect.height.toFixed(1)}px`;
      spotRing.style.borderRadius = tRect.isCircle ? "50%" : "14px";

      pointer.style.display = "block";
      const pointerY = tRect.top > 56 ? tRect.top - 4 : tRect.top + tRect.height + 40;
      pointer.textContent = tRect.top > 56 ? "👇" : "👆";
      pointer.style.left = `${tx.toFixed(1)}px`;
      pointer.style.top = `${pointerY.toFixed(1)}px`;

      // Auto-dock dialogue card opposite the highlighted target so it NEVER blocks it!
      const vh = window.innerHeight;
      if (ty > vh * 0.54) {
        card.style.top = "66px";
        card.style.bottom = "auto";
      } else {
        card.style.top = "auto";
        card.style.bottom = "24px";
      }

      const cRect = card.getBoundingClientRect();
      const sx = Math.max(cRect.left + 40, Math.min(cRect.right - 40, tx));
      const sy = ty < cRect.top ? cRect.top + 4 : cRect.bottom - 4;

      const angle = Math.atan2(ty - sy, tx - sx);
      const padDist = Math.min(40, Math.max(18, Math.min(tRect.width, tRect.height) * 0.35));
      const ex = tx - Math.cos(angle) * padDist;
      const ey = ty - Math.sin(angle) * padDist;
      const mx = (sx + ex) / 2 + (tx > sx ? 28 : -28);
      const my = (sy + ey) / 2;

      pathEl.setAttribute("d", `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`);
      ringEl.setAttribute("cx", tx.toFixed(1));
      ringEl.setAttribute("cy", ty.toFixed(1));
      ringEl.setAttribute("r", String(Math.min(42, Math.max(20, Math.min(tRect.width, tRect.height) * 0.36))));
    }

    syncEngine(pulseClassId = null) {
      this.engine.syncConfig(this.classes, pulseClassId);
      if (this.coop.active) {
        this.net.send({ type: "sync_config", classes: this.classes, pulseClassId });
        if (this.coop.role === 1) this.broadcastSnapshot();
      }
    }

    updateBgmUI() {
      const bgm = window.TacAudio && window.TacAudio.bgm;
      const on = !!(bgm && bgm.active);
      const hudBtn = $("#btn-bgm-toggle");
      const hudLbl = $("#hud-bgm-label");
      const titleBtn = $("#btn-title-bgm");
      const titleLbl = $("#title-bgm-label");
      if (hudBtn) hudBtn.classList.toggle("bgm-on", on);
      if (hudLbl) hudLbl.textContent = on ? "BGM 开" : "BGM 关";
      if (titleBtn) titleBtn.classList.toggle("bgm-on", on);
      if (titleLbl) {
        titleLbl.textContent = on
          ? "背景音乐：已开启（战斗栏右键切歌）"
          : "背景音乐：已关闭（点击允许开启）";
      }
    }

    updateBattleLockUI() {
      const locked = this.isLocked();
      const waveLive = !!(this.engine && this.engine.waveActive);
      document.body.classList.toggle("wave-live", waveLive);
      if (window.TacAudio && window.TacAudio.bgm) window.TacAudio.bgm.setBattleMode(waveLive);
      $("#battle-lock-mask").classList.toggle("hidden", !locked);
      if (locked) {
        this.selectedPad = null;
        this.engine.selectedPadId = null;
        this.renderPadDrawer();
      }
      this.renderRogueHud();
    }

    spendGold(amt) {
      this.gold = Math.max(0, this.gold - amt);
      window.TacAudio.coin();
      this.updateGoldHud();
      this.renderRogueHud();
    }

    addGold(amt) {
      this.gold += amt;
      this.updateGoldHud();
      this.renderRogueHud();
    }

    updateGoldHud() { $("#hud-gold").textContent = String(this.gold); }
    updateCoreHud(hp, max) { $("#hud-hp").textContent = `${hp}/${max}`; }

    hasMultiWaveRewind() {
      return !!(this.stage && this.stage.waves.length > 1 && !this.coop.active);
    }

    updateRewindHud() {
      const wrap = $("#hud-rewind-wrap");
      const val = $("#hud-rewind");
      const btn = $("#btn-rewind-wave");
      const show = this.hasMultiWaveRewind();
      if (wrap) {
        wrap.classList.toggle("hidden", !show);
        wrap.classList.toggle("low", this.rewindsLeft === 1);
        wrap.classList.toggle("empty", this.rewindsLeft <= 0);
      }
      if (val) val.textContent = `${this.rewindsLeft}/${this.maxRewinds}`;
      if (btn) {
        const canRewindLive = show && this.engine.waveActive && !this.prtsActive && this.rewindsLeft > 0 && !!this.waveStartSnapshot;
        btn.classList.toggle("hidden", !canRewindLive);
        btn.textContent = `🔄 重打本波 (${this.rewindsLeft})`;
      }
      const prtsQuick = $("#btn-prts-quick");
      if (prtsQuick) {
        const fails = (this.stage && this.failCounts[this.stage.id]) || 0;
        const canQuickPrts = !this.coop.active && !this.prtsActive && !this.engine.waveActive && fails >= 3 && !!(window.PRTS_PLANS && window.PRTS_PLANS[this.stage.id]);
        prtsQuick.classList.toggle("hidden", !canQuickPrts);
      }
    }

    captureWaveSnapshot() {
      if (!this.hasMultiWaveRewind()) return;
      const clonedClasses = {};
      for (const k of Object.keys(this.classes)) {
        clonedClasses[k] = {
          primary: [...this.classes[k].primary],
          ...(this.classes[k].targetMode ? { targetMode: this.classes[k].targetMode } : {}),
        };
      }
      this.waveStartSnapshot = {
        waveIdx: this.waveIdx,
        gold: this.gold,
        coreHp: this.engine.coreHp,
        classes: clonedClasses,
        rogueBuffs: this.engine.rogueBuffs ? { ...this.engine.rogueBuffs } : null,
        roguePicks: this.roguePicks ? [...this.roguePicks] : [],
        roguePatchCount: this.roguePatchCount || 0,
        pads: this.engine.pads.map((p) => ({
          id: p.id,
          classId: p.tower ? p.tower.classId : null,
          rally: p.tower && p.tower.rally ? { x: p.tower.rally.x, y: p.tower.rally.y } : null,
        })),
      };
    }

    rewindCurrentWave() {
      if (!this.hasMultiWaveRewind() || this.rewindsLeft <= 0 || !this.waveStartSnapshot) return;
      this.stopPrtsAutoPilot();
      this.stopPrepTimer();
      this.rewindsLeft--;
      const snap = this.waveStartSnapshot;

      const restoredClasses = {};
      for (const k of Object.keys(snap.classes)) {
        restoredClasses[k] = {
          primary: [...snap.classes[k].primary],
          ...(snap.classes[k].targetMode ? { targetMode: snap.classes[k].targetMode } : {}),
        };
      }
      this.classes = restoredClasses;
      this.gold = snap.gold;
      this.waveIdx = snap.waveIdx;
      this.roguePicks = snap.roguePicks ? [...snap.roguePicks] : [];
      this.roguePatchCount = snap.roguePatchCount || 0;
      this.currentWavePrep = [];
      if (this.replayRun && Array.isArray(this.replayRun.w)) {
        this.replayRun.w.length = this.waveIdx;
      }
      this.selectedPad = null;
      this.shieldAlertedWave = -1;

      this.engine.restoreWaveSnapshot({
        ...snap,
        classes: restoredClasses,
      });

      this.updateCoreHud(this.engine.coreHp, this.engine.maxCoreHp);
      this.updateGoldHud();
      this.updateStipendHud();
      this.updateRewindHud();
      this.updateWaveHud();
      this.updateBattleLockUI();
      this.renderRogueHud();
      this.renderAllPanels();
      this.updateStartWaveBtn();
      if (this.stage.prepSeconds > 0) this.startPrepTimer(this.stage.prepSeconds);
      window.TacAudio.deploy();
      this.showPingToast(`🔄 已回溯至第 ${this.waveIdx + 1} 波备战前（军费已全额退回至 ${this.gold}🪙，剩余 ${this.rewindsLeft}/${this.maxRewinds} 次）`);
    }

    /* ===== PRTS Auto-Pilot (After 3 Defeats on Any Stage!) ===== */
    startPrtsAutoPilot() {
      if (this.coop.active) return;
      const plan = window.PRTS_PLANS && window.PRTS_PLANS[this.stage.id];
      if (!plan) return;
      this.loadStage(this.stageIdx, false);
      this.prtsActive = true;
      this.engine.speedMul = 2;
      $("#btn-speed").textContent = "2× ▶▶";
      $("#prts-live-banner").classList.remove("hidden");
      $("#prts-live-text").textContent = "🤖 AUTO-PILOT 自动演示接管中：正在按最优 OOP 架构自动部署...";
      this.updateRewindHud();
      this.runPrtsWaveScript(0);
    }

    stopPrtsAutoPilot(toastMsg = null) {
      if (this.prtsTimer) { clearTimeout(this.prtsTimer); this.prtsTimer = null; }
      const wasActive = this.prtsActive;
      this.prtsActive = false;
      const ban = $("#prts-live-banner");
      if (ban) ban.classList.add("hidden");
      this.updateRewindHud();
      if (wasActive && toastMsg) this.showPingToast(toastMsg);
    }

    runPrtsWaveScript(wIdx) {
      if (!this.prtsActive || this.engine.ended) return;
      const stagePlan = (window.PRTS_PLANS && window.PRTS_PLANS[this.stage.id]) || {};
      const steps = stagePlan[wIdx] || [];
      let stepIdx = 0;

      const execNext = () => {
        if (!this.prtsActive || this.engine.ended) return;
        if (stepIdx >= steps.length) {
          $("#prts-live-text").textContent = `🤖 AUTO-PILOT: 第 ${wIdx + 1} 波部署完成，启动迎战！`;
          this.prtsTimer = setTimeout(() => {
            if (!this.prtsActive || this.engine.ended) return;
            this.shieldAlertedWave = wIdx; // PRTS handles EMP cleanly without interrupting modal
            this.launchCurrentWave();
          }, 550);
          return;
        }
        const act = steps[stepIdx++];
        if (act.msg) $("#prts-live-text").textContent = act.msg;

        if (act.op === "setClass" && this.classes[act.classId]) {
          this.activeClassId = act.classId;
          this.classes[act.classId].primary = [...act.primary];
          this.syncEngine(act.classId);
          this.renderAllPanels();
        } else if (act.op === "override" && window.CLASS_SCHEMAS[act.classId]) {
          this.activeClassId = act.classId;
          this.classes[act.classId] = { primary: [...act.primary] };
          this.syncEngine(act.classId);
          this.renderAllPanels();
        } else if (act.op === "sell") {
          const pad = this.engine.pads.find((p) => p.id === act.padId);
          if (pad && pad.tower) {
            const val = Math.round(window.CLASS_SCHEMAS[pad.tower.classId].cost * 0.5);
            this.engine.sellOnPad(pad.id);
            if (this.stage.hasEconomy) this.addGold(val);
            this.syncEngine();
            this.renderAllPanels();
          }
        } else if (act.op === "deploy") {
          const sch = window.CLASS_SCHEMAS[act.classId];
          if (sch) {
            const cost = this.stage.hasEconomy ? sch.cost : 0;
            if (cost > 0 && this.gold >= cost) this.spendGold(cost);
            this.activeClassId = act.classId;
            this.engine.deployOnPad(act.padId, act.classId, false);
            this.syncEngine(act.classId);
            this.renderAllPanels();
          }
        } else if (act.op === "rally") {
          this.engine.setBarracksRally(act.padId, act.x, act.y, false);
        }
        this.prtsTimer = setTimeout(execNext, 650);
      };

      this.prtsTimer = setTimeout(execNext, 420);
    }

    /* ===== Stage 7 Ending MV Controls ===== */
    openEndingMV() {
      this.hideNeko();
      if (window.TacAudio && window.TacAudio.bgm) window.TacAudio.bgm.pauseForMv();
      $("#mv-overlay").classList.add("active");
      if (this.mvPlayer) this.mvPlayer.start();
    }

    closeEndingMV() {
      if (this.mvPlayer) this.mvPlayer.stop();
      $("#mv-overlay").classList.remove("active");
      if (window.TacAudio && window.TacAudio.bgm) window.TacAudio.bgm.resumeAfterMv();
    }

    waveHasShieldedEnemies(wIdx) {
      if (!this.stage || !this.stage.waves[wIdx]) return false;
      return this.stage.waves[wIdx].spawns.some((sp) => {
        const et = window.ENEMY_TYPES[sp.type];
        return et && (et.shield || 0) > 0;
      });
    }

    updateWaveHud() {
      $("#hud-wave").textContent = this.stage.isEndless
        ? `∞ · W${this.waveIdx + 1}`
        : `${this.waveIdx + 1}/${this.stage.waves.length}`;
      const radar = $("#wave-radar");
      const curWave = this.stage.waves[this.waveIdx];
      const nextWave = this.stage.waves[this.waveIdx + 1];
      if (!curWave) { radar.innerHTML = ""; return; }

      const renderWaveGroup = (wave, label, isNext) => {
        const counts = new Map();
        wave.spawns.forEach((s) => counts.set(s.type, (counts.get(s.type) || 0) + s.count));
        const items = Array.from(counts.entries())
          .map(([k, cnt]) => {
            const et = window.ENEMY_TYPES[k] || {};
            const title = `${et.name || k}：${et.tip || ""}`;
            return `<span class="radar-item ${isNext ? "next-wave-item" : ""}" title="${title}">${et.ico || "●"}×${cnt}</span>`;
          })
          .join("");
        return `<span class="radar-grp"><span class="radar-lbl ${isNext ? "next" : ""}">${label}</span>${items}</span>`;
      };

      let html = renderWaveGroup(curWave, "本波", false);
      if (nextWave) html += renderWaveGroup(nextWave, "下波", true);
      else if (this.stage.waves.length > 1) html += `<span class="radar-grp"><span class="radar-lbl next">最终波</span></span>`;
      radar.innerHTML = html;
      this.renderMainCode();
    }

    updateStartWaveBtn() {
      const btn = $("#btn-start-wave");
      if (this.engine.waveActive) {
        btn.disabled = true;
        btn.textContent = this.stage.lockInWave ? `🔒 WAVE ${this.waveIdx + 1} LIVE` : `⚔️ WAVE ${this.waveIdx + 1} LIVE`;
      } else if (this.coop.active) {
        btn.disabled = false;
        const mine = this.coop.ready[this.coop.role];
        btn.textContent = mine ? "✔ 已就绪（等待队友）" : `✔ 准备就绪 · 第 ${this.waveIdx + 1} 波`;
      } else {
        btn.disabled = false;
        btn.textContent = `▶ 开始第 ${this.waveIdx + 1} 波`;
      }
    }

    startPrepTimer(seconds) {
      this.stopPrepTimer();
      this.prepTimeLeft = seconds;
      this.lastTickSec = Math.ceil(seconds);
      this.updateTimerVisual(seconds);
      this.updateStartWaveBtn();

      let lastTs = performance.now();
      this.prepTimerId = setInterval(() => {
        if (this.engine.ended || this.engine.waveActive) { this.stopPrepTimer(); return; }
        const now = performance.now();
        this.prepTimeLeft = Math.max(0, this.prepTimeLeft - (now - lastTs) / 1000);
        lastTs = now;
        const sec = Math.ceil(this.prepTimeLeft);
        if (sec !== this.lastTickSec && sec > 0 && sec <= 5) window.TacAudio.tick(sec <= 3);
        this.lastTickSec = sec;
        this.updateTimerVisual(seconds);

        if (this.prepTimeLeft <= 0) {
          this.stopPrepTimer();
          this.launchCurrentWave();
        }
      }, 150);
    }

    stopPrepTimer() {
      if (this.prepTimerId) { clearInterval(this.prepTimerId); this.prepTimerId = null; }
    }

    updateTimerVisual(total = this.stage.prepSeconds || 120) {
      const sec = Math.ceil(this.prepTimeLeft);
      $("#hud-timer").textContent = `${sec}s`;
      $("#hud-timer-fill").style.width = `${Math.max(0, Math.min(100, (this.prepTimeLeft / total) * 100))}%`;
      $("#hud-timer-wrap").classList.toggle("urgent", sec > 0 && sec <= 10);
    }

    launchCurrentWave() {
      this.stopPrepTimer();
      this.prepTimeLeft = 0;
      this.updateTimerVisual();
      if (!this.waveStartSnapshot || this.waveStartSnapshot.waveIdx !== this.waveIdx) {
        this.captureWaveSnapshot();
      }
      if (this.replayRun && !this.coop.active) {
        const cfg = {};
        for (const [cid, val] of Object.entries(this.classes)) {
          if (!val || !Array.isArray(val.primary)) continue;
          cfg[cid] = { p: [...val.primary] };
          if (val.targetMode) cfg[cid].t = val.targetMode;
        }
        this.replayRun.w[this.waveIdx] = {
          pr: [...this.currentWavePrep],
          c: cfg,
          dr: [],
        };
        this.currentWavePrep = [];
      }
      if (this.coop.active && this.coop.role === 1) {
        this.coop.ready = { 1: false, 2: false };
        this.updateCoopHud();
        this.net.send({ type: "wave_start", waveIdx: this.waveIdx });
      }
      this.engine.startWave(this.waveIdx);
      this.updateBattleLockUI();
      this.updateStartWaveBtn();
      this.updateRewindHud();
    }

    handleWaveClear(clearedIdx) {
      this.waveIdx = clearedIdx + 1;
      this.shieldAlertedWave = -1;
      this.updateBattleLockUI();
      if (this.stage.hasEconomy) {
        const stipend = this.getWaveStipend(clearedIdx);
        if (stipend > 0) {
          this.addGold(stipend);
          window.TacAudio.coin();
          const nextAmt = this.waveIdx < this.stage.waves.length - 1 ? this.getWaveStipend(this.waveIdx) : 0;
          this.showPingToast(nextAmt > 0 ? `🪙 军费到账 +${stipend}！（下波将发 +${nextAmt}）` : `🪙 最终波决战军费到账 +${stipend}！`);
        }
        this.updateStipendHud();
      }
      this.updateWaveHud();
      this.updateRewindHud();
      if (this.replayRun && !this.coop.active) {
        const cfg = {};
        for (const [cid, val] of Object.entries(this.classes)) {
          if (!val || !Array.isArray(val.primary)) continue;
          cfg[cid] = { p: [...val.primary] };
          if (val.targetMode) cfg[cid].t = val.targetMode;
        }
        this.replayRun.w[this.waveIdx] = {
          pr: [...this.currentWavePrep],
          c: cfg,
          dr: [],
        };
        this.currentWavePrep = [];
      }
      if (this.coop.active && this.coop.role === 1) {
        this.coop.ready = { 1: false, 2: false };
        this.updateCoopHud();
        this.net.send({ type: "wave_clear", nextWaveIdx: this.waveIdx });
      }
      if (this.prtsActive) {
        this.updateStartWaveBtn();
        this.runPrtsWaveScript(this.waveIdx);
        return;
      }
      if (this.stage.isEndless) {
        this.saveEndlessBest(clearedIdx + 1);
        this.renderRogueHud();
        this.renderTitlePicker();
        this.openRogueDraft(clearedIdx + 1);
        return;
      }
      this.captureWaveSnapshot();
      if (this.stage.prepSeconds > 0 && (!this.coop.active || this.coop.role === 1)) {
        this.startPrepTimer(this.stage.prepSeconds);
      } else {
        this.updateStartWaveBtn();
      }
    }

    /* ==================== Render Interactive Code IDE ==================== */
    renderAllPanels() {
      this.renderTree();
      this.renderBlueprint();
      this.renderPalette();
      this.renderMainCode();
      this.renderPadDrawer();
    }

    /* 1. OOP Inheritance Tree Navigator */
    renderTree() {
      const unlocked = new Set(this.stage.unlockedClasses || ["archer"]);
      const baseList = window.BASE_CLASSES.filter((id) => unlocked.has(id));
      const activeFamily = getBaseFamily(this.activeClassId);

      const baseRow = $("#tree-base-row");
      baseRow.style.gridTemplateColumns = `repeat(${Math.min(4, Math.max(1, baseList.length))}, 1fr)`;
      baseRow.innerHTML = baseList
        .map((bid) => {
          const s = window.CLASS_SCHEMAS[bid];
          const famCount = this.engine.pads.filter((p) => p.tower && getBaseFamily(p.tower.classId) === bid).length;
          const isExact = this.activeClassId === bid;
          const isFam = activeFamily === bid;
          const actCls = isExact ? (s.damageType === "magic" ? "active-magic" : "active") : isFam ? "family-open" : "";
          const badge = s.damageType === "magic" ? `<span class="tn-badge b-magic">法</span>` : `<span class="tn-badge b-phys">物</span>`;
          return `
            <button class="tree-node ${actCls}" data-tree-cls="${bid}">
              <span class="tn-top">${FAMILY_SVG[bid] || s.ico} ${s.short} ${badge}</span>
              <span class="tn-sub">${s.cn}(${famCount})</span>
            </button>`;
        })
        .join("");

      baseRow.querySelectorAll("[data-tree-cls]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this.isLocked()) return;
          this.activeClassId = btn.dataset.treeCls;
          window.TacAudio.snap();
          this.renderTree();
          this.renderBlueprint();
          this.renderPalette();
        });
      });

      const famSch = window.CLASS_SCHEMAS[activeFamily];
      const subs = (famSch.children || []).filter((id) => unlocked.has(id));
      const subWrap = $("#tree-sub-wrap");
      subWrap.classList.toggle("hidden", subs.length === 0);
      if (subs.length > 0) {
        $("#tree-sub-lbl").textContent = `└─ ${famSch.short} 的继承子类（默认共享 super().on_fire · 支持 ✂️ 重写 Override）`;
        const subRow = $("#tree-sub-row");
        subRow.innerHTML = subs
          .map((sid) => {
            const s = window.CLASS_SCHEMAS[sid];
            const cnt = this.engine.pads.filter((p) => p.tower && p.tower.classId === sid).length;
            const act = sid === this.activeClassId ? "active" : "";
            const isOv = this.isSubclassOverridden(sid);
            return `
              <button class="sub-node ${act} ${isOv ? "is-overridden" : ""}" data-tree-cls="${sid}">
                <span>${s.ico} ${s.short}${cnt ? `(${cnt})` : ""}</span>
                <span class="sn-role">${s.role}</span>
                ${isOv ? `<span class="sn-ov" title="已重写 on_fire()">✂️重写</span>` : ""}
              </button>`;
          })
          .join("");
        subRow.querySelectorAll("[data-tree-cls]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (this.isLocked()) return;
            this.activeClassId = btn.dataset.treeCls;
            window.TacAudio.snap();
            this.renderTree();
            this.renderBlueprint();
            this.renderPalette();
          });
        });
      }
    }

    /* 2. Interactive blueprint.py Code View OR Classic Tactical Card View */
    renderBlueprint() {
      const sch = window.CLASS_SCHEMAS[this.activeClassId];
      const parentSch = sch.parent ? window.CLASS_SCHEMAS[sch.parent] : null;
      const baseId = parentSch ? parentSch.id : sch.id;
      const isOverridden = this.isSubclassOverridden(this.activeClassId);
      const activePrimary = isOverridden
        ? this.classes[this.activeClassId].primary
        : ((this.classes[baseId] && this.classes[baseId].primary) || []);

      const exactCount = this.engine.pads.filter((p) => p.tower && p.tower.classId === this.activeClassId).length;
      const famCount = this.engine.pads.filter((p) => p.tower && getBaseFamily(p.tower.classId) === baseId).length;
      const isMagic = sch.damageType === "magic";
      const canSetTarget = this.stage && this.stage.id >= 3 && baseId !== "barracks" && (!parentSch || isOverridden);
      const curTargetMode = this.getEffectiveTargetMode(this.activeClassId);
      const targetOptsHtml = (window.TARGET_MODES || [])
        .map((tm) => `<option value="${tm.id}" ${tm.id === curTargetMode ? "selected" : ""}>${this.viewMode === "card" ? tm.label : `${tm.code} (${tm.label})`}</option>`)
        .join("");

      $("#bp-inst-badge").textContent = parentSch ? `本子类 ${exactCount} 座` : `家族共 ${famCount} 座`;

      const body = $("#bp-code-body");

      if (this.viewMode === "card") {
        /* ===== Classic Tactical Card Mode (Game-First Visual Clarity) ===== */
        $("#bp-file-name").textContent = `${sch.ico} ${sch.cn} · ${sch.short}`;
        const dmgBadge = isMagic
          ? `<span class="cv-pill p-magic">🔮 法术伤害 · 无视物甲</span>`
          : `<span class="cv-pill p-phys">⚔️ 物理伤害 · 克紫晶魔偶</span>`;
        const inheritBadge = parentSch
          ? (isOverridden
              ? `<span class="cv-pill p-ov">✂️ 已重写 on_fire (Override)</span>`
              : `<span class="cv-pill p-sub">🧬 继承自 ${parentSch.cn}</span>`)
          : `<span class="cv-pill">基础父类</span>`;
        const costBadge = this.stage.hasEconomy ? `<span class="cv-pill">🪙 ${sch.cost}</span>` : "";

        let fireContent = "";
        if (parentSch && !isOverridden) {
          const pills = activePrimary
            .map((cid) => {
              const c = cid && window.CHIPS[cid];
              return c ? `<span class="super-pill">${CHIP_SVG[cid] || c.ico} ${c.label}</span>` : `<span class="super-pill">—</span>`;
            })
            .join("");
          fireContent = `
            <div class="cv-inherit-bar">
              <div class="super-mirror" style="margin-left:0;">${pills}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn-jump-parent" id="btn-jump-parent" data-parent="${parentSch.id}">↗ 改父类 ${parentSch.cn}</button>
                <button class="btn-override" id="btn-enable-override" title="脱离父类，为本子类单独定制攻击循环 (Method Override)">重写 on_fire()</button>
              </div>
            </div>`;
        } else {
          const revertHtml = parentSch && isOverridden
            ? `<button class="btn-revert-super" id="btn-revert-override" title="取消重写，恢复自动同步父类">↩ 恢复继承 ${parentSch.cn}</button>`
            : "";
          fireContent = `
            <div class="cv-socket-row" id="cls-primary-row">
              ${activePrimary.map((cid, i) => this.renderSocketHtml(cid, i, true)).join("")}
              ${revertHtml}
            </div>`;
        }

        const targetBarHtml = canSetTarget
          ? `<div class="cv-target-bar">
              <span>寻敌策略 · target_mode</span>
              <select id="bp-target-select" class="target-mode-select" title="编程切换该类炮台的优先锁定目标">${targetOptsHtml}</select>
            </div>`
          : "";

        const skillCardHtml = parentSch
          ? `<div class="cv-skill-card"><span class="cv-skill-ico">${sch.skillIco}</span><div class="cv-skill-info"><strong>${sch.skillName}</strong><small>${sch.skillDesc}</small></div></div>`
          : `<div class="cv-skill-card empty-skill"><span class="cv-skill-ico">—</span><div class="cv-skill-info"><strong>基础兵种无专属特技</strong><small>${sch.skillDesc}</small></div></div>`;

        body.className = "card-view-body";
        body.innerHTML = `
          <div class="cv-attr-row">
            ${dmgBadge}
            ${inheritBadge}
            <span class="cv-pill">射程 ${sch.range}</span>
            ${costBadge}
          </div>
          ${targetBarHtml}
          <div class="cv-section" id="bp-line-fire">
            <div class="cv-sec-head">
              <span class="cv-sec-title">攻击循环 · on_fire</span>
              <span class="cv-sec-sub">${parentSch ? (isOverridden ? "本子类独立配置（不再跟随父类）" : `自动同步父类 ${parentSch.cn}`) : sch.primaryMethod.hint}</span>
            </div>
            ${fireContent}
          </div>
          <div class="cv-section" id="bp-line-skill">
            <div class="cv-sec-head">
              <span class="cv-sec-title">专属技能 · unique_skill</span>
              <span class="cv-sec-sub">${parentSch ? "子类独有特技" : "基础类留空"}</span>
            </div>
            ${skillCardHtml}
          </div>`;

        const tSel = body.querySelector("#bp-target-select");
        if (tSel) tSel.addEventListener("change", () => this.setTargetMode(this.activeClassId, tSel.value));

        const jumpBtn = body.querySelector("#btn-jump-parent");
        if (jumpBtn) {
          jumpBtn.addEventListener("click", () => {
            if (this.isLocked()) return;
            this.activeClassId = jumpBtn.dataset.parent;
            window.TacAudio.snap();
            this.renderTree();
            this.renderBlueprint();
            this.renderPalette();
          });
        }
        const ovBtn = body.querySelector("#btn-enable-override");
        if (ovBtn) ovBtn.addEventListener("click", () => this.enableSubclassOverride(this.activeClassId));
        const revBtn = body.querySelector("#btn-revert-override");
        if (revBtn) revBtn.addEventListener("click", () => this.revertSubclassOverride(this.activeClassId));
        if (!parentSch || isOverridden) {
          this.bindSocketEvents(body.querySelector("#cls-primary-row"));
        }
        this.updateCodeStatusText();
        return;
      }

      /* ===== Interactive Python Code Mode (Education-First IDE View) ===== */
      body.className = "ide-code-body";
      $("#bp-file-name").textContent = `${sch.short.toLowerCase()}.py`;
      const dmgSpan = `<span class="${isMagic ? "syn-str-magic" : "syn-str-phys"}">"${sch.damageType}"</span>`;
      const dmgCmt = isMagic ? "🔮 法术建筑 · 无视物甲" : "⚔️ 物理建筑 · 克紫晶魔偶";

      let html = "";
      html += `
        <div class="code-line dim-line">
          <span class="ln">01</span>
          <span class="code-txt"><span class="syn-kw">class</span> <span class="syn-cls">Character</span>:  <span class="syn-cmt"># 顶层基类 (on_fire &amp; unique_skill)</span></span>
        </div>`;

      const parentName = parentSch ? parentSch.short : "Character";
      const clsCmt = parentSch
        ? (isOverridden ? `# ✂️ 继承 ${parentSch.short}，并重写(Override)了 on_fire()` : `# 🧬 继承 ${parentSch.short}，复用其 on_fire()`)
        : `# ${sch.cn} 基础父类`;
      html += `
        <div class="code-line">
          <span class="ln">02</span>
          <span class="code-txt"><span class="syn-kw">class</span> <span class="syn-cls">${sch.short}</span>(<span class="syn-cls">${parentName}</span>):  <span class="syn-cmt">${clsCmt}</span></span>
        </div>`;

      html += `
        <div class="code-line">
          <span class="ln">03</span>
          <span class="code-txt">    damage_type = ${dmgSpan}  <span class="syn-cmt"># ${dmgCmt}</span></span>
        </div>`;

      if (canSetTarget) {
        html += `
          <div class="code-line">
            <span class="ln">04</span>
            <span class="code-txt">    target_mode = <select id="bp-target-select" class="target-mode-select">${targetOptsHtml}</select>  <span class="syn-cmt"># 寻敌锁定策略</span></span>
          </div>`;
      }

      const lnBase = canSetTarget ? 5 : 4;
      const fireHeadCmt = parentSch
        ? (isOverridden
            ? `<span class="syn-cmt"># Override: 覆盖父类方法</span> <button class="btn-revert-super" id="btn-revert-override">↩ 恢复 super()</button>`
            : `<span class="syn-cmt"># 继承父类循环指令</span>`)
        : `<span class="syn-cmt"># ${sch.primaryMethod.hint}</span>`;
      html += `
        <div class="code-line" id="bp-line-fire">
          <span class="ln">${String(lnBase).padStart(2, "0")}</span>
          <span class="code-txt">    <span class="syn-kw">def</span> <span class="syn-fn">on_fire</span>(<span class="syn-self">self</span>):  ${fireHeadCmt}</span>
        </div>`;

      if (parentSch && !isOverridden) {
        const pills = activePrimary
          .map((cid) => {
            const c = cid && window.CHIPS[cid];
            return c ? `<span class="super-pill">${CHIP_SVG[cid] || c.ico} ${c.code}</span>` : `<span class="super-pill">—</span>`;
          })
          .join("");
        html += `
          <div class="code-line code-line-slots">
            <span class="ln">${String(lnBase + 1).padStart(2, "0")}</span>
            <span class="code-txt">        <span class="syn-kw">super</span>().<span class="syn-fn">on_fire</span>() <span class="super-mirror">${pills} <button class="btn-jump-parent" id="btn-jump-parent" data-parent="${parentSch.id}">↗ 改父类</button> <button class="btn-override" id="btn-enable-override" title="覆盖父类 on_fire()，为本子类单独写攻击循环">重写 Override</button></span></span>
          </div>`;
      } else {
        const socketsHtml = activePrimary.map((cid, i) => this.renderSocketHtml(cid, i, false)).join("");
        html += `
          <div class="code-line code-line-slots">
            <span class="ln">${String(lnBase + 1).padStart(2, "0")}</span>
            <div class="inline-socket-row" id="cls-primary-row">${socketsHtml}</div>
          </div>`;
      }

      const skillHeadCmt = parentSch ? `# 子类重写专属技能：${sch.skillName}` : `# 基础类留空，交给继承子类重写`;
      html += `
        <div class="code-line" id="bp-line-skill">
          <span class="ln">${String(lnBase + 2).padStart(2, "0")}</span>
          <span class="code-txt">    <span class="syn-kw">def</span> <span class="syn-fn">unique_skill</span>(<span class="syn-self">self</span>):  <span class="syn-cmt">${skillHeadCmt}</span></span>
        </div>`;

      if (parentSch) {
        html += `
          <div class="code-line">
            <span class="ln">${String(lnBase + 3).padStart(2, "0")}</span>
            <span class="code-txt">        <span class="skill-override-box">${sch.skillIco} ${sch.skillCode}</span></span>
          </div>
          <div class="code-line dim-line">
            <span class="ln">${String(lnBase + 4).padStart(2, "0")}</span>
            <span class="code-txt">        <span class="syn-cmt"># 效果：${sch.skillDesc}</span></span>
          </div>`;
      } else {
        html += `
          <div class="code-line dim-line">
            <span class="ln">${String(lnBase + 3).padStart(2, "0")}</span>
            <span class="code-txt">        <span class="syn-kw">pass</span>  <span class="syn-cmt"># ${sch.skillDesc}</span></span>
          </div>`;
      }

      body.innerHTML = html;

      const tSelCode = body.querySelector("#bp-target-select");
      if (tSelCode) tSelCode.addEventListener("change", () => this.setTargetMode(this.activeClassId, tSelCode.value));

      const jumpBtn = body.querySelector("#btn-jump-parent");
      if (jumpBtn) {
        jumpBtn.addEventListener("click", () => {
          if (this.isLocked()) return;
          this.activeClassId = jumpBtn.dataset.parent;
          window.TacAudio.snap();
          this.renderTree();
          this.renderBlueprint();
          this.renderPalette();
        });
      }
      const ovBtn = body.querySelector("#btn-enable-override");
      if (ovBtn) ovBtn.addEventListener("click", () => this.enableSubclassOverride(this.activeClassId));
      const revBtn = body.querySelector("#btn-revert-override");
      if (revBtn) revBtn.addEventListener("click", () => this.revertSubclassOverride(this.activeClassId));
      if (!parentSch || isOverridden) {
        this.bindSocketEvents(body.querySelector("#cls-primary-row"));
      }
      this.updateCodeStatusText();
    }

    renderSocketHtml(chipId, idx, cardStyle = false) {
      const styleCls = cardStyle ? "socket-card" : "";
      if (!chipId || !window.CHIPS[chipId]) {
        return `<div class="socket ${styleCls}" data-idx="${idx}"><span class="socket-idx">${idx + 1}</span><span class="mono-dim">${cardStyle ? "空槽" : "拖入芯片"}</span></div>`;
      }
      const c = window.CHIPS[chipId];
      return `
        <div class="socket filled ${styleCls} ${c.cls}" draggable="true" data-idx="${idx}" data-chip="${chipId}">
          <span class="socket-idx">${idx + 1}</span>
          <button class="socket-del" data-del="1" title="删除">×</button>
          <span class="socket-ico">${CHIP_SVG[chipId] || c.ico}</span>
          <span class="socket-code">${cardStyle ? c.label : c.code}</span>
        </div>`;
    }

    bindSocketEvents(container) {
      if (!container) return;
      container.querySelectorAll(".socket").forEach((el) => {
        const idx = Number(el.dataset.idx);
        const chipId = el.dataset.chip || null;

        if (chipId) {
          el.addEventListener("dragstart", (ev) => {
            if (this.isLocked()) { ev.preventDefault(); return; }
            this.dragging = { chipId, fromZone: "primary", fromIdx: idx };
            ev.dataTransfer.setData("text/plain", `chip:${chipId}:primary:${idx}`);
            this.highlightValidZones(chipId);
            this.updateCodeStatusText();
          });
          el.addEventListener("dragend", () => this.clearDragState());
        }

        const delBtn = el.querySelector("[data-del]");
        if (delBtn) {
          delBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (this.isLocked()) return;
            this.classes[this.activeClassId].primary[idx] = null;
            window.TacAudio.remove();
            this.syncEngine(this.activeClassId);
            this.renderBlueprint();
          });
        }

        el.addEventListener("dragover", (ev) => {
          if (this.isLocked()) return;
          const dragChip = this.dragging ? this.dragging.chipId : null;
          if (dragChip && !this.canDropInPrimary(dragChip)) return;
          ev.preventDefault();
          el.classList.add("drag-over");
          $("#ide-blueprint").classList.add("previewing");
          if (dragChip && (!this.hoverPreview || this.hoverPreview.idx !== idx)) {
            this.hoverPreview = { idx, chipId: dragChip };
            this.updateCodeStatusText();
          }
        });

        el.addEventListener("dragleave", () => {
          el.classList.remove("drag-over");
          if (this.hoverPreview && this.hoverPreview.idx === idx) {
            this.hoverPreview = null;
            $("#ide-blueprint").classList.remove("previewing");
            this.updateCodeStatusText();
          }
        });

        el.addEventListener("drop", (ev) => {
          ev.preventDefault();
          el.classList.remove("drag-over");
          if (this.isLocked()) { this.clearDragState(); return; }

          let droppedChip = this.dragging ? this.dragging.chipId : null;
          let fromZone = this.dragging ? this.dragging.fromZone : null;
          let fromIdx = this.dragging ? this.dragging.fromIdx : null;

          const raw = ev.dataTransfer.getData("text/plain");
          if (!droppedChip && raw && raw.startsWith("chip:")) {
            const parts = raw.split(":");
            droppedChip = parts[1];
            fromZone = parts[2] || null;
            fromIdx = parts[3] !== undefined && parts[3] !== "" ? Number(parts[3]) : null;
          }

          if (!droppedChip || !this.canDropInPrimary(droppedChip)) {
            this.clearDragState();
            return;
          }

          const arr = this.classes[this.activeClassId].primary;
          if (fromZone === "primary" && fromIdx !== null) {
            if (fromIdx === idx) { this.clearDragState(); return; }
            const existing = arr[idx];
            arr[idx] = droppedChip;
            arr[fromIdx] = existing;
          } else {
            arr[idx] = droppedChip;
          }

          window.TacAudio.snap();
          this.clearDragState();
          this.syncEngine(this.activeClassId);
          this.renderBlueprint();
        });
      });
    }

    /* 2b. Chip Palette directly beneath blueprint.py */
    renderPalette() {
      const box = $("#chip-palette");
      const titleEl = $("#chip-bar-title");
      const sch = window.CLASS_SCHEMAS[this.activeClassId];
      const isOv = this.isSubclassOverridden(this.activeClassId);
      const pSch = sch.parent ? window.CLASS_SCHEMAS[sch.parent] : null;
      const rawChips = isOv && pSch
        ? (pSch.primaryMethod.chipPalette || [])
        : (sch.primaryMethod.chipPalette || []);
      const curStageId = (this.stage && this.stage.id) || 1;
      const classChips = rawChips.filter((cid) => {
        const c = window.CHIPS[cid];
        return c && (!c.minStage || curStageId >= c.minStage);
      });

      if (classChips.length === 0 && pSch) {
        titleEl.textContent = `子类继承模式（${sch.short} → super().on_fire()）`;
        box.innerHTML = `<span class="mono-dim">自动同步父类 ${pSch.short} · 点上方「↗ 改父类」改全家族，或点「重写 Override」单独定制本子类！</span>`;
        return;
      }

      titleEl.textContent = this.viewMode === "card"
        ? `芯片库 (${sch.cn}${isOv ? " · 重写" : ""}) · 按住拖入上方攻击槽`
        : `CHIPS (${sch.short}${isOv ? " · Override" : ""}) · 按住拖入上方代码槽`;
      box.innerHTML = classChips
        .map((cid) => {
          const c = window.CHIPS[cid];
          const lbl = this.viewMode === "card" ? c.label : c.code;
          return `<div class="drag-chip ${c.cls}" draggable="true" data-chip="${cid}">${CHIP_SVG[cid] || `<span>${c.ico}</span>`}<span>${lbl}</span><span class="p-sub">${c.sub}</span></div>`;
        })
        .join("");

      box.querySelectorAll(".drag-chip").forEach((el) => {
        const chipId = el.dataset.chip;
        el.addEventListener("dragstart", (ev) => {
          if (this.isLocked()) { ev.preventDefault(); return; }
          this.dragging = { chipId, fromZone: null, fromIdx: null };
          ev.dataTransfer.setData("text/plain", `chip:${chipId}::`);
          this.highlightValidZones(chipId);
          this.updateCodeStatusText();
        });
        el.addEventListener("dragend", () => this.clearDragState());
      });
    }

    /* 3. main.py Interactive Instance List OR Tactical Pad Quick-Bar */
    renderMainCode() {
      const box = $("#main-code-list");
      const pads = this.engine.pads || [];
      const deployedCount = pads.filter((p) => p.tower).length;
      $("#main-inst-badge").textContent = this.viewMode === "card" ? `已部署 ${deployedCount}/${pads.length}` : `实例 ${deployedCount}/${pads.length}`;
      $("#main-tab-title").textContent = this.viewMode === "card" ? "战场高台部署" : "main.py";
      $("#main-tab-hint").textContent = this.viewMode === "card" ? "点击地图或下方高台按钮" : "点地图高台或下方 pad 行部署";

      if (this.viewMode === "card") {
        const pills = pads
          .map((pad) => {
            const isSel = this.selectedPad && this.selectedPad.id === pad.id;
            if (pad.tower) {
              const s = window.CLASS_SCHEMAS[pad.tower.classId];
              return `<button class="pad-q-pill ${isSel ? "selected" : ""}" data-pad-id="${pad.id}">#${pad.id + 1} ${s.ico}${s.cn}</button>`;
            }
            return `<button class="pad-q-pill empty ${isSel ? "selected" : ""}" data-pad-id="${pad.id}">#${pad.id + 1} +空位</button>`;
          })
          .join("");
        box.className = "card-pad-hint";
        box.innerHTML = `<div class="pad-quick-pills">${pills}</div>`;
        box.querySelectorAll("[data-pad-id]").forEach((btn) => {
          const pid = Number(btn.dataset.padId);
          btn.addEventListener("mouseenter", () => { this.engine.hoverPadId = pid; });
          btn.addEventListener("mouseleave", () => { if (this.engine.hoverPadId === pid) this.engine.hoverPadId = null; });
          btn.addEventListener("click", () => {
            if (this.isLocked()) return;
            const pad = this.engine.pads.find((p) => p.id === pid);
            if (!pad) return;
            this.engine.selectedPadId = pad.id;
            this.engine.stagePadInteracted = true;
            this.handlePadSelect(pad);
          });
        });
        return;
      }

      box.className = "main-code-list";
      let html = `
        <div class="code-line dim-line">
          <span class="ln">01</span>
          <span class="code-txt"><span class="syn-kw">def</span> <span class="syn-fn">main</span>():  <span class="syn-cmt"># 1. 创建实例对象（点行部署/切换）</span></span>
        </div>`;

      pads.forEach((pad, idx) => {
        const ln = String(idx + 2).padStart(2, "0");
        const isSel = this.selectedPad && this.selectedPad.id === pad.id;
        const isHov = this.hoveredPadId === pad.id;
        const ownerTag = this.coop.active ? `[P${pad.owner}] ` : "";

        if (pad.tower) {
          const s = window.CLASS_SCHEMAS[pad.tower.classId];
          const cmtCls = s.damageType === "magic" ? "c-magic" : "c-phys";
          const kindTag = s.damageType === "magic" ? "法术" : "物理";
          html += `
            <div class="main-pad-line ${isSel ? "pad-selected" : ""} ${isHov ? "pad-hovered" : ""}" data-pad-id="${pad.id}">
              <span class="ln">${ln}</span>
              <span class="code-txt">    pad${pad.id + 1} = <span class="syn-cls">${s.short}</span>()</span>
              <span class="pad-live-pill"></span>
              <span class="pad-comment ${cmtCls}"># ${ownerTag}${s.ico}${s.cn}·${kindTag}</span>
            </div>`;
        } else {
          html += `
            <div class="main-pad-line ${isSel ? "pad-selected" : ""} ${isHov ? "pad-hovered" : ""}" data-pad-id="${pad.id}">
              <span class="ln">${ln}</span>
              <span class="code-txt">    pad${pad.id + 1} = <span class="syn-kw">None</span></span>
              <span class="pad-comment"># ${ownerTag}+ 点击部署</span>
            </div>`;
        }
      });

      const activePads = pads.filter((p) => p.tower).map((p) => `pad${p.id + 1}`).join(", ");
      const loopLn1 = String(pads.length + 2).padStart(2, "0");
      const loopLn2 = String(pads.length + 3).padStart(2, "0");
      html += `
        <div class="code-line dim-line" id="main-loop-line">
          <span class="ln">${loopLn1}</span>
          <span class="code-txt">    <span class="syn-kw">while</span> <span class="syn-arg">wave_active</span>:  <span class="syn-cmt"># 2. 战斗主循环：每帧并发轮询，CD 就绪即开火</span></span>
        </div>
        <div class="code-line dim-line">
          <span class="ln">${loopLn2}</span>
          <span class="code-txt">        <span class="syn-kw">for</span> t <span class="syn-kw">in</span> [${activePads}]: t.<span class="syn-fn">tick</span>()</span>
        </div>`;

      box.innerHTML = html;

      box.querySelectorAll(".main-pad-line[data-pad-id]").forEach((row) => {
        const pid = Number(row.dataset.padId);
        row.addEventListener("mouseenter", () => {
          this.engine.hoverPadId = pid;
        });
        row.addEventListener("mouseleave", () => {
          if (this.engine.hoverPadId === pid) this.engine.hoverPadId = null;
        });
        row.addEventListener("click", () => {
          if (this.isLocked()) return;
          const pad = this.engine.pads.find((p) => p.id === pid);
          if (!pad) return;
          this.engine.selectedPadId = pad.id;
          this.engine.stagePadInteracted = true;
          this.handlePadSelect(pad);
        });
      });
    }

    handlePadHover(padId) {
      this.hoveredPadId = padId;
      document.querySelectorAll(".main-pad-line[data-pad-id]").forEach((row) => {
        row.classList.toggle("pad-hovered", padId !== null && Number(row.dataset.padId) === padId);
      });
    }

    handlePadSelect(pad) {
      if (this.isLocked()) {
        this.selectedPad = null;
        this.engine.selectedPadId = null;
        return;
      }
      this.selectedPad = pad;
      if (pad) {
        window.TacAudio.snap();
        if (pad.tower && this.stage.unlockedClasses.length > 1) {
          this.activeClassId = pad.tower.classId;
          this.renderTree();
          this.renderBlueprint();
          this.renderPalette();
        }
      }
      this.renderMainCode();
      this.renderPadDrawer();
    }

    /* 0. TOP Pad Switcher / Deploy / Barracks Rally Control Card */
    renderPadDrawer() {
      const topCard = $("#pad-top-card");
      const promptEl = $("#pad-top-prompt");
      const drawer = $("#pad-action-drawer");
      const unlocked = this.stage.unlockedClasses || ["archer"];

      if (unlocked.length <= 1 || this.isLocked() || !this.selectedPad) {
        topCard.classList.add("hidden");
        topCard.classList.remove("active-pad");
        promptEl.classList.add("hidden");
        drawer.classList.add("hidden");
        return;
      }

      topCard.classList.remove("hidden");
      topCard.classList.add("active-pad");
      promptEl.classList.add("hidden");
      drawer.classList.remove("hidden");

      const pad = this.selectedPad;
      const curCls = pad.tower ? window.CLASS_SCHEMAS[pad.tower.classId] : null;
      $("#pad-title").textContent = curCls ? `高台 #${pad.id + 1} · ${curCls.ico} ${curCls.cn}` : `空高台 #${pad.id + 1} (pad${pad.id + 1})`;
      $("#pad-class-tag").textContent = curCls
        ? `${curCls.damageType === "magic" ? "🔮 法术" : "⚔️ 物理"} · 射程 ${curCls.range}`
        : "选择下方兵种部署";

      const actions = $("#pad-actions");
      if (this.coop.active && pad.owner !== this.coop.role) {
        $("#pad-class-tag").textContent = curCls ? `队友 P${pad.owner}: ${curCls.cn}` : `队友 P${pad.owner} 阵地`;
        actions.innerHTML = `<span class="mono-dim">此高台属于队友 P${pad.owner}（只读）</span>`;
        return;
      }

      // Barracks Custom Rally Point Control Bar (works in BOTH guidance and economy stages!)
      const isBarracks = !!(curCls && getBaseFamily(curCls.id) === "barracks");
      const isPicking = this.engine.rallyPickPadId === pad.id;
      const rallyBarHtml = isBarracks
        ? `
          <div class="rally-control-bar">
            <span class="rally-hint-txt">🚩 ${isPicking ? "请点击左侧绿色射程圈内任意位置！" : "士兵驻守点可自定义（直接点绿圈内道路也可移动）"}</span>
            <button class="tac-btn tac-btn-sm tac-btn-emerald ${isPicking ? "picking" : ""}" id="btn-pick-rally">
              ${isPicking ? "🎯 选点中..." : "🚩 调整驻守点"}
            </button>
          </div>`
        : "";

      const bindRallyBtn = () => {
        const rBtn = actions.querySelector("#btn-pick-rally");
        if (rBtn) {
          rBtn.addEventListener("click", () => {
            this.engine.rallyPickPadId = this.engine.rallyPickPadId === pad.id ? null : pad.id;
            window.TacAudio.snap();
            this.renderPadDrawer();
          });
        }
      };

      // Economy stages with existing tower: Rally control (if Barracks) + 50% Half-Price Sell
      if (pad.tower && this.stage.hasEconomy) {
        const sellVal = Math.round(curCls.cost * 0.5);
        actions.innerHTML = `
          ${rallyBarHtml}
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <button class="tac-btn tac-btn-sm tac-btn-danger" id="btn-sell-pad">🗑️ 拆除卖出 +🪙${sellVal} (半价)</button>
            <span class="mono-dim">拆除后可按原价购买新兵种</span>
          </div>`;
        bindRallyBtn();
        actions.querySelector("#btn-sell-pad").addEventListener("click", () => {
          this.engine.rallyPickPadId = null;
          if (this.coop.active && this.coop.role === 2) {
            this.net.send({ type: "pad_action", action: "sell", padId: pad.id });
            pad.tower = null;
            this.addGold(sellVal);
            window.TacAudio.coin();
            this.renderAllPanels();
          } else if (this.engine.sellOnPad(pad.id)) {
            if (this.replayRun && !this.coop.active) this.currentWavePrep.push(["s", pad.id]);
            this.addGold(sellVal);
            this.syncEngine();
            this.renderAllPanels();
          }
        });
        return;
      }

      // Deploy (or free switch in guidance stages 02-05): Clean 4-Family Tabbed Selector (no more 17-button clutter!)
      const unlockedSet = new Set(unlocked);
      const availFamilies = window.BASE_CLASSES.filter((fid) => {
        const famAll = [fid, ...(window.CLASS_SCHEMAS[fid].children || [])].filter((cid) => unlockedSet.has(cid));
        return famAll.some((cid) => !pad.tower || cid !== pad.tower.classId);
      });

      if (!availFamilies.includes(this.deployTab)) {
        const curFam = pad.tower ? getBaseFamily(pad.tower.classId) : null;
        this.deployTab = (curFam && availFamilies.includes(curFam)) ? curFam : (availFamilies[0] || "archer");
      }

      const tabHtml = availFamilies
        .map((fid) => {
          const fs = window.CLASS_SCHEMAS[fid];
          const isMag = fs.damageType === "magic";
          const act = fid === this.deployTab ? "active" : "";
          const badge = isMag ? `<span class="dt-kind k-magic">法</span>` : `<span class="dt-kind k-phys">物</span>`;
          return `<button class="deploy-tab ${isMag ? "tab-magic" : ""} ${act}" data-dtab="${fid}">${FAMILY_SVG[fid] || fs.ico} ${fs.cn.replace("塔", "").replace("营", "").replace("台", "")} ${badge}</button>`;
        })
        .join("");

      const activeFamSch = window.CLASS_SCHEMAS[this.deployTab];
      const famUnits = [this.deployTab, ...(activeFamSch.children || [])].filter(
        (cid) => unlockedSet.has(cid) && (!pad.tower || cid !== pad.tower.classId)
      );

      const cardsHtml = famUnits
        .map((cid) => {
          const s = window.CLASS_SCHEMAS[cid];
          const cost = this.stage.hasEconomy ? s.cost : 0;
          const subCls = s.parent ? "is-sub" : "";
          const dis = this.gold < cost ? "disabled" : "";
          const prefix = pad.tower ? "⇄" : "+";
          return `
            <button class="deploy-unit-card ${subCls}" data-dep="${cid}" ${dis} title="${s.skillDesc}">
              <span class="duc-ico">${s.ico}</span>
              <span class="duc-info">
                <span class="duc-top">
                  <span class="duc-name">${prefix} ${s.cn}</span>
                  ${cost ? `<span class="dep-cost">🪙${cost}</span>` : ""}
                </span>
                <span class="duc-role">${s.parent ? "🧬 " : ""}${s.role}</span>
              </span>
            </button>`;
        })
        .join("");

      const grpCls = activeFamSch.damageType === "magic" ? "grp-magic" : "grp-phys";
      actions.innerHTML = `
        ${rallyBarHtml}
        <div class="deploy-group ${grpCls}">
          <div class="deploy-tabs">${tabHtml}</div>
          <div class="deploy-cards-grid">${cardsHtml}</div>
        </div>`;
      bindRallyBtn();

      actions.querySelectorAll("[data-dtab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.deployTab = btn.dataset.dtab;
          window.TacAudio.snap();
          this.renderPadDrawer();
        });
      });

      actions.querySelectorAll("[data-dep]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cid = btn.dataset.dep;
          const cost = this.stage.hasEconomy ? window.CLASS_SCHEMAS[cid].cost : 0;
          if (this.gold < cost) return;
          if (cost) this.spendGold(cost);
          this.engine.rallyPickPadId = null;
          this.activeClassId = cid;
          if (this.coop.active && this.coop.role === 2) {
            this.net.send({ type: "pad_action", action: "deploy", padId: pad.id, classId: cid });
            pad.tower = { classId: cid, angle: 0, recoil: 0, charge: 0.6, chargeMax: 1.15, upgradeFlash: 0.6 };
            window.TacAudio.deploy();
          } else {
            this.engine.deployOnPad(pad.id, cid);
            if (this.replayRun && !this.coop.active) this.currentWavePrep.push(["d", pad.id, cid]);
            this.syncEngine(cid);
          }
          if (getBaseFamily(cid) === "barracks") {
            this.showPingToast("🚩 提示：点绿色射程圈内任意位置可指挥士兵驻守！");
          }
          this.renderAllPanels();
        });
      });
    }

    showResult(isWin) {
      const wasPrts = this.prtsActive;
      this.stopPrtsAutoPilot();
      this.stopPrepTimer();
      this.hideNeko();
      this.updateBattleLockUI();
      this.updateRewindHud();

      const card = $("#result-card");
      card.className = `result-card ${isWin ? "win" : "lose"}`;
      $("#result-icon").textContent = isWin ? "🏆" : "💥";
      $("#result-title").textContent = isWin
        ? (wasPrts ? `${this.stage.code} · AUTO-PILOT 演示通关` : `${this.stage.code} CLEARED`)
        : "CORE BREACHED";

      this.lastResultWasDefeat = !isWin;

      // Wave Rewind option on Defeat in multi-wave solo stages!
      const rewindBtn = $("#btn-result-rewind");
      const canRewind = !isWin && this.hasMultiWaveRewind() && this.rewindsLeft > 0 && !!this.waveStartSnapshot;
      rewindBtn.classList.toggle("hidden", !canRewind);
      if (canRewind) {
        rewindBtn.textContent = `🔄 消耗回溯 · 重打第 ${this.waveIdx + 1} 波 (剩 ${this.rewindsLeft}/${this.maxRewinds})`;
      }

      if (isWin) {
        this.cleared.add(this.stage.id);
        this.saveCleared();
        this.failCounts[this.stage.id] = 0;
        this.renderStageTabs();
        this.renderTitlePicker();
        $("#result-formula").textContent = this.stage.winFormula;
      } else {
        this.failedOnce.add(this.stage.id);
        if (this.stage.isEndless) {
          this.saveEndlessBest(this.waveIdx);
          this.renderRogueHud();
          this.renderTitlePicker();
          $("#result-title").textContent = `PROTOCOL ∞ · 止步第 ${this.waveIdx + 1} 波`;
          $("#result-formula").textContent = `已守住 ${this.waveIdx} 波 · 历史最高纪录：第 ${this.bestEndlessWave} 波（已注入 ${this.roguePicks.length} 项肉鸽协议）`;
        } else {
          // Only count as a FULL-STAGE defeat when this run is truly over (single-wave stage OR all 3 wave rewinds exhausted)!
          if (!canRewind && !this.currentRunCountedFail) {
            this.currentRunCountedFail = true;
            this.failCounts[this.stage.id] = (this.failCounts[this.stage.id] || 0) + 1;
          }
          $("#result-formula").textContent = `💡 ${this.stage.failFormula}`;
        }
      }

      const towersCount = this.engine.pads.filter((p) => p.tower).length;
      const statsHtml = [
        `<div class="r-stat">❤️ ${this.engine.coreHp}/${this.engine.maxCoreHp}</div>`,
        `<div class="r-stat">⚔️ WAVE ${this.waveIdx + 1}/${this.stage.waves.length}</div>`,
        `<div class="r-stat">◈ TOWERS ${towersCount}</div>`,
      ];
      if (this.stage.hasEconomy) statsHtml.push(`<div class="r-stat">🪙 ${this.gold}</div>`);
      $("#result-stats").innerHTML = statsHtml.join("");

      // PRTS Auto-Pilot Offer after >= 3 FULL-STAGE defeats from scratch on ANY solo stage!
      const fails = this.failCounts[this.stage.id] || 0;
      const showPrtsOffer = !isWin && !this.coop.active && fails >= 3 && !!(window.PRTS_PLANS && window.PRTS_PLANS[this.stage.id]);
      const prtsBox = $("#prts-offer-box");
      prtsBox.classList.toggle("hidden", !showPrtsOffer);
      if (showPrtsOffer) {
        $("#prts-offer-desc").textContent = `架构师，本关已从头挑战失败 ${fails} 次（不含波次回溯）。是否启动 AUTO-PILOT 自动演示，逐波演示最优 OOP 架构帮你通关？（可随时停止接管）`;
      }

      // Stage 7 Victory Ending MV Easter Egg button!
      const mvBtn = $("#btn-result-mv");
      const isFinalWin = isWin && this.stage.id === 7;
      mvBtn.classList.toggle("hidden", !isFinalWin);

      const nextBtn = $("#btn-result-next");
      nextBtn.classList.toggle("hidden", !isWin);
      nextBtn.textContent = this.stageIdx < this.stages.length - 1 ? "下一关 ▶" : "↺ 再玩一遍";

      // Endless Anti-Cheat Replay Token & Leaderboard Submission Box
      const rsBox = $("#replay-submit-box");
      if (rsBox) {
        const showReplay = !isWin && this.stage.isEndless && !this.coop.active && !!this.replayRun && !!window.ReplayKit;
        rsBox.classList.toggle("hidden", !showReplay);
        if (showReplay) {
          this.lastReplayToken = window.ReplayKit.encodeReplay({
            v: 1,
            s: this.replayRun.s,
            cw: this.waveIdx,
            w: this.replayRun.w,
          });
          const nickInput = $("#rs-nick-input");
          if (nickInput && this.leaderboard && !nickInput.value) {
            nickInput.value = this.leaderboard.getSavedNick();
          }
          const fb = $("#rs-feedback");
          if (fb) { fb.classList.add("hidden"); fb.classList.remove("err"); fb.textContent = ""; }
          const subBtn = $("#btn-rs-submit");
          if (subBtn) {
            subBtn.disabled = this.waveIdx < 1;
            subBtn.textContent = this.waveIdx < 1 ? "至少守住 1 波可上榜" : "🏆 验真并上榜";
          }
        }
      }

      $("#result-overlay").classList.add("active");
    }

    async copyCurrentReplay() {
      if (!this.lastReplayToken) return;
      const fb = $("#rs-feedback");
      try {
        await navigator.clipboard.writeText(this.lastReplayToken);
        if (fb) {
          fb.classList.remove("hidden", "err");
          fb.textContent = `✔ 已复制防作弊回放码（${this.lastReplayToken.length} 字符）！发给作者配合录屏即可 2 秒验真领首杀奖。`;
        }
      } catch (_) {
        window.prompt("请复制下方防作弊回放码（CP1. 开头）：", this.lastReplayToken);
      }
    }

    async submitCurrentReplay() {
      if (!this.leaderboard || !this.lastReplayToken) return;
      const btn = $("#btn-rs-submit");
      const fb = $("#rs-feedback");
      const nick = ($("#rs-nick-input") && $("#rs-nick-input").value) || "匿名架构师";
      const contact = ($("#rs-contact-input") && $("#rs-contact-input").value) || "";
      if (btn) { btn.disabled = true; btn.textContent = "⏳ 等待云端签名核验..."; }
      if (fb) { fb.classList.remove("hidden", "err"); fb.textContent = "正在同步逐波 HMAC 签名检查点至 Cloudflare 官方裁判..."; }
      try {
        if (this.cloudSession && this.cloudSession.pending) {
          await this.cloudSession.pending;
        }
        if (this.cloudSession && this.cloudSession.error) {
          throw new Error(this.cloudSession.error);
        }
        const res = await this.leaderboard.submitRun({
          name: nick,
          contact,
          checkpoint: this.cloudSession ? this.cloudSession.cp : null,
          sig: this.cloudSession ? this.cloudSession.sig : null,
          fallbackToken: this.lastReplayToken,
          meta: {
            waves: this.waveIdx,
            hp: this.engine.coreHp,
            picksCount: this.roguePicks.length,
          },
        });
        if (!res.ok) {
          if (fb) { fb.classList.add("err"); fb.textContent = `❌ 校验未通过：${res.error || "数据异常"}`; }
          if (btn) { btn.disabled = false; btn.textContent = "🏆 重新验真"; }
          return;
        }
        if (fb) {
          fb.classList.remove("err");
          if (res.mode === "cloud" && res.wonBounty) {
            const contactTip = res.wonBounty.hasContact
              ? "你留的私密联系方式已安全存入作者后台（全网不可见），作者会主动联系你发蜜桃四季春！"
              : "你未填联系方式，请截图保存此兑奖码，前往项目 GitHub Issues 留言认领！";
            fb.textContent = `🎉 恭喜拿下全网 WAVE ${res.wonBounty.wave}+ 首杀！奖品：${res.wonBounty.prize}｜专属兑奖码：${res.wonBounty.claimCode}。${contactTip}`;
          } else {
            fb.textContent = res.mode === "cloud"
              ? `✅ 云端裁判逐波重演通过！官方认证守住 WAVE ${res.verifiedWaves}，当前全网排名 #${res.rank || "?"}！`
              : `✅ 官方引擎重演通过！认证守住 WAVE ${res.verifiedWaves}，已记入本机榜（点击「复制回放码」可向作者核验首杀）！`;
          }
        }
        if (btn) btn.textContent = "✔ 已验真上榜";
      } catch (err) {
        if (fb) { fb.classList.add("err"); fb.textContent = `❌ 提交失败：${err.message}`; }
        if (btn) { btn.disabled = false; btn.textContent = "🏆 重试提交"; }
      }
    }

    openLeaderboardModal() {
      $("#leaderboard-overlay").classList.add("active");
      this.renderLeaderboardModal();
    }

    async renderLeaderboardModal() {
      if (!this.leaderboard) return;
      const badge = $("#lb-mode-badge");
      const bountyGrid = $("#lb-bounty-grid");
      const body = $("#lb-table-body");
      const footTip = $("#lb-foot-tip");
      if (body) body.innerHTML = `<div class="lb-empty">正在读取排行榜...</div>`;
      try {
        const data = await this.leaderboard.fetchBoard();
        const isCloud = data.mode === "cloud";
        if (badge) {
          badge.textContent = isCloud ? "🌐 全网云端验分模式" : "🖥️ 本机核验 + 回放码悬赏模式";
          badge.classList.toggle("cloud", isCloud);
        }
        if (footTip) {
          footTip.textContent = isCloud
            ? "🔒 全网榜单由 Cloudflare Worker 官方引擎重演验真，F12 改参数直接拒收。"
            : "🔒 本机成绩经官方引擎确定性重演校验；冲击首杀悬赏请结算时「复制回放码」发给作者验真。";
        }
        if (bountyGrid) {
          const fc = data.firstClears || {};
          bountyGrid.innerHTML = this.leaderboard.bounties
            .map((b) => {
              const w = fc[b.id];
              return `
                <div class="lb-bounty-card ${w ? "claimed" : ""}">
                  <div class="lbb-top"><span>${b.badge}</span><span>${w ? "✔ 首杀已被领完" : "🔥 首杀悬赏中"}</span></div>
                  <div class="lbb-title">${b.title}</div>
                  <div class="lbb-prize">${b.prize}</div>
                  <div class="lbb-winner">${w ? `🏆 已被「${String(w.name || "").replace(/[<>&]/g, "")}」拿下（WAVE ${w.waves} · 已领完）` : "暂无首杀 · 第 1 位经引擎验真过 10 波自动锁定！"}</div>
                </div>`;
            })
            .join("");
        }
        if (body) {
          const rows = data.entries || [];
          if (rows.length === 0) {
            body.innerHTML = `<div class="lb-empty">还没有上榜记录！进入「PROTOCOL ∞ 无尽肉鸽」至少守住第 1 波即可验真上榜。</div>`;
          } else {
            body.innerHTML = rows
              .map((r, i) => `
                <div class="lb-row ${i === 0 ? "lb-top1" : ""}">
                  <span class="lb-rank">#${i + 1}</span>
                  <span class="lb-name">${String(r.name || "匿名").replace(/[<>&]/g, "")}</span>
                  <span class="lb-wave">WAVE ${r.waves}</span>
                  <span class="lb-hp">❤️ ${r.hp != null ? r.hp : "-"} · 🧩${r.picksCount || 0}</span>
                  <span class="lb-badge-ok">${r.verified !== false ? "🛡️ 引擎已验真" : "本地记录"}</span>
                </div>`)
              .join("");
          }
        }
      } catch (err) {
        if (body) body.innerHTML = `<div class="lb-empty">读取失败：${err.message}</div>`;
      }
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    window.protocolApp = new ProtocolApp();
  });
})();
