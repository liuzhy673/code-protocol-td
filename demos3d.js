/* ==========================================================================
   DEMOS3D · 八章交互逻辑（WebGL 体素版）
   ========================================================================== */
(function (global) {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function txt(id, v) { var e = $(id); if (e) e.textContent = v; }
  function cls(id, c) { var e = $(id); if (e) e.className = c; }
  function num(v) { return Number(v).toLocaleString('en-US'); }

  /* ---------------------------------------------------------- 游戏 HUD */
  function makeHud(engine, opts) {
    opts = opts || {};
    var frame = engine.frame;
    var hud = document.createElement('div');
    hud.className = 'game-hud';
    hud.innerHTML =
      '<div class="g-top">' +
        '<span class="g-chip">击杀 <b class="g-k">0</b></span>' +
        '<span class="g-chip">剩余 <b class="g-r">0</b></span>' +
      '</div>' +
      '<div class="g-cross"><i></i><i></i><i></i><i></i></div>' +
      '<div class="g-hit"></div>' +
      '<div class="g-hp"><span class="g-heart">✚</span><div class="g-bar"><i></i></div><span class="g-hpn">100</span></div>' +
      '<div class="g-slots"><span class="on">1 VECTOR-7</span><span>2 P-9</span><span>3 AWP</span></div>' +
      '<div class="g-ammo"><b>30</b><small>/30</small></div>' +
      '<div class="g-wpn">VECTOR-7</div>' +
      '<div class="g-vig"></div>';
    frame.appendChild(hud);
    var barFill = hud.querySelector('.g-bar > i');
    var hpNum = hud.querySelector('.g-hpn');
    var ammoN = hud.querySelector('.g-ammo b');
    var slotEls = Array.prototype.slice.call(hud.querySelectorAll('.g-slots span'));
    var hitEl = hud.querySelector('.g-hit');
    var vig = hud.querySelector('.g-vig');
    var cross = hud.querySelector('.g-cross');
    var lastShots = 0, hitTimer = 0;
    var kEl = hud.querySelector('.g-k'), rEl = hud.querySelector('.g-r');
    engine.setHud(function (stats, player, enemies) {
      kEl.textContent = player.kills;
      var alive = 0;
      for (var i = 0; i < (enemies || []).length; i++) if (enemies[i].alive) alive++;
      rEl.textContent = alive;
      barFill.style.width = Math.max(0, player.hp) + '%';
      barFill.style.background = player.hp > 50 ? 'linear-gradient(180deg,#5fd86a,#35a544)'
        : player.hp > 25 ? 'linear-gradient(180deg,#e8c34a,#b8912b)'
        : 'linear-gradient(180deg,#e05a4c,#a8332a)';
      hpNum.textContent = Math.max(0, Math.round(player.hp));
      ammoN.textContent = player.ammo;
      var wp = engine.getWeapon ? engine.getWeapon() : null;
      if (wp) {
        hud.querySelector('.g-wpn').textContent = wp.name;
        hud.querySelector('.g-ammo small').textContent = '/' + player.mag;
      }
      for (var si = 0; si < slotEls.length; si++) slotEls[si].classList.toggle('on', si === player.weapon);
      // 受伤红晕
      vig.style.opacity = player.hp < 45 ? String((45 - player.hp) / 100) : '0';
      // 命中反馈
      if (stats.hits > lastShots) { hitTimer = 1; }
      lastShots = stats.hits;
      if (hitTimer > 0) {
        hitEl.style.opacity = String(hitTimer);
        cross.classList.add('on');
        hitTimer -= 0.08;
        if (hitTimer <= 0) { hitEl.style.opacity = '0'; cross.classList.remove('on'); }
      }
    });
    return hud;
  }

  function makeTouch(engine) {
    if (!window.matchMedia || !window.matchMedia('(pointer: coarse)').matches) return;
    var pad = document.createElement('div');
    pad.className = 'touch-pad';
    [['\u2191','w',1,0],['\u2190','a',0,1],['\u2193','s',1,1],['\u2192','d',2,1],
     ['\u21ba','ArrowLeft',0,0],['\u21bb','ArrowRight',2,0]].forEach(function (it) {
      var b = document.createElement('button');
      b.textContent = it[0];
      b.style.gridColumn = it[2] + 1;
      b.style.gridRow = it[3] + 1;
      b.className = 'touch-btn';
      function press(on) {
        return function (ev) {
          ev.preventDefault();
          engine.canvas.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: it[1], bubbles: true }));
        };
      }
      b.addEventListener('touchstart', press(true), { passive: false });
      b.addEventListener('touchend', press(false), { passive: false });
      b.addEventListener('touchcancel', press(false), { passive: false });
      pad.appendChild(b);
    });
    var fb = document.createElement('button');
    fb.textContent = '射击';
    fb.className = 'touch-btn fire';
    fb.addEventListener('touchstart', function (ev) { ev.preventDefault(); engine.fire(); }, { passive: false });
    pad.appendChild(fb);
    engine.frame.appendChild(pad);
  }

  function gate(engine) {
    var el = document.createElement('div');
    el.className = 'stage-msg gate';
    el.innerHTML = '<h4>点击画面开始</h4>' +
      '<p>点击进入后<b>移动鼠标转向</b> · <kbd>WASD</kbd> 移动 · <kbd>Space</kbd> 跳跃 · <kbd>C</kbd> 下蹲 · <kbd>1/2/3</kbd> 切枪 · 左键射击 · <kbd>Esc</kbd> 退出</p>' +
      '<div class="btns"><button class="btn primary">开始演示</button></div>';
    engine.frame.appendChild(el);
    var done = false;
    function go() {
      if (done) return;
      done = true;
      el.style.display = 'none';
      engine.startRunning();
      engine.canvas.focus();
    }
    // 整个演示区都能启动，避免只点按钮时因为元素遮挡而"点了没反应"
    engine.frame.addEventListener('pointerdown', go, true);
    el.addEventListener('click', function (ev) { ev.stopPropagation(); go(); });
    engine.canvas.addEventListener('click', function () { if (!engine.isLive()) go(); }, true);
    return go;
  }

  // 把前几个敌人摆到镜头前方，让演示一眼就能看到"有对手"
  function stageEnemies(eng, spots) {
    for (var i = 0; i < spots.length && i < eng.enemies.length; i++) {
      var e = eng.enemies[i];
      e.x = spots[i][0]; e.z = spots[i][1];
      e.px = e.x; e.pz = e.z;
      e.tx = e.x; e.tz = e.z;
      e.state = 'idle';
    }
  }

  function engineFor(hostId, opts) {
    var host = $(hostId);
    if (!host) return null;
    var e = global.FPS3D.createEngine(host, opts);
    if (e) { (global.__engines || (global.__engines = [])).push(e); }
    return e;
  }

  /* ====================================================================== */
  /* 01 · 透视投影                                                          */
  /* ====================================================================== */
  /* 通用：把 canvas 按容器宽度自适应，返回尺寸读取函数 */
  function fitCanvas(canvas, cssH, onFit) {
    var cur = { w: 320, h: cssH };
    function doFit(notify) {
      var w = canvas.parentElement.clientWidth || 320;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = '100%';
      canvas.style.height = cssH + 'px';
      canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      cur.w = w; cur.h = cssH;
      // 尺寸变了缓冲区会被清空，必须重绘
      if (notify && onFit) onFit();
    }
    doFit(false);
    if (window.ResizeObserver) {
      new ResizeObserver(function () { doFit(true); }).observe(canvas.parentElement);
    }
    return function () { return cur; };
  }

  /* ====================================================================== */
  /* 01 · 投影：侧视图 ↔ 屏幕视图                                            */
  /* ====================================================================== */
  function demo1() {
    /* ---------- 演示 B：投影 ---------- */
    var sideC = $('c1-side'), scrC = $('c1-screen');
    if (!sideC || !scrC) return;
    var sizeS = fitCanvas(sideC, 330, function () { refresh(); });
    var sizeR = fitCanvas(scrC, 330, function () { refresh(); });
    var sctx = sideC.getContext('2d');
    var rctx = scrC.getContext('2d');

    var ZMAX = 14;              // 侧视图里最远画到 14
    var YMAX = 1.25;            // 侧视图纵向范围
    var K = Math.tan(30 * Math.PI / 180);   // FOV 60° → 屏幕半高 0.577
    var HALF = 0.5;             // 柱子半高（真实高度 1）

    var pillars = [
      { z: 2.6, color: '#f43f5e', name: 'A' },
      { z: 5.2, color: '#0ea5e9', name: 'B' },
      { z: 9.4, color: '#8b5cf6', name: 'C' }
    ];
    var showRays = true, showGrid = false;

    // 侧视图坐标映射
    function SX(W, z) { return 46 + (W - 64) * (z / ZMAX); }
    function SY(H, y) { return H / 2 - (H / 2 - 26) * (y / YMAX); }

    function drawSide() {
      var s = sizeS(), W = s.w, H = s.h;
      sctx.clearRect(0, 0, W, H);
      var bg = sctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f5f9ff');
      bg.addColorStop(1, '#f7f4ff');
      sctx.fillStyle = bg;
      sctx.fillRect(0, 0, W, H);

      var eyeX = SX(W, 0), eyeY = SY(H, 0);
      var scrX = SX(W, 1);

      // 刻度
      if (showGrid) {
        sctx.strokeStyle = 'rgba(99,102,241,.13)';
        sctx.lineWidth = 1;
        sctx.font = '10px ui-monospace, monospace';
        sctx.fillStyle = '#647091';
        for (var z = 2; z <= ZMAX; z += 2) {
          var x = SX(W, z);
          sctx.beginPath(); sctx.moveTo(x, 18); sctx.lineTo(x, H - 18); sctx.stroke();
          sctx.fillText(z + 'm', x - 8, H - 6);
        }
        for (var yy = -1; yy <= 1; yy += 0.5) {
          var y = SY(H, yy);
          sctx.beginPath(); sctx.moveTo(38, y); sctx.lineTo(W - 10, y); sctx.stroke();
        }
      }

      // 视线轴
      sctx.strokeStyle = 'rgba(100,112,145,.38)';
      sctx.setLineDash([4, 5]);
      sctx.beginPath(); sctx.moveTo(eyeX, eyeY); sctx.lineTo(W - 10, eyeY); sctx.stroke();
      sctx.setLineDash([]);

      // 屏幕（玻璃）
      sctx.strokeStyle = 'rgba(99,102,241,.22)';
      sctx.lineWidth = 8;
      sctx.lineCap = 'round';
      sctx.beginPath();
      sctx.moveTo(scrX, SY(H, -K)); sctx.lineTo(scrX, SY(H, K));
      sctx.stroke();
      sctx.strokeStyle = '#334155';
      sctx.lineWidth = 2.6;
      sctx.beginPath();
      sctx.moveTo(scrX, SY(H, -K)); sctx.lineTo(scrX, SY(H, K));
      sctx.stroke();
      sctx.lineCap = 'butt';
      sctx.fillStyle = '#334155';
      sctx.font = '600 10.5px ui-monospace, monospace';
      sctx.fillText('屏幕', scrX - 12, SY(H, K) - 10);

      // 柱子 + 视线
      pillars.forEach(function (p) {
        var x = SX(W, p.z);
        var yTop = SY(H, HALF), yBot = SY(H, -HALF);

        if (showRays) {
          sctx.strokeStyle = 'rgba(99,102,241,.30)';
          sctx.lineWidth = 1.1;
          sctx.setLineDash([3, 4]);
          sctx.beginPath(); sctx.moveTo(eyeX, eyeY); sctx.lineTo(x, yTop); sctx.stroke();
          sctx.beginPath(); sctx.moveTo(eyeX, eyeY); sctx.lineTo(x, yBot); sctx.stroke();
          sctx.setLineDash([]);
          // 交点
          var py1 = SY(H, HALF / p.z), py2 = SY(H, -HALF / p.z);
          sctx.fillStyle = p.color;
          sctx.beginPath(); sctx.arc(scrX, py1, 3.6, 0, 6.283); sctx.fill();
          sctx.beginPath(); sctx.arc(scrX, py2, 3.6, 0, 6.283); sctx.fill();
        }

        // 柱子本体
        sctx.strokeStyle = p.color;
        sctx.lineWidth = 7;
        sctx.lineCap = 'round';
        sctx.beginPath(); sctx.moveTo(x, yTop); sctx.lineTo(x, yBot); sctx.stroke();
        sctx.lineCap = 'butt';
        // 标签
        sctx.fillStyle = p.color;
        sctx.font = '700 11.5px ui-monospace, monospace';
        sctx.fillText(p.name, x - 4, yTop - 9);
      });

      // 眼睛
      sctx.fillStyle = '#f59e0b';
      sctx.beginPath(); sctx.arc(eyeX, eyeY, 6, 0, 6.283); sctx.fill();
      sctx.strokeStyle = '#ffffff';
      sctx.lineWidth = 2;
      sctx.stroke();
      sctx.fillStyle = '#b45309';
      sctx.font = '600 10.5px ui-monospace, monospace';
      sctx.fillText('眼睛', eyeX - 12, eyeY + 21);
    }

    function drawScreen() {
      var s = sizeR(), W = s.w, H = s.h;
      rctx.clearRect(0, 0, W, H);
      var hy = H / 2;
      // 明亮晴空 / 建筑浅地
      var sky = rctx.createLinearGradient(0, 0, 0, hy);
      sky.addColorStop(0, '#dbeeff'); sky.addColorStop(1, '#f0f7ff');
      rctx.fillStyle = sky; rctx.fillRect(0, 0, W, hy);
      var gr = rctx.createLinearGradient(0, hy, 0, H);
      gr.addColorStop(0, '#eceffd'); gr.addColorStop(1, '#dfe6f8');
      rctx.fillStyle = gr; rctx.fillRect(0, hy, W, H - hy);
      // 地平线
      rctx.strokeStyle = 'rgba(99,102,241,.32)';
      rctx.lineWidth = 1.2;
      rctx.beginPath(); rctx.moveTo(0, hy); rctx.lineTo(W, hy); rctx.stroke();

      var cx = W / 2;
      // 远的先画
      pillars.slice().sort(function (a, b) { return b.z - a.z; }).forEach(function (p) {
        var fracH = (HALF / p.z) / K;
        var fracW = (0.34 / p.z) / K;
        var ph = fracH * (H / 2);
        var pw = fracW * (H / 2);
        // 柔彩半透填充 + 清晰描边
        rctx.fillStyle = p.color;
        rctx.globalAlpha = 0.16;
        rctx.fillRect(cx - pw, hy - ph, pw * 2, ph * 2);
        rctx.globalAlpha = 1;
        rctx.strokeStyle = p.color;
        rctx.lineWidth = 2.2;
        rctx.strokeRect(cx - pw, hy - ph, pw * 2, ph * 2);
        rctx.fillStyle = p.color;
        rctx.font = '700 10.5px ui-monospace, monospace';
        rctx.fillText(p.name, cx - pw + 4, hy - ph - 5);
      });

      // 边框
      rctx.strokeStyle = 'rgba(99,102,241,.18)';
      rctx.lineWidth = 2;
      rctx.strokeRect(1, 1, W - 2, H - 2);
    }

    function refresh() {
      drawSide(); drawScreen();
      var map = { 'c1-a': pillars[0], 'c1-b': pillars[1], 'c1-c': pillars[2] };
      Object.keys(map).forEach(function (id) {
        var p = map[id];
        txt(id, p.z.toFixed(1) + ' m → 0.5 ÷ ' + p.z.toFixed(1) + ' = ' + (HALF / p.z).toFixed(3));
      });
    }

    // 拖动改变柱子距离
    var dragIdx = -1;
    sideC.addEventListener('pointerdown', function (e) {
      var s = sizeS();
      var x = e.clientX - sideC.getBoundingClientRect().left;
      var best = -1, bd = 1e9;
      pillars.forEach(function (p, i) {
        var px = SX(s.w, p.z);
        var d = Math.abs(px - x);
        if (d < bd) { bd = d; best = i; }
      });
      if (bd < 26) { dragIdx = best; sideC.setPointerCapture(e.pointerId); }
    });
    sideC.addEventListener('pointermove', function (e) {
      if (dragIdx < 0) return;
      var s = sizeS();
      var x = e.clientX - sideC.getBoundingClientRect().left;
      var z = ((x - 46) / (s.w - 64)) * ZMAX;
      pillars[dragIdx].z = Math.max(1.4, Math.min(ZMAX, z));
      refresh();
    });
    sideC.addEventListener('pointerup', function () { dragIdx = -1; });
    sideC.addEventListener('pointercancel', function () { dragIdx = -1; });

    $('c1-rays').addEventListener('change', function () { showRays = this.checked; drawSide(); });
    $('c1-grid').addEventListener('change', function () { showGrid = this.checked; drawSide(); });
    $('c1-reset').addEventListener('click', function () {
      pillars[0].z = 2.6; pillars[1].z = 5.2; pillars[2].z = 9.4;
      refresh();
    });
    refresh();
  }
/* 02 · 面剔除                                                            */
  /* ====================================================================== */
  function demo2() {
    var eng = engineFor('s2', {
      player: { x: 22, z: 6.5, yaw: Math.PI },
      enemyCount: 3,
      autoStart: true, lockEnabled: true
    });
    if (!eng) return;
    makeHud(eng);
    gate(eng);

    function refresh() {
      var t = eng.getTriangles();
      txt('c2-drawn', num(t.drawn));
      txt('c2-total', num(t.total));
      var saved = t.total > 0 ? (1 - t.drawn / t.total) * 100 : 0;
      txt('c2-saved', Math.round(saved) + '%');
      txt('c2-cells', num(44 * 12 * 44));
      cls('c2-saved', 'v' + (saved > 50 ? ' good' : ' warn'));
    }
    $('c2-cull').addEventListener('change', function () {
      eng.setCull(this.checked);
      setTimeout(refresh, 60);
    });
    if ($('c2-ao')) $('c2-ao').addEventListener('change', function () { eng.setAO(this.checked); });
    $('c2-wire').addEventListener('change', function () { eng.setWireframe(this.checked); });
    $('c2-pos1').addEventListener('click', function () { eng.setPlayer(22, 6.5, Math.PI); });
    $('c2-pos2').addEventListener('click', function () { eng.setPlayer(9, 20, 2.2); });
    setTimeout(refresh, 200);
    setInterval(refresh, 900);
  }

  /* ====================================================================== */
  /* 03 · 状态同步：数据包时间线                                             */
  /* ====================================================================== */
  function demo3() {
    var c = $('c3-net');
    if (!c) return;
    var size = fitCanvas(c, 300, function () { draw(); });
    var ctx = c.getContext('2d');
    var S = {
      tick: +($('c3-tick') ? $('c3-tick').value : 20), sendIn: true, sendSnap: true, t: 0,
      packets: [], lastIn: 0, lastSnap: 0,
      upCount: 0, downCount: 0, bytesUp: 0, bytesDown: 0, winT: 0
    };
    var IN_HZ = 60;
    var PX_PER_SEC = 220;

    function push(kind, bytes) {
      S.packets.push({ kind: kind, t: S.t, bytes: bytes });
      if (S.packets.length > 400) S.packets.shift();
    }

    function draw() {
      var s = size(), W = s.w, H = s.h;
      ctx.clearRect(0, 0, W, H);
      var bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f5f9ff');
      bg.addColorStop(0.55, '#f7f5ff');
      bg.addColorStop(1, '#fff5f9');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      var laneY = { up: H * 0.36, down: H * 0.71 };

      // 时间网格
      ctx.strokeStyle = 'rgba(99,102,241,.10)';
      ctx.lineWidth = 1;
      for (var g = 0; g < 12; g++) {
        var gx = W - (S.t - Math.floor(S.t) - g) * PX_PER_SEC;
        if (gx < 0) break;
        ctx.beginPath(); ctx.moveTo(gx, 34); ctx.lineTo(gx, H - 18); ctx.stroke();
      }

      // 车道
      ctx.strokeStyle = 'rgba(99,102,241,.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, laneY.up); ctx.lineTo(W, laneY.up);
      ctx.moveTo(0, laneY.down); ctx.lineTo(W, laneY.down);
      ctx.stroke();

      // 标签
      ctx.font = '700 11.5px ui-monospace, monospace';
      ctx.fillStyle = '#0284c7';
      ctx.fillText('客户端  →  服务器    按键意图（高频轻量）', 16, laneY.up - 16);
      ctx.fillStyle = '#db2777';
      ctx.fillText('服务器  →  客户端    世界快照（定频全景）', 16, laneY.down - 16);
      ctx.fillStyle = '#647091';
      ctx.font = '10.5px ui-monospace, monospace';
      ctx.fillText('← 历史时间', W - 74, H - 6);
      ctx.fillText('现在', 12, H - 6);

      // 包
      S.packets.forEach(function (p) {
        var age = S.t - p.t;
        if (age < 0 || age > 6) return;
        var x = W - age * PX_PER_SEC;
        var w = Math.max(3, Math.min(8, p.bytes * 0.13));
        if (x + w < 0) return;
        var y = p.kind === 'in' ? laneY.up : laneY.down;
        var alpha = Math.max(0.24, 1 - age / 6);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.kind === 'in' ? '#0ea5e9' : '#ec4899';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x - w, y - 8, w, 16, 2.5);
        else ctx.rect(x - w, y - 8, w, 16);
        ctx.fill();
        ctx.globalAlpha = 1;
      });

      // 顶部说明
      ctx.fillStyle = '#14192b';
      ctx.font = '700 12.5px ui-sans-serif, system-ui, "PingFang SC", sans-serif';
      ctx.fillText('同一条时间线上，两台电脑之间实时传输的数据流', 16, 22);
    }

    var last = 0;
    function frame(ts) {
      if (!last) last = ts;
      var dt = Math.min(0.1, (ts - last) / 1000);
      last = ts;
      S.t += dt;

      if (S.sendIn) {
        var inGap = 1 / IN_HZ;
        while (S.t - S.lastIn >= inGap) { S.lastIn += inGap; push('in', 24); }
      } else { S.lastIn = S.t; }

      if (S.sendSnap) {
        var snapGap = 1 / S.tick;
        while (S.t - S.lastSnap >= snapGap) { S.lastSnap += snapGap; push('snap', 62); }
      } else { S.lastSnap = S.t; }

      draw();
      requestAnimationFrame(frame);
    }

    function refresh() {
      var inRate = S.sendIn ? IN_HZ : 0;
      var snapRate = S.sendSnap ? S.tick : 0;
      var bw = inRate * 24 + snapRate * 62;
      txt('c3-up', inRate + ' 次/秒 · ' + inRate * 24 + ' B/s');
      txt('c3-down', snapRate + ' 次/秒 · ' + snapRate * 62 + ' B/s');
      txt('c3-bw', (bw / 1024).toFixed(1) + ' KB/s');
      txt('c3-size', S.sendSnap ? '≈ 62 B' : '—');
    }

    $('c3-tick').addEventListener('input', function () {
      S.tick = +this.value;
      txt('c3-tick-o', this.value + 'Hz');
      refresh();
    });
    $('c3-in').addEventListener('change', function () { S.sendIn = this.checked; refresh(); });
    $('c3-snap').addEventListener('change', function () { S.sendSnap = this.checked; refresh(); });
    $('c3-clear').addEventListener('click', function () { S.packets.length = 0; });

    refresh();
    requestAnimationFrame(frame);
  }

  /* ====================================================================== */
  /* 04 · 房主与服务器：双标签页真联机                                       */
  /* ====================================================================== */
  function demo4() {
    var host = $('s4');
    if (!host) return;
    var eng = engineFor('s4', {
      player: { x: 13.5, z: 4, yaw: Math.PI },
      enemyCount: 0,
      autoStart: true, lockEnabled: true,
      ghosts: true,
      onGhostHit: function (dmg, head) {
        send({ type: 'hit', dmg: dmg, head: !!head });
      }
    });
    if (!eng) return;
    makeHud(eng);
    gate(eng);

    var net = {
      lag: +($('c4-lag') ? $('c4-lag').value : 120),
      loss: +($('c4-loss') ? $('c4-loss').value : 0)
    };
    var role = null, peerConnected = false, replied = false;
    var myId = Math.random().toString(36).slice(2, 8);
    var ch = null;
    var myKills = 0, myDeaths = 0;
    try {
      var room = new URLSearchParams(location.search).get('room') || 'default';
      ch = new BroadcastChannel('fps3d-auth-' + room);
    } catch (e) {}

    var queue = [], snapshots = [], remoteSamples = [], sent = 0, recv = 0, dropped = 0;
    var remote = { x: -999, z: -999, yaw: 0 };
    var remotePlayer = { x: -999, z: -999, yaw: 0 };
    var lastSend = 0, lastSnap = 0, lastRecvAt = 0;

    // 出生点：x=5.5 西侧走廊，从北端到南端视线畅通（已用射线检测验证）
    var SPAWN_HOST  = { x: 5.5, z: 4,  yaw: Math.PI };  // 朝 +Z
    var SPAWN_GUEST = { x: 5.5, z: 39, yaw: 0 };         // 朝 -Z

    function respawn() {
      var sp = role === 'host' ? SPAWN_HOST : SPAWN_GUEST;
      eng.setPlayer(sp.x, sp.z, sp.yaw);
      eng.heal();
    }

    function send(msg) {
      if (!ch) return;
      if (Math.random() * 100 < net.loss) { dropped++; refresh(); return; }
      try { ch.postMessage(msg); } catch (e) {}   // 真的发出去；对端再按 lag 延迟投递
    }
    function sendHi() { if (ch) { try { ch.postMessage({ type: 'hi', id: myId }); } catch (e) {} } }
    function applyRemoteInput(m) {
      if (typeof m.x === 'number' && isFinite(m.x)) remotePlayer.x = m.x;
      if (typeof m.z === 'number' && isFinite(m.z)) remotePlayer.z = m.z;
      if (typeof m.yaw === 'number' && isFinite(m.yaw)) remotePlayer.yaw = m.yaw;
      remoteSamples.push({ t: performance.now(), x: remotePlayer.x, z: remotePlayer.z, yaw: remotePlayer.yaw });
      while (remoteSamples.length > 32) remoteSamples.shift();
    }

    function applyRole() {
      var el = $('c4-role');
      if (el) {
        el.textContent = role === 'host' ? '我是 HOST（房主）' : role === 'guest' ? '我是 GUEST（客人）' : '等待连接';
        el.className = 'net-id ' + (role === 'host' ? 'is-host' : role === 'guest' ? 'is-guest' : '');
      }
      txt('c4-role-v', role === 'host' ? 'HOST' : role === 'guest' ? 'GUEST' : '--');
      var pe = $('c4-peer');
      if (pe) {
        pe.textContent = peerConnected
          ? '● 已连接 · 对方在对面'
          : '等待另一个玩家… 点左边的按钮开第二个窗口';
        pe.style.color = peerConnected ? '#0d9488' : '';
        pe.style.fontWeight = peerConnected ? '600' : '';
      }
      respawn();
    }
    function refresh() {
      var pe0 = $('c4-peer');
      if (pe0 && peerConnected && lastRecvAt &&
          performance.now() - lastRecvAt > 1500) {
        pe0.textContent = '⚠ 对方窗口好像在后台（浏览器会挂起后台页面）——请两个窗口并排放';
        pe0.style.color = '#d97706';
      }
      txt('c4-sent', sent);
      txt('c4-recv', recv);
      txt('c4-drop', dropped);
    }
    function handleHi(m) {
      if (m.id === myId) return;
      peerConnected = true;
      role = (myId < m.id) ? 'host' : 'guest';
      applyRole();
      if (!replied) { replied = true; sendHi(); }
    }
    if (ch) {
      ch.onmessage = function (ev) {
        var m = ev.data;
        if (!m || !m.type) return;
        if (m.type === 'hi') { handleHi(m); return; }
        queue.push({ at: performance.now() + net.lag / 2, msg: m });
      };
      setTimeout(function () {
        if (role === null) { role = 'host'; applyRole(); }
        sendHi();
      }, 150);
    }

    $('c4-open').addEventListener('click', function () {
      var base = location.href.split('#')[0].split('?')[0];
      var curRoom = new URLSearchParams(location.search).get('room') || 'default';
      var url = base + '?room=' + encodeURIComponent(curRoom) + '#ch4';
      var w = window.open(url, '_blank', 'width=1100,height=800');
      if (!w) alert('弹窗被拦截了。请手动在新标签页打开当前页面地址。');
    });
    $('c4-lag').addEventListener('input', function () { net.lag = +this.value; txt('c4-lag-o', this.value + 'ms'); });
    $('c4-loss').addEventListener('input', function () { net.loss = +this.value; txt('c4-loss-o', this.value + '%'); });

    function pump() {
      var now = performance.now();
      for (var i = queue.length - 1; i >= 0; i--) {
        if (queue[i].at > now) continue;
        var m = queue[i].msg;
        queue.splice(i, 1);
        lastRecvAt = performance.now();
        if (m.type === 'input') {
          if (role === 'host') applyRemoteInput(m);
        } else if (m.type === 'snap') {
          recv++;
          snapshots.push({ t: performance.now(), x: m.x, z: m.z, yaw: m.yaw });
          while (snapshots.length > 32) snapshots.shift();
          lastSnap = performance.now();
          refresh();
        } else if (m.type === 'hit') {
          eng.damage(m.dmg || 0);
          if (eng.player.hp <= 0) {
            myDeaths++;
            send({ type: 'kill' });
            setTimeout(function () { respawn(); }, 2000);
          }
        } else if (m.type === 'kill') {
          myKills++;
          eng.player.kills = myKills;
        }
      }
    }

    function sendInput() {
      if (!ch || role !== 'guest') return;
      sent++;
      send({ type: 'input', yaw: eng.player.yaw, x: eng.player.x, z: eng.player.z });
      refresh();
    }
    function sendSnap() {
      if (!ch || role !== 'host') return;
      sent++;
      send({ type: 'snap', x: eng.player.x, z: eng.player.z, yaw: eng.player.yaw });
    }

    // 定时器兜底：后台标签页定时器会被浏览器节流，所以间隔设宽松
    setInterval(function () {
      pump();
      var now = performance.now();
      if (role === 'guest' && now - lastSend > 16) { lastSend = now; sendInput(); }
      if (role === 'host' && now - lastSnap > 16) { lastSnap = now; sendSnap(); }
    }, 16);

    // 按键/鼠标事件立刻上报，不依赖定时器（后台时定时器会被限速到 1Hz）
    ['keydown', 'keyup'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (role === 'guest') sendInput();
        else if (role === 'host') sendSnap();
      });
    });
    var lastMv = 0;
    document.addEventListener('mousemove', function () {
      var now = performance.now();
      if (now - lastMv < 16) return;   // ~60fps 节流，够用又不淹没
      lastMv = now;
      if (role === 'guest') sendInput();
      else if (role === 'host') sendSnap();
    });

    // 线性外推：当缓冲区追上"现在"时，根据最后两帧的速度继续预测，
    // 最多外推 200ms，超出则钉住最后样本。这样网络抖动时不会冻住。
    function extrapolate(samples, rt) {
      var n = samples.length;
      if (n === 0) return null;
      var last = samples[n - 1];
      if (rt <= last.t) return null;   // 还在缓冲区里，调用方走插值路径
      var dt = rt - last.t;
      if (dt > 200) dt = 200;         // 超过 200ms 不再外推
      if (n < 2) return { x: last.x, z: last.z, yaw: last.yaw };
      var prev = samples[n - 2];
      var gap = Math.max(1, last.t - prev.t);
      var vx = (last.x - prev.x) / gap;
      var vz = (last.z - prev.z) / gap;
      var dy = ((last.yaw - prev.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      var vy = dy / gap;
      return { x: last.x + vx * dt, z: last.z + vz * dt, yaw: last.yaw + vy * dt };
    }

    function tick() {
      // 房主：插值/外推客人上报的采样
      if (role === 'host' && remoteSamples.length) {
        var rt2 = performance.now() - net.lag;
        var s1 = null, s2 = null;
        for (var j = 0; j < remoteSamples.length - 1; j++) {
          if (remoteSamples[j].t <= rt2 && remoteSamples[j + 1].t >= rt2) { s1 = remoteSamples[j]; s2 = remoteSamples[j + 1]; break; }
        }
        if (s1 && s2) {
          var k2 = (rt2 - s1.t) / Math.max(1, s2.t - s1.t);
          remote.x = s1.x + (s2.x - s1.x) * k2;
          remote.z = s1.z + (s2.z - s1.z) * k2;
          var dy2 = ((s2.yaw - s1.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          remote.yaw = s1.yaw + dy2 * k2;
        } else {
          var ex2 = extrapolate(remoteSamples, rt2);
          if (ex2) { remote.x = ex2.x; remote.z = ex2.z; remote.yaw = ex2.yaw; }
        }
      }

      if (role === 'guest' && snapshots.length) {
        var rt = performance.now() - net.lag;
        var a = null, b = null;
        for (var i = 0; i < snapshots.length - 1; i++) {
          if (snapshots[i].t <= rt && snapshots[i + 1].t >= rt) { a = snapshots[i]; b = snapshots[i + 1]; break; }
        }
        if (a && b) {
          var k = (rt - a.t) / Math.max(1, b.t - a.t);
          remote.x = a.x + (b.x - a.x) * k;
          remote.z = a.z + (b.z - a.z) * k;
          var dyaw = ((b.yaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          remote.yaw = a.yaw + dyaw * k;
        } else {
          var ex = extrapolate(snapshots, rt);
          if (ex) { remote.x = ex.x; remote.z = ex.z; remote.yaw = ex.yaw; }
        }
      }
      eng.setGhosts(peerConnected ? [{ x: remote.x, z: remote.z, yaw: remote.yaw, alpha: 0.94,
        label: role === 'host' ? '对手 · 客人' : '对手 · 房主' }] : []);
      requestAnimationFrame(tick);
    }
    tick();
  }

  /* ====================================================================== */
  /* 05 · 预测、插值与「我明明打中了」                                       */
  /* ====================================================================== */
  function demo5() {
    var host = $('s5');
    if (!host) return;
    var eng = global.FPS3D.createEngine(host, {
      player: { x: 22, z: 8, yaw: Math.PI },
      enemyCount: 1,
      autoStart: true, lockEnabled: true, godmode: true, freezeEnemies: true, ghosts: true
    });
    if (!eng) return;
    (global.__engines || (global.__engines = [])).push(eng);
    makeHud(eng);
    eng.startRunning();

    // 对手沿着一条线来回走（这是"服务器认为的位置"）
    var truth = { x: 22, z: 18 };
    var seen = { x: 22, z: 18 };
    var samples = [];          // 模拟 20Hz 快照
    var net = {
      lag: +($('c5-lag') ? $('c5-lag').value : 100),
      interp: true,
      pred: true
    };
    var lastSample = 0;
    var hitInfo = '--';

    var foe = eng.enemies[0];
    if (foe) { foe.x = seen.x; foe.z = seen.z; foe.px = seen.x; foe.pz = seen.z; foe.hp = 999; foe.maxHp = 999; foe.alive = true; }

    function truthAt(t) {
      return { x: 22 + Math.sin(t * 0.9) * 5.2, z: 18 + Math.cos(t * 0.55) * 1.4 };
    }

    function step() {
      var now = performance.now() / 1000;
      var t = truthAt(now);
      truth.x = t.x; truth.z = t.z;

      // 每 50ms 记录一个"服务器快照"（20Hz）
      if (now - lastSample >= 0.05) {
        lastSample = now;
        samples.push({ t: now, x: t.x, z: t.z });
        while (samples.length > 60) samples.shift();
      }

      // 回放：显示 lag 毫秒之前的状态
      var rt = now - net.lag / 1000;
      var a = null, b = null;
      for (var i = 0; i < samples.length - 1; i++) {
        if (samples[i].t <= rt && samples[i + 1].t >= rt) { a = samples[i]; b = samples[i + 1]; break; }
      }
      if (a && b && net.interp) {
        var k = (rt - a.t) / Math.max(1e-6, b.t - a.t);
        seen.x = a.x + (b.x - a.x) * k;
        seen.z = a.z + (b.z - a.z) * k;
      } else if (a) {
        // 关掉插值时，直接吸附到最近一帧历史快照，体现 20Hz "跳格"
        seen.x = a.x; seen.z = a.z;
      } else {
        var last = samples.length ? samples[samples.length - 1] : null;
        if (last) { seen.x = last.x; seen.z = last.z; }
      }

      if (foe) {
        foe.x = seen.x; foe.z = seen.z;
        foe.px = seen.x; foe.pz = seen.z;
        foe.hp = 999; foe.alive = true;
      }
      eng.setGhosts([{ x: truth.x, z: truth.z, yaw: 0, alpha: 0.52 }]);

      var err = Math.hypot(truth.x - seen.x, truth.z - seen.z);
      txt('c5-true', truth.x.toFixed(1) + ', ' + truth.z.toFixed(1));
      txt('c5-seen', seen.x.toFixed(1) + ', ' + seen.z.toFixed(1));
      txt('c5-err', err.toFixed(2) + ' 格');
      cls('c5-err', 'v' + (err > 2 ? ' bad' : err > 0.8 ? ' warn' : ' good'));
      txt('c5-hit', hitInfo);
      requestAnimationFrame(step);
    }
    step();

    function syncPredDelay() {
      // 关闭本地预测时，把玩家的 WASD 移动延迟单程 lag ms，直观感受“等服务器确认才迈步”
      eng.setInputDelay(net.pred ? 0 : net.lag);
    }
    syncPredDelay();

    $('c5-lag').addEventListener('input', function () {
      net.lag = +this.value;
      txt('c5-lag-o', this.value + 'ms');
      syncPredDelay();
    });
    $('c5-interp').addEventListener('change', function () { net.interp = this.checked; });
    $('c5-pred').addEventListener('change', function () {
      net.pred = this.checked;
      syncPredDelay();
    });

    function rayHitsTarget(tx, tz) {
      var cp = Math.cos(eng.player.pitch);
      var dx = -Math.sin(eng.player.yaw) * cp;
      var dz = -Math.cos(eng.player.yaw) * cp;
      var hl = Math.hypot(dx, dz);
      if (hl < 1e-6) return false;
      var vx = tx - eng.player.x, vz = tz - eng.player.z;
      var proj = (vx * dx + vz * dz) / hl;
      if (proj <= 0) return false;
      var perp = Math.abs(vx * dz - vz * dx) / hl;
      return perp < 0.48;
    }

    var hitResetTimer = null;
    eng.setOnFire(function () {
      var hitSeen = rayHitsTarget(seen.x, seen.z);
      var hitTrue = rayHitsTarget(truth.x, truth.z);
      if (hitSeen) {
        hitInfo = !hitTrue ? '命中（延迟补偿救了你）' : '命中';
        cls('c5-hit', 'v good');
      } else if (hitTrue) {
        hitInfo = '打中了服务器幽灵（未瞄准你看到的他）';
        cls('c5-hit', 'v warn');
      } else {
        hitInfo = '打空';
        cls('c5-hit', 'v bad');
      }
      txt('c5-hit', hitInfo);
      if (hitResetTimer) clearTimeout(hitResetTimer);
      hitResetTimer = setTimeout(function () { hitInfo = '--'; txt('c5-hit', '--'); cls('c5-hit', 'v'); }, 2200);
    });
  }

  /* ====================================================================== */
  /* 06 · tick 与 subtick                                                   */
  /* ====================================================================== */
  function demo6() {
    var c = $('c6-tick');
    if (!c) return;
    var size = fitCanvas(c, 280, function () { draw(); });
    var ctx = c.getContext('2d');
    var S = { rate: 64, sub: true, a: 0.42, b: 0.58, fired: 0 };

    function tickMs() { return 1000 / S.rate; }

    function draw() {
      var s = size(), W = s.w, H = s.h;
      ctx.clearRect(0, 0, W, H);
      var bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f5f9ff');
      bg.addColorStop(0.55, '#f6f3ff');
      bg.addColorStop(1, '#fff4f9');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      var x0 = 90, x1 = W - 90, y = H * 0.48;
      var ms = tickMs();

      // tick 区间
      ctx.fillStyle = 'rgba(124,92,255,.08)';
      ctx.fillRect(x0, y - 62, x1 - x0, 124);
      ctx.strokeStyle = '#7c5cff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x0, y - 62); ctx.lineTo(x0, y + 62);
      ctx.moveTo(x1, y - 62); ctx.lineTo(x1, y + 62);
      ctx.stroke();

      // 时间刻度
      ctx.strokeStyle = 'rgba(99,102,241,.20)';
      ctx.lineWidth = 1;
      for (var i = 1; i < 4; i++) {
        var gx = x0 + (x1 - x0) * i / 4;
        ctx.beginPath(); ctx.moveTo(gx, y - 42); ctx.lineTo(gx, y + 42); ctx.stroke();
      }

      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillStyle = '#5b4cf0';
      ctx.fillText('tick 开始', x0 - 26, y - 72);
      ctx.fillText('tick 结束', x1 - 28, y - 72);
      ctx.fillStyle = '#647091';
      ctx.font = '600 10.5px ui-monospace, monospace';
      ctx.fillText('一个 tick = ' + ms.toFixed(1) + ' ms', x0, y + 82);

      function pos(frac) { return x0 + (x1 - x0) * frac; }

      // 事件 A / B
      var ax = S.sub ? pos(S.a) : x1;
      var bx = S.sub ? pos(S.b) : x1;

      // 无 subtick 时画把它们吸附到边界上的箭头
      if (!S.sub) {
        ctx.strokeStyle = 'rgba(225,29,72,.6)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(pos(S.a), y - 34); ctx.lineTo(x1, y - 34); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(pos(S.b), y + 34); ctx.lineTo(x1, y + 34); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#be123c';
        ctx.font = '600 11.5px ui-sans-serif, system-ui, "PingFang SC", sans-serif';
        ctx.fillText('两枪都被吸附到同一条 tick 边界，无法按真实时刻分出先后', x0 + 6, y + 106);
      }

      // A
      ctx.fillStyle = 'rgba(14,165,233,.16)';
      ctx.fillRect(pos(S.a) - 16, y - 54, 32, 38);
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath(); ctx.arc(ax, y - 34, 8.5, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#0369a1';
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.fillText('A', ax - 4, y - 50);
      ctx.fillText((S.a * ms).toFixed(1) + ' ms', Math.min(ax - 22, W - 62), y - 13);

      // B
      ctx.fillStyle = 'rgba(236,72,153,.15)';
      ctx.fillRect(pos(S.b) - 16, y + 16, 32, 38);
      ctx.fillStyle = '#ec4899';
      ctx.beginPath(); ctx.arc(bx, y + 34, 8.5, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#be185d';
      ctx.fillText('B', bx - 4, y + 58);
      ctx.fillText((S.b * ms).toFixed(1) + ' ms', Math.min(bx - 22, W - 62), y + 74);

      // 谁先
      var dt = Math.abs(S.a - S.b) * ms;
      var winner = S.a <= S.b ? 'A' : 'B';
      if (S.sub) {
        ctx.fillStyle = winner === 'A' ? '#0284c7' : '#db2777';
        ctx.font = '700 12px ui-sans-serif, system-ui, "PingFang SC", sans-serif';
        ctx.fillText('亚刻度裁决：' + winner + ' 早扣扳机 ' + dt.toFixed(1) + ' ms → ' + winner + ' 胜出', x0 + 6, y + 106);
      }
    }

    function refresh() {
      var ms = tickMs();
      txt('c6-len', ms.toFixed(1) + ' ms');
      txt('c6-a', (S.a * ms).toFixed(1) + ' ms');
      txt('c6-b', (S.b * ms).toFixed(1) + ' ms');
      var res = S.sub
        ? (S.a < S.b ? 'A 先命中' : 'B 先命中')
        : '吸附到同边界 · 无法分先后';
      txt('c6-res', res);
      cls('c6-res', 'v' + (S.sub ? ' good' : ' warn'));
      draw();
    }

    $('c6-rate').addEventListener('input', function () {
      S.rate = +this.value;
      txt('c6-rate-o', this.value);
      refresh();
    });
    $('c6-sub').addEventListener('change', function () { S.sub = this.checked; refresh(); });
    $('c6-fire').addEventListener('click', function () {
      // 在同一个 tick 里随机取两个相差 1.5–4.5 ms 左右的时刻，随机决定 A 或 B 先开枪
      var base = 0.25 + Math.random() * 0.42;
      var gap = 0.08 + Math.random() * 0.16;
      if (Math.random() < 0.5) { S.a = base; S.b = Math.min(0.92, base + gap); }
      else { S.b = base; S.a = Math.min(0.92, base + gap); }
      S.fired++;
      refresh();
    });

    refresh();
  }

  /* ====================================================================== */
  /* 07 · 外挂与反外挂：透视 ESP / 视野剔除 / 自瞄                           */
  /* ====================================================================== */
  function demo7() {
    var eng = engineFor('s7', {
      player: { x: 22, z: 6.5, yaw: Math.PI },
      enemyCount: 4,
      autoStart: true, lockEnabled: true, godmode: true, freezeEnemies: false
    });
    if (!eng) return;
    makeHud(eng);
    // 前 2 个在视野内，后 2 个刻意躲在中央高台/集装箱后，一眼看懂隔墙透视与视野剔除
    stageEnemies(eng, [[19.5, 13.5], [25.0, 14.5], [22.0, 29.0], [9.5, 25.0]]);
    gate(eng);

    var opt = { esp: true, occ: false, aim: false };
    var lastYaw = eng.player.yaw, lastPitch = eng.player.pitch, lastTs = performance.now();
    var peakVel = 0, visCount = 0, espCount = 0;

    $('c7-esp').addEventListener('change', function () { opt.esp = this.checked; });
    $('c7-occ').addEventListener('change', function () { opt.occ = this.checked; });
    $('c7-aim').addEventListener('change', function () { opt.aim = this.checked; });

    var GROUND = global.FPS3D.GROUND_TOP;

    eng.setOnDrawFx(function (ctx, W, H) {
      var px = eng.player.x, py = GROUND + 1.6, pz = eng.player.z;
      visCount = 0;
      espCount = 0;

      // 自瞄：直接用 atan2 / asin 锁定最近目标头部（如果开了视野剔除，则只锁可见目标）
      if (opt.aim) {
        var best = null, bd = 1e9;
        for (var i = 0; i < eng.enemies.length; i++) {
          var e0 = eng.enemies[i];
          if (!e0.alive) continue;
          var los0 = eng.hasLineOfSight(px, py, pz, e0.x, GROUND + 1.45, e0.z);
          if (opt.occ && !los0) continue;
          var d0 = Math.hypot(e0.x - px, e0.z - pz);
          if (d0 < bd) { bd = d0; best = e0; }
        }
        if (best) {
          var rx = best.rx !== undefined ? best.rx : best.x;
          var rz = best.rz !== undefined ? best.rz : best.z;
          var dx = rx - px, dy = (GROUND + 1.52) - py, dz = rz - pz;
          eng.player.yaw = Math.atan2(-dx, -dz);
          eng.player.pitch = Math.max(-1.1, Math.min(1.1, Math.atan2(dy, Math.hypot(dx, dz))));
        }
      }

      // 遍历敌人：统计可见性，并在开启透视时绘制 2D 投影方框
      for (var j = 0; j < eng.enemies.length; j++) {
        var e = eng.enemies[j];
        if (!e.alive) continue;
        var ex = e.rx !== undefined ? e.rx : e.x;
        var ez = e.rz !== undefined ? e.rz : e.z;
        var los = eng.hasLineOfSight(px, py, pz, ex, GROUND + 1.35, ez);
        if (los) visCount++;
        if (!opt.esp) continue;
        if (opt.occ && !los) continue;

        var top = eng.project(ex, GROUND + 1.75, ez);
        var bot = eng.project(ex, GROUND, ez);
        if (!top || !bot) continue;
        espCount++;

        var bh = Math.max(16, bot.y - top.y);
        var bw = bh * 0.56;
        var bx = (top.x + bot.x) * 0.5 - bw * 0.5;
        var by = top.y;
        var dist = Math.hypot(ex - px, ez - pz);
        var color = los ? '#ffb454' : '#35e0c6';

        ctx.strokeStyle = color;
        ctx.lineWidth = los ? 1.8 : 1.5;
        if (!los) ctx.setLineDash([4, 3]);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.setLineDash([]);

        // 血条
        var hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(bx - 5, by, 3, bh);
        ctx.fillStyle = hpRatio > 0.5 ? '#5fd86a' : '#ff5c4d';
        ctx.fillRect(bx - 5, by + bh * (1 - hpRatio), 3, bh * hpRatio);

        // 标签
        ctx.fillStyle = color;
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.fillText((los ? '可见 ' : '墙后 ') + dist.toFixed(0) + 'm', bx, Math.max(12, by - 4));
      }

      // 计算准星瞬时角速度（用于演示服务端行为统计反自瞄）
      var now = performance.now();
      var dt = Math.max(0.008, (now - lastTs) / 1000);
      lastTs = now;
      var dyaw = ((eng.player.yaw - lastYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      var dpitch = eng.player.pitch - lastPitch;
      lastYaw = eng.player.yaw;
      lastPitch = eng.player.pitch;
      var degPerSec = Math.hypot(dyaw, dpitch) * (180 / Math.PI) / dt;
      peakVel = Math.max(degPerSec, peakVel * 0.88);
    });

    setInterval(function () {
      txt('c7-vis', visCount + ' / ' + eng.enemies.length);
      txt('c7-esp-n', opt.esp ? (espCount + ' 个目标') : '已关闭');
      cls('c7-esp-n', 'v' + (opt.esp && espCount > visCount ? ' bad' : ' good'));
      txt('c7-vel', Math.round(peakVel) + ' °/s');
      if (opt.aim && peakVel > 450) {
        txt('c7-ac', '⚠ 瞬时角速度超人类极限（疑似自瞄）');
        cls('c7-ac', 'v bad');
      } else if (opt.aim) {
        txt('c7-ac', '⚠ 零误差持续锁头（行为统计告警）');
        cls('c7-ac', 'v bad');
      } else if (opt.esp && !opt.occ && espCount > visCount) {
        txt('c7-ac', '墙后坐标泄露（需开服务端视野剔除）');
        cls('c7-ac', 'v warn');
      } else {
        txt('c7-ac', '正常 / 已防御');
        cls('c7-ac', 'v good');
      }
    }, 120);
  }

  /* ====================================================================== */
  /* 08 · 整合与部署：综合靶场                                               */
  /* ====================================================================== */
  function demo8() {
    var eng = engineFor('s8', {
      player: { x: 22, z: 6.5, yaw: Math.PI },
      enemyCount: 5,
      autoStart: true, lockEnabled: true
    });
    if (!eng) return;
    makeHud(eng);
    stageEnemies(eng, [[25.5, 12.5], [18.5, 14.5], [27.5, 19], [15.5, 20], [30, 24]]);
    gate(eng);

    $('c8-god').addEventListener('change', function () { eng.setGod(this.checked); });
    $('c8-count').addEventListener('input', function () {
      eng.setEnemyCount(+this.value);
      txt('c8-count-o', this.value);
    });
    $('c8-restart').addEventListener('click', function () {
      eng.setEnemyCount(+$('c8-count').value);
      eng.setPlayer(22, 6.5, Math.PI);
      eng.heal();
      eng.player.kills = 0; eng.player.deaths = 0; eng.player.headshots = 0;
      eng.stats.shots = 0; eng.stats.hits = 0;
      eng.startRunning();
    });

    function tick() {
      txt('c8-kills', eng.player.kills);
      txt('c8-hs', eng.player.headshots || 0);
      var t = eng.getTriangles();
      txt('c8-tris', num(t.drawn));
      txt('c8-ms', eng.stats.frameMs.toFixed(1) + ' ms');
      requestAnimationFrame(tick);
    }
    tick();
  }

  global.DEMOS = {
    ch1: demo1, ch2: demo2, ch3: demo3, ch4: demo4,
    ch5: demo5, ch6: demo6, ch7: demo7, ch8: demo8
  };
})(window);
