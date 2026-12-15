/* 独立高精游戏贴图与单位绘制引擎：实景战术地图底图 + 17 种精细炮台 + 11 种动态怪物 + 士兵小队 */
(function () {
  const bgImages = {
    blueprint: { img: new Image(), loaded: false },
    fortress: { img: new Image(), loaded: false },
  };
  bgImages.blueprint.img.onload = () => { bgImages.blueprint.loaded = true; };
  bgImages.fortress.img.onload = () => { bgImages.fortress.loaded = true; };
  bgImages.blueprint.img.src = "assets/bg_blueprint.jpg";
  bgImages.fortress.img.src = "assets/bg_fortress.jpg";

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

  function drawOctagon(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  /* ===== 1. 战术背景地图（AI 绘制底图 + 代码极客网格叠加） ===== */
  function drawBackground(ctx, W, H, isFortress, time) {
    const entry = isFortress ? bgImages.fortress : bgImages.blueprint;
    ctx.fillStyle = isFortress ? "#0a0d16" : "#09101c";
    ctx.fillRect(0, 0, W, H);

    if (entry.loaded) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.drawImage(entry.img, 0, 0, W, H);
      // Subtle dark tactical vignette so bright towers, roads & enemies pop cleanly
      const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, 140, W * 0.5, H * 0.5, W * 0.68);
      grad.addColorStop(0, "rgba(8, 12, 22, 0.22)");
      grad.addColorStop(1, "rgba(5, 8, 16, 0.62)");
      ctx.fillStyle = grad;
      ctx.globalAlpha = 1;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Crisp monochrome blueprint code-grid overlay (preserves sleek code aesthetic!)
    ctx.save();
    ctx.strokeStyle = isFortress ? "rgba(251, 146, 60, 0.08)" : "rgba(56, 189, 248, 0.11)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 45) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 45) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Corner crosshair pips every 90px
    ctx.fillStyle = isFortress ? "rgba(250, 204, 21, 0.18)" : "rgba(34, 211, 238, 0.22)";
    for (let x = 45; x < W; x += 90) {
      for (let y = 45; y < H; y += 90) {
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }

    // Very subtle tactical radar sweep line
    const scanY = ((time * 24) % (H + 80)) - 40;
    const scanGrad = ctx.createLinearGradient(0, scanY - 26, 0, scanY + 6);
    scanGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
    scanGrad.addColorStop(1, isFortress ? "rgba(244, 63, 94, 0.06)" : "rgba(34, 211, 238, 0.055)");
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, scanY - 26, W, 32);
    ctx.restore();
  }

  /* ===== 2. 17 种精细炮台模型（物伤方形钢台 vs 法伤六边祭坛 + 专属武器外观） ===== */
  function drawTowerModel(ctx, pad, t, sch, time, enemies) {
    const col = sch.color;
    const isSub = !!sch.parent;
    const cid = t.classId;
    const family = sch.parent || cid;

    ctx.save();
    // Soft ground drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
    ctx.beginPath();
    ctx.ellipse(pad.x, pad.y + 7, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subclass golden rotating crest ring
    if (isSub) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(time * 0.7);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    /* ---------- ARCHER FAMILY (5) ---------- */
    if (family === "archer") {
      if (cid === "sniper_archer" && t.lockTargetId) {
        const tgt = enemies.find((e) => e.alive && e.id === t.lockTargetId);
        if (tgt) {
          ctx.save();
          ctx.strokeStyle = "rgba(244, 63, 94, 0.45)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(pad.x, pad.y); ctx.lineTo(tgt.x, tgt.y); ctx.stroke();
          ctx.restore();
        }
      }

      // Armored turret pedestal
      const pedGrad = ctx.createRadialGradient(pad.x - 4, pad.y - 4, 2, pad.x, pad.y, 17);
      pedGrad.addColorStop(0, "#293856");
      pedGrad.addColorStop(1, "#0d1526");
      ctx.beginPath(); ctx.arc(pad.x, pad.y, 16.5, 0, Math.PI * 2);
      ctx.fillStyle = pedGrad; ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = isSub ? 2.6 : 2.1; ctx.stroke();

      // Rotating weapon assembly
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(t.angle);
      const rec = t.recoil || 0;

      if (cid === "rapid_archer") {
        // Twin rotary rapid cannons + ammo packs
        ctx.fillStyle = "#1e293b";
        roundRect(ctx, -11 - rec, -12, 16, 24, 4); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
        // Twin barrels
        ctx.fillStyle = "#e2e8f0";
        roundRect(ctx, 2 - rec, -8, 19, 5, 2); ctx.fill();
        roundRect(ctx, 2 - rec, 3, 19, 5, 2); ctx.fill();
        ctx.fillStyle = col;
        ctx.fillRect(15 - rec, -8, 5, 5);
        ctx.fillRect(15 - rec, 3, 5, 5);
      } else if (cid === "sniper_archer") {
        // Long railgun barrel with twin magnetic accelerator rails + red scope
        ctx.fillStyle = "#1e1b2e";
        roundRect(ctx, -12 - rec, -8, 18, 16, 4); ctx.fill();
        ctx.strokeStyle = "#f43f5e"; ctx.lineWidth = 1.5; ctx.stroke();
        // Magnetic split rails
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(4 - rec, -5.5, 28, 3);
        ctx.fillRect(4 - rec, 2.5, 28, 3);
        // Glowing crimson core rail
        ctx.fillStyle = "#f43f5e";
        ctx.fillRect(2 - rec, -1.6, 27, 3.2);
        // Optic lens
        ctx.fillStyle = "#facc15";
        ctx.beginPath(); ctx.arc(-2 - rec, -6, 3.2, 0, Math.PI * 2); ctx.fill();
      } else if (cid === "stun_archer") {
        // Arc-shock crossbow with golden capacitor prongs
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(4 - rec, -13); ctx.quadraticCurveTo(13 - rec, 0, 4 - rec, 13);
        ctx.stroke();
        ctx.fillStyle = "#334155";
        roundRect(ctx, -9 - rec, -5, 24, 10, 3); ctx.fill();
        ctx.fillStyle = "#facc15";
        ctx.beginPath(); ctx.arc(17 - rec, -6, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(17 - rec, 6, 3, 0, Math.PI * 2); ctx.fill();
      } else if (cid === "pierce_archer") {
        // Heavy crimson recurve rail-bow + glowing plasma harpoon
        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(2 - rec, -15); ctx.quadraticCurveTo(15 - rec, 0, 2 - rec, 15);
        ctx.stroke();
        ctx.strokeStyle = "rgba(251, 113, 133, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(2 - rec, -15); ctx.lineTo(-9 - rec, 0); ctx.lineTo(2 - rec, 15); ctx.stroke();
        // Plasma bolt
        ctx.fillStyle = "#ffe4e6";
        ctx.beginPath(); ctx.moveTo(24 - rec, 0); ctx.lineTo(13 - rec, -4.5); ctx.lineTo(13 - rec, 4.5); ctx.closePath(); ctx.fill();
        ctx.fillRect(-7 - rec, -2, 22, 4);
      } else {
        // Base Archer: sleek cyan tactical crossbow
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(2 - rec, -13); ctx.quadraticCurveTo(12 - rec, 0, 2 - rec, 13);
        ctx.stroke();
        ctx.fillStyle = "#94a3b8";
        roundRect(ctx, -8 - rec, -3.8, 24, 7.6, 3); ctx.fill();
        ctx.fillStyle = col;
        ctx.fillRect(10 - rec, -2.2, 10, 4.4);
      }

      // Center cap
      ctx.fillStyle = "#0f172a";
      ctx.beginPath(); ctx.arc(-1 - rec * 0.4, 0, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(-1 - rec * 0.4, 0, 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      if (cid === "sniper_archer") {
        const pct = Math.max(0, Math.min(1, t.charge / t.chargeMax));
        ctx.fillStyle = "#111827"; ctx.fillRect(pad.x - 19, pad.y + 27, 38, 5);
        ctx.fillStyle = pct >= 0.96 ? "#facc15" : "#f43f5e"; ctx.fillRect(pad.x - 19, pad.y + 27, 38 * pct, 5);
      }
    }

    /* ---------- MAGE FAMILY (4) ---------- */
    else if (family === "mage") {
      // Rotating arcane runic circle
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(time * (cid === "lightning_mage" ? 1.8 : 0.9));
      drawHex(ctx, 0, 0, 18);
      ctx.fillStyle = cid === "fire_mage" ? "#2d1215" : cid === "ice_mage" ? "#0d2238" : "#1d133a";
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 3 orbiting mana crystals
      for (let k = 0; k < 3; k++) {
        const a = (Math.PI * 2 / 3) * k;
        const ox = Math.cos(a) * 14.5;
        const oy = Math.sin(a) * 14.5;
        ctx.fillStyle = cid === "fire_mage" ? "#fde047" : cid === "ice_mage" ? "#e0f2fe" : col;
        ctx.beginPath(); ctx.arc(ox, oy, 2.7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      const bob = Math.sin(time * 4.5 + pad.id) * 2.2;
      ctx.save();
      ctx.translate(pad.x, pad.y + bob);
      if (cid === "lightning_mage") {
        // Tesla coils + crackling plasma orb
        ctx.fillStyle = "#475569";
        ctx.fillRect(-13, -6, 5, 14);
        ctx.fillRect(8, -6, 5, 14);
        ctx.fillStyle = "#c084fc";
        ctx.beginPath(); ctx.arc(-10.5, -7, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(10.5, -7, 3.5, 0, Math.PI * 2); ctx.fill();
        // Arc bolt between coils
        ctx.strokeStyle = "#f5d0fe"; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, -7); ctx.lineTo(-3, -11 + Math.sin(time * 22) * 3);
        ctx.lineTo(3, -4 + Math.cos(time * 24) * 3); ctx.lineTo(10, -7);
        ctx.stroke();
        // Center orb
        ctx.fillStyle = "#a855f7";
        ctx.beginPath(); ctx.arc(0, 1, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(-2, -1, 2.5, 0, Math.PI * 2); ctx.fill();
      } else if (cid === "fire_mage") {
        // Blazing flame crystal spire
        const fGrad = ctx.createRadialGradient(0, 2, 1, 0, 0, 13);
        fGrad.addColorStop(0, "#fef08a");
        fGrad.addColorStop(0.55, "#f97316");
        fGrad.addColorStop(1, "#dc2626");
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.quadraticCurveTo(11, -3, 7, 9);
        ctx.quadraticCurveTo(0, 14, -7, 9);
        ctx.quadraticCurveTo(-11, -3, 0, -14);
        ctx.fill();
        ctx.fillStyle = "#fef9c3";
        ctx.beginPath(); ctx.arc(0, 2, 4.2, 0, Math.PI * 2); ctx.fill();
      } else if (cid === "ice_mage") {
        // 6-point frost snowflake crystal
        ctx.strokeStyle = "#bae6fd";
        ctx.lineWidth = 2.6;
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i + time * 0.4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
          ctx.stroke();
        }
        drawHex(ctx, 0, 0, 6.5);
        ctx.fillStyle = "#38bdf8"; ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
      } else {
        // Base Mage: glowing faceted diamond crystal
        ctx.fillStyle = "#818cf8";
        ctx.beginPath();
        ctx.moveTo(0, -13); ctx.lineTo(9, 0); ctx.lineTo(0, 13); ctx.lineTo(-9, 0); ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#e0e7ff"; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = "#eef2ff";
        ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(4, 0); ctx.lineTo(0, 4); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
      }
      ctx.restore();

      // Cast charge pips
      for (let m = 0; m < 3; m++) {
        ctx.fillStyle = m < t.castCount ? col : "#1e293b";
        ctx.fillRect(pad.x - 13 + m * 10, pad.y + 27, 7, 4.5);
      }
    }

    /* ---------- BARRACKS FAMILY (4) ---------- */
    else if (family === "barracks") {
      // Tactical bunker roof & armored walls
      const bGrad = ctx.createLinearGradient(pad.x - 18, pad.y - 18, pad.x + 18, pad.y + 18);
      bGrad.addColorStop(0, cid === "vanguard_barracks" ? "#431a0d" : "#11372c");
      bGrad.addColorStop(1, "#0a161c");
      roundRect(ctx, pad.x - 17, pad.y - 16, 34, 32, 6);
      ctx.fillStyle = bGrad; ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.stroke();

      // Reinforced armored roof ribs
      ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
      ctx.fillRect(pad.x - 13, pad.y - 12, 26, 7);
      // Deployment bay door
      ctx.fillStyle = "#060b14";
      roundRect(ctx, pad.x - 8, pad.y + 2, 16, 12, 3); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.stroke();

      if (cid === "legion_barracks") {
        // 3 green squad indicator lights + dual antennae
        for (let k = -1; k <= 1; k++) {
          ctx.fillStyle = "#34d399";
          ctx.beginPath(); ctx.arc(pad.x + k * 8, pad.y - 7, 2.8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.strokeStyle = "#a7f3d0"; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(pad.x - 13, pad.y - 16); ctx.lineTo(pad.x - 13, pad.y - 24); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(pad.x + 13, pad.y - 16); ctx.lineTo(pad.x + 13, pad.y - 24); ctx.stroke();
      } else if (cid === "fortress_barracks") {
        // Heavy golden battlements + fortress kite shield crest
        ctx.fillStyle = "#facc15";
        ctx.fillRect(pad.x - 17, pad.y - 18, 7, 5);
        ctx.fillRect(pad.x - 3.5, pad.y - 18, 7, 5);
        ctx.fillRect(pad.x + 10, pad.y - 18, 7, 5);
        // Shield emblem
        ctx.fillStyle = "#059669";
        ctx.beginPath();
        ctx.moveTo(pad.x, pad.y - 11); ctx.lineTo(pad.x + 8, pad.y - 7);
        ctx.lineTo(pad.x + 6, pad.y + 3); ctx.lineTo(pad.x, pad.y + 8);
        ctx.lineTo(pad.x - 6, pad.y + 3); ctx.lineTo(pad.x - 8, pad.y - 7); ctx.closePath();
        ctx.fill(); ctx.strokeStyle = "#fde047"; ctx.lineWidth = 1.8; ctx.stroke();
      } else if (cid === "vanguard_barracks") {
        // Explosive chevron stripe & glowing orange warhead core
        ctx.fillStyle = "#fb923c";
        ctx.beginPath();
        ctx.moveTo(pad.x, pad.y - 12); ctx.lineTo(pad.x + 9, pad.y + 2); ctx.lineTo(pad.x - 9, pad.y + 2); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath(); ctx.arc(pad.x, pad.y - 3, 3.2, 0, Math.PI * 2); ctx.fill();
      } else {
        // Base Barracks shield emblem
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(pad.x, pad.y - 11); ctx.lineTo(pad.x + 7, pad.y - 7);
        ctx.lineTo(pad.x + 5, pad.y + 1); ctx.lineTo(pad.x, pad.y + 5);
        ctx.lineTo(pad.x - 5, pad.y + 1); ctx.lineTo(pad.x - 7, pad.y - 7); ctx.closePath();
        ctx.fill();
      }
    }

    /* ---------- CANNON FAMILY (4) ---------- */
    else if (family === "cannon") {
      // Heavy octagonal artillery chassis
      drawOctagon(ctx, pad.x, pad.y, 18.5);
      ctx.fillStyle = "#24140e"; ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.stroke();

      // Inner turret ring
      ctx.beginPath(); ctx.arc(pad.x, pad.y, 12.5, 0, Math.PI * 2);
      ctx.fillStyle = "#362018"; ctx.fill();

      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(t.angle);
      const rec = t.recoil || 0;

      if (cid === "lava_cannon") {
        // Magma furnace cannon with glowing cracks
        ctx.fillStyle = "#451a03";
        roundRect(ctx, -9 - rec, -9, 27, 18, 5); ctx.fill();
        ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 2; ctx.stroke();
        // Glowing magma core stripe
        ctx.fillStyle = "#facc15";
        ctx.fillRect(-3 - rec, -3, 18, 6);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(15 - rec, -7, 5, 14);
      } else if (cid === "quake_cannon") {
        // Heavy seismic shock mortar + golden hammer rings
        ctx.fillStyle = "#334155";
        roundRect(ctx, -8 - rec, -10, 22, 20, 5); ctx.fill();
        ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = "#eab308";
        ctx.fillRect(10 - rec, -11, 7, 22);
        ctx.fillStyle = "#fef08a";
        ctx.beginPath(); ctx.arc(-2 - rec, 0, 5, 0, Math.PI * 2); ctx.fill();
      } else if (cid === "cluster_cannon") {
        // 4-tube MLRS cluster rocket launcher pod
        ctx.fillStyle = "#292524";
        roundRect(ctx, -10 - rec, -11, 24, 22, 4); ctx.fill();
        ctx.strokeStyle = "#f97316"; ctx.lineWidth = 1.8; ctx.stroke();
        // 4 missile warhead tips
        const offsets = [-7, -2.5, 2.5, 7];
        offsets.forEach((oy) => {
          ctx.fillStyle = "#fb923c";
          ctx.fillRect(4 - rec, oy - 1.8, 12, 3.6);
          ctx.fillStyle = "#fde047";
          ctx.fillRect(14 - rec, oy - 1.8, 3.5, 3.6);
        });
      } else {
        // Base heavy artillery barrel
        ctx.fillStyle = "#475569";
        roundRect(ctx, -8 - rec, -8, 25, 16, 4); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
        ctx.fillStyle = col;
        ctx.fillRect(12 - rec, -6.5, 7, 13);
        ctx.fillStyle = "#1e293b";
        ctx.beginPath(); ctx.arc(-2 - rec, 0, 6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      const pct = Math.max(0, Math.min(1, 1 - t.cannonTimer / t.cannonCd));
      ctx.fillStyle = "#111827"; ctx.fillRect(pad.x - 19, pad.y + 27, 38, 5);
      ctx.fillStyle = col; ctx.fillRect(pad.x - 19, pad.y + 27, 38 * pct, 5);
    }

    ctx.restore();
  }

  /* ===== 3. 士兵小队绘制（盾卫 / 军团 / 爆破突击兵） ===== */
  function drawSoldier(ctx, s, time) {
    ctx.save();
    ctx.translate(s.x, s.y);
    const isFort = s.clsId === "fortress_barracks";
    const isVang = s.clsId === "vanguard_barracks";
    const r = isFort ? 12.5 : 10;
    const bob = Math.sin(time * 7 + s.id) * 1.1;
    ctx.translate(0, bob);

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath(); ctx.ellipse(0, r * 0.7, r * 0.95, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();

    // Armored body & pauldrons
    ctx.fillStyle = s.hitFlash > 0 ? "#ffffff" : (isFort ? "#065f46" : isVang ? "#9a3412" : "#0f766e");
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = isFort ? "#facc15" : isVang ? "#fdba74" : "#6ee7b7";
    ctx.lineWidth = isFort ? 2.6 : 1.9;
    ctx.stroke();

    // Helmet visor
    ctx.fillStyle = "#0f172a";
    roundRect(ctx, -r * 0.55, -r * 0.45, r * 1.1, r * 0.55, 3); ctx.fill();
    ctx.fillStyle = isVang ? "#fde047" : "#38bdf8";
    ctx.fillRect(-r * 0.4, -r * 0.25, r * 0.8, 2.5);

    // Shield / Weapon prop
    if (isFort) {
      // Oversized golden-rimmed tower shield in front
      ctx.fillStyle = "#10b981";
      roundRect(ctx, -r - 3, -6, 7, 15, 3); ctx.fill();
      ctx.strokeStyle = "#fde047"; ctx.lineWidth = 1.6; ctx.stroke();
    } else if (isVang) {
      // Glowing volatile bomb pack
      ctx.fillStyle = "#fb923c";
      ctx.beginPath(); ctx.arc(r * 0.65, 2, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath(); ctx.arc(r * 0.65, 2, 2, 0, Math.PI * 2); ctx.fill();
    } else {
      // Energy sword + mini shield
      ctx.strokeStyle = "#67e8f9"; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(r * 0.5, 4); ctx.lineTo(r + 4, -5); ctx.stroke();
    }

    // HP bar
    ctx.translate(0, -bob);
    ctx.fillStyle = "rgba(8, 12, 20, 0.92)";
    ctx.fillRect(-14, -r - 9, 28, 4.5);
    ctx.fillStyle = "#34d399";
    ctx.fillRect(-14, -r - 9, 28 * Math.max(0, s.hp / s.maxHp), 4.5);
    ctx.restore();
  }

  /* ===== 4. 11 种高辨识度动态怪物贴图绘制 ===== */
  function drawEnemy(ctx, e, time) {
    ctx.save();
    ctx.translate(e.x, e.y);

    // Status rings (Burn / Slow / Stun / Blue Shield)
    if (e.burnTimer > 0) {
      ctx.strokeStyle = "rgba(249, 115, 22, 0.9)";
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 5, 0, Math.PI * 2); ctx.stroke();
    }
    if (e.slowTimer > 0) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 8, 0, Math.PI * 2); ctx.stroke();
    }
    if (e.stunTimer > 0) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 11, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath(); ctx.ellipse(0, e.radius * 0.65, e.radius * 0.95, e.radius * 0.45, 0, 0, Math.PI * 2); ctx.fill();

    const flash = e.hitFlash > 0;
    const r = e.radius;
    const walk = Math.sin(time * 10 + e.id * 1.3);

    if (e.type === "drone") {
      // Quad-rotor scout drone
      ctx.strokeStyle = "#64748b"; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-r, -r * 0.7); ctx.lineTo(r, r * 0.7); ctx.moveTo(-r, r * 0.7); ctx.lineTo(r, -r * 0.7); ctx.stroke();
      // Spinning rotors
      [[-r * 0.85, -r * 0.65], [r * 0.85, -r * 0.65], [-r * 0.85, r * 0.65], [r * 0.85, r * 0.65]].forEach(([rx, ry]) => {
        ctx.fillStyle = "rgba(52, 211, 153, 0.35)";
        ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = flash ? "#fff" : "#10b981";
      ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#d1fae5"; ctx.lineWidth = 1.6; ctx.stroke();
      // Optic eye
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath(); ctx.arc(3, 0, 3.2, 0, Math.PI * 2); ctx.fill();
    } else if (e.type === "swarm") {
      // Cyber insectoid swarm bug
      ctx.strokeStyle = "#65a30d"; ctx.lineWidth = 1.6;
      for (let i = -1; i <= 1; i++) {
        const leg = walk * 2.5 * (i % 2 === 0 ? 1 : -1);
        ctx.beginPath(); ctx.moveTo(i * 4, -r * 0.6); ctx.lineTo(i * 5 + leg, -r * 1.25); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i * 4, r * 0.6); ctx.lineTo(i * 5 - leg, r * 1.25); ctx.stroke();
      }
      ctx.fillStyle = flash ? "#fff" : "#a3e635";
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.15, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#1a2e05";
      ctx.fillRect(-3, -r * 0.55, 2.5, r * 1.1);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath(); ctx.arc(r * 0.7, -2.5, 2, 0, Math.PI * 2); ctx.arc(r * 0.7, 2.5, 2, 0, Math.PI * 2); ctx.fill();
    } else if (e.type === "shielded") {
      // Armored cyber-vanguard hover unit
      drawOctagon(ctx, 0, 0, r);
      ctx.fillStyle = flash ? "#fff" : "#1e3a5f"; ctx.fill();
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.4; ctx.stroke();
      // Glowing shield emitter bar
      ctx.fillStyle = "#22d3ee";
      roundRect(ctx, -6, -8, 12, 16, 3); ctx.fill();
      ctx.fillStyle = "#082f49";
      ctx.fillRect(-3, -4, 6, 8);
    } else if (e.type === "iron_knight" || e.type === "shield_knight") {
      const isPaladin = e.type === "shield_knight";
      // Heavy armored knight silhouette with pauldrons + great-helm + shield
      ctx.fillStyle = flash ? "#fff" : (isPaladin ? "#1e40af" : "#475569");
      roundRect(ctx, -r, -r * 0.85, r * 2, r * 1.7, 6); ctx.fill();
      ctx.strokeStyle = isPaladin ? "#93c5fd" : "#e2e8f0"; ctx.lineWidth = 2.4; ctx.stroke();
      // Shoulder pauldrons
      ctx.fillStyle = isPaladin ? "#3b82f6" : "#64748b";
      ctx.beginPath(); ctx.arc(-r * 0.65, -r * 0.65, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-r * 0.65, r * 0.65, 6.5, 0, Math.PI * 2); ctx.fill();
      // Helmet & visor slit
      ctx.fillStyle = isPaladin ? "#dbeafe" : "#cbd5e1";
      ctx.beginPath(); ctx.arc(1, 0, r * 0.56, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(1, -5, 7, 10);
      ctx.fillStyle = isPaladin ? "#22d3ee" : "#f97316";
      ctx.fillRect(3, -3.5, 4, 7);
      // Heavy front tower shield
      ctx.fillStyle = isPaladin ? "#60a5fa" : "#94a3b8";
      roundRect(ctx, r * 0.55, -r * 0.85, 7, r * 1.7, 3); ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.stroke();
    } else if (e.type === "magic_golem") {
      // Crystalline amethyst golem with orbiting purple shards
      drawHex(ctx, 0, 0, r);
      const gGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, r);
      gGrad.addColorStop(0, flash ? "#fff" : "#d8b4fe");
      gGrad.addColorStop(1, flash ? "#fff" : "#6b21a8");
      ctx.fillStyle = gGrad; ctx.fill();
      ctx.strokeStyle = "#f3e8ff"; ctx.lineWidth = 2.2; ctx.stroke();
      // Glowing arcane rune eye
      ctx.fillStyle = "#fde047";
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(6, 0); ctx.lineTo(0, 7); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
      // Orbiting crystal shards
      for (let k = 0; k < 3; k++) {
        const a = time * 2.5 + (Math.PI * 2 / 3) * k;
        ctx.fillStyle = "#c084fc";
        ctx.beginPath(); ctx.arc(Math.cos(a) * (r + 3.5), Math.sin(a) * (r + 3.5), 3, 0, Math.PI * 2); ctx.fill();
      }
    } else if (e.type === "runner") {
      // High-speed golden blitz interceptor
      ctx.fillStyle = "rgba(250, 204, 21, 0.35)";
      ctx.beginPath(); ctx.moveTo(-r, -4); ctx.lineTo(-r - 12 - walk * 3, 0); ctx.lineTo(-r, 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = flash ? "#fff" : "#facc15";
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(-r * 0.9, -r * 0.85);
      ctx.lineTo(-r * 0.45, 0);
      ctx.lineTo(-r * 0.9, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#fef9c3"; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath(); ctx.arc(2, 0, 3.2, 0, Math.PI * 2); ctx.fill();
    } else if (e.type === "medic") {
      // Clean white/emerald medical support drone with glowing cross
      ctx.fillStyle = flash ? "#fff" : "#f8fafc";
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#10b981"; ctx.lineWidth = 3; ctx.stroke();
      // Medical cross
      ctx.fillStyle = "#10b981";
      ctx.fillRect(-3.5, -9, 7, 18);
      ctx.fillRect(-9, -3.5, 18, 7);
    } else if (e.type === "juggernaut") {
      // Heavy tracked crimson siege mech with twin ramming horns
      ctx.fillStyle = "#1f2937";
      roundRect(ctx, -r, -r - 2, r * 1.9, 7, 3); ctx.fill();
      roundRect(ctx, -r, r - 5, r * 1.9, 7, 3); ctx.fill();
      drawOctagon(ctx, 0, 0, r * 0.92);
      ctx.fillStyle = flash ? "#fff" : "#be123c"; ctx.fill();
      ctx.strokeStyle = "#fda4af"; ctx.lineWidth = 2.6; ctx.stroke();
      // Twin front siege horns
      ctx.fillStyle = "#fde047";
      ctx.beginPath(); ctx.moveTo(r * 0.6, -10); ctx.lineTo(r + 9, -6); ctx.lineTo(r * 0.6, -3); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(r * 0.6, 10); ctx.lineTo(r + 9, 6); ctx.lineTo(r * 0.6, 3); ctx.closePath(); ctx.fill();
      // Glowing reactor core
      ctx.fillStyle = "#fef08a";
      ctx.beginPath(); ctx.arc(-2, 0, 6.5, 0, Math.PI * 2); ctx.fill();
    } else if (e.type === "miniboss") {
      // Crowned elite commander mech
      drawHex(ctx, 0, 0, r);
      const mGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, r);
      mGrad.addColorStop(0, flash ? "#fff" : "#fb7185");
      mGrad.addColorStop(1, flash ? "#fff" : "#881337");
      ctx.fillStyle = mGrad; ctx.fill();
      ctx.strokeStyle = "#facc15"; ctx.lineWidth = 3; ctx.stroke();
      // Golden crown crest
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.moveTo(-10, -4); ctx.lineTo(-8, -14); ctx.lineTo(-3, -8); ctx.lineTo(0, -16);
      ctx.lineTo(3, -8); ctx.lineTo(8, -14); ctx.lineTo(10, -4); ctx.closePath();
      ctx.fill();
      // Visor
      ctx.fillStyle = "#0f172a"; roundRect(ctx, -9, 1, 18, 7, 3); ctx.fill();
      ctx.fillStyle = "#38bdf8"; ctx.fillRect(-6, 3, 12, 3);
    } else if (e.type === "boss") {
      // Ultimate Cyber-Dragon Boss with animated flapping wings & horns!
      const flap = Math.sin(time * 5.2) * 8;
      // Wings
      ctx.fillStyle = flash ? "#fff" : "#9f1239";
      ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, -8); ctx.lineTo(-22, -34 + flap); ctx.lineTo(8, -22 + flap * 0.5); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, 8); ctx.lineTo(-22, 34 - flap); ctx.lineTo(8, 22 - flap * 0.5); ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Dragon body
      drawHex(ctx, 0, 0, r);
      const bGrad = ctx.createRadialGradient(4, 0, 4, 0, 0, r);
      bGrad.addColorStop(0, flash ? "#fff" : "#f43f5e");
      bGrad.addColorStop(1, flash ? "#fff" : "#4c0519");
      ctx.fillStyle = bGrad; ctx.fill();
      ctx.strokeStyle = "#fde047"; ctx.lineWidth = 3.2; ctx.stroke();

      // Dragon horns & snout
      ctx.fillStyle = "#fde047";
      ctx.beginPath(); ctx.moveTo(-4, -14); ctx.lineTo(-22, -22); ctx.lineTo(-6, -6); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-4, 14); ctx.lineTo(-22, 22); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();

      // Glowing golden dragon eyes
      ctx.fillStyle = "#fef08a";
      ctx.beginPath(); ctx.ellipse(10, -8, 5, 3, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, 8, 5, 3, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(10, -10, 2, 4);
      ctx.fillRect(10, 6, 2, 4);

      // Fiery core crest
      ctx.fillStyle = "#fb923c";
      ctx.beginPath(); ctx.arc(-4, 0, 7 + Math.sin(time * 8) * 1.5, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = flash ? "#fff" : e.color;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    }

    // Blue Energy Shield bubble OVER the unit (40% damage reduction shield!)
    if (e.shield > 0) {
      drawHex(ctx, 0, 0, r + 6);
      ctx.fillStyle = "rgba(34, 211, 238, 0.16)";
      ctx.fill();
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    // Crisp HP & Blue Shield Bars
    const bw = Math.max(26, r * 2.1);
    const by = -r - 14;
    ctx.fillStyle = "rgba(6, 10, 18, 0.92)";
    ctx.fillRect(-bw / 2 - 1, by - 1, bw + 2, 6.5);
    const hpRatio = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = hpRatio > 0.45 ? "#10b981" : hpRatio > 0.2 ? "#f59e0b" : "#f43f5e";
    ctx.fillRect(-bw / 2, by, bw * hpRatio, 4.5);

    if (e.maxShield > 0 && e.shield > 0) {
      ctx.fillStyle = "#22d3ee";
      ctx.fillRect(-bw / 2, by - 5, bw * (e.shield / e.maxShield), 3.5);
    }
    ctx.restore();
  }

  window.GameSprites = {
    drawBackground,
    drawTowerModel,
    drawSoldier,
    drawEnemy,
  };
})();
