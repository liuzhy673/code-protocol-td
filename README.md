# CODE: PROTOCOL（代码防线协议）

> **▶ 在线立即游玩（支持电脑 / 手机 / 双人跨网联机）：[https://liuzhy673.github.io/code-protocol-td/](https://liuzhy673.github.io/code-protocol-td/)**

> 一款**纯拖拽、自顶向下 OOP 继承架构、7 主线关 + ∞ 无尽肉鸽**的 CS 策略塔防科普游戏（支持单人离线与双人联机）。
> 玩家可通过右上角在 **「🎮 战术卡片」** 与 **「💻 交互式 Python 代码」** 间一键切换，在真实塔防博弈中直观理解 **函数 `def`、类与多态 `class`、继承 `class Sub(Parent)` / `super()`** 与 **`def main()`** 实例部署。

## 自顶向下 OOP 继承树（`class Character` → 4 大基础类 → 13 继承子类）

| 基础父类 | `damage_type` | `on_fire(self)` 共享芯片池 | 继承子类（复用 `super().on_fire()`，各自重写 `unique_skill()`） |
|---|---|---|---|
| `🏹 class Archer(Character)` | `"physical"`（方形钢台） | `⚡ emp()`、`🔫 shot()` | `⏩ RapidArcher`（速射双矢）、`🎯 SniperArcher`（超远穿甲点杀医疗）、`💫 StunArcher`（眩晕削甲）、`🏹 PierceArcher`（贯穿流血） |
| `🔮 class Mage(Character)` | `"magic"`（六边祭坛·无视物甲） | `⚡ emp()`、`✨ arcane()` | `⚡ LightningMage`（连锁闪电 4 敌）、`🔥 FireMage`（持续灼烧融化 Boss）、`❄️ IceMage`（范围减速+寒霜冻结） |
| `🛡️ class Barracks(Character)` | `"physical"`（可自选驻守点） | `🛡️ 铁盾`、`⚔️ 利刃`、`⚡ 电刃` | `👥 LegionBarracks`（3 兵快召）、`🏰 FortressBarracks`（高血重盾自回血）、`💥 VanguardBarracks`（阵亡范围自爆） |
| `💣 class Cannon(Character)` | `"physical"`（范围高爆） | `💣 shell()`、`🌀 emp_shell()` | `🌋 LavaCannon`（熔岩持续扣血）、`💫 QuakeCannon`（范围眩晕）、`💥 ClusterCannon`（子母集束分裂） |

## 核心玩法与特色机制

- **全 7 关循序渐进**：
  - `01·函数`：开局交互式聚光灯界面导览，认识 `def on_fire()` 自动循环，直接开战通关体验
  - `02·魔武`：物伤 (`physical`) 与法伤 (`magic`) 彻底分离，上下双路各自克制
  - `03·四大类`：解锁士兵营（支持绿圈内自定义驻守点）与重炮台，体验四大类多态协作
  - `04·继承I`：解锁弓箭 & 法师 7 种子类，父类装入 `⚡EMP` 全部子类同步生效，并解锁 **✂️ 方法重写 (Override)** 单独定制子类攻击循环
  - `05·继承II`：解锁士兵营 & 重炮台 6 种子类，掌握完整 4×13 继承树
  - `06·防线I` & `07·终章`：120 秒备战、**逐波递增军费**、原价买 / 半价卖、战中只读锁定、悬停红色 `IN` 入口查看分路敌情与路径高亮，支持双人联机协防
- **蓝盾机制与智能预警**：蓝盾存在时提供 **50% 减伤**（物伤/法伤均生效，且常规攻击无法击碎蓝盾；用 `⚡EMP` 破盾触发过载电击真伤与更长回充冷却）；当侦测到蓝盾敌军且场上无任何炮台装备 `⚡EMP` 时，领航员 · ADA 自动弹窗提醒并引导一键定位破盾芯片。

## 运行方式（在线畅玩 / 单人离线 / 双人联机）

- **GitHub Pages 在线游玩 & 跨网双人联机（无需后端）**：
  - 打开部署后的网页链接即可单人畅玩全 7 关；
  - 点击右上角 **「👥 联机」** 自动启用 **WebRTC P2P（PeerJS）跨网直连**，建房生成 4 位房间号或复制邀请链接发给好友即可双人开黑！
- **本地单人离线**：直接双击 [index.html](index.html) 即可游玩。
- **本地局域网联机（零 `npm install`）**：
  1. 在项目目录执行 `node server.js` 启动零依赖原生 HTTP + WebSocket 联机服（默认端口 `8766`）；
  2. 浏览器打开 `http://127.0.0.1:8766/`（或局域网地址发给队友），点 **「👥 联机」** 即可自动走本地 WebSocket 联机！
