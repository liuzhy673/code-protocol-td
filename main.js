/* ==========================================================================
   MAIN · 页面装配、进度、章节导航、懒加载演示
   ========================================================================== */
(function () {
  'use strict';

  var CH = window.CHAPTERS;
  var DEMOS = window.DEMOS;
  if (!CH || !DEMOS) return;

  // 1) 注入章节
  CH.render();

  // 1b) 若 URL 带有锚点（如 #ch4 双开联机或分享链接），注入后主动定位
  if (location.hash && location.hash.length > 1) {
    var target = document.getElementById(location.hash.slice(1));
    if (target) {
      setTimeout(function () { target.scrollIntoView({ behavior: 'auto', block: 'start' }); }, 0);
    }
  }

  // 2) 懒加载：演示进入视口附近才初始化，避免同时跑 8 个渲染循环
  var booted = {};
  function boot(id) {
    if (booted[id]) return;
    if (typeof DEMOS[id] !== 'function') return;
    booted[id] = true;
    try { DEMOS[id](); } catch (e) {
      console.error('[demo ' + id + ']', e);
    }
  }
  var sections = Array.prototype.slice.call(document.querySelectorAll('section.ch'));
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          boot(en.target.id);
        }
      });
    }, { rootMargin: '600px 0px 600px 0px', threshold: 0.01 });
    sections.forEach(function (s) { io.observe(s); });
  } else {
    sections.forEach(function (s) { s.classList.add('in'); boot(s.id); });
  }

  // 3) 章节导航高亮 + 顶部进度
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('#toc a'));
  var chIndex = { ch1: 1, ch2: 2, ch3: 3, ch4: 4, ch5: 5, ch6: 6, ch7: 7, ch8: 8 };
  var progress = document.getElementById('progress');
  var hudCh = document.getElementById('hud-ch');
  var lastCh = 0;

  function onScroll() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var p = max > 0 ? window.scrollY / max : 0;
    progress.style.width = (p * 100).toFixed(2) + '%';

    // 当前章节：找最后一个顶部越过 40% 视口的 section
    var mark = window.innerHeight * 0.4;
    var current = 0;
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].getBoundingClientRect().top <= mark) current = i;
    }
    var id = sections[current] ? sections[current].id : '';
    var n = chIndex[id] || 0;
    if (n !== lastCh) {
      lastCh = n;
      tocLinks.forEach(function (a) {
        a.classList.toggle('on', a.getAttribute('href') === '#' + id);
      });
      if (hudCh) hudCh.textContent = String(n).padStart(2, '0');
    }
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(function () { onScroll(); ticking = false; }); }
  }, { passive: true });
  onScroll();

  // 4) 键盘：1-8 跳章（游戏锁定视角或聚焦画布时不拦截，避免与 1/2/3 切枪冲突）
  document.addEventListener('keydown', function (e) {
    if (document.pointerLockElement) return;
    if (e.target && /^(input|textarea|select|canvas)$/i.test(e.target.tagName || '')) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 8) {
      var el = document.getElementById('ch' + n);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
  });

  // 5) 左下角 HUD 的 FPS / TRIS：跟随距离视口中心最近的活跃 3D 引擎
  var hudFps = document.getElementById('hud-fps');
  var hudRays = document.getElementById('hud-rays');
  setInterval(function () {
    var list = window.__engines || [];
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var eng = list[i];
      if (!eng || !eng.canvas) continue;
      var r = eng.canvas.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      var mid = r.top + r.height / 2;
      var d = Math.abs(mid - window.innerHeight / 2);
      if (!best || d < best.d) best = { d: d, eng: eng };
    }
    if (!best) return;
    if (hudFps && best.eng.stats) hudFps.textContent = Math.round(best.eng.stats.fps || 60);
    if (hudRays && best.eng.getTriangles) {
      var t = best.eng.getTriangles();
      if (t && t.drawn) hudRays.textContent = Number(t.drawn).toLocaleString('en-US');
    }
  }, 400);

  // 6) 详细推导页：用链接打开，Esc 或按钮关闭
  var detail = document.getElementById('detail');
  function setDetail(open) {
    if (!detail) return;
    detail.classList.toggle('open', open);
    detail.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) detail.scrollTop = 0;
  }
  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[href="#detail"]');
    if (link) { e.preventDefault(); setDetail(true); return; }
    if (e.target.id === 'detail-close' || e.target.id === 'detail-close2') setDetail(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && detail && detail.classList.contains('open')) setDetail(false);
  });

  // 7) 演示区首次滚入时给一个轻微提示
  var seen = {};
  if ('IntersectionObserver' in window) {
    var io2 = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var d = en.target;
        if (seen[d.id]) return;
        seen[d.id] = true;
        d.style.boxShadow = '0 0 0 2px rgba(124,92,255,.32), 0 24px 60px -24px rgba(99,102,241,.28)';
        setTimeout(function () { d.style.transition = 'box-shadow .8s'; d.style.boxShadow = ''; }, 1400);
      });
    }, { threshold: 0.35 });
    Array.prototype.forEach.call(document.querySelectorAll('.demo'), function (d) { io2.observe(d); });
  }
})();
