/* ==========================================================================
   ENGINE3D · 手写 WebGL 体素第一人称引擎
   --------------------------------------------------------------------------
   零依赖。世界由方块构成，只生成"露在外面"的面；每个顶点带法线、
   基础色与环境光遮蔽（AO）。渲染管线、光照、碰撞、射线命中、
   固定时间步全部在这里现场实现。

   对外 API 刻意与旧版光线投射引擎保持一致，以便八章演示复用。
   ========================================================================== */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------ 矩阵 */
  var M4 = {
    ident: function () { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); },
    mul: function (a, b) {
      var o = new Float32Array(16);
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
        o[j*4+i] = a[0*4+i]*b[j*4+0] + a[1*4+i]*b[j*4+1] + a[2*4+i]*b[j*4+2] + a[3*4+i]*b[j*4+3];
      }
      return o;
    },
    persp: function (fovy, aspect, near, far) {
      var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
    },
    trans: function (x, y, z) { var m = M4.ident(); m[12]=x; m[13]=y; m[14]=z; return m; },
    rotY: function (a) { var c=Math.cos(a), s=Math.sin(a), m=M4.ident(); m[0]=c; m[2]=-s; m[8]=s; m[10]=c; return m; },
    rotX: function (a) { var c=Math.cos(a), s=Math.sin(a), m=M4.ident(); m[5]=c; m[6]=s; m[9]=-s; m[10]=c; return m; },
    rotZ: function (a) { var c=Math.cos(a), s=Math.sin(a), m=M4.ident(); m[0]=c; m[1]=s; m[4]=-s; m[5]=c; return m; },
    scale: function (x, y, z) { var m=M4.ident(); m[0]=x; m[5]=y; m[10]=z; return m; }
  };

  /* ------------------------------------------------------------ 色板 */
  // 0 空气 | 1 草 | 2 土 | 3 石 | 4 砖 | 5 木 | 6 红箱 | 7 蓝箱 | 8 混凝土 | 9 沙
  var PALETTE = {
    1: [0x74, 0xac, 0x52],
    2: [0x8d, 0x6a, 0x46],
    3: [0x93, 0x9a, 0xa2],
    4: [0xa8, 0x58, 0x42],
    5: [0xc2, 0x92, 0x56],
    6: [0xc4, 0x4b, 0x40],
    7: [0x41, 0x76, 0xc4],
    8: [0xac, 0xb3, 0xb9],
    9: [0xd8, 0xc4, 0x8a]
  };

  var VS = [
    'attribute vec3 aPos;',
    'attribute vec3 aNormal;',
    'attribute vec3 aColor;',
    'attribute float aAO;',
    'uniform mat4 uVP;',
    'uniform mat4 uModel;',
    'uniform vec3 uCam;',
    'uniform vec3 uLight;',
    'uniform vec2 uFog;',
    'uniform float uAOOn;',
    'uniform float uLightOn;',
    'uniform float uFlat;',
    'varying vec3 vColor;',
    'varying float vFog;',
    'void main() {',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  gl_Position = uVP * wp;',
    '  vec3 n = normalize(mat3(uModel) * aNormal);',
    '  float diff = max(dot(n, uLight), 0.0);',
    '  float sky = 0.5 + 0.5 * n.y;',
    '  float light = mix(1.0, 0.60 + 0.40 * diff + 0.16 * sky, uLightOn);',
    '  float ao = mix(1.0, aAO, uAOOn);',
    '  vec3 lit = aColor * light * ao;',
    '  vColor = mix(lit, vec3(1.0, 0.94, 0.86), clamp(uFlat, 0.0, 1.0));',
    '  float d = length(wp.xyz - uCam);',
    '  vFog = clamp((d - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'varying vec3 vColor;',
    'varying float vFog;',
    'uniform vec3 uFogColor;',
    'uniform float uAlpha;',
    'void main() { gl_FragColor = vec4(mix(vColor, uFogColor, vFog), uAlpha); }'
  ].join('\n');

  var SKY_VS = 'attribute vec2 aP; varying vec2 vUV;' +
    'void main(){ vUV = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.999, 1.0); }';
  var SKY_FS = 'precision mediump float; varying vec2 vUV; uniform vec3 uTop; uniform vec3 uBottom;' +
    'void main(){ gl_FragColor = vec4(mix(uBottom, uTop, pow(vUV.y, 0.75)), 1.0); }';

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader error');
    return s;
  }
  function link(gl, vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link error');
    return p;
  }

  /* -------------------------------------------------------- 面定义 */
  // 每个面：法线 + 4 个角的单位偏移（0/1）
  var FACES = [
    { n: [0, 1, 0], c: [[0,1,0],[0,1,1],[1,1,1],[1,1,0]] },
    { n: [0,-1, 0], c: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
    { n: [0, 0, 1], c: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
    { n: [0, 0,-1], c: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
    { n: [1, 0, 0], c: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
    { n: [-1, 0, 0], c: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] }
  ];
  // 每个顶点在面平面内的两个邻居 + 角邻居，用于 AO
  var AO_OFF = [
    { s1: [0,-1,0], s2: [-1,0,0], cn: [-1,-1,0] },
    { s1: [0,-1,0], s2: [ 1,0,0], cn: [ 1,-1,0] },
    { s1: [0, 1,0], s2: [ 1,0,0], cn: [ 1, 1,0] },
    { s1: [0, 1,0], s2: [-1,0,0], cn: [-1, 1,0] }
  ];

  var GROUND_TOP = 2.0;   // 地面两层方块，顶面高度

  // 页面上可能同时有多个引擎，键盘只应作用于最近交互过的那个
  var activeToken = null;

  /* ======================================================================
     createEngine
     ====================================================================== */
  function createEngine(container, opts) {
    opts = opts || {};
    var cfg = {
      fov: opts.fov || 52 * Math.PI / 180,
      aspect: opts.aspect || 16 / 9,
      maxHeight: opts.maxHeight || 600,
      player: opts.player || { x: 22, z: 5.5, yaw: 0.02 },
      enemyCount: opts.enemyCount === undefined ? 4 : opts.enemyCount,
      tickRate: opts.tickRate || 60,
      godmode: !!opts.godmode,
      frozen: !!opts.frozen,
      freezeEnemies: !!opts.freezeEnemies,
      lockEnabled: opts.lockEnabled !== false,
      interactive: opts.interactive !== false,
      autoStart: opts.autoStart !== false,
      showMinimap: opts.showMinimap !== false,
      ghosts: !!opts.ghosts,
      shadow: opts.shadow !== false,
      ao: opts.ao !== false,
      light: opts.light !== false,
      cull: opts.cull !== false,        // true=只画可见面
      wireframe: !!opts.wireframe,
      near: opts.near || 0.08,
      onGhostHit: opts.onGhostHit || null,
      onFire: opts.onFire || null,
      onShoot: opts.onShoot || null,
      onDrawFx: opts.onDrawFx || null,
      inputDelayMs: opts.inputDelayMs || 0,
      interp: opts.interp !== false,
      hud: null
    };

    /* ---------------- DOM ---------------- */
    var stage = document.createElement('div');
    stage.className = 'stage';
    var frame = document.createElement('div');
    frame.className = 'eng-frame';
    var canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '第一人称射击画面');
    frame.appendChild(canvas);
    // 2D 特效层：曳光弹、命中火花、受击方向指示
    var fx = document.createElement('canvas');
    fx.className = 'eng-fx';
    frame.appendChild(fx);
    var fx2d = fx.getContext('2d');
    stage.appendChild(frame);
    var msg = document.createElement('div');
    msg.className = 'stage-msg';
    msg.style.display = 'none';   // 空的遮罩会吞掉第一次点击，默认隐藏
    frame.appendChild(msg);
    var lockHint = document.createElement('div');
    lockHint.className = 'lock-hint';
    lockHint.innerHTML = '<b>点击画面进入</b><span>鼠标转向 · 左键射击 · <kbd>Esc</kbd> 退出</span>';
    lockHint.style.display = 'none';
    frame.appendChild(lockHint);
    container.appendChild(stage);

    var gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' })
          || canvas.getContext('experimental-webgl');
    if (!gl) {
      msg.innerHTML = '<h4>当前浏览器不支持 WebGL</h4><p>请使用 Chrome / Edge / Firefox 的较新版本。</p>';
      msg.style.display = 'flex';
      return null;
    }
    // 允许超过 65,535 顶点的网格（如第 2 章关闭面剔除时）使用 32 位索引，避免索引溢出缺块
    var extUint32 = gl.getExtension('OES_element_index_uint');

    var prog = link(gl, VS, FS);
    var skyProg = link(gl, SKY_VS, SKY_FS);
    var A = {
      pos: gl.getAttribLocation(prog, 'aPos'),
      normal: gl.getAttribLocation(prog, 'aNormal'),
      color: gl.getAttribLocation(prog, 'aColor'),
      ao: gl.getAttribLocation(prog, 'aAO')
    };
    var U = {};
    ['uVP','uModel','uCam','uLight','uFog','uAOOn','uLightOn','uFlat','uFogColor','uAlpha'].forEach(function (u) {
      U[u] = gl.getUniformLocation(prog, u);
    });
    var SU = { top: gl.getUniformLocation(skyProg, 'uTop'), bottom: gl.getUniformLocation(skyProg, 'uBottom') };

    /* ---------------- 世界 ---------------- */
    var W = 44, H = 12, D = 44;
    var world = new Uint8Array(W * H * D);
    var idx = function (x, y, z) { return (y * D + z) * W + x; };
    var inside = function (x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < D; };
    function get(x, y, z) { return inside(x, y, z) ? world[idx(x, y, z)] : 0; }
    function set(x, y, z, v) { if (inside(x, y, z)) world[idx(x, y, z)] = v; }
    function box(x0, y0, z0, x1, y1, z1, v) {
      for (var y = y0; y <= y1; y++)
        for (var z = z0; z <= z1; z++)
          for (var x = x0; x <= x1; x++) set(x, y, z, v);
    }
    function buildWorld() {
      for (var z = 0; z < D; z++) for (var x = 0; x < W; x++) { set(x, 0, z, 2); set(x, 1, z, 1); }
      for (var y = 2; y <= 7; y++) {
        for (var xx = 0; xx < W; xx++) { set(xx, y, 0, 3); set(xx, y, D - 1, 3); }
        for (var zz = 0; zz < D; zz++) { set(0, y, zz, 3); set(W - 1, y, zz, 3); }
      }
      box(18, 2, 18, 25, 2, 25, 8);
      box(19, 3, 19, 24, 3, 24, 8);
      box(20, 4, 20, 23, 4, 23, 5);
      for (var i = 0; i < 4; i++) box(22 + i, 2 + i, 26 + i, 25, 2 + i, 26 + i, 8);
      box(6, 2, 8, 12, 3, 8, 4);
      box(6, 2, 34, 12, 3, 34, 4);
      box(31, 2, 8, 37, 3, 8, 4);
      box(31, 2, 34, 37, 3, 34, 4);
      box(8, 2, 18, 10, 4, 23, 6);
      box(33, 2, 18, 35, 4, 23, 7);
      box(15, 2, 6, 20, 4, 8, 7);
      box(24, 2, 36, 29, 4, 38, 6);
      box(3, 2, 3, 4, 3, 4, 5);
      box(4, 4, 3, 5, 5, 4, 5);
      box(39, 2, 39, 40, 3, 40, 5);
      box(39, 2, 3, 40, 3, 4, 5);
      box(3, 2, 39, 4, 3, 40, 5);
      [[15,15],[28,15],[15,28],[28,28]].forEach(function (p) { box(p[0], 2, p[1], p[0]+1, 6, p[1]+1, 3); });
      box(14, 2, 22, 16, 2, 24, 9);
      box(27, 2, 20, 29, 2, 22, 9);
      box(21, 2, 12, 23, 2, 14, 9);
      box(21, 2, 32, 23, 2, 34, 9);
      // 油桶（小方块堆）+ 额外的掩体
      [[17,9],[26,9],[17,27],[26,27],[9,26],[34,26]].forEach(function (b) {
        box(b[0], 2, b[1], b[0], 3, b[1], 6);
        box(b[0] + 1, 2, b[1], b[0] + 1, 2, b[1], 2);
      });
      box(12, 2, 14, 13, 3, 15, 3);
      box(30, 2, 14, 31, 3, 15, 3);
      box(12, 2, 28, 13, 3, 29, 2);
      box(30, 2, 28, 31, 3, 29, 2);
      // 中央高台的护栏，让立体感更强
      box(18, 5, 18, 25, 5, 18, 3);
      box(18, 5, 25, 25, 5, 25, 3);
    }
    buildWorld();

    /* ---------------- 网格生成 ---------------- */
    function aoValue(x, y, z, n, v) {
      var o = AO_OFF[v];
      var s1 = get(x + o.s1[0] + n[0], y + o.s1[1] + n[1], z + o.s1[2] + n[2]) ? 1 : 0;
      var s2 = get(x + o.s2[0] + n[0], y + o.s2[1] + n[1], z + o.s2[2] + n[2]) ? 1 : 0;
      var cn = get(x + o.cn[0] + n[0], y + o.cn[1] + n[1], z + o.cn[2] + n[2]) ? 1 : 0;
      if (s1 && s2) return 0.45;
      return 1.0 - (s1 + s2 + cn) * 0.15;
    }

    function buildWorldMesh(visibleOnly) {
      var verts = [], inds = [], count = 0;
      for (var y = 0; y < H; y++) for (var z = 0; z < D; z++) for (var x = 0; x < W; x++) {
        var t = world[idx(x, y, z)];
        if (!t) continue;
        var base = PALETTE[t];
        for (var f = 0; f < 6; f++) {
          var n = FACES[f].n;
          if (n[1] < 0 && y === 0) continue;   // 世界底面永远不可见
          var exposed = !get(x + n[0], y + n[1], z + n[2]);
          if (visibleOnly && !exposed) continue;
          // 顶面亮、侧面中、底面暗
          var sh = n[1] > 0 ? 1.0 : (n[1] < 0 ? 0.55 : 0.86);
          var cs = FACES[f].c;
          for (var v = 0; v < 4; v++) {
            var ao = (n[1] !== 0) ? 1.0 : aoValue(x, y, z, n, v);
            var chk = ((x + z) % 2) ? 0.95 : 1.0;
            verts.push(
              x + cs[v][0], y + cs[v][1], z + cs[v][2],
              n[0], n[1], n[2],
              base[0]/255 * sh * chk, base[1]/255 * sh * chk, base[2]/255 * sh * chk,
              ao
            );
          }
          inds.push(count, count+1, count+2, count, count+2, count+3);
          count += 4;
        }
      }
      return makeMesh(verts, inds, 10);
    }

    function buildWireMesh() {
      var verts = [];
      for (var y = 0; y < H; y++) for (var z = 0; z < D; z++) for (var x = 0; x < W; x++) {
        if (!world[idx(x, y, z)]) continue;
        for (var f = 0; f < 6; f++) {
          var n = FACES[f].n;
          if (get(x + n[0], y + n[1], z + n[2])) continue;
          var cs = FACES[f].c;
          for (var e = 0; e < 4; e++) {
            var a = cs[e], b = cs[(e + 1) % 4];
            verts.push(x + a[0], y + a[1], z + a[2], n[0], n[1], n[2], 0.16, 0.92, 0.82, 1.0);
            verts.push(x + b[0], y + b[1], z + b[2], n[0], n[1], n[2], 0.16, 0.92, 0.82, 1.0);
          }
        }
      }
      var vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      return { vbo: vbo, count: verts.length / 10, triangles: verts.length / 20 };
    }

    function makeMesh(verts, inds, stride) {
      var vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      var ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      var vertCount = verts.length / stride;
      var use32 = vertCount > 65535 && !!extUint32;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, use32 ? new Uint32Array(inds) : new Uint16Array(inds), gl.STATIC_DRAW);
      return {
        vbo: vbo, ibo: ibo, count: inds.length, stride: stride,
        triangles: inds.length / 3,
        indexType: use32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT
      };
    }

    var meshVisible = buildWorldMesh(true);
    var meshAll = buildWorldMesh(false);
    var meshWire = buildWireMesh();

    /* ---------------- 方块人 ---------------- */
    function boxMesh(cx, cy, cz, sx, sy, sz, col, out) {
      for (var f = 0; f < 6; f++) {
        var n = FACES[f].n, cs = FACES[f].c, base = out.count;
        var sh = n[1] > 0 ? 1.0 : (n[1] < 0 ? 0.62 : 0.88);
        for (var v = 0; v < 4; v++) {
          var p = cs[v];
          out.verts.push(
            cx + (p[0]-0.5)*sx, cy + (p[1]-0.5)*sy, cz + (p[2]-0.5)*sz,
            n[0], n[1], n[2],
            col[0]*sh, col[1]*sh, col[2]*sh, 1.0
          );
        }
        out.inds.push(base, base+1, base+2, base, base+2, base+3);
        out.count += 4;
      }
    }
    function buildSoldier(teamCol, tint) {
      var out = { verts: [], inds: [], count: 0 };
      var skin = [0.90, 0.76, 0.62], pants = [0.23, 0.27, 0.33], dark = [0.16, 0.19, 0.23];
      var body = tint ? [tint[0], tint[1], tint[2]] : teamCol;
      boxMesh(-0.11, 0.225, 0, 0.16, 0.45, 0.18, pants, out);
      boxMesh( 0.11, 0.225, 0, 0.16, 0.45, 0.18, pants, out);
      boxMesh(0, 0.70, 0, 0.44, 0.52, 0.26, body, out);
      boxMesh(-0.29, 0.70, 0.02, 0.13, 0.44, 0.15, body, out);
      boxMesh( 0.29, 0.70, 0.02, 0.13, 0.44, 0.15, body, out);
      boxMesh(0, 1.09, 0, 0.30, 0.30, 0.30, tint ? body : skin, out);
      boxMesh(0, 1.16, 0, 0.34, 0.20, 0.34, dark, out);
      boxMesh(0, 1.06, 0.16, 0.26, 0.08, 0.04, [0.10, 0.12, 0.14], out);
      boxMesh(0.20, 0.72, 0.30, 0.08, 0.10, 0.54, [0.13, 0.15, 0.18], out);
      // 整体放大到接近真人身高（1.26 × 1.35 ≈ 1.70）
      for (var vi = 0; vi < out.verts.length; vi += 10) {
        out.verts[vi + 1] *= 1.35;
      }
      return makeMesh(out.verts, out.inds, 10);
    }
    var soldierRed = buildSoldier([0.78, 0.24, 0.21]);
    var soldierBlue = buildSoldier([0.24, 0.45, 0.78]);
    var soldierGhost = buildSoldier(null, [0.98, 0.72, 0.25]);

    /* ---------------- 武器（三把独立方块模型 + 3D 枪口火光） ---------------- */
    function buildRifle() {
      var out = { verts: [], inds: [], count: 0 };
      var body = [0.16, 0.18, 0.22], mid = [0.24, 0.27, 0.32], hi = [0.34, 0.39, 0.45], accent = [0.21, 0.85, 0.76];
      boxMesh(0.00, 0.00,  0.00, 0.075, 0.095, 0.46, body, out);
      boxMesh(0.00, 0.012, -0.30, 0.058, 0.075, 0.22, mid, out);
      boxMesh(0.00, 0.020, -0.48, 0.036, 0.036, 0.24, hi, out);
      boxMesh(0.00, 0.068, -0.02, 0.032, 0.044, 0.20, mid, out);
      boxMesh(0.00, 0.104,  0.02, 0.026, 0.034, 0.07, hi, out);
      boxMesh(0.00, 0.032, -0.14, 0.082, 0.014, 0.16, accent, out);  // 青绿战术条
      boxMesh(0.00, -0.115, -0.06, 0.046, 0.14, 0.075, body, out);
      boxMesh(0.00, -0.078, 0.20, 0.052, 0.10, 0.095, body, out);
      boxMesh(0.00, -0.028, 0.36, 0.055, 0.095, 0.22, mid, out);
      boxMesh(0.00, -0.012, 0.50, 0.050, 0.12, 0.06, hi, out);
      return makeMesh(out.verts, out.inds, 10);
    }
    function buildPistol() {
      var out = { verts: [], inds: [], count: 0 };
      var slide = [0.36, 0.40, 0.46], frameCol = [0.16, 0.18, 0.21], sight = [0.21, 0.88, 0.78];
      boxMesh(0.00, 0.025, -0.06, 0.062, 0.068, 0.34, slide, out);
      boxMesh(0.00, -0.020, -0.03, 0.056, 0.040, 0.28, frameCol, out);
      boxMesh(0.00, -0.095, 0.07, 0.052, 0.145, 0.095, frameCol, out);
      boxMesh(0.00, 0.065, -0.20, 0.016, 0.018, 0.024, sight, out);
      boxMesh(0.00, 0.065,  0.08, 0.034, 0.018, 0.020, sight, out);
      boxMesh(0.00, 0.020, -0.25, 0.030, 0.030, 0.06, [0.12, 0.14, 0.16], out);
      return makeMesh(out.verts, out.inds, 10);
    }
    function buildAWP() {
      var out = { verts: [], inds: [], count: 0 };
      var olive = [0.24, 0.36, 0.22], dark = [0.13, 0.15, 0.18], metal = [0.26, 0.29, 0.33], lens = [0.22, 0.72, 0.92];
      boxMesh(0.00, -0.01,  0.02, 0.078, 0.105, 0.54, olive, out);   // 经典橄榄绿枪身
      boxMesh(0.00, -0.015, 0.40, 0.062, 0.105, 0.28, olive, out);   // 狙击枪托
      boxMesh(0.00, -0.005, 0.56, 0.058, 0.135, 0.055, dark, out);   // 枪托垫
      boxMesh(0.00,  0.026, -0.52, 0.034, 0.034, 0.62, metal, out);  // 超长重型枪管
      boxMesh(0.00,  0.026, -0.84, 0.052, 0.048, 0.08, dark, out);   // 制退器
      boxMesh(0.00,  0.108, -0.04, 0.054, 0.054, 0.38, dark, out);   // 瞄准镜筒
      boxMesh(0.00,  0.108, -0.25, 0.068, 0.068, 0.07, metal, out);  // 前物镜
      boxMesh(0.00,  0.108,  0.16, 0.062, 0.062, 0.05, lens, out);   // 目镜反光
      boxMesh(0.00,  0.065, -0.10, 0.026, 0.045, 0.03, metal, out);  // 镜桥前
      boxMesh(0.00,  0.065,  0.05, 0.026, 0.045, 0.03, metal, out);  // 镜桥后
      boxMesh(0.00, -0.10,  -0.02, 0.048, 0.095, 0.09, dark, out);   // 弹匣
      return makeMesh(out.verts, out.inds, 10);
    }
    var weaponMeshes = [buildRifle(), buildPistol(), buildAWP()];

    // 3D 十字星形枪口火光
    var muzzleFlashMesh = (function () {
      var out = { verts: [], inds: [], count: 0 };
      boxMesh(0, 0, 0, 0.24, 0.045, 0.045, [1.0, 0.88, 0.42], out);
      boxMesh(0, 0, 0, 0.045, 0.24, 0.045, [1.0, 0.88, 0.42], out);
      boxMesh(0, 0, -0.04, 0.075, 0.075, 0.18, [1.0, 0.62, 0.20], out);
      return makeMesh(out.verts, out.inds, 10);
    })();

    var shadowMesh = (function () {
      var verts = [], c = [0.05, 0.07, 0.05];
      [[-0.5,0,-0.5],[0.5,0,-0.5],[0.5,0,0.5],[-0.5,0,0.5]].forEach(function (p) {
        verts.push(p[0], p[1], p[2], 0, 1, 0, c[0], c[1], c[2], 1.0);
      });
      return makeMesh(verts, [0,1,2, 0,2,3], 10);
    })();

    // 弹孔贴片：朝 +Z 的单位四边形，按法线旋转后贴到墙面上
    function makeQuadMesh(rgb) {
      var verts = [];
      [[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]].forEach(function (p) {
        verts.push(p[0], p[1], 0, 0, 0, 1, rgb[0], rgb[1], rgb[2], 1.0);
      });
      return makeMesh(verts, [0,1,2, 0,2,3], 10);
    }
    var decalMesh = makeQuadMesh([0.05, 0.045, 0.04]);        // 深色孔洞
    var decalRingMesh = makeQuadMesh([0.93, 0.90, 0.84]);      // 浅色冲击环
    function decalRotation(n) {
      if (n[0] === 1) return M4.rotY(Math.PI / 2);
      if (n[0] === -1) return M4.rotY(-Math.PI / 2);
      if (n[1] === 1) return M4.rotX(-Math.PI / 2);
      if (n[1] === -1) return M4.rotX(Math.PI / 2);
      if (n[2] === -1) return M4.rotY(Math.PI);
      return M4.ident();
    }

    /* ---------------- 天空 ---------------- */
    var skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    var skyAP = gl.getAttribLocation(skyProg, 'aP');

    /* ---------------- 状态 ---------------- */
    var spawn = { x: cfg.player.x, z: cfg.player.z, yaw: cfg.player.yaw };
    var player = {
      x: spawn.x, y: GROUND_TOP, z: spawn.z, vy: 0, onGround: true, crouch: 0,
      yaw: spawn.yaw, pitch: 0,
      hp: 100, ammo: 30, mag: 30, kills: 0, deaths: 0,
      weapon: 0, lastShotMs: 0, headshots: 0,
      lastX: spawn.x, lastZ: spawn.z, walkPhase: 0, equipT: 0
    };
    var stepAccum = 0;
    var enemies = [], ghosts = [], hooks = [];
    var keys = {}, mouse = { locked: false, firing: false, scoped: false };
    var started = false, paused = false, dead = false, running = false;
    var stats = { fps: 60, frameMs: 0, time: 0, tick: 0, shots: 0, hits: 0,
                  triangles: 0, drawn: 0, speed: 0, still: 0 };
    var lastHit = null, hitMarker = 0, muzzle = 0, recoil = 0;
    var recoilPitch = 0;   // 累积后坐力仰角偏移
    var shake = 0, damageFlash = 0;
    var reloading = false, reloadStartMs = 0;  // 换弹状态
    var boltT = 0;                             // AWP 开枪后退镜拉栓动画进度（1 -> 0）
    var lastVP = M4.ident(), lastW = 1, lastH = 1;
    var api = null;

    /* ---- Web Audio 音景：三把枪差异化枪声 / 命中 / 爆头“叮” / 脚步 ---- */
    var audioCtx = null;
    function ensureAudio() {
      if (audioCtx) {
        if (audioCtx.state === 'suspended' && audioCtx.resume) { try { audioCtx.resume(); } catch(e) {} }
        return audioCtx;
      }
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) {}
      return audioCtx;
    }
    function playGunshot(weaponIdx, volMul) {
      var ac = ensureAudio(); if (!ac) return;
      var wi = weaponIdx !== undefined ? weaponIdx : player.weapon;
      var vol = volMul !== undefined ? volMul : 1.0;
      var now = ac.currentTime;

      if (wi === 2) {
        // AWP 重型狙击枪：低频雷鸣冲击 + 洪亮爆裂 + 0.34s 后金属拉栓
        var dur = 0.34;
        var buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 1.35);
        var src = ac.createBufferSource(); src.buffer = buf;
        var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
        var g = ac.createGain();
        g.gain.setValueAtTime(2.3 * vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(lp); lp.connect(g); g.connect(ac.destination); src.start(now);

        var sub = ac.createOscillator();
        sub.frequency.setValueAtTime(145, now);
        sub.frequency.exponentialRampToValueAtTime(36, now + 0.24);
        var sg = ac.createGain();
        sg.gain.setValueAtTime(0.85 * vol, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        sub.connect(sg); sg.connect(ac.destination); sub.start(now); sub.stop(now + 0.27);

        // 拉栓+推栓两段金属声（仅自己开枪时清晰播放）
        if (vol >= 0.7) {
          var bt = now + 0.34;
          var bOsc = ac.createOscillator();
          bOsc.frequency.setValueAtTime(1050, bt);
          bOsc.frequency.exponentialRampToValueAtTime(460, bt + 0.055);
          var bg = ac.createGain();
          bg.gain.setValueAtTime(0.001, bt);
          bg.gain.linearRampToValueAtTime(0.13, bt + 0.01);
          bg.gain.exponentialRampToValueAtTime(0.001, bt + 0.075);
          bOsc.connect(bg); bg.connect(ac.destination); bOsc.start(bt); bOsc.stop(bt + 0.08);

          var bt2 = now + 0.62;
          var bOsc2 = ac.createOscillator();
          bOsc2.frequency.setValueAtTime(520, bt2);
          bOsc2.frequency.exponentialRampToValueAtTime(1180, bt2 + 0.045);
          var bg2 = ac.createGain();
          bg2.gain.setValueAtTime(0.001, bt2);
          bg2.gain.linearRampToValueAtTime(0.12, bt2 + 0.01);
          bg2.gain.exponentialRampToValueAtTime(0.001, bt2 + 0.065);
          bOsc2.connect(bg2); bg2.connect(ac.destination); bOsc2.start(bt2); bOsc2.stop(bt2 + 0.07);
        }
        return;
      }

      if (wi === 1) {
        // P-9 手枪：短促清脆高频爆裂
        var bufP = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.10), ac.sampleRate);
        var dP = bufP.getChannelData(0);
        for (var j = 0; j < dP.length; j++) dP[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / dP.length, 2.2);
        var srcP = ac.createBufferSource(); srcP.buffer = bufP;
        var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1750; bp.Q.value = 0.8;
        var gP = ac.createGain();
        gP.gain.setValueAtTime(1.4 * vol, now);
        gP.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        srcP.connect(bp); bp.connect(gP); gP.connect(ac.destination); srcP.start(now);
        return;
      }

      // VECTOR-7 步枪：干脆爆破噪声 + 180Hz 体鸣 + 金属泛音
      var bufR = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.17), ac.sampleRate);
      var dR = bufR.getChannelData(0);
      for (var k = 0; k < dR.length; k++) dR[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / dR.length, 1.65);
      var srcR = ac.createBufferSource(); srcR.buffer = bufR;
      var lpR = ac.createBiquadFilter(); lpR.type = 'lowpass'; lpR.frequency.value = 2800; lpR.Q.value = 0.7;
      var hpR = ac.createBiquadFilter(); hpR.type = 'highpass'; hpR.frequency.value = 90;
      var pk = ac.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 180; pk.gain.value = 10; pk.Q.value = 2.0;
      var pk2 = ac.createBiquadFilter(); pk2.type = 'peaking'; pk2.frequency.value = 1150; pk2.gain.value = 5; pk2.Q.value = 2.8;
      var gain = ac.createGain();
      gain.gain.setValueAtTime(1.55 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      srcR.connect(hpR); hpR.connect(lpR); lpR.connect(pk); pk.connect(pk2); pk2.connect(gain); gain.connect(ac.destination);
      srcR.start(now);
    }

    function playHitSound(head) {
      var ac = ensureAudio(); if (!ac) return;
      var now = ac.currentTime;
      if (head) {
        // CS2 / Blockpost 经典爆头金属头盔清脆“叮!”
        var o1 = ac.createOscillator(), o2 = ac.createOscillator();
        o1.type = 'triangle'; o2.type = 'sine';
        o1.frequency.setValueAtTime(2480, now); o1.frequency.exponentialRampToValueAtTime(1920, now + 0.11);
        o2.frequency.setValueAtTime(3720, now); o2.frequency.exponentialRampToValueAtTime(2980, now + 0.09);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.28, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        o1.connect(g); o2.connect(g); g.connect(ac.destination);
        o1.start(now); o2.start(now); o1.stop(now + 0.15); o2.stop(now + 0.15);
      } else {
        // 命中身体清脆“哒”
        var o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(780, now);
        o.frequency.exponentialRampToValueAtTime(320, now + 0.045);
        var g2 = ac.createGain();
        g2.gain.setValueAtTime(0.18, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        o.connect(g2); g2.connect(ac.destination);
        o.start(now); o.stop(now + 0.055);
      }
    }

    function playFootstep() {
      var ac = ensureAudio(); if (!ac) return;
      var now = ac.currentTime;
      var buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.045), ac.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      var src = ac.createBufferSource(); src.buffer = buf;
      var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520 + Math.random() * 140;
      var g = ac.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      src.connect(lp); lp.connect(g); g.connect(ac.destination); src.start(now);
    }

    function playReloadSound() {
      var ac = ensureAudio(); if (!ac) return;
      var now = ac.currentTime;
      // 弹匣脱出：短促金属咔哒声
      var osc1 = ac.createOscillator();
      osc1.frequency.setValueAtTime(1200, now); osc1.frequency.exponentialRampToValueAtTime(400, now + 0.04);
      var g1 = ac.createGain(); g1.gain.setValueAtTime(0.14, now); g1.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc1.connect(g1); g1.connect(ac.destination); osc1.start(now); osc1.stop(now + 0.05);
      // 弹匣插入：0.5s 后，低沉咔嗒
      var w = WEAPONS[player.weapon] || WEAPONS[0];
      var insertT = now + w.reloadMs / 1000 * 0.65;
      var osc2 = ac.createOscillator();
      osc2.frequency.setValueAtTime(300, insertT); osc2.frequency.exponentialRampToValueAtTime(100, insertT + 0.06);
      var g2 = ac.createGain(); g2.gain.setValueAtTime(0.20, insertT); g2.gain.exponentialRampToValueAtTime(0.001, insertT + 0.07);
      osc2.connect(g2); g2.connect(ac.destination); osc2.start(insertT); osc2.stop(insertT + 0.08);
      // 拉枪机：换弹结束前 100ms，金属滑动声
      var boltT = now + w.reloadMs / 1000 - 0.10;
      var bufR = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.08), ac.sampleRate);
      var dR = bufR.getChannelData(0);
      for (var i = 0; i < dR.length; i++) dR[i] = (Math.random() * 2 - 1) * (1 - i / dR.length) * 0.4;
      var srcR = ac.createBufferSource(); srcR.buffer = bufR;
      var lpR = ac.createBiquadFilter(); lpR.type = 'bandpass'; lpR.frequency.value = 2200; lpR.Q.value = 2;
      var gR = ac.createGain(); gR.gain.setValueAtTime(0, boltT); gR.gain.linearRampToValueAtTime(0.18, boltT + 0.01); gR.gain.exponentialRampToValueAtTime(0.001, boltT + 0.08);
      srcR.connect(lpR); lpR.connect(gR); gR.connect(ac.destination); srcR.start(boltT);
    }

    function startReload() {
      if (reloading) return;
      var w = WEAPONS[player.weapon] || WEAPONS[0];
      if (player.ammo >= w.mag) return;   // 满弹不换
      reloading = true;
      mouse.scoped = false;
      boltT = 0;
      reloadStartMs = performance.now();
      mouse.firing = false;               // 换弹期间停火
      playReloadSound();
    }

    var SPAWNS = [
      { x: 12, z: 12 }, { x: 32, z: 12 }, { x: 12, z: 30 }, { x: 32, z: 30 },
      { x: 34, z: 8 }, { x: 38, z: 22 }, { x: 6, z: 22 }, { x: 22, z: 38 },
      { x: 16, z: 20 }, { x: 29, z: 20 }
    ];
    function spawnEnemies(n) {
      enemies.length = 0;
      for (var i = 0; i < Math.min(n, SPAWNS.length); i++) {
        var s = SPAWNS[i];
        enemies.push({
          x: s.x, z: s.z, px: s.x, pz: s.z, yaw: Math.random() * 6.28,
          hp: 100, maxHp: 100, state: 'idle', stateT: 0, fireCd: 0.6 + Math.random(),
          alive: true, team: 'red', bob: Math.random() * 6.28,
          tx: s.x, tz: s.z, speed: 1.1 + Math.random() * 0.4, hitFlash: 0
        });
      }
    }
    spawnEnemies(cfg.enemyCount);

    /* ---------------- 尺寸 ---------------- */
    var dpr = 1, cw = 640, ch = 360;
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      var avail = stage.clientWidth || frame.clientWidth || 640;
      var maxW = cfg.maxHeight * cfg.aspect;
      cw = Math.min(avail, maxW);
      ch = Math.round(cw / cfg.aspect);
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      canvas.style.height = ch + 'px';
      fx.width = canvas.width;
      fx.height = canvas.height;
      frame.style.maxWidth = cw + 'px';
      frame.style.height = ch + 'px';
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    var ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(stage);

    /* ---------------- 消息 ---------------- */
    function showMsg(title, html, btns) {
      msg.innerHTML = '';
      var h = document.createElement('h4');
      h.textContent = title;
      msg.appendChild(h);
      if (html) {
        var p = document.createElement('p');
        p.innerHTML = html;
        msg.appendChild(p);
      }
      if (btns && btns.length) {
        var box2 = document.createElement('div');
        box2.className = 'btns';
        btns.forEach(function (b) {
          var el = document.createElement('button');
          el.className = 'btn' + (b.primary ? ' primary' : '');
          el.textContent = b.t;
          el.addEventListener('click', function (ev) { ev.stopPropagation(); b.fn(); });
          box2.appendChild(el);
        });
        msg.appendChild(box2);
      }
      msg.style.display = 'flex';
    }
    function hideMsg() { msg.style.display = 'none'; }
    function updateLockHint() {
      if (!cfg.lockEnabled) { lockHint.style.display = 'none'; return; }
      var show = started && !paused && !mouse.locked && !dead;
      lockHint.style.display = show ? 'flex' : 'none';
    }

    function start() {
      started = true; paused = false; dead = false;
      hideMsg();
      if (cfg.interactive) {
        canvas.focus();
        if (cfg.lockEnabled && canvas.requestPointerLock) canvas.requestPointerLock();
      }
    }
    function resume() {
      paused = false; hideMsg();
      if (cfg.interactive && cfg.lockEnabled) canvas.requestPointerLock();
    }

    /* ---------------- 输入 ---------------- */
    function switchWeapon(wi) {
      if (wi === player.weapon || !WEAPONS[wi]) return;
      player.weapon = wi;
      reloading = false;
      boltT = 0;
      mouse.scoped = false;
      var ww = WEAPONS[wi];
      player.mag = ww.mag; player.ammo = ww.mag;
      recoil = 0.6;
      player.equipT = 1.0; // 触发抬枪动画
    }
    function onKey(e, down) {
      if (!cfg.interactive) return;
      var k = e.key.toLowerCase();
      if (down && ['w','a','s','d',' ','arrowup','arrowdown','arrowleft','arrowright'].indexOf(k) >= 0) {
        if (mouse.locked || document.activeElement === canvas) e.preventDefault();
      }
      keys[k] = down;
      if (down && k === 'r') startReload();
      // 空格跳跃（地面起跳，能跳上 1 格高箱子与高台）
      if (down && k === ' ' && player.onGround && !dead) {
        player.vy = 7.6;
        player.onGround = false;
      }
      // Q：切回上一把枪（CS2 默认）
      if (down && k === 'q') {
        switchWeapon(player.weapon === 0 ? 1 : 0);
      }
      if (down && (k === '1' || k === '2' || k === '3')) {
        switchWeapon(parseInt(k, 10) - 1);
      }
    }
    /* ---- 视角：点击进入后由指针锁定接管；未锁定时按住拖动作为兜底 ---- */
    // 方向约定：前向 = (-sin yaw, -cos yaw)，所以"视线右转"对应 yaw 减小
    function onMouseMove(e) {
      if (paused) return;
      // AWP 瞄准镜时灵敏度降低到 40%
      var sensMul = (mouse.scoped && (WEAPONS[player.weapon]||WEAPONS[0]).name==='AWP') ? 0.40 : 1.0;
      if (mouse.locked) {
        player.yaw -= e.movementX * 0.0022 * sensMul;
        player.pitch = Math.max(-1.1, Math.min(1.1, player.pitch - e.movementY * 0.0020 * sensMul));
        return;
      }
      if (!mouse.dragging) return;
      var dx = e.clientX - mouse.lastX;
      var dy = e.clientY - mouse.lastY;
      mouse.lastX = e.clientX;
      mouse.lastY = e.clientY;
      mouse.moved += Math.abs(dx) + Math.abs(dy);
      player.yaw -= dx * 0.0034 * sensMul;
      player.pitch = Math.max(-1.1, Math.min(1.1, player.pitch - dy * 0.0028 * sensMul));
    }
    function onPointerDown(e) {
      if (!cfg.interactive || paused) return;
      // 右键：AWP 瞄准镜开关（拉栓或换弹期间禁止开镜）
      if (e.button === 2) {
        var w = WEAPONS[player.weapon] || WEAPONS[0];
        if (w.name === 'AWP' && !reloading && boltT <= 0.12) { mouse.scoped = !mouse.scoped; }
        return;
      }
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (mouse.locked) { mouse.firing = true; fire(); return; }
      mouse.dragging = true;
      mouse.moved = 0;
      mouse.lastX = e.clientX;
      mouse.lastY = e.clientY;
      canvas.classList.add('dragging');
      if (canvas.setPointerCapture && e.pointerId !== undefined) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }
    }
    function onPointerUp() {
      mouse.firing = false;
      if (!mouse.dragging) return;
      mouse.dragging = false;
      canvas.classList.remove('dragging');
      if (cfg.lockEnabled && !mouse.locked) return;
      if (mouse.moved < 7) fire();
    }
    var lockFails = 0;
    function requestLock() {
      if (!canvas.requestPointerLock) { cfg.lockEnabled = false; updateLockHint(); return; }
      try {
        var p = canvas.requestPointerLock();
        if (p && p.catch) p.catch(function () { onLockError(); });
      } catch (e) { onLockError(); }
    }
    function onLockError() {
      // 连续两次失败才降级，避免用户刚按 Esc 又立刻点击时被误判
      if (++lockFails >= 2) { cfg.lockEnabled = false; updateLockHint(); }
    }
    function onClick() {
      if (!cfg.interactive || !started || paused) return;
      if (cfg.lockEnabled && !mouse.locked) requestLock();
    }
    function onLockChange() {
      mouse.locked = (document.pointerLockElement === canvas);
      if (mouse.locked) lockFails = 0;
      document.body.classList.toggle('pl-locked', mouse.locked);
      if (!mouse.locked) { mouse.dragging = false; canvas.classList.remove('dragging'); }
      updateLockHint();
    }
    function isTypingTarget(t) {
      return t && /^(input|textarea|select)$/i.test(t.tagName || '');
    }
    if (cfg.interactive) {
      // 键盘挂在 document 上：点"开始"后焦点不一定在 canvas，挂在 canvas 上会收不到按键
      document.addEventListener('keydown', function (e) {
        if (activeToken !== api) return;
        if (isTypingTarget(e.target)) return;
        onKey(e, true);
      });
      document.addEventListener('keyup', function (e) {
        if (activeToken !== api) return;
        if (isTypingTarget(e.target)) return;
        onKey(e, false);
      });
      canvas.addEventListener('pointerdown', function () { activeToken = api; }, true);
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
      canvas.addEventListener('click', onClick);
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('pointerlockchange', onLockChange);
      document.addEventListener('pointerlockerror', onLockError);
      canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }

    /* ---------------- 3D 碰撞（支持跳跃、下蹲、自动迈台阶） ---------------- */
    function solidAt(x, y, z) { return get(Math.floor(x), Math.floor(y), Math.floor(z)) > 0; }
    function canStandAt(x, y, z, h) {
      var r = 0.28, bodyH = h || 1.72;
      var pts = [[-r,-r],[r,-r],[-r,r],[r,r]];
      var ys = [y + 0.08, y + bodyH * 0.52, y + bodyH];
      for (var i = 0; i < pts.length; i++) {
        for (var j = 0; j < ys.length; j++) {
          if (solidAt(x + pts[i][0], ys[j], z + pts[i][1])) return false;
        }
      }
      return true;
    }
    function floorBelow(x, y, z) {
      var r = 0.26;
      var pts = [[-r,-r],[r,-r],[-r,r],[r,r]];
      var best = GROUND_TOP;
      var maxY = Math.min(H - 1, Math.floor(y + 0.05));
      for (var iy = maxY; iy >= 0; iy--) {
        for (var i = 0; i < pts.length; i++) {
          if (get(Math.floor(x + pts[i][0]), iy, Math.floor(z + pts[i][1])) > 0) {
            return Math.max(best, iy + 1);
          }
        }
      }
      return best;
    }
    function playerEyeY() {
      return player.y + (1.60 - player.crouch * 0.46);
    }
    function moveSpreadFactor() {
      if (!player.onGround) return 3.2;          // 腾空跳打散布大幅放大
      if (stats.speed > 0.6) return 1.75;        // 移动跑打散布放大
      if (player.crouch > 0.5) return 0.58;      // 下蹲架枪散布收紧
      return 1.0;                                // 急停站稳精准射击
    }

    /* ---------------- 射线 ---------------- */
    function rayAABB(ox, oy, oz, dx, dy, dz, mnx, mny, mnz, mxx, mxy, mxz) {
      var tmin = -Infinity, tmax = Infinity;
      var o = [ox, oy, oz], d = [dx, dy, dz];
      var lo = [mnx, mny, mnz], hi = [mxx, mxy, mxz];
      for (var i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-8) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
        var t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
        if (t1 > t2) { var tt = t1; t1 = t2; t2 = tt; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
      return tmin > 0 ? tmin : null;
    }
    function rayWall(ox, oy, oz, dx, dy, dz, maxT) {
      var t = 0.05, step = 0.12;
      while (t < maxT) {
        if (solidAt(ox + dx * t, oy + dy * t, oz + dz * t)) {
          // 粗步进只告诉我们"这一步进了墙"，再用二分把边界精确到毫米级，
          // 否则命中点埋在墙体内部，弹孔会被墙面本身的深度测试挡掉
          var lo = t - step, hi = t;
          for (var k = 0; k < 9; k++) {
            var mid = (lo + hi) * 0.5;
            if (solidAt(ox + dx * mid, oy + dy * mid, oz + dz * mid)) hi = mid;
            else lo = mid;
          }
          return hi;
        }
        t += step;
      }
      return maxT;
    }
    function hasLineOfSight(ax, ay, az, bx, by, bz) {
      var dx = bx - ax, dy = by - ay, dz = bz - az;
      var d = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (d < 0.01) return true;
      dx /= d; dy /= d; dz /= d;
      var t = 0.3;
      while (t < d - 0.3) {
        if (solidAt(ax + dx*t, ay + dy*t, az + dz*t)) return false;
        t += 0.15;
      }
      return true;
    }

    function lookDir() {
      var cp = Math.cos(player.pitch);
      return { x: -Math.sin(player.yaw) * cp, y: Math.sin(player.pitch), z: -Math.cos(player.yaw) * cp };
    }

    /* ---------------- 射击 ---------------- */
    /* ---------------- 武器表 ---------------- */
    var WEAPONS = [
      { name: 'VECTOR-7', dmg: [30, 46], rpm: 600, spread: 0.012, mag: 30, hsMul: 3.2, scale: 0.42, reloadMs: 1800 },
      { name: 'P-9',      dmg: [18, 26], rpm: 420, spread: 0.020, mag: 12, hsMul: 2.8, scale: 0.34, reloadMs: 1400 },
      { name: 'AWP',      dmg: [92, 110], rpm: 45,  spread: 0.002, mag: 5,  hsMul: 2.0, scale: 0.46, reloadMs: 3200 }
    ];

    function fire() {
      if (dead || paused || !running) return;
      if (reloading) return;
      var w = WEAPONS[player.weapon] || WEAPONS[0];
      var nowMs = performance.now();
      if (nowMs - player.lastShotMs < 60000 / w.rpm) return;
      if (player.ammo <= 0) { startReload(); return; }
      player.lastShotMs = nowMs;
      player.ammo--;
      stats.shots++;
      muzzle = 1; recoil = 1; shake = Math.min(1, shake + 0.35);
      // 累积后坐力仰角
      recoilPitch = Math.min(recoilPitch + 0.025 + Math.random() * 0.012, 0.28);
      player.pitch = Math.max(-1.1, Math.min(1.1, player.pitch + recoilPitch * 0.18));
      playGunshot(player.weapon, 1.0);
      var dir = lookDir();
      var mFac = moveSpreadFactor();
      if (w.name === 'AWP' && !mouse.scoped) mFac *= 2.8; // 狙击盲狙散布较大，开镜急停极准
      // AWP 开枪后立刻退出开镜并进入拉栓动画（CS2 经典狙击手感）
      if (w.name === 'AWP') {
        mouse.scoped = false;
        boltT = 1.0;
      }
      var spread = w.spread * (1 + recoil * 0.5) * mFac;
      dir.x += (Math.random() - 0.5) * 2 * spread;
      dir.y += (Math.random() - 0.5) * 1.4 * spread;
      dir.z += (Math.random() - 0.5) * 2 * spread;
      var dl = Math.sqrt(dir.x*dir.x + dir.y*dir.y + dir.z*dir.z);
      dir.x /= dl; dir.y /= dl; dir.z /= dl;
      var eyeY = playerEyeY();
      var startOx = player.x, startOy = eyeY, startOz = player.z;
      var shotEnd = { x: startOx + dir.x * 40, y: startOy + dir.y * 40, z: startOz + dir.z * 40 };
      // 墙穿透：最多穿 2 层，每穿一格伤害衰减 55%
      var dmgMul = 1.0, ox = startOx, oy = startOy, oz = startOz, remainT = 70;
      for (var pass = 0; pass < 3 && dmgMul > 0.1; pass++) {
        var wallT = rayWall(ox, oy, oz, dir.x, dir.y, dir.z, remainT);
        var hitSky = (wallT >= remainT - 0.1);
        var best = null, bestT = wallT, bestHead = false;
        for (var i = 0; i < enemies.length; i++) {
          var e = enemies[i];
          if (!e.alive) continue;
          var th = rayAABB(ox, oy, oz, dir.x, dir.y, dir.z,
            e.x-0.17, GROUND_TOP+1.30, e.z-0.17, e.x+0.17, GROUND_TOP+1.72, e.z+0.17);
          var tb = rayAABB(ox, oy, oz, dir.x, dir.y, dir.z,
            e.x-0.30, GROUND_TOP, e.z-0.24, e.x+0.30, GROUND_TOP+1.30, e.z+0.24);
          var t = null, head = false;
          if (th !== null && (tb === null || th <= tb)) { t = th; head = true; }
          else if (tb !== null) { t = tb; }
          if (t !== null && t < bestT) { bestT = t; best = e; bestHead = head; }
        }
        var bestGhost = null, bestGhostHead = false;
        if (cfg.onGhostHit) {
          for (var gi = 0; gi < ghosts.length; gi++) {
            var gh2 = ghosts[gi];
            if (gh2.x < -900) continue;
            var gy = gh2.y !== undefined ? gh2.y : GROUND_TOP;
            var gs = gh2.crouch ? 0.74 : 1.0;
            var gth = rayAABB(ox, oy, oz, dir.x, dir.y, dir.z,
              gh2.x-0.18, gy+1.30*gs, gh2.z-0.18, gh2.x+0.18, gy+1.72*gs, gh2.z+0.18);
            var gtb = rayAABB(ox, oy, oz, dir.x, dir.y, dir.z,
              gh2.x-0.30, gy, gh2.z-0.24, gh2.x+0.30, gy+1.30*gs, gh2.z+0.24);
            var gt = null, ghead = false;
            if (gth !== null && (gtb === null || gth <= gtb)) { gt = gth; ghead = true; }
            else if (gtb !== null) { gt = gtb; }
            if (gt !== null && gt < bestT) { bestT = gt; best = null; bestGhost = gh2; bestGhostHead = ghead; }
          }
        }
        if (best) {
          var base = w.dmg[0] + Math.random() * (w.dmg[1] - w.dmg[0]);
          var dmg = Math.round(base * (bestHead ? w.hsMul : 1) * dmgMul);
          best.hp -= dmg; best.hitFlash = 1; stats.hits++; hitMarker = 1;
          playHitSound(bestHead);
          if (bestHead) player.headshots = (player.headshots || 0) + 1;
          var hy2 = GROUND_TOP + (bestHead ? 1.5 : 1.15);
          shotEnd = { x: best.x, y: hy2, z: best.z };
          lastHit = { x: best.x, z: best.z, y: hy2, dist: bestT, enemy: true, dmg: dmg, head: bestHead };
          addTracer(ox, oy, oz, best.x, hy2, best.z, bestHead ? 'head' : 'hit');
          addImpact(best.x, hy2, best.z, 0, bestHead ? 'head' : 'blood');
          if (best.hp <= 0) {
            best.alive = false; best.deathT = 0; best.deathYaw = best.yaw; player.kills++;
            addFeed(bestHead ? '⚡ 爆头击杀' : '击倒对手');
            setTimeout(function () { if (!running) return; best.alive = true; best.hp = best.maxHp; best.deathT = 1; best.state = 'idle'; }, 2600);
          }
          break;
        } else if (bestGhost) {
          var gbase = w.dmg[0] + Math.random() * (w.dmg[1] - w.dmg[0]);
          var gdmg = Math.round(gbase * (bestGhostHead ? w.hsMul : 1) * dmgMul);
          stats.hits++; hitMarker = 1;
          playHitSound(bestGhostHead);
          if (bestGhostHead) player.headshots = (player.headshots || 0) + 1;
          var gBaseY = bestGhost.y !== undefined ? bestGhost.y : GROUND_TOP;
          var gSc = bestGhost.crouch ? 0.74 : 1.0;
          var ghy = gBaseY + (bestGhostHead ? 1.50 * gSc : 1.12 * gSc);
          shotEnd = { x: bestGhost.x, y: ghy, z: bestGhost.z };
          lastHit = { x: bestGhost.x, z: bestGhost.z, y: ghy, dist: bestT, enemy: true, dmg: gdmg, head: bestGhostHead };
          addTracer(ox, oy, oz, bestGhost.x, ghy, bestGhost.z, bestGhostHead ? 'head' : 'hit');
          addImpact(bestGhost.x, ghy, bestGhost.z, 0, bestGhostHead ? 'head' : 'blood');
          addFeed(bestGhostHead ? '⚡ 爆头！' : '命中对手');
          cfg.onGhostHit(gdmg, bestGhostHead, w.name);
          break;
        } else {
          var hx = ox + dir.x * wallT, hy = oy + dir.y * wallT, hz = oz + dir.z * wallT;
          if (pass === 0) shotEnd = { x: hx, y: hy, z: hz };
          if (!hitSky) {
            lastHit = { x: hx, y: hy, z: hz, dist: wallT, enemy: false, dmg: 0 };
            var ax = Math.abs(dir.x), ay = Math.abs(dir.y), az2 = Math.abs(dir.z), n;
            if (ax >= ay && ax >= az2) n = [dir.x > 0 ? -1 : 1, 0, 0];
            else if (ay >= az2) n = [0, dir.y > 0 ? -1 : 1, 0];
            else n = [0, 0, dir.z > 0 ? -1 : 1];
            addDecal(hx+n[0]*0.02, hy+n[1]*0.02, hz+n[2]*0.02, n);
            addImpact(hx, hy, hz, 1, 'dust');
            if (pass === 0) addTracer(ox, oy, oz, hx, hy, hz, 'miss');
            dmgMul *= 0.45;
            ox = hx + dir.x * 0.3; oy = hy + dir.y * 0.3; oz = hz + dir.z * 0.3;
            remainT -= wallT + 0.3;
          } else {
            if (pass === 0) addTracer(ox, oy, oz, hx, hy, hz, 'miss');
            break;
          }
        }
      }
      if (cfg.onShoot) {
        try { cfg.onShoot({ ox: startOx, oy: startOy, oz: startOz, tx: shotEnd.x, ty: shotEnd.y, tz: shotEnd.z, weapon: player.weapon }); } catch (e) {}
      }
      if (cfg.onFire) { try { cfg.onFire(lastHit); } catch (e) {} }
    }
    /* ---------------- 战斗反馈：弹孔 / 曳光 / 受击方向 ---------------- */
    var decals = [], tracers = [], impacts = [], damageDirs = [], feed = [];
    var DECAL_MAX = 36;
    function addDecal(x, y, z, n) {
      decals.push({ x: x, y: y, z: z, n: n, t: 0 });
      if (decals.length > DECAL_MAX) decals.shift();
    }
    function addTracer(x1, y1, z1, x2, y2, z2, kind) {
      tracers.push({ a: [x1, y1, z1], b: [x2, y2, z2], t: 0, kind: kind });
      if (tracers.length > 24) tracers.shift();
    }
    function addImpact(x, y, z, n, kind) {
      impacts.push({ x: x, y: y, z: z, t: 0, kind: kind });
      if (impacts.length > 24) impacts.shift();
    }
    function addFeed(text) {
      feed.push({ text: text, t: 0 });
      if (feed.length > 5) feed.shift();
    }
    function addDamageDir(fromX, fromZ) {
      damageDirs.push({ ang: Math.atan2(fromX - player.x, fromZ - player.z), t: 0 });
      if (damageDirs.length > 6) damageDirs.shift();
    }

    /* ---------------- 更新（含 3D 重力、跳跃、下蹲、自动上台阶与脚步声） ---------------- */
    var moveQueue = [];
    function updatePlayer(dt) {
      if (dead) return;
      var wantCrouch = !!(keys['c'] || keys['control']);
      // 站起时检查头顶有没有天花板挡着
      if (!wantCrouch && player.crouch > 0.2 && !canStandAt(player.x, player.y, player.z, 1.72)) {
        wantCrouch = true;
      }
      var targetC = wantCrouch ? 1 : 0;
      player.crouch += (targetC - player.crouch) * Math.min(1, dt * 14);
      var bodyH = 1.72 - player.crouch * 0.55;

      var speed = player.crouch > 0.5 ? 2.2 : (mouse.scoped ? 2.1 : 3.9);
      var rawFwd = 0, rawStr = 0;
      if (keys['w'] || keys['arrowup']) rawFwd += 1;
      if (keys['s'] || keys['arrowdown']) rawFwd -= 1;
      if (keys['d']) rawStr += 1;
      if (keys['a']) rawStr -= 1;
      if (keys['arrowleft']) player.yaw += 2.0 * dt;
      if (keys['arrowright']) player.yaw -= 2.0 * dt;

      var fwd = rawFwd, str = rawStr;
      if (cfg.inputDelayMs > 0) {
        var nowMs = performance.now();
        moveQueue.push({ at: nowMs + cfg.inputDelayMs, fwd: rawFwd, str: rawStr });
        fwd = 0; str = 0;
        while (moveQueue.length && moveQueue[0].at <= nowMs) {
          var item = moveQueue.shift();
          fwd = item.fwd; str = item.str;
        }
        if (moveQueue.length > 180) moveQueue.splice(0, moveQueue.length - 180);
      } else if (moveQueue.length) {
        moveQueue.length = 0;
      }

      if (fwd || str) {
        var len = Math.hypot(fwd, str);
        var sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
        var dx = (-sy * fwd + cy * str) / len * speed * dt;
        var dz = (-cy * fwd - sy * str) / len * speed * dt;
        // X 轴移动 + 自动迈台阶（支持爬上地图中央高台楼梯）
        if (canStandAt(player.x + dx, player.y, player.z, bodyH)) {
          player.x += dx;
        } else if (player.onGround && canStandAt(player.x + dx, player.y + 1.02, player.z, bodyH)) {
          player.x += dx;
          player.y = Math.floor(player.y + 1.02);
        }
        // Z 轴移动 + 自动迈台阶
        if (canStandAt(player.x, player.y, player.z + dz, bodyH)) {
          player.z += dz;
        } else if (player.onGround && canStandAt(player.x, player.y + 1.02, player.z + dz, bodyH)) {
          player.z += dz;
          player.y = Math.floor(player.y + 1.02);
        }
      }

      // 垂直物理：重力 + 撞顶 + 着陆
      player.vy -= 20.0 * dt;
      var nextY = player.y + player.vy * dt;
      if (player.vy > 0) {
        if (canStandAt(player.x, nextY, player.z, bodyH)) {
          player.y = nextY;
          player.onGround = false;
        } else {
          player.vy = 0; // 撞到上方方块
        }
      } else {
        var groundY = floorBelow(player.x, player.y, player.z);
        if (nextY <= groundY) {
          player.y = groundY;
          player.vy = 0;
          player.onGround = true;
        } else {
          player.y = nextY;
          player.onGround = false;
        }
      }

      var movedDist = Math.hypot(player.x - player.lastX, player.z - player.lastZ);
      stats.speed = movedDist / Math.max(dt, 1e-6);
      if (player.onGround && stats.speed > 0.5) {
        player.walkPhase += dt * (player.crouch > 0.5 ? 6.5 : 10.5);
        stepAccum += movedDist;
        if (stepAccum >= (player.crouch > 0.5 ? 2.4 : 1.85)) {
          stepAccum = 0;
          if (player.crouch < 0.5) playFootstep();
        }
      }
      if (player.equipT > 0) player.equipT = Math.max(0, player.equipT - dt * 4.5);
      player.lastX = player.x;
      player.lastZ = player.z;
    }

    function updateEnemies(dt) {
      for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        e.px = e.x; e.pz = e.z;
        if (!e.alive) {
          if (e.deathT !== undefined && e.deathT < 1) e.deathT = Math.min(1, e.deathT + dt * 2.6);
          continue;
        }
        e.stateT += dt;
        e.fireCd -= dt;
        e.bob += dt * 5;
        e.hitFlash = Math.max(0, e.hitFlash - dt * 3);
        var dx = player.x - e.x, dz = player.z - e.z;
        var dist = Math.hypot(dx, dz);
        var los = hasLineOfSight(e.x, GROUND_TOP + 1.2, e.z, player.x, GROUND_TOP + 1.2, player.z);
        var want = Math.atan2(dx, dz);
        var diff = ((want - e.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

        if (e.state === 'idle') {
          if (dist < 14 && los) { e.state = 'chase'; e.stateT = 0; }
          else {
            if (Math.random() < dt * 0.4) { e.tx = e.x + (Math.random()-0.5)*8; e.tz = e.z + (Math.random()-0.5)*8; }
            moveToward(e, e.tx, e.tz, 0.8, dt);
          }
        } else if (e.state === 'chase') {
          e.yaw += diff * Math.min(1, dt * 3.5);
          moveToward(e, player.x, player.z, e.speed, dt);
          if (dist < 8 && los && Math.abs(diff) < 0.6 && e.fireCd <= 0) {
            e.state = 'attack'; e.stateT = 0; e.fireCd = 1.0 + Math.random() * 0.8;
          }
        } else if (e.state === 'attack') {
          e.yaw += diff * Math.min(1, dt * 6);
          if (e.stateT > 0.30) {
            if (los && dist < 12 && Math.abs(diff) < 0.5) {
              // 无论是否命中，都要让玩家看见"是谁、从哪边开的枪"
              e.flash = 1;
              addTracer(e.x + Math.sin(e.yaw) * 0.32, GROUND_TOP + 1.05,
                        e.z + Math.cos(e.yaw) * 0.32,
                        player.x, GROUND_TOP + 1.35, player.z, 'enemy');
              addDamageDir(e.x, e.z);
              if (Math.random() < 0.55 && !cfg.godmode) {
                player.hp -= 6;
                damageFlash = 1;
                if (player.hp <= 0) {
                  player.hp = 0; dead = true; player.deaths++;
                  showMsg('你被击倒了', '击倒你的是一套四个状态的状态机：看见你、靠近你、对准你、开火。',
                    [{ t: '重新部署', primary: true, fn: respawn }]);
                }
              }
            }
            e.state = 'chase'; e.stateT = 0;
          }
        }
      }
    }
    function moveToward(e, tx, tz, speed, dt) {
      var dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
      if (d < 0.4) return;
      var nx = e.x + dx / d * speed * dt;
      var nz = e.z + dz / d * speed * dt;
      if (canStandEnemy(nx, e.z)) e.x = nx;
      if (canStandEnemy(e.x, nz)) e.z = nz;
    }
    function canStandEnemy(x, z) {
      var r = 0.28, feet = GROUND_TOP + 0.05;
      return !solidAt(x - r, feet, z - r) && !solidAt(x + r, feet, z - r) &&
             !solidAt(x - r, feet, z + r) && !solidAt(x + r, feet, z + r) &&
             !solidAt(x - r, feet + 1.0, z - r) && !solidAt(x + r, feet + 1.0, z + r);
    }
    function respawn() {
      dead = false; player.hp = 100; player.ammo = player.mag;
      reloading = false; reloadStartMs = 0; recoilPitch = 0;
      player.x = spawn.x; player.y = GROUND_TOP; player.z = spawn.z;
      player.vy = 0; player.onGround = true; player.crouch = 0;
      player.yaw = spawn.yaw;
      damageFlash = 0;
      hideMsg();
      if (cfg.interactive && cfg.lockEnabled) canvas.requestPointerLock();
    }

    /* ---------------- 渲染 ---------------- */
    var SKY_TOP = [0.28, 0.54, 0.82], SKY_BOT = [0.76, 0.86, 0.93];
    var LIGHT = (function () { var v = [-0.34, 0.80, -0.50]; var l = Math.hypot(v[0],v[1],v[2]); return [v[0]/l, v[1]/l, v[2]/l]; })();

    function bindMesh(mesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
      var s = mesh.stride * 4;
      gl.vertexAttribPointer(A.pos, 3, gl.FLOAT, false, s, 0);
      gl.enableVertexAttribArray(A.pos);
      gl.vertexAttribPointer(A.normal, 3, gl.FLOAT, false, s, 12);
      gl.enableVertexAttribArray(A.normal);
      gl.vertexAttribPointer(A.color, 3, gl.FLOAT, false, s, 24);
      gl.enableVertexAttribArray(A.color);
      gl.vertexAttribPointer(A.ao, 1, gl.FLOAT, false, s, 36);
      gl.enableVertexAttribArray(A.ao);
      if (mesh.ibo) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    }

    function render(alpha) {
      var t0 = performance.now();
      lastW = cw; lastH = ch;
      var Wp = canvas.width, Hp = canvas.height;
      gl.clearColor(SKY_BOT[0], SKY_BOT[1], SKY_BOT[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(skyProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
      gl.enableVertexAttribArray(skyAP);
      gl.vertexAttribPointer(skyAP, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3fv(SU.top, SKY_TOP);
      gl.uniform3fv(SU.bottom, SKY_BOT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);

      var aspect = Wp / Hp;
      // AWP 瞄准镜：右键时 FOV 缩小到 15°（约 3.5× 放大）
      var isScopedAWP = (mouse.scoped && (WEAPONS[player.weapon] || WEAPONS[0]).name === 'AWP');
      var activeFov = isScopedAWP ? 15 * Math.PI / 180 : cfg.fov;
      var walkAmp = (player.onGround && stats.speed > 0.5) ? (player.crouch > 0.5 ? 0.014 : 0.032) : 0;
      var eyeY = playerEyeY() + Math.sin(player.walkPhase * 2) * walkAmp;
      var P = M4.persp(activeFov, aspect, cfg.near, 220);
      var V = M4.mul(M4.mul(M4.rotX(-player.pitch), M4.rotY(-player.yaw)),
                     M4.trans(-player.x, -eyeY, -player.z));
      var VP = M4.mul(P, V);
      lastVP = VP;

      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.uVP, false, VP);
      gl.uniform3fv(U.uCam, [player.x, eyeY, player.z]);
      gl.uniform3fv(U.uLight, LIGHT);
      gl.uniform2f(U.uFog, 26, 70);
      gl.uniform3fv(U.uFogColor, SKY_BOT);
      gl.uniform1f(U.uAOOn, cfg.ao ? 1 : 0);
      gl.uniform1f(U.uLightOn, cfg.light ? 1 : 0);
      gl.uniform1f(U.uFlat, 0);
      gl.uniform1f(U.uAlpha, 1);

      // 世界
      var mesh = cfg.cull ? meshVisible : meshAll;
      gl.uniformMatrix4fv(U.uModel, false, M4.ident());
      bindMesh(mesh);
      gl.drawElements(gl.TRIANGLES, mesh.count, mesh.indexType || gl.UNSIGNED_SHORT, 0);
      stats.triangles = mesh.triangles;
      stats.drawn = meshAll.triangles;

      // 墙面弹孔：外圈浅色冲击环 + 内圈深色孔洞，保证深浅墙面都看得见
      if (decals.length) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniform1f(U.uLightOn, 0);
        for (var pass = 0; pass < 2; pass++) {
          bindMesh(pass === 0 ? decalRingMesh : decalMesh);
          gl.uniform1f(U.uAlpha, pass === 0 ? 0.60 : 0.95);
          var sc = pass === 0 ? 0.34 : 0.16;
          for (var di = 0; di < decals.length; di++) {
            var d = decals[di];
            var dm = M4.mul(M4.mul(M4.trans(d.x, d.y, d.z), decalRotation(d.n)),
                            M4.scale(sc, sc, 1));
            gl.uniformMatrix4fv(U.uModel, false, dm);
            gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
          }
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1f(U.uAlpha, 1);
        gl.uniform1f(U.uLightOn, cfg.light ? 1 : 0);
      }

      // 线框叠加（讲解用）
      if (cfg.wireframe) {
        gl.uniformMatrix4fv(U.uModel, false, M4.ident());
        gl.bindBuffer(gl.ARRAY_BUFFER, meshWire.vbo);
        gl.vertexAttribPointer(A.pos, 3, gl.FLOAT, false, 40, 0);
        gl.enableVertexAttribArray(A.pos);
        gl.vertexAttribPointer(A.normal, 3, gl.FLOAT, false, 40, 12);
        gl.enableVertexAttribArray(A.normal);
        gl.vertexAttribPointer(A.color, 3, gl.FLOAT, false, 40, 24);
        gl.enableVertexAttribArray(A.color);
        gl.vertexAttribPointer(A.ao, 1, gl.FLOAT, false, 40, 36);
        gl.enableVertexAttribArray(A.ao);
        gl.uniform1f(U.uLightOn, 0);
        gl.disable(gl.DEPTH_TEST);
        gl.drawArrays(gl.LINES, 0, meshWire.count);
        gl.enable(gl.DEPTH_TEST);
      }

      // 接触阴影
      if (cfg.shadow) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniform1f(U.uAlpha, 0.32);
        gl.uniform1f(U.uLightOn, 0);
        for (var si = 0; si < enemies.length; si++) {
          var se = enemies[si];
          if (!se.alive) continue;
          gl.uniformMatrix4fv(U.uModel, false,
            M4.mul(M4.trans(se.x, GROUND_TOP + 0.015, se.z), M4.scale(0.62, 1, 0.62)));
          bindMesh(shadowMesh);
          gl.drawElements(gl.TRIANGLES, shadowMesh.count, gl.UNSIGNED_SHORT, 0);
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1f(U.uAlpha, 1);
        gl.uniform1f(U.uLightOn, cfg.light ? 1 : 0);
      }

      // 敌人（用 alpha 在上一帧与这一帧之间插值，并启用受击闪白）
      for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (!e.alive && !(e.deathT !== undefined && e.deathT < 1)) continue;
        var ix = e.px + (e.x - e.px) * alpha;
        var iz = e.pz + (e.z - e.pz) * alpha;
        e.rx = ix; e.rz = iz;
        var bob = Math.sin(e.bob) * 0.025;
        var fall = e.alive ? 0 : Math.min(1, e.deathT || 0);
        var fallEase = fall * fall;
        var m = M4.mul(M4.mul(M4.trans(ix, GROUND_TOP + bob + fallEase * 0.10, iz), M4.rotY(e.yaw)), M4.rotX(-fallEase * 1.45));
        gl.uniformMatrix4fv(U.uModel, false, m);
        gl.uniform1f(U.uFlat, Math.min(0.75, (e.hitFlash || 0) * 0.75));
        bindMesh(e.team === 'red' ? soldierRed : soldierBlue);
        gl.drawElements(gl.TRIANGLES, (e.team === 'red' ? soldierRed : soldierBlue).count, gl.UNSIGNED_SHORT, 0);
      }
      gl.uniform1f(U.uFlat, 0);

      // 幽灵对手（联机演示 / 1v1 对手，支持 3D 高度与下蹲缩放）
      for (var g = 0; g < ghosts.length; g++) {
        var gh = ghosts[g];
        if (gh.x < -900) continue;   // 还没收到第一个位置
        var gy2 = gh.y !== undefined ? gh.y : GROUND_TOP;
        var gScaleY = gh.crouch ? 0.74 : 1.0;
        var gm = M4.mul(
          M4.mul(M4.trans(gh.x, gy2, gh.z), M4.rotY((gh.yaw || 0) + Math.PI)),
          M4.scale(1, gScaleY, 1)
        );
        gl.uniformMatrix4fv(U.uModel, false, gm);
        bindMesh(soldierGhost);
        // 保持正常光照让模型可见，同时用 alpha 半透明区分
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniform1f(U.uAlpha, gh.alpha !== undefined ? gh.alpha : 0.78);
        gl.drawElements(gl.TRIANGLES, soldierGhost.count, gl.UNSIGNED_SHORT, 0);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1f(U.uAlpha, 1);
      }

      // 武器（三把独立模型 + 步频摆动 + 切枪/换弹动画 + 3D 枪口火光；AWP 开镜时隐藏手部枪模）
      if (!isScopedAWP) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        var Pw = M4.persp(cfg.fov, aspect, 0.02, 10);
        gl.uniformMatrix4fv(U.uVP, false, Pw);
        gl.uniform3fv(U.uCam, [0, 0, 0]);
        gl.uniform2f(U.uFog, 1000, 1001);
        gl.uniform1f(U.uLightOn, 1);
        var wdef = WEAPONS[player.weapon] || WEAPONS[0];
        var wMesh = weaponMeshes[player.weapon] || weaponMeshes[0];
        var ws = 0.66 * (wdef.scale / 0.42);
        var kick = recoil * (player.weapon === 2 ? 0.12 : 0.055);
        var swayX = Math.cos(player.walkPhase) * walkAmp * 0.45;
        var swayY = Math.abs(Math.sin(player.walkPhase)) * walkAmp * 0.45;
        var equipDrop = player.equipT * player.equipT * 0.24;
        var reloadDrop = 0;
        if (reloading) {
          var rp = Math.min(1, (performance.now() - reloadStartMs) / wdef.reloadMs);
          reloadDrop = Math.sin(rp * Math.PI) * 0.22;
        }
        // AWP 退镜后三段式拉栓动画：侧倾枪身 -> 后拉栓顿挫 -> 推栓回正
        var boltX = 0, boltY = 0, boltZ = 0, boltRotX = 0, boltRotZ = 0;
        if (player.weapon === 2 && boltT > 0 && !reloading) {
          var bp = 1 - boltT; // 0 -> 1
          var env = Math.sin(bp * Math.PI); // 平滑起落包络
          var pull = bp > 0.22 && bp < 0.72 ? Math.sin(((bp - 0.22) / 0.50) * Math.PI) : 0;
          boltX = -0.06 * env;
          boltY = 0.035 * env - 0.025 * pull;
          boltZ = 0.09 * pull;
          boltRotX = 0.22 * env - 0.14 * pull;
          boltRotZ = 0.42 * env; // 向左微倾露出右侧拉机柄
        }
        var wx = 0.26 + swayX + boltX;
        var wy = -0.30 + Math.sin(stats.time * 1.6) * 0.004 - swayY - equipDrop - reloadDrop + boltY;
        var wz = -0.90 + kick + boltZ;
        var wRotX = recoil * 0.14 - reloadDrop * 1.4 - equipDrop * 1.2 + boltRotX;
        var wm = M4.mul(
          M4.mul(M4.mul(M4.mul(M4.trans(wx, wy, wz), M4.rotY(0.12)), M4.rotX(wRotX)), M4.rotZ(boltRotZ)),
          M4.scale(ws, ws, ws)
        );
        gl.uniformMatrix4fv(U.uModel, false, wm);
        bindMesh(wMesh);
        gl.drawElements(gl.TRIANGLES, wMesh.count, gl.UNSIGNED_SHORT, 0);

        // 3D 枪口火光
        if (muzzle > 0.35) {
          var mzZ = player.weapon === 2 ? -0.92 : (player.weapon === 1 ? -0.32 : -0.64);
          var fSc = (0.7 + muzzle * 0.6) * (player.weapon === 2 ? 1.45 : 1.0);
          var fm = M4.mul(wm, M4.mul(M4.trans(0, 0.025, mzZ), M4.scale(fSc, fSc, fSc)));
          gl.uniform1f(U.uLightOn, 0);
          gl.uniformMatrix4fv(U.uModel, false, fm);
          bindMesh(muzzleFlashMesh);
          gl.drawElements(gl.TRIANGLES, muzzleFlashMesh.count, gl.UNSIGNED_SHORT, 0);
          gl.uniform1f(U.uLightOn, 1);
        }
      }

      // 后处理：命中/受伤的屏幕反馈由 DOM 叠加层负责
      drawFx();
      stats.frameMs = performance.now() - t0;
    }

    /* ---------------- 2D 特效层 ---------------- */
    function drawFx() {
      var c = fx2d, Wp = cw, Hp = ch;
      c.setTransform(fx.width / Math.max(1, Wp), 0, 0, fx.height / Math.max(1, Hp), 0, 0);
      c.clearRect(0, 0, Wp, Hp);
      var cx = Wp / 2, cy = Hp / 2;

      // AWP 瞄准镜叠加层
      var isAWP = (WEAPONS[player.weapon] || WEAPONS[0]).name === 'AWP';
      if (isAWP && mouse.scoped) {
        // 黑色遮罩，中间留圆形窗口
        var R = Math.min(Wp, Hp) * 0.42;
        c.fillStyle = '#000';
        c.beginPath();
        c.rect(0, 0, Wp, Hp);
        c.arc(cx, cy, R, 0, Math.PI * 2, true);  // 逆时针挖洞
        c.fill('evenodd');
        // 圆形边框
        c.strokeStyle = 'rgba(0,0,0,0.9)';
        c.lineWidth = 4;
        c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
        // 十字线（细）
        c.strokeStyle = 'rgba(0,0,0,0.85)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(cx - R, cy); c.lineTo(cx + R, cy);
        c.moveTo(cx, cy - R); c.lineTo(cx, cy + R);
        c.stroke();
        // 刻度
        c.strokeStyle = 'rgba(0,0,0,0.7)';
        c.lineWidth = 1;
        for (var ti = -3; ti <= 3; ti++) {
          if (ti === 0) continue;
          var tx = cx + ti * R / 4;
          c.beginPath(); c.moveTo(tx, cy - 6); c.lineTo(tx, cy + 6); c.stroke();
        }
      }

      // 曳光弹
      for (var i = 0; i < tracers.length; i++) {
        var tr = tracers[i];
        var a = projectPoint(tr.a[0], tr.a[1], tr.a[2]);
        var b = projectPoint(tr.b[0], tr.b[1], tr.b[2]);
        if (!a || !b) continue;
        var life = Math.max(0, 1 - tr.t / 0.11);
        c.globalAlpha = life * 0.9;
        c.strokeStyle = tr.kind === 'enemy' ? '#ff6a3d' : (tr.kind === 'hit' ? '#ffd166' : '#9fe8ff');
        c.lineWidth = tr.kind === 'enemy' ? 2.2 : 1.6;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      }

      // 命中火花
      for (var j = 0; j < impacts.length; j++) {
        var im = impacts[j];
        var p = projectPoint(im.x, im.y, im.z);
        if (!p) continue;
        var k = Math.min(1, im.t / 0.25);
        c.globalAlpha = (1 - k) * 0.95;
        if (im.kind === 'blood') {
          c.fillStyle = '#e8564a';
          c.beginPath(); c.arc(p.x, p.y, 3 + k * 9, 0, 6.283); c.fill();
        } else {
          c.strokeStyle = '#ffd166';
          c.lineWidth = 1.6;
          c.beginPath(); c.arc(p.x, p.y, 2 + k * 14, 0, 6.283); c.stroke();
          c.fillStyle = '#fff2c2';
          c.beginPath(); c.arc(p.x, p.y, Math.max(0, 2.6 - k * 3), 0, 6.283); c.fill();
        }
      }

      // 受击方向指示：绕着准星画弧，指向攻击者
      for (var k2 = 0; k2 < damageDirs.length; k2++) {
        var dd = damageDirs[k2];
        var toX = Math.sin(dd.ang) - 0, toZ = Math.cos(dd.ang);
        // 世界方向 → 相对玩家的左右/前后
        var fx2 = -Math.sin(player.yaw), fz2 = -Math.cos(player.yaw);
        var rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
        var fwd = Math.sin(dd.ang) * fx2 + Math.cos(dd.ang) * fz2;
        var side = Math.sin(dd.ang) * rx + Math.cos(dd.ang) * rz;
        // ang=0 表示正前方；Canvas 极角 0 是正右方，-PI/2 才是正上方（前方）
        var cAng = Math.atan2(side, fwd) - Math.PI / 2;
        var alpha = Math.max(0, 1 - dd.t / 1.6);
        var R = Math.min(Wp, Hp) * 0.19;
        c.globalAlpha = alpha * 0.85;
        c.strokeStyle = '#ff5c4d';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(cx, cy, R, cAng - 0.30, cAng + 0.30);
        c.stroke();
        // 小箭头
        var ax2 = cx + Math.cos(cAng) * R, ay2 = cy + Math.sin(cAng) * R;
        c.fillStyle = '#ff5c4d';
        c.save();
        c.translate(ax2, ay2);
        c.rotate(cAng);
        c.beginPath(); c.moveTo(9, 0); c.lineTo(-4, -5); c.lineTo(-4, 5); c.closePath(); c.fill();
        c.restore();
      }

      // 敌人枪口火光
      for (var m = 0; m < enemies.length; m++) {
        var e = enemies[m];
        if (!e.alive || !(e.flash > 0)) continue;
        var gp = projectPoint(e.x + Math.sin(e.yaw) * 0.34, GROUND_TOP + 1.02,
                              e.z + Math.cos(e.yaw) * 0.34);
        if (!gp) continue;
        var g = c.createRadialGradient(gp.x, gp.y, 0, gp.x, gp.y, 22 * e.flash);
        g.addColorStop(0, 'rgba(255,236,170,' + (0.95 * e.flash) + ')');
        g.addColorStop(0.45, 'rgba(255,160,60,' + (0.55 * e.flash) + ')');
        g.addColorStop(1, 'rgba(255,120,40,0)');
        c.globalAlpha = 1;
        c.fillStyle = g;
        c.beginPath(); c.arc(gp.x, gp.y, 22 * e.flash, 0, 6.283); c.fill();
      }

      // 击杀提示
      if (feed.length) {
        c.textAlign = 'right';
        c.font = '600 12px ui-sans-serif, system-ui, "PingFang SC", sans-serif';
        for (var f = 0; f < feed.length; f++) {
          var alpha2 = Math.max(0, 1 - feed[f].t / 3.2);
          c.globalAlpha = alpha2;
          c.fillStyle = '#e9f2fb';
          c.fillText(feed[f].text, Wp - 14, 62 + f * 18);
        }
        c.textAlign = 'left';
      }

      // 动态准星：跑动/腾空/后坐力越大张口越大，急停/下蹲收紧，命中变红，换弹变琥珀
      if (!(isAWP && mouse.scoped)) {
        c.globalAlpha = 1;
        var moveGap = (!player.onGround ? 14 : (stats.speed > 0.6 ? 7 : (player.crouch > 0.5 ? -1.5 : 0)));
        var spread = Math.max(2.5, 4 + moveGap + recoil * 16 + (recoilPitch / 0.28) * 11);
        var crossColor = hitMarker > 0.5 ? '#ff4040' : reloading ? 'rgba(255,180,84,0.6)' : 'rgba(220,230,240,0.92)';
        var crossLen = 7, crossGap = spread;
        c.strokeStyle = crossColor;
        c.lineWidth = 1.5;
        c.lineCap = 'round';
        // 四臂
        [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(d) {
          c.beginPath();
          c.moveTo(cx + d[0] * crossGap, cy + d[1] * crossGap);
          c.lineTo(cx + d[0] * (crossGap + crossLen), cy + d[1] * (crossGap + crossLen));
          c.stroke();
        });
        // 中心点
        c.fillStyle = crossColor;
        c.beginPath(); c.arc(cx, cy, 1.2, 0, 6.283); c.fill();
        c.lineCap = 'butt';
      }

      // 换弹进度：准星外圆弧 + RELOADING 文字
      if (reloading) {
        var w0 = WEAPONS[player.weapon] || WEAPONS[0];
        var prog = Math.min(1, (performance.now() - reloadStartMs) / w0.reloadMs);
        var R2 = 22;
        c.globalAlpha = 0.30;
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2.5;
        c.beginPath(); c.arc(cx, cy, R2, 0, Math.PI * 2); c.stroke();
        c.globalAlpha = 1;
        c.strokeStyle = '#ffb454';
        c.lineWidth = 2.5;
        c.lineCap = 'round';
        c.beginPath();
        c.arc(cx, cy, R2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
        c.stroke();
        c.lineCap = 'butt';
        c.fillStyle = '#ffb454';
        c.font = '600 11px ui-monospace,monospace';
        c.textAlign = 'center';
        c.fillText('RELOADING', cx, cy + R2 + 16);
        c.textAlign = 'left';
      }

      c.globalAlpha = 1;
      if (cfg.onDrawFx) { try { cfg.onDrawFx(c, Wp, Hp); } catch (e) {} }
      c.globalAlpha = 1;
    }
    function projectPoint(wx, wy, wz) {
      var l = lastVP;
      var cx2 = l[0]*wx + l[4]*wy + l[8]*wz + l[12];
      var cy2 = l[1]*wx + l[5]*wy + l[9]*wz + l[13];
      var cw2 = l[3]*wx + l[7]*wy + l[11]*wz + l[15];
      if (cw2 <= 0.02) return null;
      return { x: (cx2 / cw2 * 0.5 + 0.5) * cw, y: (1 - (cy2 / cw2 * 0.5 + 0.5)) * ch };
    }

    /* ---------------- 小地图 ---------------- */
    var mmCanvas = null, mmCtx = null;
    if (cfg.showMinimap) {
      mmCanvas = document.createElement('canvas');
      mmCanvas.width = 132; mmCanvas.height = 132;
      mmCanvas.style.cssText = 'position:absolute;left:12px;top:12px;width:92px;height:92px;' +
        'border:1px solid rgba(255,255,255,.22);border-radius:6px;background:rgba(10,16,22,.55);z-index:4;pointer-events:none';
      frame.appendChild(mmCanvas);
      mmCtx = mmCanvas.getContext('2d');
    }
    function drawMinimap() {
      if (!mmCtx) return;
      var S = 132, cell = S / W;
      mmCtx.clearRect(0, 0, S, S);
      mmCtx.fillStyle = 'rgba(36,52,38,.75)';
      mmCtx.fillRect(0, 0, S, S);
      for (var z = 0; z < D; z++) for (var x = 0; x < W; x++) {
        var t = get(x, 2, z);
        if (!t) continue;
        var c = PALETTE[t];
        mmCtx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',.9)';
        mmCtx.fillRect(x * cell, z * cell, cell + 0.5, cell + 0.5);
      }
      for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (!e.alive) continue;
        mmCtx.fillStyle = e.team === 'red' ? '#ff5c4d' : '#5c9cff';
        mmCtx.beginPath(); mmCtx.arc(e.x * cell, e.z * cell, 2, 0, 6.283); mmCtx.fill();
      }
      for (var g = 0; g < ghosts.length; g++) {
        mmCtx.fillStyle = '#ffb454';
        mmCtx.beginPath(); mmCtx.arc(ghosts[g].x * cell, ghosts[g].z * cell, 2.4, 0, 6.283); mmCtx.fill();
      }
      mmCtx.fillStyle = '#ffe066';
      mmCtx.beginPath(); mmCtx.arc(player.x * cell, player.z * cell, 2.6, 0, 6.283); mmCtx.fill();
      mmCtx.strokeStyle = 'rgba(255,224,102,.9)';
      mmCtx.lineWidth = 1.5;
      mmCtx.beginPath();
      mmCtx.moveTo(player.x * cell, player.z * cell);
      mmCtx.lineTo(player.x * cell - Math.sin(player.yaw) * 10, player.z * cell - Math.cos(player.yaw) * 10);
      mmCtx.stroke();
    }

    /* ---------------- 主循环 ---------------- */
    var TICK = 1 / cfg.tickRate;
    var acc = 0, last = 0, raf = 0;
    function loop(ts) {
      if (!running) return;
      if (!last) last = ts;
      var dt = Math.min(0.1, (ts - last) / 1000);
      last = ts;
      var moved = false;
      if (started && !paused) {
        acc += dt;
        var guard = 0;
        while (acc >= TICK && guard++ < 8) {
          stats.tick++;
          if (!cfg.frozen) {
            updatePlayer(TICK);
            if (!cfg.freezeEnemies) updateEnemies(TICK);
          }
          acc -= TICK;
          moved = true;
        }
        // 连发：持续按住鼠标则每帧尝试开火
        if (mouse.firing) fire();
        // 换弹完成检测
        if (reloading) {
          var w0 = WEAPONS[player.weapon] || WEAPONS[0];
          if (performance.now() - reloadStartMs >= w0.reloadMs) {
            reloading = false;
            player.ammo = w0.mag;
            recoilPitch = 0;   // 换弹后后坐力归零
          }
        }
        // 后坐力仰角自动回正（松开鼠标后 ~0.3s 归零）
        if (recoilPitch > 0 && !mouse.firing) {
          recoilPitch = Math.max(0, recoilPitch - dt * 1.2);
        }
        stats.time += dt;
      }
      var alpha = (!cfg.interp || cfg.frozen) ? 1 : Math.min(1, acc / TICK);
      stats.still = moved ? 0 : 1;
      render(alpha);
      drawMinimap();
      if (cfg.hud) { try { cfg.hud(stats, player, enemies); } catch (e) {} }
      // 屏幕反馈
      // 战斗特效寿命
      for (var ti = tracers.length - 1; ti >= 0; ti--) {
        tracers[ti].t += dt;
        if (tracers[ti].t > 0.11) tracers.splice(ti, 1);
      }
      for (var ii = impacts.length - 1; ii >= 0; ii--) {
        impacts[ii].t += dt;
        if (impacts[ii].t > 0.25) impacts.splice(ii, 1);
      }
      for (var di2 = damageDirs.length - 1; di2 >= 0; di2--) {
        damageDirs[di2].t += dt;
        if (damageDirs[di2].t > 1.6) damageDirs.splice(di2, 1);
      }
      for (var fi = feed.length - 1; fi >= 0; fi--) {
        feed[fi].t += dt;
        if (feed[fi].t > 3.2) feed.splice(fi, 1);
      }
      for (var ei = 0; ei < enemies.length; ei++) {
        if (enemies[ei].flash > 0) enemies[ei].flash *= 0.80;
        if (enemies[ei].flash < 0.02) enemies[ei].flash = 0;
      }
      if (hitMarker > 0) hitMarker = Math.max(0, hitMarker - 0.07);
      if (muzzle > 0) { muzzle *= 0.8; if (muzzle < 0.02) muzzle = 0; }
      if (recoil > 0) recoil *= 0.82;
      if (boltT > 0) boltT = Math.max(0, boltT - dt / 1.05);
      if (damageFlash > 0) { damageFlash *= 0.9; if (damageFlash < 0.02) damageFlash = 0; }
      stats.fps = stats.fps * 0.92 + (1 / Math.max(dt, 1e-3)) * 0.08;
      raf = requestAnimationFrame(loop);
    }

    setTimeout(function () {
      resize();
      running = true;
      last = 0; acc = 0;
      raf = requestAnimationFrame(loop);
    }, 30);

    /* ---------------- API ---------------- */
    api = {
      el: stage, frame: frame, canvas: canvas, gl: gl,
      player: player, enemies: enemies, stats: stats, cfg: cfg, keys: keys,
      setPlayer: function (x, z, yaw, y) {
        player.x = x; player.z = z;
        player.y = y !== undefined ? y : GROUND_TOP;
        player.vy = 0; player.onGround = true; player.crouch = 0;
        if (yaw !== undefined) player.yaw = yaw;
        player.lastX = x; player.lastZ = z;
      },
      switchWeapon: switchWeapon,
      addDamageDir: addDamageDir,
      addRemoteShot: function (ox, oy, oz, tx, ty, tz, weaponIdx) {
        addTracer(ox, oy, oz, tx, ty, tz, 'enemy');
        addImpact(tx, ty, tz, 1, 'dust');
        var dist = Math.hypot(ox - player.x, oz - player.z);
        var vol = Math.max(0.18, Math.min(0.65, 10 / Math.max(4, dist)));
        playGunshot(weaponIdx !== undefined ? weaponIdx : 0, vol);
      },
      fire: fire,
      start: start,
      startRunning: function () {
        activeToken = api;   // 让键盘路由到这个引擎
        started = true; paused = false; dead = false;
        hideMsg();
        if (cfg.interactive) {
          canvas.focus();
          // 由用户手势触发，可以进入指针锁定（CS 那种"点一下进入"）
          if (cfg.lockEnabled && !mouse.locked) requestLock();
        }
        updateLockHint();
      },
      isLive: function () { return started && !paused; },
      setPaused: function (p) {
        paused = p;
        if (p) showMsg('已暂停', '', [{ t: '继续', primary: true, fn: resume }]);
        else hideMsg();
        updateLockHint();
      },
      setEnemyCount: function (n) { spawnEnemies(n); },
      setCfg: function (k, v) { cfg[k] = v; },
      setFov: function (f) { cfg.fov = f; },
      setNear: function (n) { cfg.near = n; },
      setInterp: function (v) { cfg.interp = !!v; },
      setAO: function (v) { cfg.ao = !!v; },
      setLight: function (v) { cfg.light = !!v; },
      setCull: function (v) { cfg.cull = !!v; },
      setWireframe: function (v) { cfg.wireframe = !!v; },
      setShadow: function (v) { cfg.shadow = !!v; },
      setFrozen: function (v) { cfg.frozen = !!v; },
      setFreezeEnemies: function (v) { cfg.freezeEnemies = !!v; },
      setInputDelay: function (ms) { cfg.inputDelayMs = Math.max(0, +ms || 0); },
      setOnFire: function (fn) { cfg.onFire = fn || null; },
      setOnShoot: function (fn) { cfg.onShoot = fn || null; },
      setOnDrawFx: function (fn) { cfg.onDrawFx = fn || null; },
      setGod: function (v) { cfg.godmode = !!v; },
      setHud: function (fn) { cfg.hud = fn; },
      setLockEnabled: function (v) { cfg.lockEnabled = v; },
      setGhostOnly: function (v) { cfg.ghosts = !!v; },
      setGhosts: function (list) { ghosts = list || []; },
      addHook: function (fn) { hooks.push(fn); return fn; },
      // 世界坐标 → 屏幕坐标（用于绘制弹道、名牌）
      project: function (wx, wy, wz) {
        var l = lastVP;
        var cx = l[0]*wx + l[4]*wy + l[8]*wz + l[12];
        var cy = l[1]*wx + l[5]*wy + l[9]*wz + l[13];
        var cw2 = l[3]*wx + l[7]*wy + l[11]*wz + l[15];
        if (cw2 <= 0.01) return null;
        return {
          x: (cx / cw2 * 0.5 + 0.5) * lastW,
          y: (1 - (cy / cw2 * 0.5 + 0.5)) * lastH,
          depth: cw2
        };
      },
      getHit: function () { return lastHit; },
      getEnemyStates: function () {
        var out = { idle: 0, chase: 0, attack: 0, dead: 0 };
        for (var i = 0; i < enemies.length; i++) {
          if (!enemies[i].alive) out.dead++;
          else out[enemies[i].state] = (out[enemies[i].state] || 0) + 1;
        }
        return out;
      },
      faceNearest: function () {
        var best = null, bd = 1e9;
        for (var i = 0; i < enemies.length; i++) {
          if (!enemies[i].alive) continue;
          var d = (enemies[i].x - player.x) ** 2 + (enemies[i].z - player.z) ** 2;
          if (d < bd) { bd = d; best = enemies[i]; }
        }
        if (best) {
          player.yaw = Math.atan2(-(best.x - player.x), -(best.z - player.z));
          player.pitch = 0;
        }
        return best;
      },
      damage: function (n) { player.hp = Math.max(0, player.hp - n); damageFlash = 1; },
      heal: function () { player.hp = 100; },
      hasLineOfSight: hasLineOfSight,
      getTriangles: function () { return { drawn: stats.triangles, total: stats.drawn }; },
      getWeapon: function () { return WEAPONS[player.weapon] || WEAPONS[0]; },
      getGhosts: function () { return ghosts.slice(); },
      getDecalCount: function () { return decals.length; },
      getFxCounts: function () { return { tracers: tracers.length, damage: damageDirs.length, impacts: impacts.length }; },
      showMsg: showMsg,
      hideMsg: hideMsg,
      destroy: function () {
        running = false;
        cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('pointerlockchange', onLockChange);
        document.removeEventListener('pointerlockerror', onLockError);
        if (container.contains(stage)) container.removeChild(stage);
      }
    };
    return api;
  }

  global.FPS3D = { createEngine: createEngine, M4: M4, PALETTE: PALETTE, GROUND_TOP: GROUND_TOP };
})(window);
