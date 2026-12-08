/* ==========================================================================
   CHAPTERS3D · 八章互动科普内容（WebGL 体素版）
   ========================================================================== */
(function (global) {
  'use strict';

  var CH = [];

  /* ====================================================================== */
  /* 01 · 透视投影                                                          */
  /* ====================================================================== */
  CH.push({
    id: 'ch1', no: '01', title: '平面的骗局：三维世界怎么塞进玻璃里',
    sub: '像素 · 三角形 · 透视投影',
    lede: '你面前的屏幕明明是一块彻底扁平的玻璃，为什么却能看出走廊的深浅、木箱的远近？答案藏在两件朴素到不可思议的事里：' +
          '<strong>先用三角形搭出骨架，再做一次初中水平的除法。</strong>',
    demo: function () {
      return '' +
      /* ---------- A. 屏幕只会亮灯珠 ---------- */
      '<div class="prose">' +
      '<p>先把最底层的错觉拆穿：<strong>屏幕里其实没有墙、没有枪，也没有对手。</strong></p>' +
      '<p>把放大镜凑近一块 1920×1080 的显示器，它只是一张横 1920 格、竖 1080 格的巨型方格纸——一共 207 万个叫「像素」的小灯珠，' +
      '每个格子在同一瞬间只能亮出一种颜色。所谓 3D 渲染，说白了就是一秒钟六十次，<em>把这 207 万个格子各自该涂什么颜色算出来</em>。</p>' +
      '<p>理解了「图形学从不画物体，只负责给像素填色」，后面的一切就都有了落脚点。</p>' +
      '</div>' +

      /* ---------- B. 三角形 ---------- */
      '<div class="prose">' +
      '<p>想要给物体上色，计算机得先知道它的表面长什么样。游戏模型文件里存的并不是「一个箱子」，而是密密麻麻的<strong>空间顶点</strong>，' +
      '以及一张<strong>三角形拼接表</strong>——每三个点连成一小片三角面，拼出整个世界。</p>' +
      '<p>为什么全世界的显卡都偏爱三角形？因为<em>空间里任意三个点，永远稳稳落在同一个平面上</em>（就像三脚架在凹凸地面也不会晃）。' +
      '换成四边形就麻烦了：四个点只要稍微错位就会扭曲折叠，连「这块面朝向哪边」都说不清，光照和遮挡立刻乱套。' +
      '<strong>三角形，是唯一无论怎么旋转拉伸都绝对平整的基本拼图。</strong></p>' +
      '</div>' +

      /* ---------- C. 投影 ---------- */
      '<div class="hr"></div>' +
      '<div class="prose">' +
      '<h3>从三维到二维：一次决定命运的除法</h3>' +
      '<p>现在每个顶点都带着 <code>x、y、z</code> 三个坐标——左右、上下、以及离你有多远。但屏幕是平的，只有左右和上下，<strong>多出来的深度 z 没地方放</strong>。</p>' +
      '<p>如果粗暴地把 <code>z</code> 直接扔掉，世界就会瞬间塌成纸片：20 米外的敌人和贴在脸上的敌人，画出来会一样大，远近感彻底消失。</p>' +
      '<p>聪明的办法，是像<b>隔着窗户看风景</b>一样去描摹世界：眼睛不动，窗玻璃不动。从眼睛向远处的柱子拉一条视线，' +
      '视线穿过玻璃的那个交点，就是它该画在屏幕上的位置。靠着初中几何里的<strong>相似三角形</strong>，我们立刻能写出一条极简规律：</p>' +
      '</div>' +
      '<div class="formula">' +
      '屏幕上的高度 = <span class="am">物体真实高度</span> ÷ <span class="hl">距离（深度 z）</span>' +
      '<br><span class="c">// 退远一倍 → 分母翻倍 → 在屏幕上刚好缩小一半</span>' +
      '</div>' +
      '<div class="prose">' +
      '<p>别光听公式，亲手拖一拖下面这三根柱子：左边是上帝视角的「侧视图」，右边是你眼睛里看到的「屏幕画面」。</p>' +
      '</div>' +

      /* ---------- D. 投影演示 ---------- */
      '<div class="demo" id="demo1">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 01</b> · 为什么远处的东西会变小</span>' +
          '<span class="hint">在左图左右拖动三根柱子（它们真实高度完全相同，都是 1.0 米）</span></div>' +
        '<div class="split2">' +
          '<div class="pane"><div class="pane-label">侧视图 · 从旁边看真实距离</div><div class="stage-inline"><canvas id="c1-side" height="330"></canvas></div></div>' +
          '<div class="pane"><div class="pane-label">屏幕视角 · 玻璃上看到的样子</div><div class="stage-inline"><canvas id="c1-screen" height="330"></canvas></div></div>' +
        '</div>' +
        '<div class="controls">' +
          '<label class="switch"><input type="checkbox" id="c1-rays" checked><span class="track"></span>显示视线光路</label>' +
          '<label class="switch"><input type="checkbox" id="c1-grid"><span class="track"></span>显示距离刻度</label>' +
          '<button class="btn" id="c1-reset">重置位置</button>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">柱子 A（投影半高）</span><span class="v" id="c1-a">--</span></div>' +
          '<div><span class="k">柱子 B（投影半高）</span><span class="v" id="c1-b">--</span></div>' +
          '<div><span class="k">柱子 C（投影半高）</span><span class="v" id="c1-c">--</span></div>' +
          '<div><span class="k">核心规律</span><span class="v good">投影半高 = 0.5 ÷ 深度</span></div>' +
        '</div>' +
      '</div>' +

      /* ---------- E. 结语与拓展入口 ---------- */
      '<div class="prose">' +
      '<p>看右边画面里的嵌套方框：三根柱子在三维空间里其实<b>一般高</b>，谁也没有真的萎缩。' +
      '<strong>所谓「近大远小」，落到显卡的算术里，不过是「物体退远了，分母变大了」。</strong></p>' +
      '<p>掌握了这一步，你就已经看穿了 3D 骗过人眼的核心机关。<em>下面所有精彩的对枪战场，都建立在这个小小的除法之上。</em></p>' +
      '</div>' +
      '<div class="note cy"><b>好奇显卡内部是怎么算的？</b>真实 GPU 并不是单独写一行 <code>/ z</code>，而是把缩放、旋转、视野角和除法打包进一个 4×4 透视矩阵里一次性算完。' +
      '我们准备了一页手算演示，带你把一个具体三角形的每个数字亲手算出来——<strong>跳过它完全不影响阅读后面的章节。</strong>' +
      '<div style="margin-top:12px"><a href="#detail" class="btn primary" id="open-detail">翻开拓展页 · 手算一次 4×4 透视矩阵 →</a></div></div>';
    },
    prose: function () {
      return '';
    }
  });

  /* ====================================================================== */
  /* 02 · 体素、面剔除与射线弹道                                             */
  /* ====================================================================== */
  CH.push({
    id: 'ch2', no: '02', title: '眼不见就不画：方块世界与弹道判定',
    sub: '体素网格 · 面剔除 · 射线命中',
    lede: '用方块搭出的战场看起来很规整，但两万三千个格子如果老老实实把六个面全画出来，显卡立刻就会不堪重负。' +
          '图形学里最聪明的省力法则只有六个字：<em>看不见的，干脆别画。</em>',
    demo: function () {
      return '' +
      '<div class="demo" id="demo2">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 02</b> · 关掉面剔除，看看显卡多干了多少白工</span>' +
          '<span class="hint">点击画面走一走，再试试关掉「只生成裸露的面」观察三角形暴涨</span></div>' +
        '<div class="stage-host" id="s2"></div>' +
        '<div class="controls">' +
          '<label class="switch"><input type="checkbox" id="c2-cull" checked><span class="track"></span>只生成裸露的面</label>' +
          '<label class="switch"><input type="checkbox" id="c2-ao" checked><span class="track"></span>墙角环境光遮蔽 (AO)</label>' +
          '<label class="switch"><input type="checkbox" id="c2-wire"><span class="track"></span>透视三角线框</label>' +
          '<button class="btn" id="c2-pos1">切到中庭</button>' +
          '<button class="btn" id="c2-pos2">切到集装箱走廊</button>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">实际提交三角形</span><span class="v good" id="c2-drawn">--</span></div>' +
          '<div><span class="k">不做剔除会提交</span><span class="v warn" id="c2-total">--</span></div>' +
          '<div><span class="k">省掉的无用功</span><span class="v" id="c2-saved">--</span></div>' +
          '<div><span class="k">地图体素格子数</span><span class="v" id="c2-cells">--</span></div>' +
        '</div>' +
      '</div>';
    },
    prose: function () {
      return '' +
      '<div class="prose">' +
      '<p>像《我的世界》那样由方块搭成的空间，每个小格子叫一个<strong>体素（Voxel，即三维像素）</strong>。整个战场在内存里其实是一张整齐的立体表格：0 代表空气，1 代表草地，6 代表集装箱……</p>' +
      '<p>但一个立方体有 6 个面。如果两块砖紧紧贴在一起，它们贴合的那两个面就永远埋在墙体内部，无论玩家绕到哪个角度都不可能看见。于是第一条立竿见影的优化顺理成章：</p>' +
      '</div>' +
      '<div class="formula">' +
      '<span class="kw">if</span> (相邻格子是实心的) <span class="c">→ 贴合的这一面直接跳过，不生成三角形</span><br>' +
      '<span class="c">// 埋在地底、藏在墙芯里的数万个无效面瞬间消失</span>' +
      '</div>' +
      '<div class="prose">' +
      '<p>试着关掉上面实验里的「只生成裸露的面」，同时打开「透视三角线框」：你会看到实际提交的三角形瞬间<em>暴涨三倍以上</em>，满屏都是埋在土里和箱子内部的废线。</p>' +
      '<p>这就是实时 3D 渲染最朴素也最强大的哲学：<strong>跳过看不见的东西，永远比拼命画得快更管用。</strong>现代 3A 大作里的视锥剔除（画面外不画）、遮挡剔除（大楼后不画）与远景减面（LOD），追根溯源，全都是这行邻居检查的升级版。</p>' +
      '</div>' +
      '<div class="note am"><b>省事的代价：</b>面剔除假定「墙壁大多静止不动」。一旦你像在 Minecraft 里那样挖掉一块砖，旁边原本被遮住的暗面突然重见天日，程序就必须立刻重建这一小块区域的网格——这就是挖方块偶尔会轻微卡顿的原因。</div>' +
      '<details class="code"><summary>展开核心逻辑 · 六方向邻居检查</summary><pre>' +
      '<span class="kw">for</span> (<span class="kw">const</span> face <span class="kw">of</span> FACES) {\n' +
      '  <span class="kw">const</span> n = face.normal;\n' +
      '  <span class="cm">// 只要邻居是实心方块，这一面就永远被挡住，直接跳过</span>\n' +
      '  <span class="kw">if</span> (<span class="fn">get</span>(x + n[<span class="num">0</span>], y + n[<span class="num">1</span>], z + n[<span class="num">2</span>])) <span class="kw">continue</span>;\n' +
      '  <span class="fn">emitQuad</span>(face, x, y, z, color);\n' +
      '}\n' +
      '<span class="cm">// 顺手根据角落周围有几堵墙，给顶点压暗一点（环境光遮蔽 AO），</span>\n' +
      '<span class="cm">// 原本像纸盒一样的纯色方块，立刻就有了立体呼吸感</span>' +
      '</pre></details>' +
      '<h3>同一张格子表，顺手搞定走路不穿墙</h3>' +
      '<div class="prose">' +
      '<p>有了这张三维格子表，角色防穿墙的碰撞检测几乎是白送的：迈步前，先查查脚底和头顶四个角即将落进的格子是不是实心墙。</p>' +
      '</div>' +
      '<div class="formula">' +
      '<span class="kw">function</span> <span class="fn">canStand</span>(x, z) {<br>' +
      '  <span class="kw">const</span> r = <span class="num">0.3</span>;  <span class="c">// 玩家身宽半径</span><br>' +
      '  <span class="kw">for</span> (<span class="kw">const</span> [dx, dz] <span class="kw">of</span> [[-r,-r],[r,-r],[-r,r],[r,r]]) {<br>' +
      '    <span class="kw">if</span> (<span class="fn">solid</span>(x+dx, FEET, z+dz)) <span class="kw">return false</span>;  <span class="c">// 脚下撞墙</span><br>' +
      '    <span class="kw">if</span> (<span class="fn">solid</span>(x+dx, HEAD, z+dz)) <span class="kw">return false</span>;  <span class="c">// 头顶碰壁</span><br>' +
      '  }<br>' +
      '  <span class="kw">return true</span>;<br>' +
      '}' +
      '</div>' +
      '<div class="prose">' +
      '<p>为了让贴墙走动时不会像胶水一样被粘死，程序会把斜向移动拆成 <strong>先试 X 轴、再试 Z 轴</strong> 两步：哪怕 X 方向撞了墙，Z 方向依然能顺滑溜过去；如果前方只是高出一格的台阶，还会顺脚迈上去。再添上重力、跳跃（<kbd>Space</kbd>）与下蹲（<kbd>C</kbd> / <kbd>Ctrl</kbd>），你就能在地图里翻箱上台了。</p>' +
      '</div>' +
      '<div class="note cy"><b>为什么子弹不能也这么查？</b>人一步只走几厘米，跨不过一堵墙；但高速飞行的子弹如果也按帧一步步跳，很可能上一帧在墙前、下一帧已经穿到墙后，直接「穿模」。所以竞技射击游戏换了一种更干脆的算法。</div>' +
      '<h3>开枪那一毫秒：一条看不见的激光线</h3>' +
      '<div class="prose">' +
      '<p>在《反恐精英》（CS）和《无畏契约》等绝大多数竞技射击游戏里，步枪子弹其实并不是一颗慢慢飞行的金属弹头——扣动扳机的那一帧，程序会从你的眼睛沿准星方向射出一条看不见的<strong>检测射线（Hitscan）</strong>，瞬间比对它先撞到墙，还是先穿过敌人：</p>' +
      '</div>' +
      '<div class="formula">' +
      '<span class="c">// 1. 由左右朝向 yaw 与上下仰角 pitch 算出准星方向</span><br>' +
      'dir = { x: -sin(yaw)·cos(pitch), y: sin(pitch), z: -cos(yaw)·cos(pitch) }<br><br>' +
      '<span class="c">// 2. 沿射线前进，找出最近墙面的距离（再用二分法精确到毫米）</span><br>' +
      '<span class="kw">while</span> (t &lt; MAX_DIST) {<br>' +
      '  <span class="kw">if</span> (<span class="fn">solid</span>(ox+dx·t, oy+dy·t, oz+dz·t)) <span class="kw">return</span> t;<br>' +
      '  t += STEP;<br>' +
      '}<br><br>' +
      '<span class="c">// 3. 测试射线有没有击中敌人的「身体盒」或「头部盒」</span><br>' +
      't_body = <span class="fn">rayAABB</span>(ox,oy,oz, dir, enemyMin, enemyMax);<br>' +
      't_head = <span class="fn">rayAABB</span>(ox,oy,oz, dir, headMin,  headMax);<br>' +
      '<span class="c">// 只要比墙面更近，就算命中；先碰头部盒则触发爆头倍率</span>' +
      '</div>' +
      '<div class="prose">' +
      '<p>再给射线叠上一点受移动速度影响的随机偏转（<strong>散布</strong>），让枪口在连发时按规律上抬（<strong>后坐力</strong>），你就得到了经典硬核 FPS 的「急停」与「压枪」手感。</p>' +
      '<p>到这里，一个能跑、能跳、能瞄准爆头的单机 3D 射击游戏已经完全闭环。<em>接下来六章，我们把第二台电脑接进同一个战场——真正精彩的部分才刚刚开始。</em></p>' +
      '</div>';
    }
  });

  /* ====================================================================== */
  /* 03 · 联机：两个平行宇宙怎么对表                                        */
  /* ====================================================================== */
  CH.push({
    id: 'ch3', no: '03', title: '两台电脑，其实是两个平行宇宙',
    sub: '状态同步 · Snapshot',
    lede: '很多人以为联机游戏就像「云投屏」——一台电脑算好画面，再把视频流发给别人。恰恰相反：' +
          '<strong>你和朋友的电脑都在各自运行一整个独立的世界</strong>，网线里飞的并不是画面，而是用来让两个平行宇宙不断对表的「电报」。',
    demo: function () {
      return '' +
      '<div class="demo" id="demo3">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 03</b> · 网线里到底在传什么</span>' +
          '<span class="hint">拖动快照频率滑块，观察上行「按键意图」与下行「世界切片」的带宽变化</span></div>' +
        '<div class="stage-inline"><canvas id="c3-net" height="300"></canvas></div>' +
        '<div class="controls">' +
          '<div class="ctl"><label>快照频率</label><input type="range" id="c3-tick" min="8" max="128" step="1" value="20"><output id="c3-tick-o">20Hz</output></div>' +
          '<label class="switch"><input type="checkbox" id="c3-in" checked><span class="track"></span>客户端发按键意图</label>' +
          '<label class="switch"><input type="checkbox" id="c3-snap" checked><span class="track"></span>服务器发世界快照</label>' +
          '<button class="btn" id="c3-clear">清空时间轴</button>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">输入上行</span><span class="v" id="c3-up">--</span></div>' +
          '<div><span class="k">快照下行</span><span class="v" id="c3-down">--</span></div>' +
          '<div><span class="k">单人总带宽</span><span class="v good" id="c3-bw">--</span></div>' +
          '<div><span class="k">单次快照体积</span><span class="v" id="c3-size">--</span></div>' +
        '</div>' +
      '</div>';
    },
    prose: function () {
      return '' +
      '<div class="prose">' +
      '<p>假设你和朋友隔着半座城市对枪。你的电脑记着他站在哪、剩多少血；他的电脑也记着你在哪。' +
      '可两台电脑之间隔着随时会拥堵、延迟甚至把快递弄丢的互联网，<strong>这两个世界天生就不可能自动保持一致</strong>。</p>' +
      '<p>最直觉的同步方法听起来很简单：每秒把自己的精确坐标发六十遍给所有人。但算一笔账就会发现行不通：</p>' +
      '</div>' +
      '<div class="formula">' +
      '60 次/秒 × 6 名玩家 × 约 24 字节 ≈ <span class="rd">8.6 KB/s</span>（这还仅仅是坐标）<br>' +
      '<span class="c">// 加上朝向、血量、子弹、动作与几十人同场，带宽迅速失控；更糟的是玩家可以直接篡改自己上报的位置</span>' +
      '</div>' +
      '<div class="prose">' +
      '<p>于是现代射击游戏换了套更聪明的分工：<strong>客户端不汇报结果，只汇报「意图」。</strong></p>' +
      '<ul>' +
        '<li><b>上行电报（玩家 → 服务器）</b>：「我按住了 W、鼠标右转了 3 度、扣下了左键。」区区几十字节，发得又轻又勤。</li>' +
        '<li><b>下行快照（服务器 → 玩家）</b>：服务器替所有人算完结果，每隔几十毫秒打包发出一张「世界全景照片」——现在谁在哪、谁中弹了、比分几比几。</li>' +
      '</ul>' +
      '<p>看上面实验里那两条一密一疏的数据流：<em>按键是瞬时事件，越及时越好</em>；而世界状态可以打包成<strong>快照（Snapshot）</strong>按固定频率广播，哪怕半路丢了一张照片，下一张立刻就能把世界拉回正轨。</p>' +
      '</div>' +
      '<div class="note cy"><b>商业大作如何把带宽压到更低？</b>在 CS2、Valorant 这类大作里，服务器还会启用<strong>差量压缩（Delta Compression）</strong>：只发送「比起你上次确认收到的那张照片，这一瞬间有哪些数字变了」。万一中途丢包没收到确认，服务器就退回更早的旧照片重算差量——既省流量，又依然不怕丢包。</div>' +
      '<div class="formula">' +
      '一张快照 ≈ 包头 + 时刻编号 + (玩家ID, x, y, z, 朝向, 血量) × N<br>' +
      '<span class="c">// 4 名玩家约 60 字节，每秒 20 次仅需 1.2 KB/s——连上世纪的拨号网都能扛住</span>' +
      '</div>';
    }
  });

  /* ====================================================================== */
  /* 04 · 房主与服务器：谁说了算                                            */
  /* ====================================================================== */
  CH.push({
    id: 'ch4', no: '04', title: '同一颗子弹，到底谁说了算？',
    sub: '房主制 · 权威服务器',
    lede: '你的画面里你先扣了扳机，对手的画面里他早已躲进掩体。当两个平行宇宙给出相反结论时，' +
          '<strong>必须有一位最高裁判拍板</strong>——裁判坐在哪里，决定了整款联机游戏的根基。',
    demo: function () {
      return '' +
      '<div class="demo" id="demo4">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 04</b> · 在浏览器里真开两个玩家</span>' +
          '<span class="hint">点左侧按钮弹出第二个窗口，并排摆好，试试互相瞄准射击</span></div>' +
        '<div class="net-bar">' +
          '<button class="btn primary" id="c4-open">打开第二个玩家窗口 ↗</button>' +
          '<span class="net-id" id="c4-role">等待连接…</span>' +
          '<span class="mini" id="c4-peer">同源双窗口直连 · BroadcastChannel</span>' +
        '</div>' +
        '<div class="stage-host" id="s4"></div>' +
        '<div class="controls">' +
          '<div class="ctl"><label>人工延迟</label><input type="range" id="c4-lag" min="0" max="400" step="10" value="120"><output id="c4-lag-o">120ms</output></div>' +
          '<div class="ctl"><label>人工丢包</label><input type="range" id="c4-loss" min="0" max="40" step="1" value="0"><output id="c4-loss-o">0%</output></div>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">当前角色</span><span class="v" id="c4-role-v">--</span></div>' +
          '<div><span class="k">发出消息</span><span class="v" id="c4-sent">0</span></div>' +
          '<div><span class="k">收到快照</span><span class="v" id="c4-recv">0</span></div>' +
          '<div><span class="k">半路丢包</span><span class="v bad" id="c4-drop">0</span></div>' +
        '</div>' +
      '</div>';
    },
    prose: function () {
      return '' +
      '<div class="prose">' +
      '<p>在计算机网络里，这位拍板的裁判叫做<strong>权威（Authority）</strong>。联机游戏常见的三种架构，本质上只是在回答「裁判坐哪儿」：</p>' +
      '<table class="data">' +
      '<thead><tr><th>联机架构</th><th>谁当裁判</th><th>优缺点</th></tr></thead><tbody>' +
      '<tr><td>点对点 (P2P)</td><td>没有统一裁判</td><td>各自相信自己的判断，容易互相打死、也极易被外挂篡改</td></tr>' +
      '<tr><td>房主制<br><span class="mini">Listen Server</span></td><td>某一位玩家的电脑</td><td>不用租服务器，但房主零延迟有先天优势，房主掉线全员散场</td></tr>' +
      '<tr><td>专用服务器</td><td>机房里的中立机器</td><td>最公平、最防作弊，代价是要花钱租用和维护</td></tr>' +
      '</tbody></table>' +
      '<p>上面这个双窗口实验用的正是<strong>房主制</strong>：不需要任何外部服务器，你在本机就能亲手把两台客户端连起来。' +
      '两个窗口一握手，就会自动选出一位 <code>HOST</code>（房主）和一位 <code>GUEST</code>（客人）——<em>房主一边自己端枪作战，一边兼职裁判汇总状态。</em></p>' +
      '</div>' +
      '<div class="formula">' +
      '<span class="c">// 握手选房主：比较双方随机 ID 的字典序，小的自动当 HOST</span><br>' +
      'role = (myId &lt; peerId) ? <span class="str">\'host\'</span> : <span class="str">\'guest\'</span>;<br><br>' +
      '<span class="c">// 随后：客人上报状态，房主汇总后广播快照</span><br>' +
      '<span class="kw">if</span> (role === <span class="str">\'guest\'</span>) send({ type: <span class="str">\'input\'</span>, keys, yaw, x, z });<br>' +
      '<span class="kw">if</span> (role === <span class="str">\'host\'</span>)  send({ type: <span class="str">\'snap\'</span>, x, z, yaw });' +
      '</div>' +
      '<div class="prose">' +
      '<p>为什么不规定「谁先打开谁当房主」，非要比 ID 大小？因为两个窗口如果几乎同时发出问候，两边都可能以为自己先到，结果冒出两个互相不服的房主——这在分布式系统里叫<em>脑裂（Split-Brain）</em>。用一条双方独立计算必然得出同一结论的规则，僵局瞬间化解。</p>' +
      '</div>' +
      '<div class="note cy"><b>教学版与商业版的边界：</b>上面这个实验为了保持代码精炼，双方在本地算移动和开枪再同步结果；但在真正的<strong>权威专用服务器</strong>里，玩家只准发「我按了什么键、朝哪开枪」，位置和伤害全由中立服务器复验拍板，彻底封死客户端直接篡改坐标「瞬移」的路子。</div>' +
      '<div class="note am"><b>房主优势从哪来？</b>在房主自己的电脑上，按键信号和世界裁决就在同一块内存里，延迟是 0 毫秒；客人却要先飞越半个网络。所以严肃的电竞比赛，永远绕不开中立的专用服务器。</div>';
    }
  });

  /* ====================================================================== */
  /* 05 · 预测、插值与「我明明打中了」                                      */
  /* ====================================================================== */
  CH.push({
    id: 'ch5', no: '05', title: '「我明明打中了！」——延迟里的时空魔术',
    sub: '预测 · 插值 · 延迟补偿',
    lede: '明明准星死死套在对手头上，开枪却像打在空气里；或者自己都躲进掩体了，还是突然倒地。' +
          '这并非程序出错，而是<strong>光速与网线延迟造出的时空错位</strong>——为了让你觉得「指哪打哪」，现代射击游戏悄悄练就了三套时间戏法。',
    demo: function () {
      return '' +
      '<div class="demo" id="demo5">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 05</b> · 你眼睛里的对手 vs 服务器里的真实位置</span>' +
          '<span class="hint">把延迟拉高，看红色模型如何落后于半透明幽灵；再关掉「本地预测」按 WASD 感受操作黏滞</span></div>' +
        '<div class="stage-host" id="s5"></div>' +
        '<div class="controls">' +
          '<div class="ctl"><label>单程延迟</label><input type="range" id="c5-lag" min="0" max="300" step="10" value="100"><output id="c5-lag-o">100ms</output></div>' +
          '<label class="switch"><input type="checkbox" id="c5-interp" checked><span class="track"></span>插值平滑回放</label>' +
          '<label class="switch"><input type="checkbox" id="c5-pred" checked><span class="track"></span>本地移动预测</label>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">服务器真实位置</span><span class="v" id="c5-true">--</span></div>' +
          '<div><span class="k">你看到的位置</span><span class="v warn" id="c5-seen">--</span></div>' +
          '<div><span class="k">时空偏差</span><span class="v bad" id="c5-err">--</span></div>' +
          '<div><span class="k">开枪判定</span><span class="v" id="c5-hit">--</span></div>' +
        '</div>' +
      '</div>';
    },
    prose: function () {
      return '' +
      '<div class="prose">' +
      '<p>来做个思想实验：你和对手隔着 100 毫秒的单程延迟对枪。你在屏幕上看到他站在左前方，果断扣动扳机——你明明瞄得准极了。' +
      '可等这封「我开枪了」的电报花 100 毫秒飞到服务器时，对手早就向右跑出两三米远了。</p>' +
      '<p>如果服务器按「此刻」的位置去算，你这枪就会打空，你会气得砸键盘。所以现代 FPS 遵守一条黄金信条——<em>「所见即所得」</em>：只要你在自己屏幕上瞄准了他，就该算你打中！</p>' +
      '<p>为了兑现这个承诺，服务器悄悄施展了第一套时空魔术：</p>' +
      '</div>' +
      '<div class="formula">' +
      '<span class="hl">① 延迟补偿（Lag Compensation）</span>：收到你的开枪消息时，服务器把战场<em>倒回</em>到 100ms 前你看到的那一帧，' +
      '在历史位置上判定命中，再瞬间快进回现在。<br>' +
      '<span class="c">// 服务器一直记着最近约 1 秒内每个人的坐标录像，「穿越回过去」其实就是查一张历史表</span>' +
      '</div>' +
      '<div class="prose">' +
      '<p>这也就是为什么有时你明明已经闪回墙后，还是莫名其妙被击杀——在延迟高的对手屏幕上，他开枪那一瞬间你还没来得及藏进掩体，服务器倒回时间后判他命中了。</p>' +
      '<p>除了让服务器倒转时间，你自己的电脑还要同时施展另外两套戏法，画面与手感才不会崩坏：</p>' +
      '<ul>' +
        '<li><b>② 插值（Interpolation）—— 给对手补帧</b>：服务器每秒只发 20 张快照，直接播会像老式定格动画一样一卡一卡。客户端干脆故意晚放几十毫秒，拿前后两张照片做平滑过渡——画面丝滑了，代价是你看到的对手永远活在短暂的「过去」。</li>' +
        '<li><b>③ 预测（Prediction）—— 让自己不等回信</b>：如果按一下 W 都要等数据飞到机房再飞回来才迈脚，手感会像在水里游泳。客户端会<em>立刻在本地先迈出一步</em>，等服务器回信后再核对。</li>' +
      '</ul>' +
      '<p>在上面的实验里亲自验证这三件事：① 把单程延迟拖到 300ms，瞄准滞后的红色模型开枪，读数会告诉你<strong>「延迟补偿救了你」</strong>；② 关掉<strong>插值平滑回放</strong>，对手立刻变成 20Hz 跳格机器人；③ 关掉<strong>本地移动预测</strong>再按 <kbd>WASD</kbd>，立刻就能切身体会高延迟下「按键慢半拍」有多折磨人。</p>' +
      '</div>' +
      '<h3>猜错了怎么办？三步「和解循环」</h3>' +
      '<div class="prose">' +
      '<p>如果本地预测的落脚点和服务器算出来的不一致（比如半路被别人撞了一下），客户端不会生硬地把你一脚踹回原点，而是把「修正点之后你自己又按过的键」极速重演一遍：</p>' +
      '</div>' +
      '<div class="formula">' +
      '<span class="c">// 1. 本地先走一步，并把按键记进小本本（编号 seq=N）</span><br>' +
      'history.push({ seq: N, input: keys, predictedPos: myPos })<br><br>' +
      '<span class="c">// 2. 服务器算完 seq=N 的权威结果，发回快照</span><br>' +
      'server → snap: { seq: N, authoritative_pos: serverPos }<br><br>' +
      '<span class="c">// 3. 如果偏差过大：以服务器为准，再把 N 之后的按键重新快进一遍</span><br>' +
      '<span class="kw">if</span> (dist(history[N].predictedPos, snap.authoritative_pos) &gt; THRESHOLD) {<br>' +
      '  myPos = snap.authoritative_pos;<br>' +
      '  <span class="fn">reapply</span>(history.slice(N+1));<br>' +
      '}' +
      '</div>' +
      '<div class="note cy"><b>「橡皮筋回拉」就是这么来的：</b>网络良好时，重放只有两三帧，你毫无察觉；一旦延迟飙升或丢包，客户端被迫一次性重演十几帧历史，你就会看到自己像拴了根橡皮筋一样被猛地拽回原位。</div>';
    }
  });

  /* ====================================================================== */
  /* 06 · tick 与 subtick                                                   */
  /* ====================================================================== */
  CH.push({
    id: 'ch6', no: '06', title: '服务器的心跳：tick 与亚刻度（subtick）',
    sub: 'tick · sub-tick 时序',
    lede: '真实世界的时间像水流一样连续，但游戏服务器却像老式机械表，<strong>每隔十几毫秒才「滴答」跳动一格</strong>。' +
          '当两位高手在同一个「滴答」里先后开枪，谁该倒下？这正是 CS2 引入 subtick 要解开的死结。',
    demo: function () {
      return '' +
      '<div class="demo" id="demo6">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 06</b> · 同一个 tick 里的生死毫秒差</span>' +
          '<span class="hint">开关 subtick 并点击「再射一次」，看只差两三毫秒的两枪如何决出胜负</span></div>' +
        '<div class="stage-inline"><canvas id="c6-tick" height="280"></canvas></div>' +
        '<div class="controls">' +
          '<div class="ctl"><label>服务器 tick 率</label><input type="range" id="c6-rate" min="16" max="128" step="8" value="64"><output id="c6-rate-o">64</output></div>' +
          '<label class="switch"><input type="checkbox" id="c6-sub" checked><span class="track"></span>启用 subtick 精确时间戳</label>' +
          '<button class="btn" id="c6-fire">再射一次</button>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">单个 tick 时长</span><span class="v" id="c6-len">15.6 ms</span></div>' +
          '<div><span class="k">玩家 A 开枪</span><span class="v" id="c6-a">--</span></div>' +
          '<div><span class="k">玩家 B 开枪</span><span class="v" id="c6-b">--</span></div>' +
          '<div><span class="k">最终裁决</span><span class="v good" id="c6-res">--</span></div>' +
        '</div>' +
      '</div>';
    },
    prose: function () {
      return '' +
      '<div class="prose">' +
      '<p>服务器并不会像客服一样「谁发消息就立刻单独特办」。为了保证物理演算稳定有序，它像心脏一样按固定节拍跳动：<strong>64 tick</strong> 就是每秒醒来 64 次，每 15.6 毫秒把这段时间收到的所有操作打包结算一次。</p>' +
      '<p>节拍规整带来了极佳的确定性，但也埋下了一个职业哥深恶痛绝的缺陷——<em>在一个节拍内部，时间失去了分辨率</em>。</p>' +
      '</div>' +
      '<div class="formula">' +
      '64 tick　→　每次心跳间隔 <span class="hl">15.6 ms</span>　→　最坏要等 15.6 ms 才结算<br>' +
      '128 tick →　每次心跳间隔 <span class="hl">7.8 ms</span>　→　更细腻，但机房 CPU 与带宽成本直接翻倍' +
      '</div>' +
      '<div class="prose">' +
      '<p>假设 A 比 B 早 2 毫秒扣动扳机，偏偏两枪都落在了同一个 15.6 毫秒的 tick 里。传统模式下，两人的操作都会被粗暴地「吸附」到 tick 结束那一刻，真实先后被抹平——服务器只能按数据包排队顺序甚至玩家编号机械结算，让人大呼不公。</p>' +
      '<p>CS2 提出的 <strong>subtick（亚刻度）</strong> 给出了一个优雅的折中：<em>给每一次按键和开枪盖上精确到小数点的「亚刻度时间戳」</em>。服务器依然按 64Hz 的稳健节拍心跳，但结算时能看清 tick 内部谁早了那几毫秒，并按那一瞬间的精确插值状态还原准星与位置。</p>' +
      '<p>试着关掉上面实验里的 subtick 开关：A 和 B 立刻被红线拽向同一个终点，胜负成谜；再打开开关多点几次「再射一次」，哪怕只差两三毫秒，谁先扣动扳机也能一目了然。</p>' +
      '</div>' +
      '<div class="note cy"><b>没有免费的午餐：</b>subtick 用更精细的内部插值计算，换取了比 128 tick 更低的固定带宽开销。但它也意味着玩家画面上看到的「结算瞬间」仍需等 tick 播报——这就是为什么社区里依然常常争论「64 subtick 和原生 128 tick 到底谁手感更脆」。</div>';
    }
  });

  /* ====================================================================== */
  /* 07 · 外挂是怎么做到的，又怎么防                                         */
  /* ====================================================================== */
  CH.push({
    id: 'ch7', no: '07', title: '揭开黑魔法：外挂如何「借刀杀人」',
    sub: '透视 ESP · 自瞄 · 反作弊',
    lede: '听起来神乎其神的透视、锁头与秒枪，其实并没有发明任何黑魔法——' +
          '<strong>它们只是把前几章学过的投影公式、射线检测和世界快照，反过来捅向了游戏自己。</strong>',
    demo: function () {
      return '' +
      '<div class="demo" id="demo7">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 07</b> · 亲手开关透视、自瞄与「反透视」防线</span>' +
          '<span class="hint">先看隔墙青色方框，再打开「服务端视野剔除」，看外挂如何一秒变瞎</span></div>' +
        '<div class="stage-host" id="s7"></div>' +
        '<div class="controls">' +
          '<label class="switch"><input type="checkbox" id="c7-esp" checked><span class="track"></span>开启透视框 (ESP)</label>' +
          '<label class="switch"><input type="checkbox" id="c7-occ"><span class="track"></span>服务端视野剔除（反透视）</label>' +
          '<label class="switch"><input type="checkbox" id="c7-aim"><span class="track"></span>开启自瞄锁头 (Aimbot)</label>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">肉眼真实可见</span><span class="v" id="c7-vis">--</span></div>' +
          '<div><span class="k">透视框暴露</span><span class="v warn" id="c7-esp-n">--</span></div>' +
          '<div><span class="k">准星瞬时角速度</span><span class="v" id="c7-vel">0 °/s</span></div>' +
          '<div><span class="k">反作弊判定</span><span class="v good" id="c7-ac">正常人类操作</span></div>' +
        '</div>' +
        '<div class="cheat-trio">' +
          '<div>' +
            '<span class="ct-tag sky">透视 · ESP</span>' +
            '<p>从内存里偷偷读出所有对手的 <code>x, y, z</code>，套用<strong>第 1 章的透视投影公式</strong>算成屏幕坐标，直接在墙壁前面画框。<br><br>' +
            '<b>反制之道：</b>开启服务端视野剔除——你看不见的人，服务器干脆不发坐标，外挂巧妇难为无米之炊。</p>' +
          '</div>' +
          '<div>' +
            '<span class="ct-tag amb">自瞄 · Aimbot</span>' +
            '<p>拿到最近敌人的头部坐标，用反三角函数 <code>atan2 / asin</code> 一毫秒算出精确偏航角与仰角，强行接管鼠标准星。<br><br>' +
            '<b>反制之道：</b>行为统计模型——人类手腕的甩枪加速度和微调抖动有生理边界，机器锁头迟早露出数学破绽。</p>' +
          '</div>' +
          '<div>' +
            '<span class="ct-tag ros">自动扳机 · Triggerbot</span>' +
            '<p>不动准星，悄悄复用<strong>第 2 章的射线检测</strong>：只要发现准星扫过敌人身体，0 毫秒内自动代点左键。<br><br>' +
            '<b>反制之道：</b>人类从看见目标到扣下扳机的生理极限约 150–250ms，触发器的统计分布快得不像人类。</p>' +
          '</div>' +
        '</div>' +
        '<div class="demo-foot-bar">' +
          '<span>想一口气看懂从 1999 年 CS 1.6 到现代内核驱动与 AI 视觉外挂的完整攻防史？</span>' +
          '<a href="cheat.html" target="_blank" class="btn">翻开番外篇 · 二十五年军备竞赛 →</a>' +
        '</div>' +
      '</div>';
    },
    prose: function () {
      return '' +
      '<div class="prose">' +
      '<p>看透原理后，你会发现所有软件外挂都有一个共同的温床：<strong>客户端拿到了它本不该知道的秘密。</strong>' +
      '只要墙后敌人的坐标还躺在你的内存里，外挂就总有办法把它挖出来画在屏幕上。</p>' +
      '<p>所以前面讲的「视野剔除」与「服务器权威」，绝不只是为了省流量——<em>它们是反作弊最坚固的底层城墙</em>。' +
      '在上面的实验里拨开「服务端视野剔除」，墙后那两个青色方框会瞬间蒸发：数据源头一掐断，透视立刻失灵。</p>' +
      '<p>但外挂与反外挂是一场注定不对称的拉锯战：防守方永远在见招拆招，且哪怕误封一个无辜玩家，代价都远比漏掉一个外挂惨重。这场没有终点的猫鼠游戏，已经整整打了二十五年。</p>' +
      '</div>' +
      '<div class="note rd"><b>安全与隐私的拉扯：</b>当外挂开始躲进操作系统内核（Ring 0），甚至用采集卡和 AI 视觉在第二台电脑上看屏幕识别头部时，反作弊也不得不随之深入内核层（如《无畏契约》的 Vanguard）。更高的公平性，往往意味着玩家交出更高的系统权限——<em>这是一个没有完美技术标准答案的两难选择。</em></div>';
    }
  });

  /* ====================================================================== */
  /* 08 · 整合、性能与上线                                                   */
  /* ====================================================================== */
  CH.push({
    id: 'ch8', no: '08', title: '把整个战场装进一个链接',
    sub: '整合 · 性能 · 上线分享',
    lede: '八道工序全部就位：从单颗像素的投影除法，到毫秒对表的联机协议。' +
          '最后一站，我们把零件装回同一个综合靶场，看看 60 帧的秘密，也看看如何把它放上互联网，甩给朋友一个链接就开打。',
    demo: function () {
      return '' +
      '<div class="demo" id="demo8">' +
        '<div class="demo-head"><span class="dot"></span><span class="t"><b>实验 08</b> · 最终综合靶场</span>' +
          '<span class="hint">Space 跳跃上高台 · C/Ctrl 下蹲急停 · 1/2/3/Q 切枪（AWP 右键开镜）· 爆头带清脆金属回响</span></div>' +
        '<div class="stage-host" id="s8"></div>' +
        '<div class="controls">' +
          '<label class="switch"><input type="checkbox" id="c8-god"><span class="track"></span>无敌练习模式</label>' +
          '<div class="ctl"><label>标靶人数</label><input type="range" id="c8-count" min="1" max="8" step="1" value="5"><output id="c8-count-o">5</output></div>' +
          '<button class="btn" id="c8-restart">重置本局</button>' +
          '<a href="game.html" target="_blank" class="btn primary" style="margin-left:auto">▶ 进入 1v1 联机对战</a>' +
        '</div>' +
        '<div class="readout">' +
          '<div><span class="k">击杀数</span><span class="v good" id="c8-kills">0</span></div>' +
          '<div><span class="k">爆头数</span><span class="v warn" id="c8-hs">0</span></div>' +
          '<div><span class="k">实时三角形</span><span class="v" id="c8-tris">--</span></div>' +
          '<div><span class="k">单帧计算耗时</span><span class="v" id="c8-ms">--</span></div>' +
        '</div>' +
      '</div>';
    },
    prose: function () {
      return '' +
      '<div class="prose">' +
      '<p>走完八章，你其实已经亲手拆开了一整台现代联机 FPS 的内部引擎：透视投影、体素面剔除、射线命中、状态同步、权威裁决、延迟补偿、subtick 与反作弊。每一块拆开看都不算玄奥，拼在一起，却在浏览器里撑起了一座活生生的立体战场。</p>' +
      '<h3>为什么普通笔记本也能稳跑 60 帧？</h3>' +
      '<p>要在每秒 60 帧的节奏里不掉队，每一帧留给电脑的总预算只有 <strong>16.6 毫秒</strong>。这份战场每帧只提交几千个三角形，把算力花在刀刃上：</p>' +
      '</div>' +
      '<table class="data">' +
      '<thead><tr><th>流水线阶段</th><th>典型耗时</th><th>核心省力技巧</th></tr></thead><tbody>' +
      '<tr><td>网格搭建</td><td>开局一次 ~40 ms</td><td>只造裸露表面，把不变的地形提前算好</td></tr>' +
      '<tr><td>顶点变换</td><td>&lt; 0.5 ms</td><td>明暗与阴影在顶点阶段算完，轻装上阵</td></tr>' +
      '<tr><td>像素着色</td><td>1 – 3 ms</td><td>背面剔除 + 深度缓冲，避免同一像素反复重涂</td></tr>' +
      '<tr><td>网络同步</td><td>~0.1 ms / 帧</td><td>状态快照 20Hz 广播，不跟 60Hz 画面抢带宽</td></tr>' +
      '</tbody></table>' +
      '<div class="prose">' +
      '<p>性能优化的第一条铁律往往不是「换一个更晦涩的算法」，而是<strong>分清哪些活只需开局干一次，哪些活才真要每帧重算</strong>。</p>' +
      '<h3>上线分享：静态网页免费托管 vs 跨网联机中继</h3>' +
      '<p>这座战场的所有几何、材质、天空和音效全部由代码现场生成，没有任何外部贴图或庞大的模型包。如果你想把这份科普页和单机演示发给同学与老师：</p>' +
      '<ul>' +
        '<li><strong>GitHub Pages（完全免费）</strong>：把网页文件传上 GitHub 仓库，打开 Settings → Pages，就能立刻拥有一个永久免费的 <code>用户名.github.io</code> 网址，无需购买服务器。</li>' +
        '<li><strong>Netlify Drop / Cloudflare Pages</strong>：同样免费托管静态网页，国内访问速度往往更稳。</li>' +
        '<li><strong>离线单文件</strong>：双击打包好的 <code>standalone.html</code>，断网也能流畅阅读与试玩。</li>' +
      '</ul>' +
      '<p>而如果你还想让<strong>两台不同网络下的电脑跨网 1v1 联机</strong>，就需要一位站在公网上的「传话筒」——WebSocket 中继服务器。它的核心代码短得惊人，只负责把房间里一方发来的数据包原样递给另一方：</p>' +
      '</div>' +
      '<div class="formula">' +
      '<span class="c">// 跨网 1v1 中继服务器的心脏，总共不到 5 行</span><br>' +
      'ws.on(<span class="str">\'message\'</span>, (data) =&gt; {<br>' +
      '&nbsp;&nbsp;<span class="kw">for</span> (<span class="kw">const</span> peer <span class="kw">of</span> room)<br>' +
      '&nbsp;&nbsp;&nbsp;&nbsp;<span class="kw">if</span> (peer !== ws) peer.<span class="fn">send</span>(data);  <span class="c">// 原样转发给对手</span><br>' +
      '});' +
      '</div>' +
      '<div class="prose">' +
      '<p>把这个轻量 Node.js 中继跑在云服务器或免费云平台（如 Render、Cloudflare Workers）上，客户端把 <code>BroadcastChannel</code> 换成 <code>WebSocket</code>，其余协议一个字都不用改——<em>你和朋友点开同一个链接，就能在浏览器里真刀真枪来一局 1v1。</em></p>' +
      '<p style="margin-top:24px">' +
      '<a href="game.html" target="_blank" class="btn primary" style="padding:11px 24px;font-size:13.5px">▶ 立刻进入 1v1 联机对战靶场</a></p>' +
      '</div>' +
      '<div class="hr"></div>' +
      '<div class="note cy"><b>写在最后：</b>你刚刚读完的这个网页本身，就是它想证明的道理——世界上许多看起来深不可测的技术奇迹，拆开之后，不过是一串朴素规则按顺序严密配合的结果。立体世界是一次除法，广袤战场是一张格子表，跨网对枪是两份不断彼此说服的真相；<em>而科普与理解的意义，就是亲手把「魔法」还原成「步骤」。</em></div>';
    }
  });

  /* ---------------------------------------------------------------- 注入 */
  function render() {
    var main = document.querySelector('main');
    if (!main) return;
    var html = '';

    // 序：可点击的八章探索地图
    html += '<section class="ch" id="intro"><div class="wrap">' +
      '<div class="ch-head"><span class="ch-no">PROLOGUE · 序</span>' +
      '<h2 class="ch-title">一场联机枪战，背后藏着哪八道关？</h2>' +
      '<span class="ch-sub">点击任意标签直达章节</span></div>' +
      '<p class="lede">当你和朋友在屏幕两端同时扣下扳机，计算机其实在几十毫秒里悄悄走完了八道工序：前两章，我们让扁平玻璃<strong>长出立体空间与弹道</strong>；中间三章，我们跨越网络延迟，让两台电脑<strong>对准同一套真相</strong>；最后三章，直面毫秒级裁决、外挂猫鼠游戏与上线实战。</p>' +
      '<div class="road">' +
      '<div class="road-row"><span class="road-tag">① 画出来</span>' +
        '<a href="#ch1" class="road-item"><b>01</b> 像素 · 三角形 · 透视投影</a>' +
        '<a href="#ch2" class="road-item"><b>02</b> 体素 · 面剔除 · 射线弹道</a></div>' +
      '<div class="road-row"><span class="road-tag">② 连起来</span>' +
        '<a href="#ch3" class="road-item"><b>03</b> 状态同步与快照</a>' +
        '<a href="#ch4" class="road-item"><b>04</b> 房主与权威裁判</a>' +
        '<a href="#ch5" class="road-item"><b>05</b> 预测 · 插值 · 延迟补偿</a></div>' +
      '<div class="road-row"><span class="road-tag">③ 校准攻防</span>' +
        '<a href="#ch6" class="road-item"><b>06</b> tick 与 subtick</a>' +
        '<a href="#ch7" class="road-item"><b>07</b> 外挂与反作弊</a>' +
        '<a href="#ch8" class="road-item"><b>08</b> 性能整合与部署</a>' +
        '<span class="road-item road-hint">提示：按数字键 1–8 可快速跳章</span></div>' +
      '</div>' +
      '</div></section>';

    for (var i = 0; i < CH.length; i++) {
      var c = CH[i];
      html += '<section class="ch reveal" id="' + c.id + '">' +
        '<div class="wrap">' +
          '<div class="ch-head">' +
            '<span class="ch-no">CHAPTER ' + c.no + '</span>' +
            '<h2 class="ch-title">' + c.title + '</h2>' +
            '<span class="ch-sub">' + c.sub + '</span>' +
          '</div>' +
          '<p class="lede">' + c.lede + '</p>' +
          c.demo() + c.prose() +
        '</div>' +
      '</section>';
    }

    html += '<section class="ch" id="refs"><div class="wrap"><div class="ch-head">' +
      '<span class="ch-no">APPENDIX</span><h2 class="ch-title">参考资料与延伸阅读</h2>' +
      '<span class="ch-sub">经典图形学与网络同步文献</span></div>' +
      '<div class="prose"><ul>' +
      '<li>Lode Vandevenne, <a href="https://lodev.org/cgtutor/" target="_blank" rel="noopener">Computer Graphics Tutorials</a> —— 从光线投射到光栅化的经典入门教程。</li>' +
      '<li>Song Ho Ahn, <a href="https://www.songho.ca/opengl/gl_projectionmatrix.html" target="_blank" rel="noopener">OpenGL Projection Matrix</a> —— 透视投影矩阵每一项的严谨推导。</li>' +
      '<li>Mikola Lysenko, <a href="https://0fps.net/2012/06/30/meshing-in-a-minecraft-game/" target="_blank" rel="noopener">Meshing in a Minecraft Game</a> —— 体素世界面剔除与网格合并的经典文章。</li>' +
      '<li>Inigo Quilez, <em>Ambient Occlusion in Voxel Worlds</em> —— 让方块角落自然立体起来的顶点 AO 技巧。</li>' +
      '<li>Gabriel Gambetta, <a href="https://www.gabrielgambetta.com/client-server-game-architecture.html" target="_blank" rel="noopener">Fast-Paced Multiplayer</a> —— 客户端预测、插值与延迟补偿的必读图解系列。</li>' +
      '<li>Glenn Fiedler, <a href="https://gafferongames.com/post/fix_your_timestep/" target="_blank" rel="noopener">Fix Your Timestep!</a> —— 固定时间步长与物理确定性的教科书级论述。</li>' +
      '</ul>' +
      '<p class="mini">本页所有 3D 几何、材质着色、天空与合成音效均在浏览器内实时生成，无任何外部贴图或模型文件。</p>' +
      '</div></div></section>';

    main.innerHTML = html;
  }

  global.CHAPTERS = { list: CH, render: render };
})(window);
