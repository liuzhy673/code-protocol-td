/* 60fps 自顶向下 OOP 继承塔防引擎：Character -> 4大基础类 -> 13个继承子类 + 实时代码执行追踪 */
(function () {
  const W = 900;
  const H = 540;

  function dist(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawHex(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    return { x: ax + t * dx, y: ay + t * dy };
  }

  function getBaseFamily(classId) {
    const sch = window.CLASS_SCHEMAS[classId];
    return sch && sch.parent ? sch.parent : classId;
  }

  function getBal(key, fallback) {
    const cfg = window.BALANCE_CONFIG;
    return cfg && typeof cfg[key] === "number" ? cfg[key] : fallback;
  }

  class TDEngine {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.cb = callbacks || {};

      this.stage = null;
      this.speedMul = 1;
      this.time = 0;
      this.shake = 0;
      this.coreFlash = 0;

      this.coreHp = 3;
      this.maxCoreHp = 3;
      this.waveIdx = 0;
      this.displayWaveIdx = 0;
      this.waveActive = false;
      this.paused = false;
      this.ended = false;

      this.classes = {};
      this.coopMode = false;
      this.myRole = 1;
      this.playerConfigs = {
        1: { classes: {} },
        2: { classes: {} },
      };
      this.pendingEvents = [];

      // Live Code Execution Trace (so the IDE lights up in real time as towers fire!)
      this.execTrace = {
        fireByClass: {},   // classId -> { slotIdx, at }
        skillByClass: {},  // classId -> at
        padPulse: {},      // padId -> { kind: "fire"|"skill", at }
      };

      this.pads = [];
      this.soldiers = [];
      this.enemies = [];
      this.spawnQueue = [];
      this.projectiles = [];
      this.groundZones = [];
      this.beams = [];
      this.particles = [];
      this.rings = [];
      this.muzzles = [];
      this.slashes = [];
      this.floatTexts = [];
      this.rogueBuffs = this.makeDefaultRogueBuffs();
      this.killHasteTimer = 0;
      this.hitstopTimer = 0;
      this.nextEnemyId = 1;
      this.nextSoldierId = 1;

      this.selectedPadId = null;
      this.hoverPadId = null;
      this.hoverPortalIdx = null;
      this.rallyPickPadId = null;
      this.mousePos = { x: -999, y: -999 };
      this.stagePadInteracted = false; // Tracks whether Dr. has clicked a pad in this stage yet

      this.headless = !!(callbacks && callbacks.headless);
      this._lastTs = performance.now();
      if (!this.headless) {
        this.bindMouse();
        this.startLoop();
      }
    }

    makeDefaultRogueBuffs() {
      return {
        shieldBreakArc: 0,
        killHasteBonus: 0,
        executeBonus: 0,
        allDmgMul: 1,
        archerDmgMul: 1,
        mageDmgMul: 1,
        barracksHpMul: 1,
        cannonCapBonus: 0,
        empOverloadBonus: 0,
      };
    }

    getEffectiveSlots(owner, classId) {
      const ownerCls = this.getOwnerConfig(owner).classes || {};
      if (ownerCls[classId] && Array.isArray(ownerCls[classId].primary)) {
        return ownerCls[classId].primary;
      }
      const base = getBaseFamily(classId);
      return (ownerCls[base] && ownerCls[base].primary) || [];
    }

    getEffectiveTargetMode(owner, classId, fallback = "first") {
      const ownerCls = this.getOwnerConfig(owner).classes || {};
      if (ownerCls[classId] && ownerCls[classId].targetMode) {
        return ownerCls[classId].targetMode;
      }
      const base = getBaseFamily(classId);
      if (ownerCls[base] && ownerCls[base].targetMode) {
        return ownerCls[base].targetMode;
      }
      return fallback;
    }

    traceFire(pad, classId, slotIdx) {
      if (this.headless) return;
      const now = this.time;
      const base = getBaseFamily(classId);
      const ownerCls = this.getOwnerConfig(pad.owner).classes || {};
      const isOverridden = classId !== base && !!(ownerCls[classId] && Array.isArray(ownerCls[classId].primary));
      this.execTrace.fireByClass[classId] = { slotIdx, at: now };
      if (!isOverridden) this.execTrace.fireByClass[base] = { slotIdx, at: now };
      this.execTrace.padPulse[pad.id] = { kind: "fire", at: now };
    }

    traceSkill(pad, classId) {
      if (this.headless) return;
      const now = this.time;
      this.execTrace.skillByClass[classId] = now;
      this.execTrace.padPulse[pad.id] = { kind: "skill", at: now };
    }

    getEditableSelectedBarracks() {
      const targetId = this.rallyPickPadId !== null ? this.rallyPickPadId : this.selectedPadId;
      if (targetId === null || !this.stage) return null;
      if (this.stage.lockInWave && this.waveActive) return null;
      const pad = this.pads.find((p) => p.id === targetId);
      if (!pad || !pad.tower) return null;
      if (getBaseFamily(pad.tower.classId) !== "barracks") return null;
      if (this.coopMode && pad.owner !== this.myRole) return null;
      return pad;
    }

    setBarracksRally(padId, rawX, rawY, silent = false) {
      const pad = this.pads.find((p) => p.id === padId);
      if (!pad || !pad.tower || getBaseFamily(pad.tower.classId) !== "barracks") return false;
      const sch = window.CLASS_SCHEMAS[pad.tower.classId];
      const maxR = (sch && sch.range) || 165;
      let dx = rawX - pad.x;
      let dy = rawY - pad.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > maxR) {
        dx = (dx / d) * maxR;
        dy = (dy / d) * maxR;
      }
      const x = Math.max(24, Math.min(W - 24, Math.round(pad.x + dx)));
      const y = Math.max(24, Math.min(H - 24, Math.round(pad.y + dy)));
      pad.tower.rally = { x, y };

      const count = pad.tower.squadSize || 2;
      const spread = count === 3 ? [-20, 0, 20] : [-15, 15];
      for (const s of this.soldiers) {
        if (s.padId === pad.id && s.alive) {
          const ox = spread[s.slotIdx] || 0;
          const oy = s.slotIdx % 2 === 0 ? -7 : 8;
          s.homeX = x + ox;
          s.homeY = y + oy;
        }
      }
      if (!silent) {
        this.spawnRing(x, y, "#10b981", 34);
        this.burstParticles(x, y, "#34d399", 8);
        window.TacAudio.snap();
      }
      return true;
    }

    bindMouse() {
      const getPt = (ev) => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: ((ev.clientX - rect.left) / rect.width) * W,
          y: ((ev.clientY - rect.top) / rect.height) * H,
        };
      };

      this.canvas.addEventListener("mousemove", (ev) => {
        const p = getPt(ev);
        this.mousePos = p;
        let foundPad = null;
        for (const pad of this.pads) {
          if (dist(p.x, p.y, pad.x, pad.y) <= 28) {
            foundPad = pad.id;
            break;
          }
        }
        let foundPortal = null;
        if (foundPad === null && this.stage && this.stage.paths) {
          for (let idx = 0; idx < this.stage.paths.length; idx++) {
            const s = this.stage.paths[idx][0];
            if (s && (dist(p.x, p.y, s.x, s.y) <= 34 || (p.x >= s.x - 24 && p.x <= s.x + 96 && p.y >= s.y - 24 && p.y <= s.y + 46))) {
              foundPortal = idx;
              break;
            }
          }
        }
        if (foundPad !== this.hoverPadId) {
          this.hoverPadId = foundPad;
          if (this.cb.onPadHover) this.cb.onPadHover(foundPad);
        }
        this.hoverPortalIdx = foundPortal;

        const barPad = this.getEditableSelectedBarracks();
        const inRallyRange = barPad && foundPad === null && dist(p.x, p.y, barPad.x, barPad.y) <= (window.CLASS_SCHEMAS[barPad.tower.classId].range || 165);
        this.canvas.style.cursor = inRallyRange || this.rallyPickPadId !== null ? "crosshair" : foundPad !== null ? "pointer" : foundPortal !== null ? "help" : "default";
      });

      this.canvas.addEventListener("mouseleave", () => {
        this.mousePos = { x: -999, y: -999 };
        if (this.hoverPadId !== null) {
          this.hoverPadId = null;
          if (this.cb.onPadHover) this.cb.onPadHover(null);
        }
        this.hoverPortalIdx = null;
      });

      this.canvas.addEventListener("click", (ev) => {
        const p = getPt(ev);
        let clicked = null;
        for (const pad of this.pads) {
          if (dist(p.x, p.y, pad.x, pad.y) <= 28) {
            clicked = pad;
            break;
          }
        }

        // If a Barracks is selected (or rally-pick mode active) and player clicks inside its green range circle, move the soldiers' rally point!
        const barPad = this.getEditableSelectedBarracks();
        if (barPad) {
          const maxR = (window.CLASS_SCHEMAS[barPad.tower.classId].range || 165);
          const insideRange = dist(p.x, p.y, barPad.x, barPad.y) <= maxR;
          if (insideRange && (!clicked || (this.rallyPickPadId !== null && clicked.id !== barPad.id))) {
            this.rallyPickPadId = null;
            this.setBarracksRally(barPad.id, p.x, p.y);
            if (this.cb.onRallyChange) this.cb.onRallyChange(barPad.id, barPad.tower.rally.x, barPad.tower.rally.y);
            return;
          }
        }

        this.rallyPickPadId = null;
        this.selectedPadId = clicked ? clicked.id : null;
        if (clicked) this.stagePadInteracted = true;
        if (this.cb.onPadSelect) this.cb.onPadSelect(clicked);
      });
    }

    startLoop() {
      const FIXED_DT = 0.04; // 25Hz fixed physics tick (matches balance_test.js & cloud checkpoint verifier)
      this._simAcc = 0;
      const tick = (ts) => {
        const rawDt = Math.min(0.05, Math.max(0, (ts - this._lastTs) / 1000));
        this._lastTs = ts;
        if (this.waveActive && !this.paused && !this.ended) {
          this._simAcc = Math.min(0.25, this._simAcc + rawDt * this.speedMul);
          while (this._simAcc >= FIXED_DT) {
            this.update(FIXED_DT, FIXED_DT);
            this._simAcc -= FIXED_DT;
            if (!this.waveActive || this.ended) {
              this._simAcc = 0;
              break;
            }
          }
        } else {
          this._simAcc = 0;
          this.update(rawDt, rawDt);
        }
        this.render();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    findNearestRoadPoint(px, py) {
      let best = { x: px, y: py + 45 };
      let bestD = Infinity;
      for (const path of this.stage.paths) {
        for (let i = 0; i < path.length - 1; i++) {
          const pt = closestPointOnSegment(px, py, path[i].x, path[i].y, path[i + 1].x, path[i + 1].y);
          const d = dist(px, py, pt.x, pt.y);
          if (d < bestD) {
            bestD = d;
            best = pt;
          }
        }
      }
      return best;
    }

    loadStage(stage, classes, coopOpts = null) {
      this.stage = stage;
      this.coopMode = !!(coopOpts && coopOpts.coop);
      this.myRole = (coopOpts && coopOpts.role) || 1;
      this.classes = classes;
      this.playerConfigs = {
        1: { classes },
        2: { classes: (coopOpts && coopOpts.peerClasses) || classes },
      };
      this.pendingEvents = [];
      this.execTrace = { fireByClass: {}, skillByClass: {}, padPulse: {} };

      this.coreHp = stage.coreHp;
      this.maxCoreHp = stage.coreHp;
      this.waveIdx = 0;
      this.displayWaveIdx = 0;
      this.waveActive = false;
      this.paused = false;
      this.ended = false;
      this.selectedPadId = null;
      this.hoverPortalIdx = null;
      this.rallyPickPadId = null;
      this.stagePadInteracted = false;

      this.soldiers = [];
      this.enemies = [];
      this.spawnQueue = [];
      this.projectiles = [];
      this.groundZones = [];
      this.beams = [];
      this.particles = [];
      this.rings = [];
      this.muzzles = [];
      this.slashes = [];
      this.floatTexts = [];
      this.rogueBuffs = this.makeDefaultRogueBuffs();
      this.killHasteTimer = 0;
      this.hitstopTimer = 0;
      this.shake = 0;
      this.coreFlash = 0;

      this.pads = stage.pads.map((p) => ({
        id: p.id,
        x: p.x,
        y: p.y,
        owner: this.coopMode ? (p.id % 2 === 0 ? 1 : 2) : 1,
        tower: null,
      }));

      if (!this.coopMode || this.myRole === 1) {
        stage.pads.forEach((p) => {
          if (p.prebuilt) this.deployOnPad(p.id, p.prebuilt, true);
        });
      }
    }

    getOwnerConfig(owner = 1) {
      if (!this.coopMode) return { classes: this.classes };
      return this.playerConfigs[owner] || this.playerConfigs[1];
    }

    syncPlayerConfig(owner, classes, pulseClassId = null) {
      if (!this.coopMode) this.classes = classes;
      this.playerConfigs[owner] = { classes };
      if (owner === this.myRole) this.classes = classes;

      // Refresh Barracks & matching Barracks subclasses soldiers immediately during prep!
      if (!this.coopMode || this.myRole === 1) {
        const isBarracksChange = pulseClassId === "ALL" || (pulseClassId && getBaseFamily(pulseClassId) === "barracks");
        if (isBarracksChange) {
          for (const pad of this.pads) {
            if (pad.owner !== owner || !pad.tower || getBaseFamily(pad.tower.classId) !== "barracks" || this.waveActive) continue;
            const isSubOverridden = pad.tower.classId !== "barracks" && !!(classes[pad.tower.classId] && classes[pad.tower.classId].primary);
            const matchRespawn =
              pulseClassId === "ALL" ||
              pad.tower.classId === pulseClassId ||
              (pulseClassId === "barracks" && !isSubOverridden);
            if (matchRespawn) this.respawnAllSoldiersForPad(pad);
          }
        }
      }

      // Visual pulse on Parent AND non-overridden Inherited Subclass instances (or exact overridden Subclass)!
      if (pulseClassId) {
        let pulsed = false;
        for (const pad of this.pads) {
          if (!pad.tower || pad.owner !== owner) continue;
          const sch = window.CLASS_SCHEMAS[pad.tower.classId];
          const isSubOverridden = !!(sch && sch.parent && classes[pad.tower.classId] && classes[pad.tower.classId].primary);
          const matches =
            pulseClassId === "ALL" ||
            pad.tower.classId === pulseClassId ||
            (sch && sch.parent === pulseClassId && !isSubOverridden);
          if (matches) {
            pad.tower.upgradeFlash = 0.9;
            this.spawnRing(pad.x, pad.y, sch.color, 54);
            pulsed = true;
          }
        }
        if (pulsed && owner === this.myRole) window.TacAudio.upgradePulse();
      }
    }

    syncConfig(classes, pulseClassId = null) {
      this.syncPlayerConfig(this.myRole, classes, pulseClassId);
    }

    exportSnapshot() {
      const evs = this.pendingEvents;
      this.pendingEvents = [];
      return {
        coreHp: this.coreHp,
        maxCoreHp: this.maxCoreHp,
        waveIdx: this.waveIdx,
        waveActive: this.waveActive,
        ended: this.ended,
        pads: this.pads.map((p) => ({
          id: p.id,
          owner: p.owner,
          tower: p.tower
            ? {
                classId: p.tower.classId,
                angle: +p.tower.angle.toFixed(2),
                recoil: +p.tower.recoil.toFixed(1),
                shotCount: p.tower.shotCount,
                castCount: p.tower.castCount,
                charge: +p.tower.charge.toFixed(2),
                chargeMax: p.tower.chargeMax,
                cannonTimer: +p.tower.cannonTimer.toFixed(2),
                cannonCd: p.tower.cannonCd,
                lockTargetId: p.tower.lockTargetId,
                rally: p.tower.rally,
              }
            : null,
        })),
        enemies: this.enemies.map((e) => ({
          id: e.id,
          type: e.type,
          ico: e.ico,
          x: Math.round(e.x),
          y: Math.round(e.y),
          hp: Math.round(e.hp),
          maxHp: e.maxHp,
          shield: Math.round(e.shield),
          maxShield: e.maxShield,
          radius: e.radius,
          color: e.color,
          slowTimer: e.slowTimer > 0 ? 1 : 0,
          stunTimer: e.stunTimer > 0 ? 1 : 0,
          burnTimer: e.burnTimer > 0 ? 1 : 0,
          hitFlash: e.hitFlash > 0 ? 0.1 : 0,
          alive: true,
        })),
        soldiers: this.soldiers.map((s) => ({
          id: s.id,
          padId: s.padId,
          clsId: s.clsId,
          x: Math.round(s.x),
          y: Math.round(s.y),
          hp: Math.round(s.hp),
          maxHp: s.maxHp,
          color: s.color,
          hitFlash: s.hitFlash > 0 ? 0.1 : 0,
          alive: true,
        })),
        projectiles: this.projectiles.map((p) => ({
          x: Math.round(p.x),
          y: Math.round(p.y),
          color: p.color,
          isCannon: !!p.isCannon,
        })),
        groundZones: this.groundZones.map((z) => ({
          x: Math.round(z.x),
          y: Math.round(z.y),
          r: z.r,
          life: +z.life.toFixed(2),
        })),
        beams: this.beams.map((b) => ({
          x1: Math.round(b.x1),
          y1: Math.round(b.y1),
          x2: Math.round(b.x2),
          y2: Math.round(b.y2),
          color: b.color,
          life: +b.life.toFixed(2),
          maxLife: b.maxLife,
        })),
        events: evs,
      };
    }

    applySnapshot(snap) {
      if (!snap || !this.stage) return;
      if (snap.coreHp < this.coreHp) {
        this.coreFlash = 1;
        this.shake = 12;
        window.TacAudio.coreHit();
      }
      this.coreHp = snap.coreHp;
      this.maxCoreHp = snap.maxCoreHp;
      this.waveIdx = snap.waveIdx;
      this.waveActive = snap.waveActive;
      this.ended = snap.ended;

      snap.pads.forEach((sp) => {
        const pad = this.pads.find((p) => p.id === sp.id);
        if (!pad) return;
        pad.owner = sp.owner;
        if (!sp.tower) pad.tower = null;
        else {
          const prevFlash = pad.tower ? pad.tower.upgradeFlash : 0.4;
          pad.tower = { ...sp.tower, upgradeFlash: prevFlash };
        }
      });

      this.enemies = snap.enemies || [];
      this.soldiers = snap.soldiers || [];
      this.projectiles = snap.projectiles || [];
      this.groundZones = snap.groundZones || [];
      this.beams = snap.beams || [];

      if (Array.isArray(snap.events)) {
        for (const ev of snap.events) {
          if (ev.k === "ring") this.rings.push({ x: ev.x, y: ev.y, r: 8, maxR: ev.r, color: ev.c, life: 0.4, maxLife: 0.4 });
          else if (ev.k === "burst") this.burstParticles(ev.x, ev.y, ev.c, 8);
          else if (ev.k === "sfx" && window.TacAudio[ev.fn]) window.TacAudio[ev.fn](ev.arg);
        }
      }
    }

    getBarracksSquadSize(classId) {
      return classId === "legion_barracks" ? 3 : 2;
    }

    createTower(classId, pad) {
      const base = getBaseFamily(classId);
      const rally = base === "barracks" ? this.findNearestRoadPoint(pad.x, pad.y) : null;
      const squadSize = this.getBarracksSquadSize(classId);
      return {
        classId,
        angle: 0,
        recoil: 0,
        slotIdx: 0,
        slotTimer: 0.14,
        burstQueue: [],
        shotCount: 0,
        castCount: 0,
        // SniperArcher
        charge: 0.6,
        chargeMax: 1.15,
        lockTargetId: null,
        // Barracks
        rally,
        squadSize,
        respawnTimers: Array.from({ length: squadSize }, () => 0),
        // Cannon
        cannonTimer: 0.55,
        cannonCd: classId === "quake_cannon" ? 2.15 : 1.9,
        upgradeFlash: 0.55,
      };
    }

    respawnAllSoldiersForPad(pad) {
      this.soldiers = this.soldiers.filter((s) => s.padId !== pad.id);
      if (!pad.tower) return;
      const count = pad.tower.squadSize || 2;
      for (let i = 0; i < count; i++) {
        this.spawnSoldierForBarracks(pad, i);
      }
    }

    spawnSoldierForBarracks(pad, slotIdx) {
      const t = pad.tower;
      if (!t || !t.rally) return;
      const clsId = t.classId;
      const gearSlots = this.getEffectiveSlots(pad.owner, clsId);

      let maxHp = 135, blockCap = 1, dmg = 16, atkCd = 0.7, regen = 0, martyr = false;
      let color = "#10b981";
      if (clsId === "legion_barracks") {
        maxHp = 122; blockCap = 1; dmg = 17; atkCd = 0.56; color = "#34d399";
      } else if (clsId === "fortress_barracks") {
        maxHp = 250; blockCap = 2; dmg = 18; atkCd = 0.72; regen = 16; color = "#059669";
      } else if (clsId === "vanguard_barracks") {
        maxHp = 148; blockCap = 1; dmg = 24; atkCd = 0.56; martyr = true; color = "#fb923c";
      }

      // Apply inherited Barracks.on_fire() gear chips!
      let lifesteal = 0;
      let empHit = false;
      for (const chip of gearSlots) {
        if (chip === "gear_shield") { maxHp += 60; blockCap += 1; }
        else if (chip === "gear_blade") { dmg += 14; lifesteal += 8; }
        else if (chip === "gear_emp") { empHit = true; dmg += 6; }
      }

      const hpMul = (this.rogueBuffs && this.rogueBuffs.barracksHpMul) || 1;
      maxHp = Math.round(maxHp * hpMul);
      regen = +(regen * hpMul).toFixed(1);

      const count = t.squadSize || 2;
      const spread = count === 3 ? [-18, 0, 18] : [-13, 13];
      const offsetX = spread[slotIdx] || 0;
      const offsetY = slotIdx % 2 === 0 ? -6 : 7;

      const s = {
        id: this.nextSoldierId++,
        padId: pad.id,
        clsId,
        slotIdx,
        homeX: t.rally.x + offsetX,
        homeY: t.rally.y + offsetY,
        x: pad.x,
        y: pad.y,
        hp: maxHp,
        maxHp,
        blockCap,
        dmg,
        atkCd,
        atkTimer: 0,
        lifesteal,
        empHit,
        regen,
        martyr,
        color,
        alive: true,
        hitFlash: 0,
      };
      this.soldiers.push(s);
      this.spawnRing(s.homeX, s.homeY, color, 26);
    }

    deployOnPad(padId, classId, silent = false) {
      const pad = this.pads.find((p) => p.id === padId);
      if (!pad || !window.CLASS_SCHEMAS[classId]) return false;
      this.soldiers = this.soldiers.filter((s) => s.padId !== padId);
      pad.tower = this.createTower(classId, pad);
      if (getBaseFamily(classId) === "barracks") {
        this.respawnAllSoldiersForPad(pad);
      }
      if (!silent) {
        const sch = window.CLASS_SCHEMAS[classId];
        this.spawnRing(pad.x, pad.y, sch.color, 48);
        this.burstParticles(pad.x, pad.y, sch.color, 14);
        window.TacAudio.deploy();
      }
      return true;
    }

    sellOnPad(padId) {
      const pad = this.pads.find((p) => p.id === padId);
      if (!pad || !pad.tower) return false;
      this.soldiers = this.soldiers.filter((s) => s.padId !== padId);
      pad.tower = null;
      this.burstParticles(pad.x, pad.y, "#facc15", 12);
      window.TacAudio.coin();
      return true;
    }

    restoreWaveSnapshot(snap) {
      if (!snap || !this.stage) return;
      this.coreHp = snap.coreHp;
      this.waveIdx = snap.waveIdx;
      this.displayWaveIdx = snap.waveIdx;
      if (snap.rogueBuffs) this.rogueBuffs = { ...snap.rogueBuffs };
      this.waveActive = false;
      this.paused = false;
      this.ended = false;
      this.selectedPadId = null;
      this.rallyPickPadId = null;

      this.enemies = [];
      this.spawnQueue = [];
      this.projectiles = [];
      this.groundZones = [];
      this.beams = [];
      this.particles = [];
      this.rings = [];
      this.muzzles = [];
      this.slashes = [];
      this.floatTexts = [];
      this.soldiers = [];
      this.shake = 0;
      this.coreFlash = 0;

      this.classes = snap.classes;
      this.playerConfigs[1] = { classes: snap.classes };

      this.pads.forEach((pad) => {
        pad.tower = null;
        const saved = snap.pads.find((sp) => sp.id === pad.id);
        if (saved && saved.classId) {
          this.deployOnPad(pad.id, saved.classId, true);
          if (saved.rally && pad.tower && getBaseFamily(saved.classId) === "barracks") {
            this.setBarracksRally(pad.id, saved.rally.x, saved.rally.y, true);
          }
        }
      });
    }

    startWave(waveIdx) {
      if (!this.stage || this.ended || this.paused) return;
      if (this.coopMode && this.myRole === 2) return;
      const wave = this.stage.waves[waveIdx];
      if (!wave) return;
      this.waveIdx = waveIdx;
      this.displayWaveIdx = waveIdx;
      this.waveActive = true;
      this.spawnQueue = [];
      this.waveClock = 0;
      this._simAcc = 0;

      if (this.stage.isEndless) {
        this.killHasteTimer = 0;
        this.hitstopTimer = 0;
        this.projectiles = [];
        this.groundZones = [];
        for (const s of this.soldiers) {
          s.hp = s.maxHp;
          s.alive = true;
          s.respawnTimer = 0;
          s.x = s.homeX;
          s.y = s.homeY;
          s.engageId = null;
          s.atkTimer = 0;
        }
        for (const p of this.pads) {
          if (!p.tower) continue;
          p.tower.fireTimer = 0;
          p.tower.cannonTimer = 0;
          p.tower.charge = 0;
          p.tower.shotCount = 0;
          p.tower.castCount = 0;
          p.tower.slotCursor = 0;
          p.tower.lockTargetId = null;
        }
      } else {
        for (const s of this.soldiers) s.hp = s.maxHp;
      }

      wave.spawns.forEach((grp) => {
        for (let i = 0; i < grp.count; i++) {
          this.spawnQueue.push({
            at: (grp.delay || 0) + i * grp.interval,
            type: grp.type,
            pathIdx: grp.path || 0,
            hpScale: grp.hpScale || 1,
          });
        }
      });
      this.spawnQueue.sort((a, b) => a.at - b.at);
      if (!this.headless) window.TacAudio.waveHorn();
    }

    spawnEnemy(typeKey, pathIdx, hpScale = 1) {
      const proto = window.ENEMY_TYPES[typeKey];
      const path = this.stage.paths[pathIdx] || this.stage.paths[0];
      if (!proto || !path || path.length < 2) return;
      const hpMul = (this.coopMode ? 1.35 : 1) * (hpScale || 1);
      const shMul = hpScale > 1 ? 1 + (hpScale - 1) * 0.55 : 1;
      const scaledHp = Math.round(proto.hp * hpMul);
      const scaledShield = Math.round((proto.shield || 0) * shMul);
      const e = {
        id: this.nextEnemyId++,
        ...proto,
        hp: scaledHp,
        maxHp: scaledHp,
        maxShield: scaledShield,
        shield: scaledShield,
        armor: proto.armor || 0,
        magicRes: proto.magicRes || 0,
        shieldTimer: 0,
        slowTimer: 0,
        stunTimer: 0,
        stunImmuneTimer: 0,
        bleedTimer: 0,
        burnTimer: 0,
        magicVulnTimer: 0,
        lavaCd: 0,
        medicTimer: 0.9,
        atkTimer: 0.4,
        hitFlash: 0,
        pathIdx,
        wpIdx: 1,
        x: path[0].x,
        y: path[0].y,
        progress: 0,
        alive: true,
      };
      this.enemies.push(e);
      this.spawnRing(e.x, e.y, e.color, 24);
      if (e.shield > 0 && this.cb.onShieldedSpawn) {
        this.cb.onShieldedSpawn(e);
      }
    }

    spawnRing(x, y, color, maxR = 46, kind = "normal") {
      if (this.headless) return;
      this.rings.push({ x, y, r: 8, maxR, color, kind, life: kind === "quake" || kind === "frost" ? 0.52 : 0.42, maxLife: kind === "quake" || kind === "frost" ? 0.52 : 0.42 });
      if (this.coopMode && this.myRole === 1 && this.pendingEvents.length < 24) {
        this.pendingEvents.push({ k: "ring", x: Math.round(x), y: Math.round(y), r: maxR, c: color });
      }
    }

    spawnMuzzle(x, y, angle, color, size = 14) {
      if (this.headless) return;
      if (this.muzzles.length > 36) this.muzzles.shift();
      this.muzzles.push({ x, y, angle, color, size, life: 0.14, maxLife: 0.14 });
    }

    spawnSlash(x, y, angle, color) {
      if (this.headless) return;
      if (this.slashes.length > 32) this.slashes.shift();
      this.slashes.push({ x, y, angle, color, life: 0.18, maxLife: 0.18 });
    }

    spawnFloatText(x, y, text, color = "#fef08a", size = 12) {
      if (this.headless) return;
      if (this.floatTexts.length > 26) this.floatTexts.shift();
      this.floatTexts.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y - 12,
        vy: -36,
        text,
        color,
        size,
        life: 0.72,
        maxLife: 0.72,
      });
    }

    burstParticles(x, y, color, count = 8, style = "spark") {
      if (this.headless) return;
      if (this.particles.length > 260) {
        this.particles.splice(0, this.particles.length - 220);
      }
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = style === "smoke" ? (14 + Math.random() * 44) : style === "ember" ? (18 + Math.random() * 56) : (40 + Math.random() * 130);
        const life = style === "smoke" ? (0.42 + Math.random() * 0.25) : style === "ember" ? (0.38 + Math.random() * 0.28) : (0.24 + Math.random() * 0.24);
        this.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp + (style === "ember" ? -28 : 0),
          color,
          style,
          size: style === "smoke" ? (5 + Math.random() * 6) : style === "shard" ? (3.2 + Math.random() * 2.8) : (2.2 + Math.random() * 2.8),
          rot: Math.random() * Math.PI * 2,
          life,
          maxLife: life,
        });
      }
      if (this.coopMode && this.myRole === 1 && count >= 12 && this.pendingEvents.length < 24) {
        this.pendingEvents.push({ k: "burst", x: Math.round(x), y: Math.round(y), c: color });
      }
    }

    findTarget(pad, range, mode = "first") {
      let best = null;
      let bestScore = -Infinity;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (dist(pad.x, pad.y, e.x, e.y) > range) continue;
        let score = e.progress;
        if (mode === "strongest") {
          score = (e.highPriority ? 900000 : 0) + e.maxHp * 1000 + e.hp * 10 + e.progress;
        } else if (mode === "shield") {
          score = (e.shield > 0 ? 1000000 : 0) + e.shield * 500 + e.progress;
        } else if (mode === "medic") {
          score = (e.isMedic || e.highPriority ? 1000000 : 0) + e.progress;
        } else if (mode === "low_hp") {
          score = (1 - e.hp / Math.max(1, e.maxHp)) * 100000 - e.hp * 10 + e.progress * 0.1;
        } else if (mode === "cluster") {
          let neighbors = 0;
          for (const o of this.enemies) {
            if (o.alive && dist(e.x, e.y, o.x, o.y) <= 84) neighbors++;
          }
          score = neighbors * 10000 + e.progress;
        }
        if (score > bestScore) {
          bestScore = score;
          best = e;
        }
      }
      return best;
    }

    applyStunEffect(enemy, dur = 0.85) {
      if (enemy.heavyClass) {
        if ((enemy.stunImmuneTimer || 0) <= 0) {
          const eff = dur * 0.5;
          enemy.stunTimer = Math.max(enemy.stunTimer, eff);
          enemy.stunImmuneTimer = eff + 1.8;
        }
      } else {
        enemy.stunTimer = Math.max(enemy.stunTimer, dur);
      }
    }

    /* Clean 2-Track Damage Pipeline: physical | magic (+ EMP shield break) */
    applyDamage(enemy, kind, opts = {}) {
      if (!enemy.alive) return false;
      const dmgMul = opts.dmgMul || 1;
      const dmgType = opts.dmgType || (kind === "arcane" ? "magic" : "physical");

      // 1. EMP / EMP Shell: Shield breaker + Shield Shatter Overload!
      if (kind === "emp" || kind === "emp_shell") {
        enemy.shieldTimer = Math.max(enemy.shieldTimer, enemy.shieldRegen);
        if (enemy.shield > 0) {
          enemy.shield = Math.max(0, enemy.shield - getBal("empShieldBreak", 54));
          this.burstParticles(enemy.x, enemy.y, "#22d3ee", 9);
          if (enemy.shield === 0) {
            const overloadDmg = 35 + ((this.rogueBuffs && this.rogueBuffs.empOverloadBonus) || 0);
            this.spawnRing(enemy.x, enemy.y, "#22d3ee", 44, "emp_hex");
            this.burstParticles(enemy.x, enemy.y, "#67e8f9", 14, "shard");
            this.spawnFloatText(enemy.x, enemy.y, `⚡破盾 -${overloadDmg}`, "#67e8f9", 12.5);
            window.TacAudio.shieldBreak();
            // 破盾过载：击碎蓝盾延长回充冷却并触发额外电击真伤，奖励装备 EMP！
            enemy.shieldTimer = Math.max(enemy.shieldTimer, enemy.shieldRegen * 2.0);
            enemy.hp -= overloadDmg;
            enemy.hitFlash = 0.12;
            // @on_shield_break Event Hook (Roguelike Augment)
            const arcDmg = (this.rogueBuffs && this.rogueBuffs.shieldBreakArc) || 0;
            if (arcDmg > 0) {
              const others = this.enemies
                .filter((o) => o.alive && o.id !== enemy.id && dist(enemy.x, enemy.y, o.x, o.y) <= 125)
                .slice(0, 2);
              for (const o of others) {
                if (!this.headless) this.beams.push({ x1: enemy.x, y1: enemy.y, x2: o.x, y2: o.y, color: "#00e5ff", kind: "lightning", seed: Math.random() * 1000, life: 0.24, maxLife: 0.24 });
                o.hp -= arcDmg;
                o.hitFlash = 0.1;
                this.checkDeath(o);
              }
            }
            if (this.checkDeath(enemy)) return true;
          }
        } else {
          this.burstParticles(enemy.x, enemy.y, "#22d3ee", 3);
        }
        if (opts.applyStun) this.applyStunEffect(enemy, opts.stunDur || 0.85);
        if (opts.armorShred) enemy.armor = Math.max(0, enemy.armor - opts.armorShred);
        // EMP Shell also deals minor physical blast
        if (kind === "emp_shell" && enemy.shield === 0) {
          enemy.hp -= Math.max(2, Math.round(12 - (enemy.armor || 0) * 0.4));
          enemy.hitFlash = 0.08;
          return this.checkDeath(enemy);
        }
        enemy.hitFlash = 0.07;
        return false;
      }

      // 2. Active blue shield: 50% Damage Reduction (for both physical & magic) — normal hits don't break shield!
      const shieldActive = enemy.shield > 0;

      // 3. Base Damage
      let base = opts.rawDmg || getBal("archerShotDmg", 22);
      if (!opts.rawDmg) {
        if (kind === "shot") base = getBal("archerShotDmg", 22);
        else if (kind === "arcane") base = getBal("mageArcaneDmg", 25);
        else if (kind === "shell") base = getBal("cannonShellDmg", 48);
      }

      let finalDmg = base * dmgMul;
      if (this.rogueBuffs) {
        let dmgBonus = (this.rogueBuffs.allDmgMul || 1) - 1;
        if (dmgType === "magic") dmgBonus += (this.rogueBuffs.mageDmgMul || 1) - 1;
        else if (kind === "shot") dmgBonus += (this.rogueBuffs.archerDmgMul || 1) - 1;
        finalDmg *= 1 + dmgBonus;
      }
      if (dmgType === "magic") {
        if (enemy.magicVulnTimer > 0 && (enemy.magicRes || 0) < 0.8) finalDmg *= 1.18;
        finalDmg = Math.max(enemy.magicRes >= 0.85 ? 1 : 3, Math.round(finalDmg * (1 - (enemy.magicRes || 0))));
        if (enemy.magicRes >= 0.65) {
          this.burstParticles(enemy.x, enemy.y, "#c084fc", 4);
          window.TacAudio.ricochet();
        }
      } else {
        // Physical
        const rawArmor = enemy.armor || 0;
        const armor = opts.ignoreArmor ? 0 : Math.max(0, Math.round(rawArmor * (opts.armorScale != null ? opts.armorScale : 1) - (opts.armorPierce || 0)));
        finalDmg = Math.max(armor >= 22 ? 1 : 2, Math.round(finalDmg - armor));
        if (armor >= 18 && finalDmg <= 5) {
          this.burstParticles(enemy.x, enemy.y, "#cbd5e1", 4);
          window.TacAudio.ricochet();
        }
      }

      // Apply Blue Shield Damage Reduction (both physical & magic!)
      if (shieldActive) {
        const shMul = 1 - getBal("blueShieldDR", 0.4);
        finalDmg = Math.max(1, Math.round(finalDmg * shMul));
      }

      // @on_low_hp Execute Event Hook (Roguelike Augment)
      if (this.rogueBuffs && this.rogueBuffs.executeBonus > 0 && enemy.hp / Math.max(1, enemy.maxHp) < 0.35) {
        finalDmg = Math.round(finalDmg * (1 + this.rogueBuffs.executeBonus));
      }

      // Status effects from Subclass unique_skill()
      if (opts.applyBleed) enemy.bleedTimer = Math.max(enemy.bleedTimer, 3.2);
      if (opts.applyBurn) {
        enemy.burnTimer = Math.max(enemy.burnTimer, 3.6);
        enemy.magicVulnTimer = Math.max(enemy.magicVulnTimer, 3.4);
      }
      if (opts.applyStun) this.applyStunEffect(enemy, opts.stunDur || 0.85);
      if (opts.armorShred) enemy.armor = Math.max(0, enemy.armor - opts.armorShred);
      if (opts.frostChill) {
        enemy.slowTimer = Math.max(enemy.slowTimer, 2.2);
        const cap = Math.max(1, getBal("iceSlowMaxTargets", 4) - 1);
        const nearby = this.enemies
          .filter((o) => o.alive && o.id !== enemy.id && dist(enemy.x, enemy.y, o.x, o.y) <= 82)
          .sort((a, b) => dist(enemy.x, enemy.y, a.x, a.y) - dist(enemy.x, enemy.y, b.x, b.y))
          .slice(0, cap);
        for (const o of nearby) o.slowTimer = Math.max(o.slowTimer, 1.9);
      }

      enemy.hp -= finalDmg;
      enemy.hitFlash = 0.13;
      const pCol = dmgType === "magic" ? (opts.applyBurn ? "#fb923c" : opts.frostChill ? "#38bdf8" : "#a5b4fc") : "#fbbf24";
      const pStyle = opts.applyBurn ? "ember" : opts.frostChill ? "shard" : "spark";
      this.burstParticles(enemy.x, enemy.y, pCol, finalDmg >= 50 ? 11 : 5, pStyle);
      if (opts.isSniper && finalDmg >= 35) {
        this.spawnFloatText(enemy.x, enemy.y, `🎯-${finalDmg}`, "#fb7185", 13);
      } else if (opts.applyStun && enemy.stunTimer > 0.25) {
        this.spawnFloatText(enemy.x, enemy.y, "💫STUN", "#fde047", 11);
      }
      return this.checkDeath(enemy);
    }

    checkDeath(enemy) {
      if (enemy.hp > 0 || !enemy.alive) return false;
      enemy.alive = false;
      if (this.rogueBuffs && this.rogueBuffs.killHasteBonus > 0) {
        this.killHasteTimer = 2.2;
      }
      if (enemy.heavyClass) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
        this.shake = Math.max(this.shake, 7);
      }
      this.burstParticles(enemy.x, enemy.y, enemy.color, enemy.heavyClass ? 24 : 16);
      this.spawnRing(enemy.x, enemy.y, enemy.color, enemy.heavyClass ? 46 : 32);
      if (!this.headless) window.TacAudio.kill();
      return true;
    }

    update(dt, rawDt) {
      this.time += rawDt;
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
        dt *= 0.16;
      }
      if (this.killHasteTimer > 0) this.killHasteTimer = Math.max(0, this.killHasteTimer - dt);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - rawDt * 28);
      if (this.coreFlash > 0) this.coreFlash = Math.max(0, this.coreFlash - rawDt * 2.2);

      if (!this.headless) {
        for (let i = this.rings.length - 1; i >= 0; i--) {
          const r = this.rings[i];
          r.life -= rawDt;
          r.r = 8 + (r.maxR - 8) * (1 - r.life / r.maxLife);
          if (r.life <= 0) this.rings.splice(i, 1);
        }
        for (let i = this.beams.length - 1; i >= 0; i--) {
          this.beams[i].life -= rawDt;
          if (this.beams[i].life <= 0) this.beams.splice(i, 1);
        }
        for (let i = this.particles.length - 1; i >= 0; i--) {
          const pt = this.particles[i];
          pt.x += pt.vx * rawDt;
          pt.y += pt.vy * rawDt;
          pt.vx *= pt.style === "smoke" ? 0.91 : 0.94;
          pt.vy *= pt.style === "smoke" ? 0.91 : 0.94;
          if (pt.style === "ember") pt.vy -= 36 * rawDt;
          if (pt.style === "smoke") pt.size += 14 * rawDt;
          if (pt.style === "shard") pt.rot = (pt.rot || 0) + 7 * rawDt;
          pt.life -= rawDt;
          if (pt.life <= 0) this.particles.splice(i, 1);
        }
        for (let i = this.muzzles.length - 1; i >= 0; i--) {
          this.muzzles[i].life -= rawDt;
          if (this.muzzles[i].life <= 0) this.muzzles.splice(i, 1);
        }
        for (let i = this.slashes.length - 1; i >= 0; i--) {
          this.slashes[i].life -= rawDt;
          if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
        }
        for (let i = this.floatTexts.length - 1; i >= 0; i--) {
          const ft = this.floatTexts[i];
          ft.y += ft.vy * rawDt;
          ft.vy *= 0.92;
          ft.life -= rawDt;
          if (ft.life <= 0) this.floatTexts.splice(i, 1);
        }
      }

      if (!this.stage || this.ended || this.paused) return;

      if (this.coopMode && this.myRole === 2) {
        for (const pad of this.pads) {
          if (pad.tower && pad.tower.upgradeFlash > 0) pad.tower.upgradeFlash = Math.max(0, pad.tower.upgradeFlash - rawDt);
        }
        return;
      }

      // LavaCannon ground burning pools (unique_skill: lava_pool — capped targets & anti-stacking DoT)
      for (let i = this.groundZones.length - 1; i >= 0; i--) {
        const z = this.groundZones[i];
        z.life -= dt;
        z.tick -= dt;
        if (z.tick <= 0) {
          z.tick = 0.42;
          const lavaCap = getBal("lavaPoolMaxTargets", 4) + ((this.rogueBuffs && this.rogueBuffs.cannonCapBonus) || 0);
          const lavaDmgBase = getBal("lavaPoolTickDmg", 13);
          const shMul = 1 - getBal("blueShieldDR", 0.4);
          const victims = this.enemies
            .filter((e) => e.alive && (e.lavaCd || 0) <= 0 && dist(z.x, z.y, e.x, e.y) <= z.r)
            .sort((a, b) => b.progress - a.progress)
            .slice(0, lavaCap);
          for (const e of victims) {
            e.lavaCd = 0.38;
            let dmg = Math.max(2, Math.round(lavaDmgBase - (e.armor || 0) * 0.50));
            if (e.shield > 0) {
              e.shield = Math.max(0, e.shield - 3);
              dmg = Math.max(1, Math.round(dmg * shMul));
            }
            e.hp -= dmg;
            e.hitFlash = 0.08;
            this.checkDeath(e);
          }
        }
        if (z.life <= 0) this.groundZones.splice(i, 1);
      }

      if (this.waveActive) {
        this.waveClock += dt;
        while (this.spawnQueue.length > 0 && this.spawnQueue[0].at <= this.waveClock) {
          const item = this.spawnQueue.shift();
          this.spawnEnemy(item.type, item.pathIdx, item.hpScale || 1);
        }
      }

      this.updateSoldiers(dt);
      this.updateEnemies(dt);
      if (this.ended) return;

      // Dispatch each tower to its Family update method (applies @on_kill haste when active!)
      const hasteMul = 1 + (this.killHasteTimer > 0 && this.rogueBuffs ? (this.rogueBuffs.killHasteBonus || 0) : 0);
      const towerDt = dt * hasteMul;
      for (const pad of this.pads) {
        const t = pad.tower;
        if (!t) continue;
        if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - rawDt * 28);
        if (t.upgradeFlash > 0) t.upgradeFlash = Math.max(0, t.upgradeFlash - rawDt);

        const family = getBaseFamily(t.classId);
        if (family === "archer") this.updateArcherFamily(pad, t, towerDt);
        else if (family === "mage") this.updateMageFamily(pad, t, towerDt);
        else if (family === "barracks") this.updateBarracksFamily(pad, t, towerDt);
        else if (family === "cannon") this.updateCannonFamily(pad, t, towerDt);
      }

      // Projectiles (with motion trails & flight VFX!)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        if (!this.headless) {
          if (!p.trail) p.trail = [];
          p.trail.push({ x: p.x, y: p.y });
          const maxTrail = p.isCannon ? 9 : (p.vfx === "fire" || p.vfx === "pierce" ? 8 : 6);
          if (p.trail.length > maxTrail) p.trail.shift();
        }

        if (p.isCannon) {
          p.t += dt / p.dur;
          const u = Math.min(1, p.t);
          p.gx = p.sx + (p.tx - p.sx) * u;
          p.gy = p.sy + (p.ty - p.sy) * u;
          p.x = p.gx;
          p.y = p.gy - Math.sin(u * Math.PI) * 82;
          // Emit flight smoke / molten sparks along parabolic arc
          if (Math.random() < 0.45) {
            const smokeCol = p.classId === "lava_cannon" ? "#fb923c" : p.shells && p.shells.includes("emp_shell") ? "#22d3ee" : "rgba(148,163,184,0.65)";
            const st = p.classId === "lava_cannon" ? "ember" : "smoke";
            this.burstParticles(p.x, p.y, smokeCol, 1, st);
          }
          if (p.t >= 1) {
            this.detonateCannon(p);
            this.projectiles.splice(i, 1);
          }
        } else {
          const target = this.enemies.find((e) => e.alive && e.id === p.targetId);
          if (target) { p.tx = target.x; p.ty = target.y; }
          const dx = p.tx - p.x;
          const dy = p.ty - p.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          p.angle = Math.atan2(dy, dx);
          const step = p.speed * dt;
          if (p.vfx === "fire" && Math.random() < 0.45) {
            this.burstParticles(p.x, p.y, "#fb923c", 1, "ember");
          } else if (p.vfx === "ice" && Math.random() < 0.32) {
            this.burstParticles(p.x, p.y, "#7dd3fc", 1, "shard");
          }
          if (d <= step + 8) {
            if (target) {
              this.applyDamage(target, p.kind, {
                dmgMul: p.dmgMul,
                dmgType: p.dmgType,
                applyBleed: p.applyBleed,
                applyBurn: p.applyBurn,
                applyStun: p.applyStun,
                stunDur: p.stunDur,
                armorShred: p.armorShred,
                armorPierce: p.armorPierce,
                frostChill: p.frostChill,
              });
            }
            this.projectiles.splice(i, 1);
          } else {
            p.x += (dx / d) * step;
            p.y += (dy / d) * step;
          }
        }
      }

      if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) {
        this.waveActive = false;
        this.groundZones = [];
        if (this.stage.isEndless && window.generateEndlessWave) {
          while (this.stage.waves.length <= this.waveIdx + 2) {
            this.stage.waves.push(window.generateEndlessWave(this.stage.waves.length));
          }
          this.displayWaveIdx = this.waveIdx + 1;
          if (this.cb.onWaveClear) this.cb.onWaveClear(this.waveIdx);
        } else if (this.waveIdx >= this.stage.waves.length - 1) {
          this.ended = true;
          window.TacAudio.win();
          if (this.cb.onVictory) this.cb.onVictory();
        } else {
          this.displayWaveIdx = this.waveIdx + 1;
          if (this.cb.onWaveClear) this.cb.onWaveClear(this.waveIdx);
        }
      }
    }

    updateSoldiers(dt) {
      for (const s of this.soldiers) {
        if (!s.alive) continue;
        if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - dt);

        // FortressBarracks unique_skill: self HP regen!
        if (s.regen > 0 && s.hp < s.maxHp) {
          s.hp = Math.min(s.maxHp, s.hp + s.regen * dt);
        }

        const dx = s.homeX - s.x;
        const dy = s.homeY - s.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 2) {
          const mv = Math.min(d, 135 * dt);
          s.x += (dx / d) * mv;
          s.y += (dy / d) * mv;
        }

        s.atkTimer = Math.max(0, s.atkTimer - dt);
        if (s.atkTimer <= 0) {
          const foe = this.enemies.find((e) => e.alive && dist(s.x, s.y, e.x, e.y) <= 34);
          if (foe) {
            s.atkTimer = s.atkCd;
            const pad = this.pads.find((p) => p.id === s.padId);
            if (pad) this.traceFire(pad, s.clsId, 0);
            if (s.empHit && foe.shield > 0) {
              this.applyDamage(foe, "emp");
            }
            this.applyDamage(foe, "shot", { rawDmg: s.dmg, dmgType: "physical" });
            if (s.lifesteal > 0) s.hp = Math.min(s.maxHp, s.hp + s.lifesteal);
            const slashAng = Math.atan2(foe.y - s.y, foe.x - s.x);
            this.spawnSlash((s.x + foe.x) * 0.5, (s.y + foe.y) * 0.5, slashAng, s.empHit ? "#22d3ee" : s.color);
            this.burstParticles((s.x + foe.x) / 2, (s.y + foe.y) / 2, s.empHit ? "#22d3ee" : s.color, 6, "spark");
          }
        }
      }

      for (const s of this.soldiers) {
        if (s.hp <= 0 && s.alive) {
          s.alive = false;
          const pad = this.pads.find((p) => p.id === s.padId);
          if (pad && pad.tower && getBaseFamily(pad.tower.classId) === "barracks") {
            const resp =
              pad.tower.classId === "legion_barracks" ? 3.0
              : pad.tower.classId === "vanguard_barracks" ? 4.0
              : pad.tower.classId === "fortress_barracks" ? 4.8
              : 5.2;
            pad.tower.respawnTimers[s.slotIdx] = resp;
            if (s.martyr) {
              this.traceSkill(pad, "vanguard_barracks");
              this.spawnRing(s.x, s.y, "#fb923c", 96, "martyr");
              this.spawnRing(s.x, s.y, "#fef08a", 62, "normal");
              this.burstParticles(s.x, s.y, "#fb923c", 18, "ember");
              this.burstParticles(s.x, s.y, "#fde047", 12, "spark");
              this.spawnFloatText(s.x, s.y, "💥自爆!", "#fb923c", 13);
              this.shake = Math.max(this.shake, 5.5);
              const blastCap = getBal("vanguardBlastMaxTargets", 4);
              const victims = this.enemies
                .filter((e) => e.alive && dist(s.x, s.y, e.x, e.y) <= 92)
                .sort((a, b) => dist(s.x, s.y, a.x, a.y) - dist(s.x, s.y, b.x, b.y))
                .slice(0, blastCap);
              for (const e of victims) {
                this.applyDamage(e, "shell", { rawDmg: 115, dmgType: "physical", armorScale: 0.45, applyStun: true, stunDur: 0.75 });
              }
            }
          }
        }
      }
      this.soldiers = this.soldiers.filter((s) => s.alive);
    }

    updateEnemies(dt) {
      const blockCounts = new Map();
      for (const s of this.soldiers) blockCounts.set(s.id, 0);

      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
        if (e.stunImmuneTimer > 0) e.stunImmuneTimer = Math.max(0, e.stunImmuneTimer - dt);
        if (e.magicVulnTimer > 0) e.magicVulnTimer = Math.max(0, e.magicVulnTimer - dt);
        if (e.lavaCd > 0) e.lavaCd = Math.max(0, e.lavaCd - dt);

        // Physical Bleed DoT (PierceArcher — respects Blue Shield DR)
        if (e.bleedTimer > 0) {
          e.bleedTimer -= dt;
          const shMul = e.shield > 0 ? (1 - getBal("blueShieldDR", 0.4)) : 1;
          e.hp -= 18 * shMul * dt;
          if (this.checkDeath(e)) continue;
        }

        // Magic Burn DoT (FireMage — respects high MagicRes AND Blue Shield DR!)
        if (e.burnTimer > 0) {
          e.burnTimer -= dt;
          const mr = e.magicRes || 0;
          const shMul = e.shield > 0 ? (1 - getBal("blueShieldDR", 0.4)) : 1;
          const burnBase = getBal("fireBurnDps", 36);
          const effDps = (mr >= 0.85 ? 2 : burnBase * (1 - mr) * (e.magicVulnTimer > 0 ? 1.18 : 1)) * shMul;
          e.hp -= effDps * dt;
          if (this.checkDeath(e)) continue;
        }

        // Shield Regen
        if (e.maxShield > 0 && e.shield < e.maxShield) {
          if (e.shieldTimer > 0) e.shieldTimer -= dt;
          else {
            e.shield = e.maxShield;
            this.spawnRing(e.x, e.y, "#38bdf8", 22);
          }
        }

        // Medic Enemy Heal
        if (e.isMedic && e.stunTimer <= 0) {
          e.medicTimer -= dt;
          if (e.medicTimer <= 0) {
            e.medicTimer = 1.45;
            this.spawnRing(e.x, e.y, "#34d399", 95);
            for (const ally of this.enemies) {
              if (ally.alive && dist(e.x, e.y, ally.x, ally.y) <= 95) {
                ally.hp = Math.min(ally.maxHp, ally.hp + (ally.id === e.id ? 14 : 38));
              }
            }
          }
        }

        if (e.stunTimer > 0) continue;

        // Soldier Melee Blocking
        let blocker = null;
        for (const s of this.soldiers) {
          if (!s.alive) continue;
          const used = blockCounts.get(s.id) || 0;
          if (used < s.blockCap && dist(e.x, e.y, s.x, s.y) <= 28) {
            blocker = s;
            blockCounts.set(s.id, used + 1);
            break;
          }
        }
        if (blocker) {
          e.atkTimer -= dt;
          if (e.atkTimer <= 0) {
            e.atkTimer = 0.85;
            blocker.hp -= e.atk || 14;
            blocker.hitFlash = 0.14;
          }
          continue;
        }

        const path = this.stage.paths[e.pathIdx];
        const wp = path[e.wpIdx];
        if (!wp) continue;
        const spd = e.slowTimer > 0 ? e.speed * getBal("iceSlowFactor", 0.5) : e.speed;
        const dx = wp.x - e.x;
        const dy = wp.y - e.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        const step = spd * dt;
        e.progress += step;

        if (d <= step) {
          e.x = wp.x;
          e.y = wp.y;
          e.wpIdx++;
          if (e.wpIdx >= path.length) {
            e.alive = false;
            this.coreHp = Math.max(0, this.coreHp - (e.coreDmg || 1));
            this.shake = 14;
            this.coreFlash = 1;
            this.burstParticles(e.x, e.y, "#f43f5e", 22);
            window.TacAudio.coreHit();
            if (this.cb.onCoreHit) this.cb.onCoreHit(this.coreHp, this.maxCoreHp);
            if (this.coreHp <= 0) {
              this.ended = true;
              this.waveActive = false;
              window.TacAudio.lose();
              if (this.cb.onDefeat) this.cb.onDefeat();
              return;
            }
          }
        } else {
          e.x += (dx / d) * step;
          e.y += (dy / d) * step;
        }
      }
      this.enemies = this.enemies.filter((e) => e.alive);
    }

    /* ==================== FAMILY 1: Archer & 4 Subclasses ==================== */
    updateArcherFamily(pad, t, dt) {
      const slots = this.getEffectiveSlots(pad.owner, t.classId);
      const sch = window.CLASS_SCHEMAS[t.classId];
      const range = sch.range;

      // Subclass: SniperArcher (Long-range railgun sniper; defaults to "strongest" unless user changes target_mode!)
      if (t.classId === "sniper_archer") {
        const tMode = this.getEffectiveTargetMode(pad.owner, t.classId, "strongest");
        const tgt = this.findTarget(pad, range, tMode);
        t.lockTargetId = tgt ? tgt.id : null;
        if (tgt) t.angle = Math.atan2(tgt.y - pad.y, tgt.x - pad.x);
        t.charge = Math.min(t.chargeMax, t.charge + dt);
        if (t.charge < t.chargeMax || !tgt || !slots.some(Boolean)) return;

        // Advance inherited/overridden Archer.on_fire() slot!
        let chipId = null;
        let usedIdx = 0;
        for (let i = 0; i < slots.length; i++) {
          const idx = t.slotIdx % slots.length;
          t.slotIdx = (t.slotIdx + 1) % slots.length;
          if (slots[idx]) { chipId = slots[idx]; usedIdx = idx; break; }
        }
        if (!chipId) return;

        // Evaluate conditional branch chip: if target.shield > 0 -> emp, else -> 0.78x shot!
        let actualChip = chipId;
        let condMul = 1;
        if (chipId === "if_emp") {
          actualChip = tgt.shield > 0 ? "emp" : "shot";
          if (actualChip === "shot") condMul = 0.78;
        }

        t.charge = 0;
        t.recoil = 10;
        this.traceFire(pad, t.classId, usedIdx);
        this.traceSkill(pad, t.classId);
        window.TacAudio.shot("sniper");
        const beamCol = actualChip === "emp" ? "#22d3ee" : "#f43f5e";
        const mx = pad.x + Math.cos(t.angle) * 22;
        const my = pad.y + Math.sin(t.angle) * 22;
        this.spawnMuzzle(mx, my, t.angle, beamCol, 22);
        if (!this.headless) this.beams.push({ x1: mx, y1: my, x2: tgt.x, y2: tgt.y, color: beamCol, kind: "railgun", life: 0.28, maxLife: 0.28 });
        this.spawnRing(tgt.x, tgt.y, beamCol, 34, actualChip === "emp" ? "emp_hex" : "normal");

        if (actualChip === "emp") {
          this.applyDamage(tgt, "emp");
        } else {
          this.applyDamage(tgt, "shot", { dmgMul: getBal("sniperDmgMul", 3.1) * condMul, dmgType: "physical", ignoreArmor: true, isSniper: true });
        }
        return;
      }

      const archerTargetMode = this.getEffectiveTargetMode(pad.owner, t.classId, "first");

      // Queued follow-up shot (RapidArcher double-shot!)
      if (t.burstQueue.length > 0) {
        t.burstQueue[0].delay -= dt;
        if (t.burstQueue[0].delay <= 0) {
          const item = t.burstQueue.shift();
          const tgt = this.findTarget(pad, range, archerTargetMode);
          if (tgt) {
            t.angle = Math.atan2(tgt.y - pad.y, tgt.x - pad.x);
            this.fireArrow(pad, t, tgt, item.kind, item.mul, false, false);
          }
        }
        return;
      }

      t.slotTimer -= dt;
      if (t.slotTimer > 0) return;
      if (!slots.some(Boolean)) return;
      const tgt = this.findTarget(pad, range, archerTargetMode);
      if (!tgt) { t.slotTimer = 0.08; return; }

      let chipId = null;
      let usedIdx = 0;
      for (let i = 0; i < slots.length; i++) {
        const idx = t.slotIdx % slots.length;
        t.slotIdx = (t.slotIdx + 1) % slots.length;
        if (slots[idx]) { chipId = slots[idx]; usedIdx = idx; break; }
      }
      if (!chipId) return;

      // Conditional branch evaluation (if target.shield > 0: emp() else: 0.78x shot())
      let actualChip = chipId;
      let condMul = 1;
      if (chipId === "if_emp") {
        actualChip = tgt.shield > 0 ? "emp" : "shot";
        if (actualChip === "shot") condMul = 0.78;
      }

      t.angle = Math.atan2(tgt.y - pad.y, tgt.x - pad.x);
      t.recoil = 6;
      t.shotCount++;
      this.traceFire(pad, t.classId, usedIdx);

      const isRapid = t.classId === "rapid_archer";
      const isStun = t.classId === "stun_archer";
      const isPierce = t.classId === "pierce_archer";

      const triggerStun = isStun && t.shotCount % 2 === 0;
      if (triggerStun) {
        this.traceSkill(pad, t.classId);
        this.spawnRing(tgt.x, tgt.y, "#facc15", 34);
      }

      const baseMul = (isRapid ? 1.08 : isStun ? 1.28 : isPierce ? 1.16 : 1.0) * condMul;
      this.fireArrow(pad, t, tgt, actualChip, baseMul, triggerStun, isPierce);

      if (isRapid) {
        this.traceSkill(pad, t.classId);
        // RapidArcher follow-up arrow is always a physical shot so EMP slot immediately chains into damage!
        t.burstQueue.push({ kind: "shot", mul: 1.05, delay: 0.08 });
      }
      if (isPierce) {
        this.traceSkill(pad, t.classId);
        const extras = this.enemies
          .filter((e) => e.alive && e.id !== tgt.id && dist(pad.x, pad.y, e.x, e.y) <= range)
          .slice(0, getBal("pierceExtraTargets", 2));
        extras.forEach((ex) => {
          const exChip = chipId === "if_emp" ? (ex.shield > 0 ? "emp" : "shot") : actualChip;
          this.fireArrow(pad, t, ex, exChip, 0.85 * condMul, false, true);
        });
      }

      window.TacAudio.shot(actualChip);
      t.slotTimer = isRapid ? 0.26 : 0.42;
    }

    fireArrow(pad, t, tgt, kind, dmgMul, applyStun, applyBleed) {
      const col =
        kind === "emp" ? "#22d3ee"
        : applyStun ? "#facc15"
        : applyBleed ? "#fb7185"
        : window.CLASS_SCHEMAS[t.classId].color;
      const sx = pad.x + Math.cos(t.angle) * 16;
      const sy = pad.y + Math.sin(t.angle) * 16;
      this.spawnMuzzle(sx, sy, t.angle, col, 12);
      const vfx =
        kind === "emp" ? "emp"
        : applyStun ? "stun"
        : applyBleed ? "pierce"
        : t.classId === "rapid_archer" ? "rapid"
        : "arrow";
      this.projectiles.push({
        x: sx, y: sy,
        tx: tgt.x, ty: tgt.y,
        targetId: tgt.id,
        angle: t.angle,
        kind,
        vfx,
        dmgType: "physical",
        dmgMul,
        applyStun,
        stunDur: 1.15,
        armorShred: applyStun ? 12 : 0,
        armorPierce: t.classId === "rapid_archer" ? 7 : 0,
        applyBleed,
        speed: 640,
        color: col,
        trail: [{ x: sx, y: sy }],
      });
    }

    /* ==================== FAMILY 2: Mage & 3 Subclasses (Lightning / Fire / Ice) ==================== */
    updateMageFamily(pad, t, dt) {
      const slots = this.getEffectiveSlots(pad.owner, t.classId);
      const sch = window.CLASS_SCHEMAS[t.classId];
      const range = sch.range;

      t.slotTimer -= dt;
      if (t.slotTimer > 0) return;
      if (!slots.some(Boolean)) return;
      const mageTargetMode = this.getEffectiveTargetMode(pad.owner, t.classId, "first");
      const tgt = this.findTarget(pad, range, mageTargetMode);
      if (!tgt) { t.slotTimer = 0.08; return; }

      let chipId = null;
      let usedIdx = 0;
      for (let i = 0; i < slots.length; i++) {
        const idx = t.slotIdx % slots.length;
        t.slotIdx = (t.slotIdx + 1) % slots.length;
        if (slots[idx]) { chipId = slots[idx]; usedIdx = idx; break; }
      }
      if (!chipId) return;

      let actualChip = chipId;
      let condMul = 1;
      if (chipId === "if_emp_arc") {
        actualChip = tgt.shield > 0 ? "emp" : "arcane";
        if (actualChip === "arcane") condMul = 0.78;
      }

      t.angle = Math.atan2(tgt.y - pad.y, tgt.x - pad.x);
      t.recoil = 5;
      t.castCount++;
      this.traceFire(pad, t.classId, usedIdx);

      const isLit = t.classId === "lightning_mage";
      const isFire = t.classId === "fire_mage";
      const isIce = t.classId === "ice_mage";

      if (isFire || isIce) this.traceSkill(pad, t.classId);

      const orbCol = actualChip === "emp" ? "#22d3ee" : sch.color;
      const mx = pad.x + Math.cos(t.angle) * 14;
      const my = pad.y + Math.sin(t.angle) * 14;
      this.spawnMuzzle(mx, my, t.angle, orbCol, 15);
      this.projectiles.push({
        x: mx, y: my,
        tx: tgt.x, ty: tgt.y,
        targetId: tgt.id,
        angle: t.angle,
        kind: actualChip,
        vfx: actualChip === "emp" ? "emp" : isFire ? "fire" : isIce ? "ice" : isLit ? "lightning" : "arcane",
        dmgType: "magic",
        dmgMul: (isLit ? 1.2 : isFire ? 1.24 : isIce ? 0.72 : 1.1) * condMul,
        applyBurn: isFire && actualChip !== "emp",
        frostChill: isIce && actualChip !== "emp",
        speed: 550,
        color: orbCol,
        trail: [{ x: mx, y: my }],
      });
      window.TacAudio.shot(isFire ? "fire" : "ice");

      if (t.castCount >= 3) {
        t.castCount = 0;
        if (isLit) {
          this.traceSkill(pad, t.classId);
          const targets = this.enemies
            .filter((e) => e.alive && dist(pad.x, pad.y, e.x, e.y) <= range + 45)
            .sort((a, b) => b.progress - a.progress)
            .slice(0, getBal("lightningMaxTargets", 4));
          let prevX = pad.x, prevY = pad.y;
          const chainDmg = getBal("lightningChainDmg", 46);
          for (const e of targets) {
            if (!this.headless) this.beams.push({ x1: prevX, y1: prevY, x2: e.x, y2: e.y, color: "#c084fc", kind: "lightning", seed: Math.random() * 1000, life: 0.28, maxLife: 0.28 });
            this.burstParticles(e.x, e.y, "#e879f9", 7, "spark");
            this.applyDamage(e, "arcane", { rawDmg: chainDmg, dmgType: "magic" });
            prevX = e.x; prevY = e.y;
          }
        } else if (isIce) {
          this.traceSkill(pad, t.classId);
          this.spawnRing(pad.x, pad.y, "#38bdf8", range * 0.92, "frost");
          this.burstParticles(pad.x, pad.y, "#7dd3fc", 14, "shard");
          const iceTargets = this.enemies
            .filter((e) => e.alive && dist(pad.x, pad.y, e.x, e.y) <= range * 0.92)
            .sort((a, b) => b.progress - a.progress)
            .slice(0, getBal("iceSlowMaxTargets", 4));
          for (const e of iceTargets) {
            e.slowTimer = Math.max(e.slowTimer, 3.0);
          }
        }
      }

      t.slotTimer = isIce ? 0.56 : (isLit || isFire ? 0.45 : 0.48);
    }

    /* ==================== FAMILY 3: Barracks & 3 Subclasses ==================== */
    updateBarracksFamily(pad, t, dt) {
      const count = t.squadSize || 2;
      for (let i = 0; i < count; i++) {
        const alive = this.soldiers.some((s) => s.padId === pad.id && s.slotIdx === i && s.alive);
        if (!alive) {
          t.respawnTimers[i] -= dt;
          if (t.respawnTimers[i] <= 0) {
            this.spawnSoldierForBarracks(pad, i);
            if (t.classId === "legion_barracks") this.traceSkill(pad, t.classId);
          }
        }
      }
      if (t.classId === "fortress_barracks") {
        // Periodic trace hint when fortress soldiers are healing/blocking
        if (this.soldiers.some((s) => s.padId === pad.id && s.hp < s.maxHp)) {
          this.traceSkill(pad, t.classId);
        }
      }
    }

    /* ==================== FAMILY 4: Cannon & 3 Subclasses (Lava / Quake / Cluster) ==================== */
    updateCannonFamily(pad, t, dt) {
      const slots = this.getEffectiveSlots(pad.owner, t.classId);
      const sch = window.CLASS_SCHEMAS[t.classId];
      const range = sch.range;

      t.cannonTimer -= dt;
      if (t.cannonTimer > 0) return;
      const shells = slots.filter(Boolean);
      if (shells.length === 0) return;
      const cannonMode = this.getEffectiveTargetMode(pad.owner, t.classId, "cluster");
      const tgt = this.findTarget(pad, range, cannonMode);
      if (!tgt) { t.cannonTimer = 0.14; return; }

      t.cannonTimer = t.cannonCd;
      t.angle = Math.atan2(tgt.y - pad.y, tgt.x - pad.x);
      t.recoil = 9;
      this.traceFire(pad, t.classId, 0);
      window.TacAudio.shot("fire");
      const mx = pad.x + Math.cos(t.angle) * 20;
      const my = pad.y + Math.sin(t.angle) * 20;
      this.spawnMuzzle(mx, my, t.angle, sch.color, 20);
      this.burstParticles(mx, my, "rgba(203,213,225,0.65)", 5, "smoke");

      this.projectiles.push({
        isCannon: true,
        classId: t.classId,
        pad,
        sx: mx, sy: my,
        x: mx, y: my,
        gx: mx, gy: my,
        tx: tgt.x, ty: tgt.y,
        t: 0,
        dur: 0.5,
        shells,
        color: sch.color,
        trail: [{ x: mx, y: my }],
      });
    }

    detonateCannon(p) {
      const isLava = p.classId === "lava_cannon";
      const isQuake = p.classId === "quake_cannon";
      const isCluster = p.classId === "cluster_cannon";
      const hasEmpShell = !!(p.shells && p.shells.includes("emp_shell"));
      const blastR = isQuake ? 90 : 82;

      this.spawnRing(p.tx, p.ty, p.color, blastR, isQuake ? "quake" : "normal");
      if (hasEmpShell) this.spawnRing(p.tx, p.ty, "#22d3ee", blastR * 0.92, "emp_hex");
      this.burstParticles(p.tx, p.ty, isLava ? "#fb923c" : p.color, 18, isLava ? "ember" : "spark");
      this.burstParticles(p.tx, p.ty, "rgba(148,163,184,0.55)", 7, "smoke");
      this.shake = Math.max(this.shake, isQuake ? 7 : 5);
      if (!this.headless) window.TacAudio.kill();

      const applyWave = (mult = 1) => {
        const cap = getBal("cannonMaxTargets", 4) + ((this.rogueBuffs && this.rogueBuffs.cannonCapBonus) || 0);
        const stunDur = getBal("quakeStunDur", 0.8);
        const victims = this.enemies
          .filter((e) => e.alive && dist(p.tx, p.ty, e.x, e.y) <= blastR)
          .sort((a, b) => dist(p.tx, p.ty, a.x, a.y) - dist(p.tx, p.ty, b.x, b.y))
          .slice(0, cap);
        for (const kind of p.shells) {
          for (const e of victims) {
            if (!e.alive) continue;
            this.applyDamage(e, kind, {
              dmgMul: mult,
              dmgType: "physical",
              applyStun: isQuake,
              stunDur,
            });
          }
        }
      };

      applyWave(isLava ? getBal("lavaImpactMul", 0.8) : 1);
      if (isCluster) {
        if (p.pad) this.traceSkill(p.pad, "cluster_cannon");
        this.spawnRing(p.tx, p.ty, "#fde047", blastR * 0.85, "normal");
        for (let k = 0; k < 3; k++) {
          const ang = (k / 3) * Math.PI * 2 + 0.4;
          const bx = p.tx + Math.cos(ang) * 34;
          const by = p.ty + Math.sin(ang) * 34;
          this.spawnRing(bx, by, "#fbbf24", 42, "normal");
          this.burstParticles(bx, by, "#fde047", 9, "spark");
        }
        applyWave(getBal("clusterBonusMul", 0.68));
      } else if (isLava) {
        if (p.pad) this.traceSkill(p.pad, "lava_cannon");
        this.groundZones.push({ x: p.tx, y: p.ty, r: 64, life: 3.1, maxLife: 3.1, tick: 0.3, seed: Math.random() * 10 });
      } else if (isQuake) {
        if (p.pad) this.traceSkill(p.pad, "quake_cannon");
        this.spawnRing(p.tx, p.ty, "#facc15", blastR + 12, "quake");
        this.burstParticles(p.tx, p.ty, "#fde047", 14, "shard");
      }
    }

    /* ==================== Render ==================== */
    render() {
      const ctx = this.ctx;
      ctx.save();
      if (this.shake > 0.2) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

      this.drawGrid(ctx);
      if (!this.stage) { ctx.restore(); return; }

      this.drawPaths(ctx);

      // LavaCannon Volcanic Magma Crater Pools (multi-layer molten glow + animated magma cracks!)
      for (const z of this.groundZones) {
        const fade = Math.min(1, z.life * 0.9);
        const pulse = 0.85 + 0.15 * Math.sin(this.time * 7 + (z.seed || 0));
        ctx.save();
        ctx.globalAlpha = fade * 0.82;
        const grad = ctx.createRadialGradient(z.x, z.y, 4, z.x, z.y, z.r);
        grad.addColorStop(0, "rgba(254, 240, 138, 0.78)");
        grad.addColorStop(0.35, "rgba(249, 115, 22, 0.56)");
        grad.addColorStop(0.75, "rgba(220, 38, 38, 0.36)");
        grad.addColorStop(1, "rgba(24, 9, 9, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fill();

        // Scorched outer dashed magma rim
        ctx.strokeStyle = `rgba(251, 146, 60, ${0.55 * pulse})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r * 0.9, this.time * 0.6, this.time * 0.6 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing volcanic fissure cracks inside crater
        ctx.strokeStyle = `rgba(254, 240, 138, ${0.62 * pulse})`;
        ctx.lineWidth = 1.6;
        const baseA = z.seed || 0;
        for (let k = 0; k < 5; k++) {
          const a = baseA + (k / 5) * Math.PI * 2;
          const r1 = z.r * 0.16;
          const r2 = z.r * 0.52;
          const r3 = z.r * 0.78;
          ctx.beginPath();
          ctx.moveTo(z.x + Math.cos(a) * r1, z.y + Math.sin(a) * r1);
          ctx.lineTo(z.x + Math.cos(a + 0.18) * r2, z.y + Math.sin(a + 0.18) * r2);
          ctx.lineTo(z.x + Math.cos(a - 0.12) * r3, z.y + Math.sin(a - 0.12) * r3);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Range Preview (+ Barracks Interactive Rally Zone!)
      const focusId = this.rallyPickPadId ?? this.selectedPadId ?? this.hoverPadId;
      if (focusId !== null) {
        const pad = this.pads.find((p) => p.id === focusId);
        if (pad) {
          const cid = pad.tower ? pad.tower.classId : "archer";
          const sch = window.CLASS_SCHEMAS[cid];
          const isBar = pad.tower && getBaseFamily(cid) === "barracks";
          const canMoveRally = isBar && pad.id === (this.rallyPickPadId ?? this.selectedPadId) && !(this.stage.lockInWave && this.waveActive) && (!this.coopMode || pad.owner === this.myRole);
          ctx.save();
          ctx.beginPath();
          ctx.arc(pad.x, pad.y, sch.range, 0, Math.PI * 2);
          ctx.fillStyle = isBar
            ? (canMoveRally ? "rgba(16, 185, 129, 0.13)" : "rgba(16, 185, 129, 0.08)")
            : sch.damageType === "magic"
              ? "rgba(129, 140, 248, 0.09)"
              : "rgba(34, 211, 238, 0.07)";
          ctx.fill();
          ctx.strokeStyle = isBar ? "#34d399" : sch.color;
          ctx.globalAlpha = canMoveRally ? 0.82 : 0.55;
          ctx.setLineDash([7, 5]);
          ctx.lineWidth = canMoveRally ? 2.4 : 1.8;
          ctx.stroke();
          ctx.setLineDash([]);

          // Live Rally Target Reticle following cursor inside green circle!
          if (canMoveRally) {
            const mp = this.mousePos;
            const d = dist(mp.x, mp.y, pad.x, pad.y);
            if (d <= sch.range && d > 26 && this.hoverPadId === null) {
              ctx.globalAlpha = 0.95;
              ctx.strokeStyle = "#facc15";
              ctx.lineWidth = 2;
              ctx.beginPath(); ctx.arc(mp.x, mp.y, 12, 0, Math.PI * 2); ctx.stroke();
              ctx.fillStyle = "#facc15";
              ctx.beginPath(); ctx.arc(mp.x, mp.y, 3.5, 0, Math.PI * 2); ctx.fill();
              const hint = "🚩 点击驻守此处";
              ctx.font = '800 12.5px "Segoe UI", "Microsoft YaHei", sans-serif';
              const tw = ctx.measureText(hint).width + 16;
              roundRect(ctx, mp.x - tw / 2, mp.y - 34, tw, 22, 7);
              ctx.fillStyle = "rgba(8, 15, 28, 0.92)"; ctx.fill();
              ctx.strokeStyle = "#34d399"; ctx.lineWidth = 1.5; ctx.stroke();
              ctx.fillStyle = "#a7f3d0";
              ctx.textAlign = "center"; ctx.textBaseline = "middle";
              ctx.fillText(hint, mp.x, mp.y - 23);
            }
          }
          ctx.restore();
        }
      }

      for (const pad of this.pads) this.drawPadAndTower(ctx, pad);
      for (const s of this.soldiers) this.drawSoldier(ctx, s);
      for (const e of this.enemies) this.drawEnemy(ctx, e);

      // Muzzle Flashes (additive bloom at barrel tip)
      if (this.muzzles.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (const m of this.muzzles) {
          const a = Math.max(0, m.life / m.maxLife);
          ctx.save();
          ctx.translate(m.x, m.y);
          ctx.rotate(m.angle);
          ctx.globalAlpha = a * 0.9;
          const len = m.size * (0.7 + (1 - a) * 0.6);
          const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, len);
          grad.addColorStop(0, "#ffffff");
          grad.addColorStop(0.4, m.color);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(len * 0.3, 0, len * 0.75, len * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      // Soldier Melee Sword Slash Arcs
      if (this.slashes.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (const sl of this.slashes) {
          const a = Math.max(0, sl.life / sl.maxLife);
          ctx.save();
          ctx.translate(sl.x, sl.y);
          ctx.rotate(sl.angle);
          ctx.globalAlpha = a;
          ctx.strokeStyle = sl.color;
          ctx.lineWidth = 4.5 * a + 1;
          ctx.beginPath();
          ctx.arc(0, 0, 16, -0.95, 0.95);
          ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.6 * a;
          ctx.beginPath();
          ctx.arc(0, 0, 16, -0.8, 0.8);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      // Beams (Procedural Jagged Chain Lightning + Railgun Shock-Ring Laser!)
      if (this.beams.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (const b of this.beams) {
          const a = Math.max(0, b.life / b.maxLife);
          ctx.save();
          ctx.globalAlpha = a;
          if (b.kind === "lightning") {
            const segs = 7;
            const dx = b.x2 - b.x1;
            const dy = b.y2 - b.y1;
            const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
            const nx = -dy / len;
            const ny = dx / len;
            const pts = [{ x: b.x1, y: b.y1 }];
            for (let s = 1; s < segs; s++) {
              const t = s / segs;
              const jig = Math.sin((b.seed || 1) + s * 19.7 + this.time * 42) * 14;
              pts.push({ x: b.x1 + dx * t + nx * jig, y: b.y1 + dy * t + ny * jig });
            }
            pts.push({ x: b.x2, y: b.y2 });
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.shadowColor = b.color;
            ctx.shadowBlur = 14;
            ctx.strokeStyle = b.color;
            ctx.lineWidth = 5 * a + 1.5;
            ctx.beginPath();
            pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
            ctx.stroke();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.8 * a + 0.5;
            ctx.stroke();
            // Secondary electric branch fork
            const mid = pts[3];
            ctx.globalAlpha = a * 0.6;
            ctx.strokeStyle = "#e879f9";
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(mid.x, mid.y);
            ctx.lineTo(mid.x + nx * 18 + dx * 0.08, mid.y + ny * 18 + dy * 0.08);
            ctx.stroke();
          } else if (b.kind === "railgun") {
            const dx = b.x2 - b.x1;
            const dy = b.y2 - b.y1;
            const ang = Math.atan2(dy, dx);
            ctx.shadowColor = b.color;
            ctx.shadowBlur = 16;
            ctx.strokeStyle = b.color;
            ctx.lineWidth = 6.5 * a + 1.5;
            ctx.beginPath();
            ctx.moveTo(b.x1, b.y1);
            ctx.lineTo(b.x2, b.y2);
            ctx.stroke();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.4 * a;
            ctx.stroke();
            // 3 perpendicular electromagnetic shock-rings along the railgun trajectory
            for (const frac of [0.22, 0.52, 0.8]) {
              const rx = b.x1 + dx * frac;
              const ry = b.y1 + dy * frac;
              const rad = (1 - a) * 16 + 5;
              ctx.save();
              ctx.translate(rx, ry);
              ctx.rotate(ang);
              ctx.strokeStyle = b.color;
              ctx.lineWidth = 1.8 * a;
              ctx.beginPath();
              ctx.ellipse(0, 0, rad * 0.35, rad, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
          } else {
            ctx.strokeStyle = b.color;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(b.x1, b.y1);
            ctx.lineTo(b.x2, b.y2);
            ctx.stroke();
            ctx.strokeStyle = "#fff";
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();
      }

      // Projectiles (Distinct Signature Silhouettes + Luminous Trails + Cannon 3D Ground Shadows!)
      for (const p of this.projectiles) {
        ctx.save();
        // Cannon Ground Shadow underneath parabolic arc (instant 3D height cue!)
        if (p.isCannon && typeof p.gx === "number") {
          const alt = Math.max(0, p.gy - p.y);
          const sScale = Math.max(0.45, 1 - alt / 160);
          ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
          ctx.beginPath();
          ctx.ellipse(p.gx, p.gy + 4, 10 * sScale, 4.5 * sScale, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Tapered glowing motion trail
        if (p.trail && p.trail.length >= 2) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let ti = 1; ti < p.trail.length; ti++) {
            const frac = ti / p.trail.length;
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = frac * 0.65;
            ctx.lineWidth = (p.isCannon ? 5.5 : p.vfx === "fire" ? 5 : 3.2) * frac;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(p.trail[ti - 1].x, p.trail[ti - 1].y);
            ctx.lineTo(p.trail[ti].x, p.trail[ti].y);
            ctx.stroke();
          }
          ctx.restore();
        }

        ctx.translate(p.x, p.y);
        if (p.isCannon) {
          // Artillery Warhead (glowing molten/gold/EMP bomb shell)
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 14;
          ctx.fillStyle = "#1e293b";
          ctx.beginPath();
          ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2.4;
          ctx.stroke();
          ctx.fillStyle = p.shells && p.shells.includes("emp_shell") ? "#22d3ee" : "#fef08a";
          ctx.beginPath();
          ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.vfx === "emp") {
          // Spinning Cyan EMP Electric Pulse Orb
          ctx.globalCompositeOperation = "lighter";
          ctx.shadowColor = "#22d3ee";
          ctx.shadowBlur = 14;
          ctx.strokeStyle = "#22d3ee";
          ctx.lineWidth = 2;
          ctx.rotate(this.time * 14);
          ctx.beginPath();
          ctx.arc(0, 0, 6.2, 0, Math.PI * 1.35);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, 6.2, Math.PI, Math.PI * 2.1);
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.vfx === "fire") {
          // Blazing Fireball (white-hot core + gold + crimson corona)
          ctx.globalCompositeOperation = "lighter";
          ctx.rotate(p.angle || 0);
          ctx.shadowColor = "#f97316";
          ctx.shadowBlur = 16;
          ctx.fillStyle = "#ef4444";
          ctx.beginPath();
          ctx.ellipse(-2, 0, 9.5, 6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#facc15";
          ctx.beginPath();
          ctx.arc(1, 0, 4.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(2.5, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.vfx === "ice") {
          // Crystalline 6-Point Frost Spear
          ctx.globalCompositeOperation = "lighter";
          ctx.rotate(p.angle || 0);
          ctx.shadowColor = "#38bdf8";
          ctx.shadowBlur = 14;
          ctx.fillStyle = "#bae6fd";
          ctx.beginPath();
          ctx.moveTo(10, 0);
          ctx.lineTo(0, -4.5);
          ctx.lineTo(-8, 0);
          ctx.lineTo(0, 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else if (p.vfx === "arcane" || p.vfx === "lightning") {
          // Arcane / Lightning Pulsing Rune Orb
          ctx.globalCompositeOperation = "lighter";
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 14;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.rotate(this.time * 9);
          ctx.strokeStyle = "#e9d5ff";
          ctx.lineWidth = 1.4;
          ctx.strokeRect(-5, -5, 10, 10);
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Aerodynamic Glowing Energy Arrow / Pierce Lance / Stun Bolt
          ctx.globalCompositeOperation = "lighter";
          ctx.rotate(p.angle || 0);
          const len = p.vfx === "pierce" ? 14 : p.vfx === "stun" ? 12 : 10;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 12;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.vfx === "pierce" ? 3.2 : 2.5;
          ctx.beginPath();
          ctx.moveTo(-len, 0);
          ctx.lineTo(len * 0.8, 0);
          ctx.stroke();
          // Arrowhead chevron
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(len * 0.95, 0);
          ctx.lineTo(len * 0.15, -3.6);
          ctx.lineTo(len * 0.35, 0);
          ctx.lineTo(len * 0.15, 3.6);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Shockwave Rings (Normal / EMP Hex Shatter / Frost Snowflake Nova / Quake Fissures / Martyr Blast!)
      for (const r of this.rings) {
        const a = Math.max(0, r.life / r.maxLife);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = a;
        if (r.kind === "emp_hex") {
          ctx.strokeStyle = "#22d3ee";
          ctx.lineWidth = 3 * a + 1;
          drawHex(ctx, r.x, r.y, r.r);
          ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.2;
          drawHex(ctx, r.x, r.y, r.r * 0.78);
          ctx.stroke();
        } else if (r.kind === "frost") {
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2.8 * a + 1;
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
          ctx.stroke();
          // 6 rotating snowflake crystal spokes
          ctx.strokeStyle = "#bae6fd";
          ctx.lineWidth = 1.8 * a;
          const rot = this.time * 2;
          for (let k = 0; k < 6; k++) {
            const ang = rot + (k / 6) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(r.x + Math.cos(ang) * (r.r * 0.3), r.y + Math.sin(ang) * (r.r * 0.3));
            ctx.lineTo(r.x + Math.cos(ang) * r.r, r.y + Math.sin(ang) * r.r);
            ctx.stroke();
          }
        } else if (r.kind === "quake") {
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 4 * a + 1;
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = "#fb923c";
          ctx.lineWidth = 2 * a;
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r * 0.72, 0, Math.PI * 2);
          ctx.stroke();
          // 8 radial seismic ground fissures
          ctx.strokeStyle = "#fef08a";
          ctx.lineWidth = 1.8 * a;
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + 0.25;
            ctx.beginPath();
            ctx.moveTo(r.x + Math.cos(ang) * (r.r * 0.22), r.y + Math.sin(ang) * (r.r * 0.22));
            ctx.lineTo(r.x + Math.cos(ang + 0.08) * (r.r * 0.62), r.y + Math.sin(ang + 0.08) * (r.r * 0.62));
            ctx.lineTo(r.x + Math.cos(ang - 0.06) * (r.r * 0.96), r.y + Math.sin(ang - 0.06) * (r.r * 0.96));
            ctx.stroke();
          }
        } else if (r.kind === "martyr") {
          const grad = ctx.createRadialGradient(r.x, r.y, 4, r.x, r.y, r.r);
          grad.addColorStop(0, "rgba(254, 240, 138, 0.55)");
          grad.addColorStop(0.6, "rgba(251, 146, 60, 0.32)");
          grad.addColorStop(1, "rgba(251, 146, 60, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#fb923c";
          ctx.lineWidth = 3.6 * a + 1;
          ctx.stroke();
        } else {
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 2.6 * a + 0.8;
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Particles (Sparks, Embers, Frost Shards, Artillery Smoke!)
      for (const pt of this.particles) {
        const a = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        if (pt.style === "smoke") {
          ctx.globalAlpha = a * 0.42;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = a;
          if (pt.style === "shard") {
            ctx.translate(pt.x, pt.y);
            ctx.rotate(pt.rot || 0);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.moveTo(0, -pt.size * 1.4);
            ctx.lineTo(pt.size * 0.75, 0);
            ctx.lineTo(0, pt.size * 1.4);
            ctx.lineTo(-pt.size * 0.75, 0);
            ctx.closePath();
            ctx.fill();
          } else if (pt.style === "ember") {
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size * (0.5 + a * 0.6), 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Elongated glowing spark streak
            ctx.strokeStyle = pt.color;
            ctx.lineWidth = Math.max(1.4, pt.size * 0.75);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(pt.x, pt.y);
            ctx.lineTo(pt.x - pt.vx * 0.045, pt.y - pt.vy * 0.045);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Floating Tactical Combat Popups (⚡破盾 -35, 🎯-68, 💫STUN, 💥自爆!)
      if (this.floatTexts.length > 0) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const ft of this.floatTexts) {
          const a = Math.min(1, (ft.life / ft.maxLife) * 1.6);
          ctx.globalAlpha = Math.max(0, a);
          ctx.font = `900 ${ft.size}px "JetBrains Mono", "Segoe UI", "Microsoft YaHei", sans-serif`;
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = "rgba(4, 7, 14, 0.92)";
          ctx.strokeText(ft.text, ft.x, ft.y);
          ctx.fillStyle = ft.color;
          ctx.fillText(ft.text, ft.x, ft.y);
        }
        ctx.restore();
      }

      // Onboarding breathing click prompt on towers/pads until player clicks once this stage!
      this.drawPadClickOnboarding(ctx);

      // Rich hover tooltip on any tower/pad OR spawn portal so players see per-lane enemy intel!
      this.drawHoverTooltip(ctx);
      this.drawPortalTooltip(ctx);

      if (this.coreFlash > 0) {
        ctx.save();
        ctx.strokeStyle = `rgba(244, 63, 94, ${this.coreFlash * 0.7})`;
        ctx.lineWidth = 18;
        ctx.strokeRect(0, 0, W, H);
        ctx.restore();
      }
      ctx.restore();
    }

    drawGrid(ctx) {
      if (window.GameSprites && window.GameSprites.drawBackground) {
        window.GameSprites.drawBackground(ctx, W, H, !!(this.stage && this.stage.id >= 6), this.time);
        return;
      }
      ctx.fillStyle = "#0a0f1a";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(40, 54, 82, 0.3)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 45) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y <= H; y += 45) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }

    getLaneName(pathIdx) {
      const total = (this.stage && this.stage.paths && this.stage.paths.length) || 1;
      if (total === 1) return "进攻入口";
      if (total === 2) return pathIdx === 0 ? "上路入口" : "下路入口";
      if (total === 3) return pathIdx === 0 ? "上路入口" : pathIdx === 1 ? "中路入口" : "下路入口";
      return `第 ${pathIdx + 1} 路入口`;
    }

    getPortalWaveSummary(pathIdx, wIdx) {
      if (!this.stage || !this.stage.waves[wIdx]) return [];
      const counts = new Map();
      for (const sp of this.stage.waves[wIdx].spawns) {
        if ((sp.path || 0) !== pathIdx) continue;
        counts.set(sp.type, (counts.get(sp.type) || 0) + sp.count);
      }
      return Array.from(counts.entries()).map(([type, count]) => ({
        type,
        count,
        et: window.ENEMY_TYPES[type] || { ico: "●", name: type, tip: "" },
      }));
    }

    drawPaths(ctx) {
      this.stage.paths.forEach((path, pathIdx) => {
        const isHot = this.hoverPortalIdx === pathIdx;
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        if (isHot) {
          ctx.strokeStyle = "rgba(244, 63, 94, 0.28)";
          ctx.lineWidth = 48;
          ctx.beginPath();
          path.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
          ctx.stroke();
        }

        ctx.strokeStyle = isHot ? "rgba(42, 22, 38, 0.96)" : "rgba(23, 33, 54, 0.95)";
        ctx.lineWidth = 40;
        ctx.beginPath();
        path.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();

        ctx.strokeStyle = isHot ? "rgba(251, 113, 133, 0.92)" : "rgba(56, 189, 248, 0.24)";
        ctx.lineWidth = isHot ? 3.2 : 2;
        ctx.setLineDash([10, 12]);
        ctx.lineDashOffset = -this.time * (isHot ? 64 : 36);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      });

      const curW = Math.min(this.displayWaveIdx || 0, this.stage.waves.length - 1);
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5);
      const drawnCores = new Set();

      this.stage.paths.forEach((path, pathIdx) => {
        const s = path[0];
        const isHot = this.hoverPortalIdx === pathIdx;
        const curList = this.getPortalWaveSummary(pathIdx, curW);
        const nextList = this.getPortalWaveSummary(pathIdx, curW + 1);

        ctx.save();
        // Breathing outer warning ring on active portals
        if (curList.length > 0 || isHot) {
          drawHex(ctx, s.x, s.y, isHot ? 25 : 21 + pulse * 3);
          ctx.strokeStyle = isHot ? "#facc15" : `rgba(244, 63, 94, ${0.35 + pulse * 0.45})`;
          ctx.lineWidth = isHot ? 2.6 : 1.8;
          ctx.stroke();
        }

        drawHex(ctx, s.x, s.y, isHot ? 19 : 17);
        ctx.fillStyle = isHot ? "rgba(244, 63, 94, 0.45)" : "rgba(244, 63, 94, 0.24)";
        ctx.fill();
        ctx.strokeStyle = isHot ? "#fde047" : "#f43f5e";
        ctx.lineWidth = isHot ? 2.6 : 2;
        ctx.stroke();

        ctx.font = '900 12px "JetBrains Mono", monospace';
        ctx.fillStyle = isHot ? "#fff" : "#ffe4e6";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("IN", s.x, s.y);

        // Always-visible compact per-lane enemy preview pill right next to the spawn portal!
        const showList = curList.length > 0 ? curList : nextList;
        if (showList.length > 0) {
          const isNextOnly = curList.length === 0;
          const badgeTxt = (isNextOnly ? "下波 " : "") + showList.slice(0, 3).map((it) => `${it.et.ico}×${it.count}`).join(" ");
          ctx.font = '800 12.5px "Segoe UI", "Microsoft YaHei", sans-serif';
          const bw = ctx.measureText(badgeTxt).width + 16;
          const bh = 24;
          let bx = s.x - 10;
          let by = s.y + 24;
          if (by + bh > H - 56) by = s.y - 48;
          if (bx + bw > W - 10) bx = W - bw - 10;
          if (bx < 8) bx = 8;

          roundRect(ctx, bx, by, bw, bh, 8);
          ctx.fillStyle = isHot ? "rgba(30, 16, 36, 0.96)" : "rgba(10, 16, 30, 0.92)";
          ctx.fill();
          ctx.strokeStyle = isHot ? "#facc15" : isNextOnly ? "rgba(148, 163, 184, 0.55)" : "rgba(244, 63, 94, 0.8)";
          ctx.lineWidth = isHot ? 2 : 1.5;
          ctx.stroke();

          ctx.fillStyle = isNextOnly ? "#cbd5e1" : "#fff1f2";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(badgeTxt, bx + bw / 2, by + bh / 2 + 0.5);
        }
        ctx.restore();

        const end = path[path.length - 1];
        const key = `${end.x},${end.y}`;
        if (!drawnCores.has(key)) {
          drawnCores.add(key);
          ctx.save();
          drawHex(ctx, end.x, end.y, 26);
          ctx.fillStyle = this.coreFlash > 0 ? "rgba(244, 63, 94, 0.55)" : "#0d1f35";
          ctx.fill();
          ctx.strokeStyle = this.coreFlash > 0 ? "#f43f5e" : "#22d3ee";
          ctx.lineWidth = 2.8;
          ctx.stroke();
          ctx.font = '900 13px "JetBrains Mono", monospace';
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`❤️${this.coreHp}`, end.x, end.y);
          ctx.restore();
        }
      });
    }

    drawSoldier(ctx, s) {
      if (window.GameSprites && window.GameSprites.drawSoldier) {
        window.GameSprites.drawSoldier(ctx, s, this.time);
        return;
      }
      ctx.save();
      ctx.translate(s.x, s.y);
      const r = s.clsId === "fortress_barracks" ? 11.5 : 9;
      ctx.fillStyle = s.hitFlash > 0 ? "#fff" : s.color;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawPadAndTower(ctx, pad) {
      const selected = pad.id === this.selectedPadId;
      const hovered = pad.id === this.hoverPadId;
      const isMine = !this.coopMode || pad.owner === this.myRole;
      const ownerCol = pad.owner === 2 ? "#f59e0b" : "#22d3ee";
      const sch = pad.tower ? window.CLASS_SCHEMAS[pad.tower.classId] : null;
      const isMagic = sch && sch.damageType === "magic";

      ctx.save();

      // Physical buildings: Reinforced Steel Square Pad | Magic buildings: Arcane Hexagon Altar!
      if (isMagic) {
        drawHex(ctx, pad.x, pad.y, 28);
        ctx.fillStyle = selected ? "rgba(168, 85, 247, 0.26)" : "rgba(24, 16, 48, 0.94)";
        ctx.fill();
        ctx.strokeStyle = selected ? "#facc15" : sch.color;
        ctx.lineWidth = selected ? 3 : 2.2;
        ctx.stroke();
      } else {
        roundRect(ctx, pad.x - 25, pad.y - 25, 50, 50, 9);
        ctx.fillStyle = selected ? "rgba(34, 211, 238, 0.22)" : hovered ? "rgba(255,255,255,0.1)" : "rgba(16, 24, 42, 0.94)";
        ctx.fill();
        ctx.strokeStyle = selected ? "#facc15" : this.coopMode ? ownerCol : hovered ? "#94a3b8" : "#3a5078";
        ctx.lineWidth = selected ? 2.8 : this.coopMode ? (isMine ? 2.2 : 1.4) : 1.8;
        ctx.stroke();
        // Corner steel bolts
        ctx.fillStyle = selected ? "#fde047" : "#475569";
        [[-19, -19], [19, -19], [-19, 19], [19, 19]].forEach(([bx, by]) => {
          ctx.beginPath(); ctx.arc(pad.x + bx, pad.y + by, 1.8, 0, Math.PI * 2); ctx.fill();
        });
      }

      // Pad variable name tag (larger legible font)
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.fillStyle = selected ? "#fde047" : "#94a3b8";
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText(`#${pad.id + 1}`, pad.x + 22, pad.y - 22);

      if (this.coopMode) {
        roundRect(ctx, pad.x - 25, pad.y - 25, 22, 14, 4);
        ctx.fillStyle = ownerCol;
        ctx.fill();
        ctx.font = '900 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = "#090d14";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pad.owner === 1 ? "P1" : "P2", pad.x - 14, pad.y - 18);
      }

      if (!pad.tower) {
        ctx.font = '800 13px "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = isMine ? (hovered ? "#38bdf8" : "#7fa0d4") : "#475569";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(isMine ? "+部署" : (pad.owner === 1 ? "P1" : "P2"), pad.x, pad.y + 3);
        ctx.restore();
        return;
      }

      const t = pad.tower;
      const col = sch.color;
      const family = getBaseFamily(t.classId);

      // Upgrade/Parent-Sync flash ring
      if (t.upgradeFlash > 0) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.2;
        ctx.globalAlpha = t.upgradeFlash;
        drawHex(ctx, pad.x, pad.y, 34);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Barracks Rally Tether & Tactical Flag Marker
      if (family === "barracks" && t.rally) {
        ctx.save();
        ctx.strokeStyle = selected ? "rgba(52, 211, 153, 0.85)" : "rgba(16, 185, 129, 0.42)";
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = selected ? 2.4 : 1.7;
        ctx.beginPath(); ctx.moveTo(pad.x, pad.y); ctx.lineTo(t.rally.x, t.rally.y); ctx.stroke();
        ctx.setLineDash([]);

        // Rally Flag Beacon
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
        ctx.strokeStyle = selected ? "#facc15" : "#34d399";
        ctx.lineWidth = selected ? 2.2 : 1.5;
        ctx.beginPath(); ctx.arc(t.rally.x, t.rally.y, selected ? 13 + pulse * 3 : 9, 0, Math.PI * 2); ctx.stroke();
        // Flag pole & pennant
        ctx.strokeStyle = "#f8fafc"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(t.rally.x, t.rally.y + 2); ctx.lineTo(t.rally.x, t.rally.y - 14); ctx.stroke();
        ctx.fillStyle = selected ? "#facc15" : "#10b981";
        ctx.beginPath();
        ctx.moveTo(t.rally.x, t.rally.y - 14);
        ctx.lineTo(t.rally.x + 11, t.rally.y - 10);
        ctx.lineTo(t.rally.x, t.rally.y - 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Draw detailed custom illustrated tower sprite!
      if (window.GameSprites && window.GameSprites.drawTowerModel) {
        window.GameSprites.drawTowerModel(ctx, pad, t, sch, this.time, this.enemies);
      }

      // Crisp legible Tower Chinese name with dark halo above pad
      ctx.font = '800 11.5px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "rgba(6, 10, 18, 0.92)";
      ctx.strokeText(sch.cn, pad.x, pad.y - 27);
      ctx.fillStyle = col;
      ctx.fillText(sch.cn, pad.x, pad.y - 27);

      ctx.restore();
    }

    drawEnemy(ctx, e) {
      if (window.GameSprites && window.GameSprites.drawEnemy) {
        window.GameSprites.drawEnemy(ctx, e, this.time);
        return;
      }
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    /* Visual onboarding hint so players immediately realize prebuilt towers & pads are clickable! */
    drawPadClickOnboarding(ctx) {
      if (!this.stage || this.waveActive || this.ended || this.stagePadInteracted) return;
      if (!this.stage.unlockedClasses || this.stage.unlockedClasses.length <= 1) return;

      const targets = this.stage.hasEconomy
        ? this.pads.filter((p) => !p.tower && (!this.coopMode || p.owner === this.myRole)).slice(0, 2)
        : this.pads.filter((p) => p.tower).slice(0, 2);
      if (targets.length === 0) return;

      const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.2);
      targets.forEach((pad, idx) => {
        ctx.save();
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + pulse * 0.5})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(pad.x, pad.y, 33 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (idx === 0) {
          const label = this.stage.hasEconomy ? "👆 点击高台部署" : "👆 点击炮台换职业";
          ctx.font = '800 13.5px "Segoe UI", "Microsoft YaHei", sans-serif';
          const tw = ctx.measureText(label).width + 20;
          const bx = Math.max(10, Math.min(W - tw - 10, pad.x - tw / 2));
          const by = pad.y > 125 ? pad.y - 74 - pulse * 4 : pad.y + 44 + pulse * 4;

          roundRect(ctx, bx, by, tw, 28, 14);
          ctx.fillStyle = "rgba(15, 23, 42, 0.96)";
          ctx.fill();
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = "#fef08a";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, bx + tw / 2, by + 14.5);
        }
        ctx.restore();
      });
    }

    /* Hover Tooltip Card directly on Canvas when hovering any tower or empty pad */
    drawHoverTooltip(ctx) {
      if (this.hoverPadId === null || !this.stage) return;
      const pad = this.pads.find((p) => p.id === this.hoverPadId);
      if (!pad) return;

      const canInteract = this.stage.unlockedClasses && this.stage.unlockedClasses.length > 1;
      const sch = pad.tower ? window.CLASS_SCHEMAS[pad.tower.classId] : null;
      const lines = [];
      let accent = "#22d3ee";

      if (sch) {
        accent = sch.color;
        const dmgTxt = sch.damageType === "magic" ? "🔮法术(无视物甲)" : "⚔️物理(克魔偶)";
        lines.push({ txt: `${sch.ico} ${sch.cn} (${sch.short}) · ${dmgTxt}`, col: "#ffffff", bold: true });
        lines.push({ txt: `射程 ${sch.range} · ${sch.parent ? "特技: " + sch.skillName : "基础父类"}`, col: "#cbd5e1", bold: false });
        if (getBaseFamily(sch.id) === "barracks" && !this.waveActive) {
          lines.push({ txt: "🚩 选中后点绿色圈内任意位置可调驻守点！", col: "#6ee7b7", bold: true });
        }
        if (canInteract && !this.waveActive) {
          lines.push({
            txt: this.stage.hasEconomy ? "👆 点击查看 / 半价拆除" : "👆 点击查看 / 在上方更换职业",
            col: "#fde047",
            bold: true,
          });
        }
      } else {
        lines.push({ txt: `空高台 #${pad.id + 1} (pad${pad.id + 1})`, col: "#e2e8f0", bold: true });
        lines.push({ txt: "👆 点击在右侧上方部署物理或法术兵种", col: "#fde047", bold: true });
      }

      ctx.save();
      let maxW = 0;
      lines.forEach((l) => {
        ctx.font = `${l.bold ? "800" : "600"} 13.5px "Segoe UI", "Microsoft YaHei", sans-serif`;
        maxW = Math.max(maxW, ctx.measureText(l.txt).width);
      });
      const bw = maxW + 26;
      const bh = lines.length * 22 + 16;
      let bx = pad.x + 34;
      let by = pad.y - bh / 2;
      if (bx + bw > W - 10) bx = pad.x - bw - 34;
      if (by < 10) by = 10;
      if (by + bh > H - 10) by = H - bh - 10;

      roundRect(ctx, bx, by, bw, bh, 10);
      ctx.fillStyle = "rgba(10, 15, 28, 0.96)";
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      lines.forEach((l, i) => {
        ctx.font = `${l.bold ? "800" : "600"} 13.5px "Segoe UI", "Microsoft YaHei", sans-serif`;
        ctx.fillStyle = l.col;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(l.txt, bx + 13, by + 9 + i * 22);
      });
      ctx.restore();
    }

    /* Detailed Per-Lane Enemy Intel Card when hovering any Red Spawn Portal (IN) */
    drawPortalTooltip(ctx) {
      if (this.hoverPortalIdx === null || !this.stage || !this.stage.paths[this.hoverPortalIdx]) return;
      const pathIdx = this.hoverPortalIdx;
      const s = this.stage.paths[pathIdx][0];
      const curW = Math.min(this.displayWaveIdx || 0, this.stage.waves.length - 1);
      const curList = this.getPortalWaveSummary(pathIdx, curW);
      const nextList = this.getPortalWaveSummary(pathIdx, curW + 1);

      const lines = [];
      lines.push({
        txt: `⚠️ ${this.getLaneName(pathIdx)} · 第 ${curW + 1}/${this.stage.waves.length} 波来袭敌情`,
        col: "#fda4af",
        bold: true,
      });

      if (curList.length === 0) {
        lines.push({ txt: "本波此路线暂不出怪", col: "#94a3b8", bold: false });
      } else {
        curList.forEach(({ count, et }) => {
          lines.push({ txt: `${et.ico} ${et.name} ×${count} — ${et.tip}`, col: "#f8fafc", bold: false });
        });
      }

      if (curW + 1 < this.stage.waves.length) {
        lines.push({ txt: `📅 下波预告（第 ${curW + 2} 波）`, col: "#fde047", bold: true });
        if (nextList.length === 0) {
          lines.push({ txt: "下波此路线暂不出怪", col: "#94a3b8", bold: false });
        } else {
          nextList.forEach(({ count, et }) => {
            lines.push({ txt: `${et.ico} ${et.name} ×${count} — ${et.tip}`, col: "#cbd5e1", bold: false });
          });
        }
      }

      ctx.save();
      let maxW = 0;
      lines.forEach((l) => {
        ctx.font = `${l.bold ? "800" : "600"} 13.5px "Segoe UI", "Microsoft YaHei", sans-serif`;
        maxW = Math.max(maxW, ctx.measureText(l.txt).width);
      });
      const bw = Math.min(W - 28, maxW + 28);
      const bh = lines.length * 23 + 18;
      let bx = s.x + 34;
      let by = s.y - bh / 2;
      if (bx + bw > W - 12) bx = s.x - bw - 34;
      if (bx < 12) bx = 12;
      if (by < 44) by = 44;
      if (by + bh > H - 62) by = H - bh - 62;

      roundRect(ctx, bx, by, bw, bh, 11);
      ctx.fillStyle = "rgba(10, 14, 26, 0.97)";
      ctx.fill();
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      lines.forEach((l, i) => {
        ctx.font = `${l.bold ? "800" : "600"} 13.5px "Segoe UI", "Microsoft YaHei", sans-serif`;
        ctx.fillStyle = l.col;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(l.txt, bx + 14, by + 10 + i * 23);
      });
      ctx.restore();
    }
  }

  window.TDEngine = TDEngine;
})();
