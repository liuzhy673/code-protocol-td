/* CODE: PROTOCOL — 单文件 Cloudflare Worker 防作弊裁判（直接全选粘贴进 Cloudflare 网页编辑器即可） */

/* Polyfill minimal browser globals before loading official stages.js + td_engine.js inside Cloudflare Workers */
const noop = () => {};
if (typeof globalThis.window === "undefined") {
  globalThis.window = globalThis;
}
if (!globalThis.window.TacAudio) {
  globalThis.window.TacAudio = new Proxy({}, { get: () => noop });
}
if (typeof globalThis.requestAnimationFrame === "undefined") {
  globalThis.requestAnimationFrame = noop;
}
if (typeof globalThis.performance === "undefined") {
  globalThis.performance = { now: () => Date.now() };
}


/* 自顶向下 OOP 继承架构：class Character -> 4 大基础类(物伤/法伤分离) -> 13 个继承子类 · 全 7 关 */
(function () {
  /* ============================================================================
   * 🎛️ 全局数值平衡参数中心（直接改这里，然后运行 `node balance_test.js` 一键检验全 7 关！）
   * ============================================================================ */
  const BALANCE_CONFIG = {
    // 1. 群伤 / 群体效果最大命中人数上限（设为 999 表示无上限）
    cannonMaxTargets: 4,         // 重炮台（含焦土/震荡/集束）单发炮弹最多命中敌人数
    lavaPoolMaxTargets: 4,       // 焦土炮熔岩地面每次灼烧最多命中敌人数
    vanguardBlastMaxTargets: 4,  // 爆破营士兵阵亡自爆最多命中敌人数
    iceSlowMaxTargets: 4,        // 寒冰法范围减速 / 寒霜脉冲最多影响敌人数
    lightningMaxTargets: 3,      // 雷电法连锁闪电最多弹射敌人数
    pierceExtraTargets: 2,       // 贯穿弓额外贯穿目标数（主目标 + 2 = 3 名）

    // 2. 蓝盾机制
    blueShieldDR: 0.50,          // 蓝盾存在时的减伤比例（0.50 = 减伤 50%，不装 EMP 强打极难通关）
    empShieldBreak: 54,          // EMP 单次破盾值（破盾时额外触发过载电击伤）

    // 3. 基础伤害与技能倍率
    archerShotDmg: 23,           // 弓箭单发基础物伤
    sniperDmgMul: 3.1,           // 重狙弓穿甲狙击倍率
    mageArcaneDmg: 25,           // 法师单发基础法伤
    lightningChainDmg: 50,       // 雷电法连锁闪电伤害
    fireBurnDps: 20,             // 烈焰法持续灼烧每秒法伤
    iceSlowFactor: 0.50,         // 寒冰法减速后剩余移速比例（0.50 = 减速 50%）
    cannonShellDmg: 56,          // 重炮高爆弹基础物伤
    lavaImpactMul: 0.85,         // 焦土炮初爆倍率
    lavaPoolTickDmg: 11,         // 焦土炮地面每跳基础伤害
    clusterBonusMul: 0.72,       // 集束炮二次分裂伤害倍率
    quakeStunDur: 0.62,          // 震荡炮眩晕时长（秒）
  };

  const CHIPS = {
    // 通用破盾
    emp: { id: "emp", ico: "⚡", label: "EMP", code: "self.emp()", sub: "破蓝盾", cls: "chip-emp", color: "#22d3ee" },

    // Archer (physical) + 条件分支芯片 (Stage 4+)
    shot: { id: "shot", ico: "🔫", label: "SHOT", code: "self.shot()", sub: "物伤箭矢", cls: "chip-shot", color: "#cbd5e1" },
    if_emp: {
      id: "if_emp", ico: "🔀", label: "IF盾破", code: "if shield: emp() else: shot()",
      sub: "有盾破盾·无盾78%伤", cls: "chip-cond", color: "#f5c518", minStage: 4,
    },

    // Mage (magic) + 条件分支芯片 (Stage 4+)
    arcane: { id: "arcane", ico: "✨", label: "ARC", code: "self.arcane()", sub: "法伤奥弹", cls: "chip-arcane", color: "#818cf8" },
    if_emp_arc: {
      id: "if_emp_arc", ico: "🔀", label: "IF盾法", code: "if shield: emp() else: arcane()",
      sub: "有盾破盾·无盾78%法", cls: "chip-cond", color: "#f5c518", minStage: 4,
    },

    // Cannon (physical AoE)
    shell: { id: "shell", ico: "💣", label: "SHELL", code: "self.shell()", sub: "物理高爆弹", cls: "chip-bomb", color: "#fb923c" },
    emp_shell: { id: "emp_shell", ico: "🌀", label: "EMP炮", code: "self.emp_shell()", sub: "范围破蓝盾", cls: "chip-emp", color: "#22d3ee" },

    // Barracks (physical melee soldiers)
    gear_shield: { id: "gear_shield", ico: "🛡️", label: "铁盾", code: "equip_shield()", sub: "HP+60·挡+1", cls: "chip-unit", color: "#10b981" },
    gear_blade: { id: "gear_blade", ico: "⚔️", label: "利刃", code: "equip_blade()", sub: "攻+14·吸血", cls: "chip-bomb", color: "#fb923c" },
    gear_emp: { id: "gear_emp", ico: "⚡", label: "电刃", code: "equip_emp()", sub: "近战破蓝盾", cls: "chip-emp", color: "#22d3ee" },
  };

  /* 可编程目标锁定策略（Stage 3+ 可在父类或重写子类中切换 self.target_mode） */
  const TARGET_MODES = [
    { id: "first", code: '"first"', label: "最前目标", desc: "优先攻击最接近基地的敌军（默认）" },
    { id: "shield", code: '"has_shield"', label: "优先蓝盾", desc: "优先锁定带有蓝盾的敌军，破盾手神技" },
    { id: "medic", code: '"medic"', label: "优先医疗", desc: "优先点杀医疗无人机与高危支援单位" },
    { id: "low_hp", code: '"low_hp"', label: "斩杀残血", desc: "优先补刀血量最低的目标，防止漏怪" },
    { id: "strongest", code: '"boss_first"', label: "集火重坦", desc: "优先攻击 Boss / 巨兽 / 高血量精英" },
  ];

  /* 肉鸽无尽模式（PROTOCOL ∞）每波三选一 OOP 事件钩子 & 类属性强化词条 */
  const ROGUELIKE_AUGMENTS = [
    {
      id: "hook_shield_break", tag: "EVENT HOOK", code: "@on_shield_break",
      name: "破盾过载电弧", desc: "任意敌军蓝盾碎裂时，向周围 120px 内 2 名敌军弹射 32 点连锁电弧真伤（可叠加）",
      accent: "#00e5ff", apply: (b) => { b.shieldBreakArc += 32; },
    },
    {
      id: "hook_on_kill", tag: "EVENT HOOK", code: "@on_kill",
      name: "击杀超频加速", desc: "任意炮台击杀敌军后，全频段攻速临时提升 +22% 持续 2.2 秒（可叠加）",
      accent: "#f5c518", apply: (b) => { b.killHasteBonus += 0.22; },
    },
    {
      id: "hook_low_hp", tag: "EVENT HOOK", code: "@on_low_hp",
      name: "残血处决协议", desc: "所有攻击对生命值低于 35% 的敌军额外造成 +28% 处决伤害（可叠加）",
      accent: "#ff3358", apply: (b) => { b.executeBonus += 0.28; },
    },
    {
      id: "buff_archer", tag: "CLASS BUFF", code: "Archer.dmg += 18%",
      name: "弓箭父类穿甲强化", desc: "Archer 及其全部 4 个继承子类基础伤害永久 +18%（加算）",
      accent: "#38bdf8", apply: (b) => { b.archerDmgMul = +(b.archerDmgMul + 0.18).toFixed(3); },
    },
    {
      id: "buff_mage", tag: "CLASS BUFF", code: "Mage.dmg += 18%",
      name: "法师父类奥能增幅", desc: "Mage 及其全部 3 个继承子类法伤与灼烧永久 +18%（加算）",
      accent: "#b57bff", apply: (b) => { b.mageDmgMul = +(b.mageDmgMul + 0.18).toFixed(3); },
    },
    {
      id: "buff_cannon_cap", tag: "CLASS BUFF", code: "Cannon.max_targets += 1",
      name: "重炮广域爆破扩容", desc: "重炮台与焦土熔岩单次群伤命中人数上限永久 +1 人！",
      accent: "#fb923c", apply: (b) => { b.cannonCapBonus += 1; },
    },
    {
      id: "buff_barracks", tag: "CLASS BUFF", code: "Barracks.hp += 25%",
      name: "兵营父类重甲改装", desc: "Barracks 及其全部子类士兵最大生命与自回血永久 +25%（加算）",
      accent: "#10b981", apply: (b) => { b.barracksHpMul = +(b.barracksHpMul + 0.25).toFixed(3); },
    },
    {
      id: "buff_emp_overload", tag: "PROTOCOL", code: "EMP.overload += 24",
      name: "高压电磁击穿", desc: "每次 EMP 击碎蓝盾触发的过载电击真伤额外 +24！",
      accent: "#22d3ee", apply: (b) => { b.empOverloadBonus += 24; },
    },
    {
      id: "buff_funding", tag: "SUPPLY", code: "gold += 140; core_hp += 1",
      name: "紧急军费与核心修复", desc: "立即获得 +140 军费，并修复基地核心 +1 点生命",
      accent: "#fde047", apply: (b, ctx) => { if (ctx && ctx.grantSupply) ctx.grantSupply(140, 1); },
    },
  ];

  function generateEndlessWave(waveIdx) {
    const n = waveIdx + 1;
    const baseLinear = 1 + waveIdx * 0.14 + Math.max(0, waveIdx - 5) * 0.08;
    const lateExp = waveIdx >= 8 ? Math.pow(1.062, waveIdx - 7) : 1;
    const hpScale = +(baseLinear * lateExp).toFixed(2);
    const spawns = [];
    // Upper lane (path 0): physical targets (swarms, magic_golems, runners)
    spawns.push({ type: "swarm", path: 0, count: Math.min(42, 16 + n * 3), interval: Math.max(0.24, 0.42 - n * 0.015), delay: 0.4, hpScale });
    if (n >= 2) spawns.push({ type: "magic_golem", path: 0, count: Math.min(20, 5 + Math.floor(n * 1.6)), interval: Math.max(0.75, 1.15 - n * 0.03), delay: 1.0, hpScale });
    if (n >= 3) spawns.push({ type: "runner", path: 0, count: Math.min(18, 6 + n), interval: 0.65, delay: 1.8, hpScale });

    // Lower lane (path 2): magic targets (iron_knights, shield_knights, juggernauts)
    spawns.push({ type: n >= 2 ? "shield_knight" : "iron_knight", path: 2, count: Math.min(18, 4 + Math.floor(n * 1.4)), interval: Math.max(0.85, 1.35 - n * 0.03), delay: 0.7, hpScale });
    if (n >= 3) spawns.push({ type: "juggernaut", path: 2, count: Math.min(6, 1 + Math.floor(n / 2)), interval: 3.1, delay: 2.2, hpScale });

    // Middle lane (path 1): shielded, medics, Miniboss every 3 waves, Dragon Boss every 5 waves!
    if (n >= 2) spawns.push({ type: "medic", path: 1, count: Math.min(5, 1 + Math.floor(n / 2)), interval: 2.4, delay: 1.4, hpScale });
    if (n % 5 === 0) {
      spawns.push({ type: "boss", path: 1, count: Math.max(1, Math.floor(n / 10) + 1), interval: 6.0, delay: 1.0, hpScale });
    } else if (n % 3 === 0) {
      spawns.push({ type: "miniboss", path: 0, count: 1, interval: 1, delay: 0.9, hpScale });
      spawns.push({ type: "miniboss", path: 2, count: 1, interval: 1, delay: 1.8, hpScale });
    } else if (n >= 2) {
      spawns.push({ type: "shielded", path: 1, count: Math.min(14, 5 + n), interval: 1.0, delay: 0.9, hpScale });
    }
    return { spawns, waveNum: n, hpScale };
  }

  const BASE_CLASSES = ["archer", "mage", "barracks", "cannon"];

  /* 4 大基础类 (继承自 Character) + 13 个继承子类 (复用 super().on_fire()，重写 unique_skill()) */
  const CLASS_SCHEMAS = {
    /* ==================== 1. 弓箭系 (Physical) ==================== */
    archer: {
      id: "archer", name: "class Archer(Character)", short: "Archer", cn: "弓箭塔", ico: "🏹",
      role: "物伤连射", color: "#22d3ee", cost: 45, range: 195,
      damageType: "physical", parent: null,
      children: ["rapid_archer", "sniper_archer", "stun_archer", "pierce_archer"],
      primaryMethod: { sig: "on_fire(self):", hint: "物理循环射击（⚡/🔫/🔀）", slots: 3, chipPalette: ["emp", "shot", "if_emp"] },
      skillCode: "pass  # 基础类无专属技能",
      skillIco: "—", skillName: "无（基础父类）", skillDesc: "提供基础物理射击循环，子类可继承扩展",
    },
    rapid_archer: {
      id: "rapid_archer", name: "class RapidArcher(Archer)", short: "RapidArcher", cn: "速射弓", ico: "⏩",
      role: "高速双矢", color: "#38bdf8", cost: 75, range: 200,
      damageType: "physical", parent: "archer", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "archer", slots: 0, chipPalette: [] },
      skillCode: "self.double_shot(speed=1.65, ap=5)",
      skillIco: "⏩", skillName: "速射连矢", skillDesc: "攻速提升 65% + 每轮追加连射箭，并附带 5 点轻穿甲",
    },
    sniper_archer: {
      id: "sniper_archer", name: "class SniperArcher(Archer)", short: "SniperArcher", cn: "重狙弓", ico: "🎯",
      role: "超远穿甲", color: "#f43f5e", cost: 85, range: 325,
      damageType: "physical", parent: "archer", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "archer", slots: 0, chipPalette: [] },
      skillCode: "self.ap_snipe(dmg=2.5, ignore_armor=True)",
      skillIco: "🎯", skillName: "高伤穿甲狙杀", skillDesc: "超远325 · 无视物甲 · 优先点杀医疗兵/重坦",
    },
    stun_archer: {
      id: "stun_archer", name: "class StunArcher(Archer)", short: "StunArcher", cn: "震荡弓", ico: "💫",
      role: "眩晕削甲", color: "#facc15", cost: 75, range: 205,
      damageType: "physical", parent: "archer", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "archer", slots: 0, chipPalette: [] },
      skillCode: "self.concuss(every=2, stun=1.15, armor=-10)",
      skillIco: "💫", skillName: "震荡眩晕箭", skillDesc: "每 2 箭眩晕目标 1.15s 并永久削减物甲 -10",
    },
    pierce_archer: {
      id: "pierce_archer", name: "class PierceArcher(Archer)", short: "PierceArcher", cn: "贯穿弓", ico: "🏹",
      role: "贯穿流血", color: "#fb7185", cost: 80, range: 215,
      damageType: "physical", parent: "archer", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "archer", slots: 0, chipPalette: [] },
      skillCode: "self.pierce(extra=2, bleed_dps=18)",
      skillIco: "🩸", skillName: "贯穿撕裂", skillDesc: "每箭额外贯穿 2 名敌军，并附加持续物理流血",
    },

    /* ==================== 2. 法师系 (Magic) ==================== */
    mage: {
      id: "mage", name: "class Mage(Character)", short: "Mage", cn: "法师塔", ico: "🔮",
      role: "法伤无视甲", color: "#818cf8", cost: 55, range: 190,
      damageType: "magic", parent: null,
      children: ["lightning_mage", "fire_mage", "ice_mage"],
      primaryMethod: { sig: "on_fire(self):", hint: "法术循环施法（⚡/✨/🔀）", slots: 3, chipPalette: ["emp", "arcane", "if_emp_arc"] },
      skillCode: "pass  # 基础类无专属技能",
      skillIco: "—", skillName: "无（基础父类）", skillDesc: "无视物理护甲，专克重甲铁骑，子类可扩展元素特技",
    },
    lightning_mage: {
      id: "lightning_mage", name: "class LightningMage(Mage)", short: "LightningMage", cn: "雷电法", ico: "⚡",
      role: "连锁伤害", color: "#a855f7", cost: 85, range: 200,
      damageType: "magic", parent: "mage", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "mage", slots: 0, chipPalette: [] },
      skillCode: "self.chain_lightning(targets=4, dmg=44)",
      skillIco: "⚡", skillName: "连锁闪电", skillDesc: "每 3 发施法触发连锁雷电，弹射 4 名敌军造成群法伤害",
    },
    fire_mage: {
      id: "fire_mage", name: "class FireMage(Mage)", short: "FireMage", cn: "烈焰法", ico: "🔥",
      role: "持续灼烧", color: "#f97316", cost: 85, range: 200,
      damageType: "magic", parent: "mage", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "mage", slots: 0, chipPalette: [] },
      skillCode: "self.ignite_burn(dps=30, sec=3.6)",
      skillIco: "🔥", skillName: "烈焰持续灼烧", skillDesc: "命中点燃目标，3.6s 持续法术灼烧 + 法术易伤，融化重甲/Boss",
    },
    ice_mage: {
      id: "ice_mage", name: "class IceMage(Mage)", short: "IceMage", cn: "寒冰法", ico: "❄️",
      role: "50%减速", color: "#38bdf8", cost: 80, range: 200,
      damageType: "magic", parent: "mage", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "mage", slots: 0, chipPalette: [] },
      skillCode: "self.frost_slow(slow=0.50, area=True)",
      skillIco: "❄️", skillName: "寒冰 50% 减速场", skillDesc: "专注减速控场（单发伤害较低），每 3 发释放大范围寒霜脉冲令敌军减速 50%",
    },

    /* ==================== 3. 士兵兵营系 (Physical Melee) ==================== */
    barracks: {
      id: "barracks", name: "class Barracks(Character)", short: "Barracks", cn: "士兵营", ico: "🛡️",
      role: "派兵拦怪", color: "#10b981", cost: 55, range: 165,
      damageType: "physical", parent: null,
      children: ["legion_barracks", "fortress_barracks", "vanguard_barracks"],
      primaryMethod: { sig: "on_fire(self):", hint: "士兵装备配装（🛡️/⚔️/⚡）", slots: 2, chipPalette: ["gear_shield", "gear_blade", "gear_emp"] },
      skillCode: "pass  # 基础类派驻2名常规士兵",
      skillIco: "—", skillName: "常规 2 兵小队", skillDesc: "派 2 名物理士兵上路阻挡怪物，选中后点击绿圈内任意位置可自定义驻守点",
    },
    legion_barracks: {
      id: "legion_barracks", name: "class LegionBarracks(Barracks)", short: "LegionBarracks", cn: "多兵营", ico: "👥",
      role: "3兵快召", color: "#34d399", cost: 80, range: 170,
      damageType: "physical", parent: "barracks", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "barracks", slots: 0, chipPalette: [] },
      skillCode: "self.deploy_squad(count=3, respawn=0.58)",
      skillIco: "👥", skillName: "更多士兵军团", skillDesc: "扩编至 3 名士兵同时拦路 + 复活速度提升 42%（可自由指定驻守点）",
    },
    fortress_barracks: {
      id: "fortress_barracks", name: "class FortressBarracks(Barracks)", short: "FortressBarracks", cn: "重盾营", ico: "🏰",
      role: "高血重盾", color: "#059669", cost: 85, range: 170,
      damageType: "physical", parent: "barracks", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "barracks", slots: 0, chipPalette: [] },
      skillCode: "self.iron_wall(hp=310, block=2, regen=16)",
      skillIco: "🏰", skillName: "高血铁壁盾卫", skillDesc: "派驻超高血量重盾士兵(310+ HP · 挡2怪 · 自回血)，可自由指定驻守点硬扛Boss",
    },
    vanguard_barracks: {
      id: "vanguard_barracks", name: "class VanguardBarracks(Barracks)", short: "VanguardBarracks", cn: "爆破营", ico: "💥",
      role: "阵亡自爆", color: "#fb923c", cost: 80, range: 170,
      damageType: "physical", parent: "barracks", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "barracks", slots: 0, chipPalette: [] },
      skillCode: "self.martyr_blast(r=92, dmg=95, max=4)",
      skillIco: "💥", skillName: "烈士爆破先锋", skillDesc: "高攻突击兵，阵亡时对周围最多 4 名敌军造成 95 伤自爆并眩晕（可自定义驻守点）",
    },

    /* ==================== 4. 炮台系 (Physical AoE) ==================== */
    cannon: {
      id: "cannon", name: "class Cannon(Character)", short: "Cannon", cn: "重炮台", ico: "💣",
      role: "物理群伤", color: "#fb923c", cost: 60, range: 235,
      damageType: "physical", parent: null,
      children: ["lava_cannon", "quake_cannon", "cluster_cannon"],
      primaryMethod: { sig: "on_fire(self):", hint: "范围炮弹装填（💣/🌀）", slots: 2, chipPalette: ["shell", "emp_shell"] },
      skillCode: "pass  # 基础类仅单次范围炮击",
      skillIco: "—", skillName: "基础物理群炮", skillDesc: "大范围高爆物理清群，子类可追加焦土/眩晕/集束特效",
    },
    lava_cannon: {
      id: "lava_cannon", name: "class LavaCannon(Cannon)", short: "LavaCannon", cn: "焦土炮", ico: "🌋",
      role: "范围持续伤", color: "#ef4444", cost: 90, range: 245,
      damageType: "physical", parent: "cannon", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "cannon", slots: 0, chipPalette: [] },
      skillCode: "self.lava_pool(r=64, dps=30, sec=3.1)",
      skillIco: "🌋", skillName: "范围持续扣血", skillDesc: "炮弹落点留存熔岩焦土 3.1s，范围内敌军持续受物理炙烤（不叠加）",
    },
    quake_cannon: {
      id: "quake_cannon", name: "class QuakeCannon(Cannon)", short: "QuakeCannon", cn: "震荡炮", ico: "💫",
      role: "范围眩晕", color: "#eab308", cost: 85, range: 245,
      damageType: "physical", parent: "cannon", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "cannon", slots: 0, chipPalette: [] },
      skillCode: "self.quake_stun(r=88, stun=0.80)",
      skillIco: "💫", skillName: "范围集体眩晕", skillDesc: "炮弹落点震荡波，眩晕普通敌军 0.8s（重型/Boss 具眩晕抗性防无限控）",
    },
    cluster_cannon: {
      id: "cluster_cannon", name: "class ClusterCannon(Cannon)", short: "ClusterCannon", cn: "集束炮", ico: "💥",
      role: "子母分裂", color: "#f97316", cost: 90, range: 245,
      damageType: "physical", parent: "cannon", children: [],
      primaryMethod: { sig: "on_fire(self):", inheritedFrom: "cannon", slots: 0, chipPalette: [] },
      skillCode: "self.cluster_split(bonus=0.68)",
      skillIco: "💥", skillName: "子母集束爆破", skillDesc: "落点引爆后触发二次集束分裂补爆，瞬间蒸发虫群海",
    },
  };

  /* 敌人图鉴：清晰的物防 / 法抗 / 护盾 / 医疗 / 群体 / Boss 策略矩阵 */
  const ENEMY_TYPES = {
    drone: {
      type: "drone", name: "侦察无人机", ico: "🟢", tip: "常规目标 · 无特殊抗性",
      hp: 68, shield: 0, shieldRegen: 0, armor: 0, magicRes: 0, speed: 74, radius: 13, color: "#34d399", atk: 14,
    },
    swarm: {
      type: "swarm", name: "极速虫群", ico: "🐜", tip: "极速海量 · 推荐 Barracks 拦路 + Cannon 群伤",
      hp: 40, shield: 0, shieldRegen: 0, armor: 0, magicRes: 0, speed: 108, radius: 9.5, color: "#a3e635", atk: 8,
    },
    shielded: {
      type: "shielded", name: "护盾先锋", ico: "🛡️", tip: "自动回充蓝盾(存在时50%减伤) · 必须装入 ⚡EMP 破盾过载",
      hp: 86, shield: 28, shieldRegen: 1.85, armor: 0, magicRes: 0, speed: 66, radius: 15, color: "#38bdf8", atk: 18,
    },
    iron_knight: {
      type: "iron_knight", name: "重甲铁骑", ico: "⚔️", tip: "超高物甲(31) / 0法抗 · 弱 🔮Mage 法伤系 或 🎯SniperArcher",
      hp: 165, shield: 0, shieldRegen: 0, armor: 31, magicRes: 0, speed: 58, radius: 17, color: "#94a3b8", atk: 24,
    },
    shield_knight: {
      type: "shield_knight", name: "圣盾铁骑", ico: "🛡️", tip: "蓝盾(50%减伤) + 超高物甲(30) · 需 Mage 带 ⚡EMP 破盾后法伤击穿",
      hp: 194, shield: 34, shieldRegen: 2.0, armor: 30, magicRes: 0, speed: 54, radius: 18, color: "#60a5fa", atk: 26,
    },
    magic_golem: {
      type: "magic_golem", name: "紫晶魔偶", ico: "🔮", tip: "极高法抗(94%) / 0物防 · 必须用 🏹Archer / 💣Cannon / 🛡️Barracks 物理系",
      hp: 170, shield: 0, shieldRegen: 0, armor: 0, magicRes: 0.94, speed: 60, radius: 17, color: "#a855f7", atk: 22,
    },
    runner: {
      type: "runner", name: "突袭疾行者", ico: "⚡", tip: "极速带蓝盾 · 弱 ❄️IceMage 减速 / 💫震荡眩晕 / 兵营拦截",
      hp: 62, shield: 18, shieldRegen: 1.8, armor: 0, magicRes: 0, speed: 112, radius: 12, color: "#facc15", atk: 15,
    },
    medic: {
      type: "medic", name: "医疗无人机", ico: "💊", tip: "带盾群奶友军 · 推荐 🎯SniperArcher 优先远距离点杀",
      hp: 180, shield: 24, shieldRegen: 2.0, armor: 6, magicRes: 0.2, speed: 56, radius: 16, color: "#10b981", isMedic: true, highPriority: true, atk: 10,
    },
    juggernaut: {
      type: "juggernaut", name: "攻城巨兽", ico: "🦏", tip: "超厚血重甲(核心-2) · 弱 🏰FortressBarracks 扛住 + 🔥FireMage 灼烧 / 🎯SniperArcher 穿甲",
      hp: 580, shield: 38, shieldRegen: 1.45, armor: 26, magicRes: 0.35, speed: 48, radius: 22, color: "#fb7185", heavyClass: true, coreDmg: 2, atk: 36,
    },
    miniboss: {
      type: "miniboss", name: "精英统帅", ico: "👑", tip: "厚盾双抗(核心-3) · 需兵营拦路 + 破盾 + 集火输出",
      hp: 820, shield: 82, shieldRegen: 1.5, armor: 24, magicRes: 0.35, speed: 43, radius: 24, color: "#f43f5e", heavyClass: true, coreDmg: 3, atk: 44,
    },
    boss: {
      type: "boss", name: "意大利面巨龙", ico: "🐲", tip: "终极多盾双抗 Boss(核心-5) · 全架构协同讨伐！",
      hp: 1650, shield: 150, shieldRegen: 1.4, armor: 28, magicRes: 0.36, speed: 34, radius: 30, color: "#e11d48", heavyClass: true, coreDmg: 5, atk: 44,
    },
  };

  function makeDefaultClasses(overrides = {}) {
    const base = {
      archer: { primary: ["emp", "shot", "shot"] },
      mage: { primary: ["emp", "arcane", "arcane"] },
      barracks: { primary: ["gear_shield", "gear_blade"] },
      cannon: { primary: ["shell", "shell"] },
    };
    for (const k of Object.keys(overrides)) base[k] = { ...base[k], ...overrides[k] };
    return base;
  }

  /* ==================== 全 7 关循序渐进课程 ==================== */
  const STAGES = [
    /* STAGE 01: 认识函数 def on_fire() — 直接点开始就能过关体验 */
    {
      id: 1, code: "STAGE 01", short: "01·函数", icon: "⚡", concept: "def on_fire()",
      hasEconomy: false, lockInWave: false, prepSeconds: 0, coreHp: 3, startGold: 0, waveStipend: 0,
      unlockedClasses: ["archer"],
      defaultClasses: makeDefaultClasses({ archer: { primary: ["emp", "shot", "shot"] } }),
      nekoTips: [
        { target: "#stage-tabs", text: "架构师，欢迎接入 <strong>CODE: PROTOCOL</strong>！顶部是<strong>选关进度栏</strong>，共 7 关带你从函数一路实战到类与继承！" },
        { canvasTarget: { kind: "portal", idx: 0 }, text: "看地图左侧发光的<strong>红色 IN 刷怪入口</strong>！把鼠标放上去就能高亮该路线，查看<strong>本路怪物与弱点</strong>！" },
        { canvasTarget: { kind: "pad", idx: 0 }, text: "地图上这两座是系统<strong>预先部署好的弓箭塔</strong>。悬停可看属性，<strong>点击炮台或空高台</strong>即可在右侧顶部切换职业或部署新塔！" },
        { target: "#ide-blueprint", text: "右侧是 <strong>攻击循环 (on_fire)</strong> —— 把 <strong>[⚡破蓝盾][🔫实弹][🔫实弹]</strong> 打包成一个可重复调用的<strong>函数</strong>！以后按住下方芯片拖进槽里就能改写全家族！" },
        { target: "#view-mode-toggle", text: "右上角可随时在 <strong>「🎮 战术」</strong> 与 <strong>「💻 代码」</strong> 间一键切换！之后随时点右下角我的头像或 <strong>「📘 重看教程」</strong> 即可重看导览！" },
        { target: "#btn-start-wave", text: "基础导览完成！本关已预设好破盾函数，直接点击 <strong>「▶ 开始第 1 波」</strong> 即可体验首战通关！" },
      ],
      brief: "⚡ 认识函数 def：已预设 on_fire = [⚡][🔫][🔫]，直接点「▶ 开始第 1 波」观察函数如何自动循环破盾！",
      failFormula: "保持 Archer.on_fire 为 [⚡EMP][🔫SHOT][🔫SHOT] 即可稳赢",
      winFormula: "def on_fire(self): 把一连串动作封装成一个可自动循环执行的函数！",
      paths: [[{ x: 40, y: 270 }, { x: 260, y: 270 }, { x: 260, y: 150 }, { x: 640, y: 150 }, { x: 640, y: 370 }, { x: 850, y: 370 }]],
      pads: [
        { id: 0, x: 380, y: 245, prebuilt: "archer" },
        { id: 1, x: 530, y: 245, prebuilt: "archer" },
      ],
      waves: [{ spawns: [{ type: "shielded", path: 0, count: 5, interval: 1.5, delay: 0.4 }] }],
    },

    /* STAGE 02: 引入 Mage — 认识 class 与 damage_type（物伤 vs 法伤彻底分开） */
    {
      id: 2, code: "STAGE 02", short: "02·魔武", icon: "🔮", concept: "class & damage_type",
      hasEconomy: false, lockInWave: false, prepSeconds: 0, coreHp: 4, startGold: 0, waveStipend: 0,
      unlockedClasses: ["archer", "mage"],
      defaultClasses: makeDefaultClasses({
        archer: { primary: ["shot", "shot", "shot"] },
        mage: { primary: ["arcane", "arcane", "arcane"] },
      }),
      nekoTips: [
        { canvasTarget: { kind: "portal", idx: 0 }, text: "架构师，本关出现<strong>上下两条进攻路线</strong>！悬停每个<strong>红色 IN 入口</strong>就能高亮路线并查看该路敌情：上路是<strong>⚔️重甲铁骑</strong>，下路是<strong>🔮紫晶魔偶</strong>！" },
        { canvasTarget: { kind: "pad", idx: 0 }, text: "地图默认全是物理弓箭塔，打不动上路铁骑！<strong>请点击上路这两座炮台</strong>，右侧最上方会立刻弹出<strong>「换塔操作台」</strong>，把它们换成 <strong>🔮法师塔（法伤无视物甲）</strong>！" },
        { target: "#ide-tree", text: "这就是面向对象里的 <strong>class（类）</strong>：弓箭塔 (physical) 与法师塔 (magic) 拥有不同伤害属性。切到顶部 <strong>💻 代码</strong> 即可直观查看 Python 定义！" },
      ],
      brief: "⚔️物伤 vs 🔮法伤：上路重甲铁骑换 🔮Mage(magic) · 下路紫晶魔偶留 🏹Archer(physical)！",
      failFormula: "上路 pad1/pad2 部署 🔮Mage(damage_type='magic') · 下路留 🏹Archer(damage_type='physical')",
      winFormula: "class 决定属性：Archer(physical) 与 Mage(magic) 各司其职！",
      paths: [
        [{ x: 40, y: 135 }, { x: 850, y: 135 }],
        [{ x: 40, y: 405 }, { x: 850, y: 405 }],
      ],
      pads: [
        { id: 0, x: 280, y: 215, prebuilt: "archer" },
        { id: 1, x: 560, y: 215, prebuilt: "archer" },
        { id: 2, x: 280, y: 325, prebuilt: "archer" },
        { id: 3, x: 560, y: 325, prebuilt: "archer" },
      ],
      waves: [{
        spawns: [
          { type: "iron_knight", path: 0, count: 6, interval: 1.5, delay: 0.4 },
          { type: "magic_golem", path: 1, count: 6, interval: 1.5, delay: 0.7 },
        ],
      }],
    },

    /* STAGE 03: 引入 Barracks(士兵) 与 Cannon(炮台) — 4 大基础 Class 巩固多态 */
    {
      id: 3, code: "STAGE 03", short: "03·四大类", icon: "💣", concept: "4 Base Classes",
      hasEconomy: false, lockInWave: false, prepSeconds: 0, coreHp: 4, startGold: 0, waveStipend: 0,
      unlockedClasses: ["archer", "mage", "barracks", "cannon"],
      defaultClasses: makeDefaultClasses({
        archer: { primary: ["shot", "shot", "shot"] },
        mage: { primary: ["arcane", "arcane", "arcane"] },
        barracks: { primary: ["gear_shield", "gear_blade"] },
        cannon: { primary: ["shell", "shell"] },
      }),
      nekoTips: [
        { target: "#ide-tree", text: "架构师，四大基础兵种全部解锁：<strong>🏹弓箭、🔮法师、🛡️士兵营、💣重炮台</strong>！不同类实现同名攻击方法但行为截然不同，这就是<strong>多态</strong>。" },
        { canvasTarget: { kind: "pad", idx: 1 }, text: "36 只极速虫群与重甲铁骑来袭！<strong>点击地图拐角上的预设炮台</strong>，在右侧顶部操作台换出 <strong>🛡️士兵营</strong>、<strong>💣重炮台</strong> 与 <strong>🔮法师塔</strong>！" },
        { canvasTarget: { kind: "pad", idx: 1 }, text: "<strong>士兵营新功能</strong>：部署并选中<strong>🛡️士兵营</strong>后，直接<strong>点击绿色射程圈内任意位置</strong>，就能自由指定两名士兵的驻守拦截点！" },
      ],
      brief: "🐜 虫群海 + 重甲铁骑！部署 🛡️Barracks(拦怪) + 💣Cannon(物理群炮) + 🔮Mage(法伤破铁骑)",
      failFormula: "拐角放 1~2 座 🛡️Barracks 拦截聚怪 + 1~2 座 💣Cannon 清虫群 + 1 座 🔮Mage 清铁骑",
      winFormula: "四大基础 Class 多态协作：单体 / 法术 / 拦路 / 群伤各显神通！",
      paths: [[{ x: 40, y: 145 }, { x: 660, y: 145 }, { x: 660, y: 365 }, { x: 200, y: 365 }, { x: 200, y: 465 }, { x: 850, y: 465 }]],
      pads: [
        { id: 0, x: 300, y: 255, prebuilt: "archer" },
        { id: 1, x: 520, y: 255, prebuilt: "archer" },
        { id: 2, x: 420, y: 420, prebuilt: "archer" },
        { id: 3, x: 750, y: 260, prebuilt: "archer" },
      ],
      waves: [{
        spawns: [
          { type: "swarm", path: 0, count: 36, interval: 0.32, delay: 0.3 },
          { type: "iron_knight", path: 0, count: 6, interval: 1.8, delay: 1.8 },
          { type: "magic_golem", path: 0, count: 5, interval: 1.9, delay: 3.0 },
        ],
      }],
    },

    /* STAGE 04: 继承 I — Archer 子类 (速射/重狙/眩晕/贯穿) + Mage 子类 (雷电/烈焰/寒冰) */
    {
      id: 4, code: "STAGE 04", short: "04·继承I", icon: "🧬", concept: "继承: 弓 & 法子类",
      hasEconomy: false, lockInWave: false, prepSeconds: 0, coreHp: 4, startGold: 0, waveStipend: 0,
      unlockedClasses: [
        "archer", "rapid_archer", "sniper_archer", "stun_archer", "pierce_archer",
        "mage", "lightning_mage", "fire_mage", "ice_mage",
      ],
      defaultClasses: makeDefaultClasses({
        archer: { primary: ["shot", "shot", "shot"] },
        mage: { primary: ["arcane", "arcane", "arcane"] },
      }),
      nekoTips: [
        { target: "#ide-tree", text: "架构师，核心机制<strong>「继承 (Inheritance)」</strong>解锁！🏹弓箭派生出<strong>速射/重狙/眩晕/贯穿</strong>，🔮法师派生出<strong>雷电/烈焰/寒冰</strong>。所有子类默认共享父类攻击循环，并自带专属特技！" },
        { target: "#chip-palette", text: "本波敌人带有<strong>🛡️蓝盾（存在时减伤 50%）</strong>！把下方 <strong>⚡EMP 芯片</strong> 拖进父类 <strong>🏹弓箭</strong> 和 <strong>🔮法师</strong> 的攻击槽（旗下子类自动同步！），再点地图炮台升级换为强力子类！" },
        { target: "#ide-blueprint", text: "<strong>✨ 进阶知识点 · 方法重写 (Override)</strong>：像 <strong>🎯重狙弓</strong> 攻速较慢，不想浪费蓄力打 EMP？点选子类后点击 <strong>「✂️ 重写 on_fire()」</strong>，就能单独为它改成纯实弹，把破盾任务留给速射/法师！" },
      ],
      brief: "🧬 继承 super()：父类调好 ⚡EMP 破盾，再将高台换为 🏹Archer子类 & 🔮Mage子类(雷/火/冰)！",
      failFormula: "父类 on_fire 加上 ⚡EMP，高台换成 ❄️IceMage + ⚡LightningMage/🔥FireMage + 🎯SniperArcher + ⏩RapidArcher/🏹PierceArcher",
      winFormula: "class Sub(Parent): super().on_fire() 复用父类底座，unique_skill() 写出差异化特技！",
      paths: [
        [{ x: 40, y: 135 }, { x: 560, y: 135 }, { x: 700, y: 270 }, { x: 850, y: 270 }],
        [{ x: 40, y: 405 }, { x: 560, y: 405 }, { x: 700, y: 270 }, { x: 850, y: 270 }],
      ],
      pads: [
        { id: 0, x: 250, y: 195, prebuilt: "mage" },
        { id: 1, x: 465, y: 195, prebuilt: "mage" },
        { id: 2, x: 250, y: 345, prebuilt: "archer" },
        { id: 3, x: 465, y: 345, prebuilt: "archer" },
      ],
      waves: [{
        spawns: [
          { type: "shield_knight", path: 0, count: 7, interval: 1.2, delay: 0.3 },
          { type: "medic", path: 0, count: 1, interval: 3.4, delay: 2.0 },
          { type: "magic_golem", path: 1, count: 7, interval: 1.15, delay: 0.5 },
          { type: "runner", path: 1, count: 7, interval: 0.95, delay: 1.4 },
        ],
      }],
    },

    /* STAGE 05: 继承 II — 复习继承，解锁 Barracks 子类 (多兵/重盾/爆破) + Cannon 子类 (焦土/眩晕/集束) */
    {
      id: 5, code: "STAGE 05", short: "05·继承II", icon: "🏰", concept: "继承: 兵 & 炮子类",
      hasEconomy: false, lockInWave: false, prepSeconds: 0, coreHp: 4, startGold: 0, waveStipend: 0,
      unlockedClasses: [
        "archer", "rapid_archer", "sniper_archer", "stun_archer", "pierce_archer",
        "mage", "lightning_mage", "fire_mage", "ice_mage",
        "barracks", "legion_barracks", "fortress_barracks", "vanguard_barracks",
        "cannon", "lava_cannon", "quake_cannon", "cluster_cannon",
      ],
      defaultClasses: makeDefaultClasses({
        archer: { primary: ["emp", "shot", "shot"] },
        mage: { primary: ["emp", "arcane", "arcane"] },
        barracks: { primary: ["gear_shield", "gear_blade"] },
        cannon: { primary: ["shell", "shell"] },
      }),
      nekoTips: [
        { target: "#ide-tree", text: "架构师，完整 4×13 继承树已解锁！<strong>🛡️士兵营</strong>派生出<strong>👥3兵军团 / 🏰高血重盾 / 💥爆破先锋</strong>；<strong>💣重炮台</strong>派生出<strong>🌋焦土持续烧 / 💫范围眩晕 / 💥集束炮</strong>！" },
        { canvasTarget: { kind: "pad", idx: 0 }, text: "海量虫群与攻城巨兽同时压境！<strong>点击预设炮台</strong>在咽喉换上 <strong>🏰重盾营 + 👥多兵营</strong>（点绿圈内可调驻守点！），配 <strong>🌋焦土炮 / 💫震荡炮</strong> 与 <strong>🔥烈焰法</strong> 守住防线！" },
      ],
      brief: "🏰 继承复习：组合 🛡️兵营子类(多兵/重盾) + 💣炮台子类(焦土/眩晕/集束) + 🔮法师子类守住绞肉机！",
      failFormula: "咽喉放 🏰FortressBarracks + 👥LegionBarracks 扛怪，配 🌋LavaCannon / 💫QuakeCannon 清群，加 🔥FireMage / ⚡LightningMage 熔炼重甲",
      winFormula: "4 大父类 × 13 个子类完整继承树掌握！物伤/法伤建筑分工明晰！",
      paths: [[{ x: 40, y: 155 }, { x: 670, y: 155 }, { x: 670, y: 385 }, { x: 850, y: 385 }]],
      pads: [
        { id: 0, x: 225, y: 245, prebuilt: "barracks" },
        { id: 1, x: 390, y: 245, prebuilt: "cannon" },
        { id: 2, x: 555, y: 245, prebuilt: "barracks" },
        { id: 3, x: 555, y: 425, prebuilt: "cannon" },
        { id: 4, x: 390, y: 385, prebuilt: "mage" },
      ],
      waves: [{
        spawns: [
          { type: "swarm", path: 0, count: 20, interval: 0.44, delay: 0.3 },
          { type: "juggernaut", path: 0, count: 2, interval: 5.4, delay: 4.8 },
          { type: "shield_knight", path: 0, count: 5, interval: 1.6, delay: 2.2 },
          { type: "magic_golem", path: 0, count: 5, interval: 1.75, delay: 3.6 },
        ],
      }],
    },

    /* STAGE 06: 实战防线 I · 双线魔武要塞（中高难 · 120s 备战 · 递增波次军费 · 原价买/半价卖 · 支持联机） */
    {
      id: 6, code: "PROTOCOL 01", short: "06·防线I", icon: "🔒", concept: "防线 · 双线要塞",
      hasEconomy: true, lockInWave: true, prepSeconds: 120, coreHp: 5, startGold: 215,
      waveStipend: 105, waveStipends: [105, 125, 145, 175],
      unlockedClasses: [
        "archer", "rapid_archer", "sniper_archer", "stun_archer", "pierce_archer",
        "mage", "lightning_mage", "fire_mage", "ice_mage",
        "barracks", "legion_barracks", "fortress_barracks", "vanguard_barracks",
        "cannon", "lava_cannon", "quake_cannon", "cluster_cannon",
      ],
      defaultClasses: makeDefaultClasses({
        archer: { primary: ["shot", "shot", "shot"] },
        mage: { primary: ["arcane", "arcane", "arcane"] },
        barracks: { primary: ["gear_shield", "gear_blade"] },
        cannon: { primary: ["shell", "shell"] },
      }),
      nekoTips: [
        { target: "#hud-gold-wrap", text: "架构师，正式<strong>实战防线协议</strong>启动！每波拥有 <strong>120 秒备战</strong>、原价部署/半价拆除、开战后锁定；且<strong>每波发放的军费会逐波递增</strong>！" },
        { canvasTarget: { kind: "portal", idx: 0 }, text: "<strong>悬停每条路的红色 IN 入口</strong>，即可预览分路敌情！上路多紫晶魔偶与虫群（物理主攻），下路多铁骑、医疗与巨兽（法术 + 🎯重狙主攻），别忘在父类装备 <strong>⚡EMP</strong> 破蓝盾！" },
      ],
      brief: "🔒 双线要塞防线 (5波·递增军费) · 上路物理靶(魔偶/虫群) · 下路法术靶(铁骑/医疗/巨兽) · 悬停 IN 看分路！",
      failFormula: "上路 🌋LavaCannon/💥ClusterCannon + 👥LegionBarracks + 🏹PierceArcher · 下路 ⚡LightningMage + 🔥FireMage + 🎯SniperArcher + 🏰FortressBarracks",
      winFormula: "双线要塞防线大捷！物法分明 + 父类一键升级子类！",
      paths: [
        [{ x: 40, y: 115 }, { x: 480, y: 115 }, { x: 480, y: 195 }, { x: 850, y: 195 }],
        [{ x: 40, y: 425 }, { x: 480, y: 425 }, { x: 480, y: 345 }, { x: 850, y: 345 }],
      ],
      pads: [
        { id: 0, x: 230, y: 185, prebuilt: "archer" },
        { id: 1, x: 405, y: 185, prebuilt: null },
        { id: 2, x: 640, y: 125, prebuilt: null },
        { id: 3, x: 640, y: 270, prebuilt: null },
        { id: 4, x: 230, y: 355, prebuilt: "mage" },
        { id: 5, x: 405, y: 355, prebuilt: null },
        { id: 6, x: 640, y: 415, prebuilt: null },
      ],
      waves: [
        { spawns: [{ type: "swarm", path: 0, count: 18, interval: 0.45, delay: 0.4 }, { type: "iron_knight", path: 1, count: 6, interval: 1.35, delay: 0.6 }] },
        { spawns: [{ type: "magic_golem", path: 0, count: 7, interval: 1.35, delay: 0.4 }, { type: "shield_knight", path: 1, count: 8, interval: 1.25, delay: 0.6 }, { type: "medic", path: 1, count: 2, interval: 3.0, delay: 1.8 }] },
        { spawns: [{ type: "runner", path: 0, count: 12, interval: 0.72, delay: 0.4 }, { type: "juggernaut", path: 1, count: 2, interval: 3.5, delay: 1.0 }, { type: "iron_knight", path: 1, count: 7, interval: 1.3, delay: 1.6 }] },
        { spawns: [{ type: "magic_golem", path: 0, count: 7, interval: 1.25, delay: 0.4 }, { type: "swarm", path: 0, count: 26, interval: 0.35, delay: 0.9 }, { type: "shield_knight", path: 1, count: 10, interval: 1.15, delay: 0.6 }, { type: "medic", path: 1, count: 2, interval: 2.8, delay: 1.6 }] },
        { spawns: [{ type: "miniboss", path: 0, count: 1, interval: 1, delay: 0.7 }, { type: "miniboss", path: 1, count: 1, interval: 1, delay: 1.5 }, { type: "medic", path: 1, count: 2, interval: 2.8, delay: 2.0 }, { type: "swarm", path: 0, count: 24, interval: 0.36, delay: 1.2 }, { type: "juggernaut", path: 1, count: 2, interval: 3.6, delay: 2.8 }, { type: "iron_knight", path: 1, count: 9, interval: 1.15, delay: 2.0 }] },
      ],
    },

    /* STAGE 07: 终章防线 Ω · 三路巨龙炼狱（极难！不可轻易过关！递增军费 · 需物法分流+破盾+控场+点杀医疗+重盾扛BOSS） */
    {
      id: 7, code: "PROTOCOL Ω", short: "07·终章", icon: "🐲", concept: "终极炼狱 · 6波BOSS",
      hasEconomy: true, lockInWave: true, prepSeconds: 120, coreHp: 5, startGold: 235,
      waveStipend: 115, waveStipends: [115, 135, 160, 185, 215],
      unlockedClasses: [
        "archer", "rapid_archer", "sniper_archer", "stun_archer", "pierce_archer",
        "mage", "lightning_mage", "fire_mage", "ice_mage",
        "barracks", "legion_barracks", "fortress_barracks", "vanguard_barracks",
        "cannon", "lava_cannon", "quake_cannon", "cluster_cannon",
      ],
      defaultClasses: makeDefaultClasses({
        archer: { primary: ["shot", "shot", "shot"] },
        mage: { primary: ["arcane", "arcane", "arcane"] },
        barracks: { primary: ["gear_shield", "gear_blade"] },
        cannon: { primary: ["shell", "shell"] },
      }),
      nekoTips: [
        { target: "#hud-gold-wrap", text: "架构师，最终防线<strong>「三路巨龙炼狱」</strong>极度危险！军费将<strong>逐波递增（+115 ➜ +215）</strong>，请精打细算构建完整的 4 大类 × 子类联合防线！" },
        { canvasTarget: { kind: "portal", idx: 1 }, text: "上路物理靶、下路法术靶、中路医疗兵与第 6 波 <strong>🐲巨龙 Boss</strong>！悬停三个 <strong>IN 入口</strong> 查清分路，并在汇合口部署 <strong>🏰重盾营（自定义驻守点）+ ❄️寒冰法 + 🔥烈焰法 + 🎯重狙弓</strong>！" },
      ],
      brief: "🐲 终章炼狱 (6波·递增军费) · 上路物理/下路法术/中路Boss总攻 · 必须协同运用全套继承架构！",
      failFormula: "全父类配⚡EMP · 上路 🌋LavaCannon/💥ClusterCannon + 🏹PierceArcher · 下路 ⚡LightningMage + 🔥FireMage · 汇合口 🏰FortressBarracks + ❄️IceMage + 💫QuakeCannon + 🎯SniperArcher",
      winFormula: "🏆 恭喜征服终极炼狱！你已彻底掌握 def · class · inheritance · main() 架构思维！",
      paths: [
        [{ x: 40, y: 110 }, { x: 560, y: 110 }, { x: 740, y: 270 }, { x: 860, y: 270 }],
        [{ x: 40, y: 270 }, { x: 860, y: 270 }],
        [{ x: 40, y: 430 }, { x: 560, y: 430 }, { x: 740, y: 270 }, { x: 860, y: 270 }],
      ],
      pads: [
        { id: 0, x: 215, y: 185, prebuilt: "archer" },
        { id: 1, x: 435, y: 185, prebuilt: null },
        { id: 2, x: 215, y: 355, prebuilt: "mage" },
        { id: 3, x: 435, y: 355, prebuilt: null },
        { id: 4, x: 600, y: 190, prebuilt: null },
        { id: 5, x: 600, y: 350, prebuilt: null },
        { id: 6, x: 735, y: 175, prebuilt: null },
        { id: 7, x: 735, y: 365, prebuilt: null },
      ],
      waves: [
        { spawns: [{ type: "swarm", path: 0, count: 22, interval: 0.4, delay: 0.4 }, { type: "iron_knight", path: 2, count: 5, interval: 1.45, delay: 0.7 }] },
        { spawns: [{ type: "magic_golem", path: 0, count: 11, interval: 1.05, delay: 0.4 }, { type: "shielded", path: 1, count: 7, interval: 1.2, delay: 0.6 }, { type: "shield_knight", path: 2, count: 6, interval: 1.4, delay: 0.9 }] },
        { spawns: [{ type: "runner", path: 0, count: 12, interval: 0.7, delay: 0.4 }, { type: "medic", path: 1, count: 3, interval: 2.5, delay: 1.0 }, { type: "juggernaut", path: 1, count: 2, interval: 3.4, delay: 1.2 }, { type: "magic_golem", path: 0, count: 9, interval: 1.08, delay: 2.0 }] },
        { spawns: [{ type: "swarm", path: 0, count: 30, interval: 0.32, delay: 0.4 }, { type: "swarm", path: 2, count: 26, interval: 0.34, delay: 0.6 }, { type: "magic_golem", path: 0, count: 10, interval: 1.05, delay: 1.2 }, { type: "shield_knight", path: 2, count: 8, interval: 1.2, delay: 1.2 }, { type: "juggernaut", path: 1, count: 2, interval: 3.3, delay: 1.6 }, { type: "medic", path: 1, count: 2, interval: 2.8, delay: 2.0 }] },
        { spawns: [{ type: "miniboss", path: 0, count: 1, interval: 1, delay: 0.7 }, { type: "medic", path: 0, count: 2, interval: 2.6, delay: 1.3 }, { type: "miniboss", path: 2, count: 1, interval: 1, delay: 1.4 }, { type: "medic", path: 2, count: 2, interval: 2.6, delay: 2.0 }, { type: "magic_golem", path: 0, count: 11, interval: 1.0, delay: 1.4 }, { type: "shield_knight", path: 2, count: 8, interval: 1.15, delay: 1.8 }, { type: "runner", path: 1, count: 10, interval: 0.75, delay: 2.4 }] },
        { spawns: [{ type: "boss", path: 1, count: 1, interval: 1, delay: 1.0 }, { type: "medic", path: 1, count: 3, interval: 2.6, delay: 1.6 }, { type: "swarm", path: 0, count: 20, interval: 0.42, delay: 1.2 }, { type: "magic_golem", path: 0, count: 12, interval: 1.05, delay: 2.0 }, { type: "juggernaut", path: 2, count: 3, interval: 3.4, delay: 1.6 }, { type: "shield_knight", path: 2, count: 8, interval: 1.3, delay: 2.8 }] },
      ],
    },

    /* STAGE 08: PROTOCOL ∞ · 肉鸽无尽模式（每波三选一 OOP 事件钩子 / 父类词条强化 · 无限波次冲榜！） */
    {
      id: 8, code: "PROTOCOL ∞", short: "∞·肉鸽", icon: "∞", concept: "肉鸽无尽 · 三选一构筑",
      isEndless: true,
      hasEconomy: true, lockInWave: true, prepSeconds: 120, coreHp: 18, startGold: 240,
      waveStipend: 135,
      unlockedClasses: [
        "archer", "rapid_archer", "sniper_archer", "stun_archer", "pierce_archer",
        "mage", "lightning_mage", "fire_mage", "ice_mage",
        "barracks", "legion_barracks", "fortress_barracks", "vanguard_barracks",
        "cannon", "lava_cannon", "quake_cannon", "cluster_cannon",
      ],
      defaultClasses: makeDefaultClasses({
        archer: { primary: ["if_emp", "shot", "shot"] },
        mage: { primary: ["if_emp_arc", "arcane", "arcane"] },
        barracks: { primary: ["gear_shield", "gear_blade"] },
        cannon: { primary: ["shell", "shell"] },
      }),
      nekoTips: [
        { target: "#ide-blueprint", text: "欢迎进入 <strong>PROTOCOL ∞ · 无尽肉鸽协议</strong>！你可以自由组合 <strong>条件分支芯片 (if shield: emp())</strong>、<strong>目标锁定策略 (target_mode)</strong> 与 <strong>子类重写 (Override)</strong>！" },
        { target: "#btn-start-wave", text: "每守住 1 波都会弹出 <strong>「肉鸽协议三选一」</strong>（<code>@on_shield_break</code> 破盾连锁 / <code>@on_kill</code> 击杀超频 / 父类增幅 / 炮台扩容），每 3 波精英双压、每 5 波巨龙来袭，看看你的架构能撑到第几波！" },
      ],
      brief: "∞ 无尽肉鸽：每波三选一 OOP 事件钩子与强化词条，冲击你的最高波次纪录！",
      failFormula: "善用 🔀条件分支芯片 + target_mode 寻敌策略 + 肉鸽事件钩子构筑联动流派！",
      winFormula: "∞ 架构无极限！",
      paths: [
        [{ x: 40, y: 110 }, { x: 560, y: 110 }, { x: 740, y: 270 }, { x: 860, y: 270 }],
        [{ x: 40, y: 270 }, { x: 860, y: 270 }],
        [{ x: 40, y: 430 }, { x: 560, y: 430 }, { x: 740, y: 270 }, { x: 860, y: 270 }],
      ],
      pads: [
        { id: 0, x: 215, y: 185, prebuilt: "archer" },
        { id: 1, x: 435, y: 185, prebuilt: null },
        { id: 2, x: 215, y: 355, prebuilt: "mage" },
        { id: 3, x: 435, y: 355, prebuilt: null },
        { id: 4, x: 600, y: 190, prebuilt: null },
        { id: 5, x: 600, y: 350, prebuilt: null },
        { id: 6, x: 735, y: 175, prebuilt: null },
        { id: 7, x: 735, y: 365, prebuilt: null },
      ],
      waves: [generateEndlessWave(0), generateEndlessWave(1)],
    },
  ];

  /* ===== PRTS 自动代打最优 OOP 示范方案（覆盖全 7 关，失败 3 次后玩家可随时开启观摩通关） ===== */
  const PRTS_PLANS = {
    1: {
      0: [
        { op: "say", msg: "🤖 AUTO-PILOT: 第 1 关函数 on_fire = [⚡EMP][🔫][🔫] 已就绪，直接启动防线！" },
      ],
    },
    2: {
      0: [
        { op: "deploy", padId: 0, classId: "mage", msg: "🤖 AUTO-PILOT: 上路是重甲铁骑，高台 #1 切换为 🔮法师塔(magic 无视物甲)" },
        { op: "deploy", padId: 1, classId: "mage", msg: "🤖 AUTO-PILOT: 高台 #2 切换为 🔮法师塔，下路保留 🏹弓箭塔 克制紫晶魔偶" },
      ],
    },
    3: {
      0: [
        { op: "deploy", padId: 0, classId: "barracks", msg: "🤖 AUTO-PILOT: 高台 #1 部署 🛡️士兵营，派兵聚拢极速虫群" },
        { op: "deploy", padId: 1, classId: "cannon", msg: "🤖 AUTO-PILOT: 高台 #2 部署 💣重炮台，物理高爆清扫聚堆虫群" },
        { op: "deploy", padId: 2, classId: "mage", msg: "🤖 AUTO-PILOT: 高台 #3 部署 🔮法师塔，专克重甲铁骑" },
        { op: "deploy", padId: 3, classId: "cannon", msg: "🤖 AUTO-PILOT: 高台 #4 追加 💣重炮台 覆盖下段拐角！" },
      ],
    },
    4: {
      0: [
        { op: "setClass", classId: "archer", primary: ["emp", "shot", "shot"], msg: "🤖 AUTO-PILOT: 修改父类 Archer.on_fire 加入 ⚡EMP —— 全部弓箭子类同步破盾！" },
        { op: "setClass", classId: "mage", primary: ["emp", "arcane", "arcane"], msg: "🤖 AUTO-PILOT: 修改父类 Mage.on_fire 加入 ⚡EMP —— 全部法师子类同步破盾！" },
        { op: "deploy", padId: 0, classId: "ice_mage", msg: "🤖 AUTO-PILOT: 高台 #1 升级 ❄️寒冰法（50%范围减速）" },
        { op: "deploy", padId: 1, classId: "lightning_mage", msg: "🤖 AUTO-PILOT: 高台 #2 升级 ⚡雷电法（连锁闪电4敌）" },
        { op: "deploy", padId: 2, classId: "sniper_archer", msg: "🤖 AUTO-PILOT: 高台 #3 升级 🎯重狙弓（超远点杀医疗兵）" },
        { op: "deploy", padId: 3, classId: "pierce_archer", msg: "🤖 AUTO-PILOT: 高台 #4 升级 🏹贯穿弓（贯穿流血清魔偶）" },
      ],
    },
    5: {
      0: [
        { op: "setClass", classId: "barracks", primary: ["gear_shield", "gear_emp"], msg: "🤖 AUTO-PILOT: 父类 Barracks.on_fire 配装 铁盾+电刃（全部兵营子类继承近战破盾！）" },
        { op: "deploy", padId: 0, classId: "legion_barracks", msg: "🤖 AUTO-PILOT: 高台 #1 切换 👥多兵营 3兵拦截虫海" },
        { op: "rally", padId: 0, x: 300, y: 155, msg: "🤖 AUTO-PILOT: 调整 #1 多兵营集结点至 (300,155) 进入集束炮火力网" },
        { op: "deploy", padId: 1, classId: "cluster_cannon", msg: "🤖 AUTO-PILOT: 高台 #2 切换 💥集束炮 瞬间蒸发虫群海" },
        { op: "deploy", padId: 2, classId: "fortress_barracks", msg: "🤖 AUTO-PILOT: 高台 #3 切换 🏰重盾营 硬扛攻城巨兽" },
        { op: "rally", padId: 2, x: 670, y: 270, msg: "🤖 AUTO-PILOT: 调整 #3 重盾营集结点至拐角竖道 (670,270)，配合震荡炮+火法集火" },
        { op: "deploy", padId: 3, classId: "quake_cannon", msg: "🤖 AUTO-PILOT: 高台 #4 切换 💫震荡炮 范围眩晕控场" },
        { op: "deploy", padId: 4, classId: "fire_mage", msg: "🤖 AUTO-PILOT: 高台 #5 切换 🔥烈焰法 灼烧融化重甲与巨兽！" },
      ],
    },
    6: {
      0: [
        { op: "deploy", padId: 1, classId: "lava_cannon", msg: "🤖 AUTO-PILOT: 上路高台 #2 部署 🌋焦土炮 清扫首波虫群" },
        { op: "deploy", padId: 5, classId: "lightning_mage", msg: "🤖 AUTO-PILOT: 下路高台 #6 部署 ⚡雷电法 击穿重甲铁骑" },
      ],
      1: [
        { op: "setClass", classId: "mage", primary: ["emp", "arcane", "arcane"], msg: "🤖 AUTO-PILOT: 第 2 波圣盾铁骑来袭！父类 Mage 装入 ⚡EMP 破盾" },
        { op: "setClass", classId: "archer", primary: ["emp", "shot", "shot"], msg: "🤖 AUTO-PILOT: 父类 Archer 装入 ⚡EMP 同步破盾" },
        { op: "deploy", padId: 3, classId: "sniper_archer", msg: "🤖 AUTO-PILOT: 中路高台 #4 部署 🎯重狙弓 优先点杀医疗兵" },
      ],
      2: [
        { op: "deploy", padId: 6, classId: "fortress_barracks", msg: "🤖 AUTO-PILOT: 下路高台 #7 部署 🏰重盾营 拦截攻城巨兽" },
        { op: "rally", padId: 6, x: 560, y: 345, msg: "🤖 AUTO-PILOT: 拉回 #7 重盾营集结点至 (560,345)，进入下路雷法+重狙交叉火力圈" },
        { op: "deploy", padId: 2, classId: "legion_barracks", msg: "🤖 AUTO-PILOT: 上路高台 #3 部署 👥多兵营 拦住极速疾行者" },
        { op: "rally", padId: 2, x: 560, y: 195, msg: "🤖 AUTO-PILOT: 拉回 #3 多兵营集结点至 (560,195)，配合上路焦土炮交叉输出" },
      ],
      3: [
        { op: "sell", padId: 0, msg: "🤖 AUTO-PILOT: 拆除基础弓箭塔 #1 腾出高台升级子类" },
        { op: "deploy", padId: 0, classId: "pierce_archer", msg: "🤖 AUTO-PILOT: 高台 #1 部署 🏹贯穿弓 速清魔偶与虫群" },
        { op: "override", classId: "pierce_archer", primary: ["shot", "shot", "shot"], msg: "🤖 AUTO-PILOT: ✂️ 方法重写(Override) PierceArcher.on_fire() 为纯实弹！上路魔偶无蓝盾，破盾交给中路重狙" },
        { op: "sell", padId: 4, msg: "🤖 AUTO-PILOT: 拆除基础法师塔 #5 准备升级烈焰法" },
        { op: "deploy", padId: 4, classId: "fire_mage", msg: "🤖 AUTO-PILOT: 高台 #5 部署 🔥烈焰法 融化下路重甲大军" },
      ],
      4: [
        { op: "setClass", classId: "cannon", primary: ["emp_shell", "shell"], msg: "🤖 AUTO-PILOT: 最终波双精英统帅！炮台父类加装 🌀EMP炮，全线迎战！" },
      ],
    },
    7: {
      0: [
        { op: "deploy", padId: 1, classId: "lava_cannon", msg: "🤖 AUTO-PILOT: 上路高台 #2 部署 🌋焦土炮 清扫首波虫群" },
        { op: "deploy", padId: 3, classId: "lightning_mage", msg: "🤖 AUTO-PILOT: 下路高台 #4 部署 ⚡雷电法 击穿铁骑" },
      ],
      1: [
        { op: "setClass", classId: "archer", primary: ["emp", "shot", "shot"], msg: "🤖 AUTO-PILOT: 蓝盾敌军来袭！父类 Archer 装入 ⚡EMP" },
        { op: "setClass", classId: "mage", primary: ["emp", "arcane", "arcane"], msg: "🤖 AUTO-PILOT: 父类 Mage 装入 ⚡EMP，全法师子类同步破盾" },
        { op: "setClass", classId: "cannon", primary: ["emp_shell", "shell"], msg: "🤖 AUTO-PILOT: 父类 Cannon 装入 🌀EMP炮 范围破盾" },
        { op: "deploy", padId: 4, classId: "sniper_archer", msg: "🤖 AUTO-PILOT: 高台 #5 部署 🎯重狙弓 远距离点杀中路医疗兵" },
        { op: "deploy", padId: 5, classId: "fire_mage", msg: "🤖 AUTO-PILOT: 高台 #6 部署 🔥烈焰法 覆盖中下两路持续灼烧" },
      ],
      2: [
        { op: "deploy", padId: 6, classId: "fortress_barracks", msg: "🤖 AUTO-PILOT: 汇合口 #7 部署 🏰重盾营 筑起铁壁防线" },
        { op: "rally", padId: 6, x: 740, y: 270, msg: "🤖 AUTO-PILOT: 🚩 关键战术：将 #7 重盾营驻守点移至三路总汇合口 (740,270) 死守中路 Boss！" },
      ],
      3: [
        { op: "deploy", padId: 7, classId: "ice_mage", msg: "🤖 AUTO-PILOT: 汇合口 #8 部署 ❄️寒冰法 铺开 50% 减速领域" },
        { op: "sell", padId: 0, msg: "🤖 AUTO-PILOT: 拆除上路基础弓箭塔 #1" },
        { op: "deploy", padId: 0, classId: "cluster_cannon", msg: "🤖 AUTO-PILOT: 高台 #1 部署 💥集束炮 瞬间蒸发上路虫群与魔偶" },
        { op: "override", classId: "cluster_cannon", primary: ["shell", "shell"], msg: "🤖 AUTO-PILOT: ✂️ 方法重写(Override) ClusterCannon.on_fire() 为双高爆弹！上路魔偶无蓝盾，全力物理清屏" },
      ],
      4: [
        { op: "sell", padId: 2, msg: "🤖 AUTO-PILOT: 拆除下路基础法师塔 #3" },
        { op: "deploy", padId: 2, classId: "fire_mage", msg: "🤖 AUTO-PILOT: 高台 #3 部署双 🔥烈焰法 融化双路精英统帅" },
        { op: "override", classId: "fire_mage", primary: ["arcane", "arcane", "arcane"], msg: "🤖 AUTO-PILOT: ✂️ 方法重写(Override) FireMage.on_fire() 为纯奥弹灼烧！破盾交给雷电法与寒冰法" },
      ],
      5: [
        { op: "setClass", classId: "barracks", primary: ["gear_shield", "gear_emp"], msg: "🤖 AUTO-PILOT: 最终波 🐲巨龙 Boss 总攻！兵营父类配装铁盾+电刃" },
        { op: "sell", padId: 1, msg: "🤖 AUTO-PILOT: 升级上路 #2 炮台为强控震荡炮" },
        { op: "deploy", padId: 1, classId: "quake_cannon", msg: "🤖 AUTO-PILOT: 高台 #2 部署 💫震荡炮 群体眩晕锁死巨龙，发起决战！" },
      ],
    },
  };

  window.BALANCE_CONFIG = BALANCE_CONFIG;
  window.CHIPS = CHIPS;
  window.TARGET_MODES = TARGET_MODES;
  window.ROGUELIKE_AUGMENTS = ROGUELIKE_AUGMENTS;
  window.generateEndlessWave = generateEndlessWave;
  window.BASE_CLASSES = BASE_CLASSES;
  window.CLASS_SCHEMAS = CLASS_SCHEMAS;
  window.ENEMY_TYPES = ENEMY_TYPES;
  window.STAGES = STAGES;
  window.PRTS_PLANS = PRTS_PLANS;
})();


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


/* ============================================================================
 * CODE: PROTOCOL — 确定性伪随机、逐波加密检查点核验 & 整局回放防作弊核心
 * 同时兼容浏览器 (window.ReplayKit)、Node.js (module.exports) 与 Cloudflare Workers
 * ============================================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ReplayKit = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this), function () {
  const FIXED_DT = 0.04; // 25Hz fixed physics tick (matches TDEngine.startLoop & balance_test.js)
  const MAX_CORE_HP_CAP = 25;
  const PATCH_DMG_INC = 0.15; // 备战补丁每次永久加算 +15%
  const TOKEN_PREFIX = "CP1.";
  const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /* ===== Deterministic 32-bit PRNG (Mulberry32) ===== */
  function mixSeed(seed, a, b) {
    let h = (seed | 0) ^ Math.imul((a | 0) + 1, 0x9e3779b1) ^ Math.imul((b | 0) + 1, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rollDraftChoices(pool, seed, waveNum, rerolls) {
    const arr = (pool || []).slice();
    const rng = mulberry32(mixSeed(seed, waveNum, rerolls));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr.slice(0, 3);
  }

  /* ===== Base64URL Encode / Decode (UTF-8 safe, Browser + Node + Worker) ===== */
  function toBase64Url(str) {
    let b64;
    if (typeof Buffer !== "undefined") {
      b64 = Buffer.from(str, "utf8").toString("base64");
    } else {
      const bytes = new TextEncoder().encode(str);
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function fromBase64Url(b64url) {
    let b64 = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    if (typeof Buffer !== "undefined") {
      return Buffer.from(b64, "base64").toString("utf8");
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function encodeReplay(payload) {
    return TOKEN_PREFIX + toBase64Url(JSON.stringify(payload));
  }

  function decodeReplay(token) {
    if (typeof token === "object" && token !== null) return token;
    const raw = String(token || "").trim();
    if (!raw.startsWith(TOKEN_PREFIX) || raw.length > 65536) {
      throw new Error("回放码格式错误或长度超限");
    }
    const json = fromBase64Url(raw.slice(TOKEN_PREFIX.length));
    const obj = JSON.parse(json);
    if (!obj || typeof obj !== "object" || obj.v !== 1 || !Number.isInteger(obj.s) || obj.s <= 0 || !Array.isArray(obj.w)) {
      throw new Error("回放码数据结构不合法");
    }
    return obj;
  }

  function getBaseFamily(classId, CLASS_SCHEMAS) {
    const sch = hasOwn(CLASS_SCHEMAS, classId) ? CLASS_SCHEMAS[classId] : null;
    return sch && sch.parent ? sch.parent : classId;
  }

  function cloneCleanClasses(src, BASE_CLASSES, CLASS_SCHEMAS, CHIPS, TARGET_MODES, stageId, unlockedSet) {
    const validTargets = new Set((TARGET_MODES || []).map((m) => m.id));
    const classes = Object.create(null);
    if (!src || typeof src !== "object") throw new Error("缺失兵种蓝图配置");

    for (const [cid, val] of Object.entries(src)) {
      if (FORBIDDEN_KEYS.has(cid) || !hasOwn(CLASS_SCHEMAS, cid) || !unlockedSet.has(cid)) {
        throw new Error(`非法兵种类配置: ${cid}`);
      }
      const sch = CLASS_SCHEMAS[cid];
      const pSch = sch.parent ? CLASS_SCHEMAS[sch.parent] : sch;
      const slotsCount = pSch.primaryMethod.slots;
      const palette = pSch.primaryMethod.chipPalette || [];
      const arr = val && Array.isArray(val.p) ? val.p : (val && Array.isArray(val.primary) ? val.primary : null);
      if (!arr || arr.length !== slotsCount) {
        throw new Error(`非法槽位数组: ${cid}`);
      }
      const cleaned = arr.map((chipId) => {
        if (chipId === null || chipId === undefined) return null;
        if (typeof chipId !== "string" || !palette.includes(chipId)) {
          throw new Error(`非法芯片 ${String(chipId)} 装入 ${cid}`);
        }
        const cObj = hasOwn(CHIPS, chipId) ? CHIPS[chipId] : null;
        if (!cObj || (cObj.minStage && cObj.minStage > stageId)) {
          throw new Error(`未解锁芯片 ${chipId}`);
        }
        return chipId;
      });
      const entry = { primary: cleaned };
      const tm = val.t || val.targetMode;
      if (tm !== undefined && tm !== null) {
        if (typeof tm !== "string" || !validTargets.has(tm)) {
          throw new Error(`非法寻敌策略: ${String(tm)}`);
        }
        entry.targetMode = tm;
      }
      classes[cid] = entry;
    }

    // Ensure all 4 base classes exist
    for (const bid of BASE_CLASSES) {
      if (!hasOwn(classes, bid)) {
        throw new Error(`缺少基础父类配置: ${bid}`);
      }
    }
    return classes;
  }

  function exportCompactClasses(classes) {
    const out = {};
    for (const [cid, val] of Object.entries(classes || {})) {
      if (!val || !Array.isArray(val.primary)) continue;
      out[cid] = { p: [...val.primary] };
      if (val.targetMode) out[cid].t = val.targetMode;
    }
    return out;
  }

  function makeInitialCheckpoint(env, seed, sid, nowMs) {
    const baseStage = env.STAGES.find((s) => s.id === 8);
    const defaultCls = {};
    env.BASE_CLASSES.forEach((cid) => {
      const sch = env.CLASS_SCHEMAS[cid];
      const src = baseStage.defaultClasses[cid] || { primary: [] };
      defaultCls[cid] = {
        p: Array.from({ length: sch.primaryMethod.slots }, (_, i) => src.primary[i] || null),
      };
    });
    const pads = baseStage.pads.map((p) => ({
      id: p.id,
      c: p.prebuilt || null,
      r: null,
    }));
    return {
      v: 2,
      sid,
      s: seed,
      iat: nowMs,
      la: nowMs,
      w: 0,
      hp: baseStage.coreHp || 18,
      g: baseStage.startGold || 240,
      pc: 0,
      pk: 0,
      ts: 0, // total simulated combat seconds verified so far
      rb: {
        shieldBreakArc: 0,
        killHasteBonus: 0,
        executeBonus: 0,
        allDmgMul: 1,
        archerDmgMul: 1,
        mageDmgMul: 1,
        barracksHpMul: 1,
        cannonCapBonus: 0,
        empOverloadBonus: 0,
      },
      pads,
      cls: defaultCls,
      wt: [], // wave timing telemetry [{w, sim, real}]
    };
  }

  /* ===== Authoritative Single-Wave Checkpoint Verifier (Used by Cloudflare Worker) ===== */
  function verifySingleWaveCheckpoint(cp, waveAction, env) {
    const {
      STAGES,
      BASE_CLASSES,
      CLASS_SCHEMAS,
      CHIPS,
      TARGET_MODES,
      ROGUELIKE_AUGMENTS,
      generateEndlessWave,
      TDEngine,
      fakeCanvas,
    } = env;

    if (!cp || cp.v !== 2 || !Number.isInteger(cp.w) || cp.w < 0 || cp.w >= 200) {
      throw new Error("检查点波次状态异常");
    }
    if (!Number.isInteger(cp.s) || cp.s <= 0 || !Number.isInteger(cp.hp) || cp.hp <= 0 || cp.hp > MAX_CORE_HP_CAP) {
      throw new Error("检查点生命或种子异常");
    }
    if (!Number.isInteger(cp.g) || cp.g < 0 || !Number.isInteger(cp.pc) || cp.pc < 0) {
      throw new Error("检查点军费状态异常");
    }

    const baseStage = STAGES.find((s) => s.id === 8);
    const unlockedSet = new Set(baseStage.unlockedClasses || []);
    const wIdx = cp.w;

    // Build wave list up to wIdx + 1
    const waves = [];
    for (let i = 0; i <= wIdx + 1; i++) waves.push(generateEndlessWave(i));

    const stage = {
      ...baseStage,
      pads: baseStage.pads.map((p) => ({ ...p, prebuilt: null })),
      waves,
    };

    let classes = cloneCleanClasses(cp.cls, BASE_CLASSES, CLASS_SCHEMAS, CHIPS, TARGET_MODES, stage.id, unlockedSet);
    const engine = new TDEngine(fakeCanvas, { headless: true });
    engine.loadStage(stage, classes, null);
    engine.coreHp = cp.hp;
    engine.rogueBuffs = { ...engine.makeDefaultRogueBuffs(), ...(cp.rb || {}) };

    // Restore exact authoritative pads from signed checkpoint
    for (const sp of cp.pads || []) {
      if (sp.c) {
        engine.deployOnPad(sp.id, sp.c, true);
        if (sp.r && Array.isArray(sp.r) && sp.r.length === 2) {
          engine.setBarracksRally(sp.id, sp.r[0], sp.r[1], true);
        }
      }
    }

    let gold = cp.g;
    let patchCount = cp.pc;

    const rec = waveAction || {};
    const prep = Array.isArray(rec.pr) ? rec.pr : [];
    if (prep.length > 60) throw new Error("单波备战操作数超限");

    // 1. Validate & execute prep actions
    for (const act of prep) {
      if (!Array.isArray(act) || act.length === 0 || typeof act[0] !== "string") {
        throw new Error("非法备战操作格式");
      }
      const op = act[0];
      if (op === "d") {
        if (act.length !== 3) throw new Error("部署指令参数数量错误");
        const padId = act[1];
        const cid = act[2];
        if (!Number.isInteger(padId) || typeof cid !== "string" || FORBIDDEN_KEYS.has(cid) || !hasOwn(CLASS_SCHEMAS, cid) || !unlockedSet.has(cid)) {
          throw new Error(`第 ${wIdx + 1} 波非法部署参数`);
        }
        const pad = engine.pads.find((p) => p.id === padId);
        const sch = CLASS_SCHEMAS[cid];
        if (!pad || pad.tower) throw new Error(`第 ${wIdx + 1} 波高台 #${padId} 不可部署`);
        if (gold < sch.cost) throw new Error(`第 ${wIdx + 1} 波军费不足部署 ${cid} (${gold} < ${sch.cost})`);
        gold -= sch.cost;
        engine.deployOnPad(padId, cid, true);
      } else if (op === "s") {
        if (act.length !== 2 || !Number.isInteger(act[1])) throw new Error("卖出指令参数错误");
        const pad = engine.pads.find((p) => p.id === act[1]);
        if (!pad || !pad.tower) throw new Error(`第 ${wIdx + 1} 波无法卖出空高台 #${act[1]}`);
        const val = Math.round(CLASS_SCHEMAS[pad.tower.classId].cost * 0.5);
        engine.sellOnPad(act[1]);
        gold += val;
      } else if (op === "r") {
        if (act.length !== 4 || !Number.isInteger(act[1])) throw new Error("驻守指令参数错误");
        const rx = Number(act[2]);
        const ry = Number(act[3]);
        if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx < 0 || rx > 900 || ry < 0 || ry > 540) {
          throw new Error("驻守坐标越界");
        }
        if (!engine.setBarracksRally(act[1], rx, ry, true)) {
          throw new Error(`第 ${wIdx + 1} 波高台 #${act[1]} 非兵营不可调驻守`);
        }
      } else if (op === "p") {
        const cost = 120 + patchCount * 40;
        if (gold < cost) throw new Error(`第 ${wIdx + 1} 波军费不足买补丁 (${gold} < ${cost})`);
        gold -= cost;
        patchCount++;
        engine.rogueBuffs.allDmgMul = +((engine.rogueBuffs.allDmgMul || 1) + PATCH_DMG_INC).toFixed(3);
      } else if (op === "h") {
        if (gold < 180 || engine.coreHp >= MAX_CORE_HP_CAP) {
          throw new Error(`第 ${wIdx + 1} 波不可修复核心 (gold=${gold}, hp=${engine.coreHp})`);
        }
        gold -= 180;
        engine.coreHp = Math.min(MAX_CORE_HP_CAP, engine.coreHp + 1);
      } else {
        throw new Error(`未知备战指令: ${op}`);
      }
    }

    // 2. Apply & validate committed class config
    if (rec.c) {
      classes = cloneCleanClasses(rec.c, BASE_CLASSES, CLASS_SCHEMAS, CHIPS, TARGET_MODES, stage.id, unlockedSet);
    }
    engine.syncConfig(classes, "ALL");

    // 3. Authoritative deterministic simulation of ONLY Wave wIdx
    engine.startWave(wIdx);
    let steps = 0;
    while (engine.waveActive && !engine.ended && steps < 9000) {
      engine.update(FIXED_DT, FIXED_DT);
      steps++;
    }
    if (steps >= 9000) throw new Error(`第 ${wIdx + 1} 波模拟超时`);
    const waveSimSec = +(steps * FIXED_DT).toFixed(2);
    const cleared = !engine.ended && engine.coreHp > 0;
    if (!cleared) {
      return { cleared: false, waveNum: wIdx + 1, waveSimSec, hpAfter: engine.coreHp };
    }

    // 4. Grant stipend & replay deterministic draft choices
    gold += 125 + wIdx * 18;
    const dr = Array.isArray(rec.dr) ? rec.dr : [];
    if (dr.length > 20) throw new Error("单波抽卡操作数超限");

    let rerolls = 0;
    const picked = new Set();
    let choices = rollDraftChoices(ROGUELIKE_AUGMENTS, cp.s, wIdx + 1, rerolls);
    const picksAdded = [];

    for (const dAct of dr) {
      if (!Array.isArray(dAct) || dAct.length === 0 || typeof dAct[0] !== "string") {
        throw new Error("非法抽卡操作格式");
      }
      if (dAct[0] === "rr") {
        if (picked.size > 0) throw new Error("选卡后禁止刷新");
        const rrCost = 60 + rerolls * 30;
        if (gold < rrCost) throw new Error(`军费不足刷新 (${gold} < ${rrCost})`);
        gold -= rrCost;
        rerolls++;
        choices = rollDraftChoices(ROGUELIKE_AUGMENTS, cp.s, wIdx + 1, rerolls);
      } else if (dAct[0] === "pk") {
        const idx = dAct[1];
        if (!Number.isInteger(idx) || idx < 0 || idx >= choices.length || picked.has(idx)) {
          throw new Error(`非法选卡索引: ${String(idx)}`);
        }
        if (picked.size > 0) {
          const extraCost = picked.size === 1 ? 160 : 240;
          if (gold < extraCost) throw new Error(`军费不足加购协议 (${gold} < ${extraCost})`);
          gold -= extraCost;
        }
        picked.add(idx);
        const aug = choices[idx];
        aug.apply(engine.rogueBuffs, {
          grantSupply: (goldAmt, hpAmt) => {
            gold += goldAmt;
            engine.coreHp = Math.min(MAX_CORE_HP_CAP, engine.coreHp + hpAmt);
          },
        });
        picksAdded.push(aug.code);
      } else {
        throw new Error(`未知抽卡指令: ${dAct[0]}`);
      }
    }

    if (picked.size === 0) {
      throw new Error(`第 ${wIdx + 1} 波通关后必须完成至少 1 次三选一协议`);
    }

    const nextPads = engine.pads.map((p) => ({
      id: p.id,
      c: p.tower ? p.tower.classId : null,
      r: p.tower && p.tower.rally ? [Math.round(p.tower.rally.x), Math.round(p.tower.rally.y)] : null,
    }));

    const nextCp = {
      v: 2,
      sid: cp.sid,
      s: cp.s,
      iat: cp.iat,
      la: cp.la, // caller updates la = Date.now()
      w: wIdx + 1,
      hp: engine.coreHp,
      g: gold,
      pc: patchCount,
      pk: (cp.pk || 0) + picksAdded.length,
      ts: +((cp.ts || 0) + waveSimSec).toFixed(2),
      rb: { ...engine.rogueBuffs },
      pads: nextPads,
      cls: exportCompactClasses(classes),
      wt: Array.isArray(cp.wt) ? cp.wt.slice(-24) : [],
    };

    return { cleared: true, waveNum: wIdx + 1, waveSimSec, nextCp, picksAdded };
  }

  /* ===== Full-Run Offline Replay Verifier (Local verify_replay.js & Local Mode) ===== */
  function verifyEndlessReplay(tokenOrObj, env) {
    let payload;
    try {
      payload = decodeReplay(tokenOrObj);
    } catch (err) {
      return { ok: false, error: err.message, verifiedWaves: 0, tampered: true };
    }
    if (payload.w.length === 0 || payload.w.length > 200) {
      return { ok: false, error: "波次记录数量超出合法范围 (1~200)", verifiedWaves: 0, tampered: true };
    }

    let cp = makeInitialCheckpoint(env, payload.s, "local", 0);
    let verifiedWaves = 0;
    const picks = [];
    const waveLog = [];

    try {
      for (let wIdx = 0; wIdx < payload.w.length; wIdx++) {
        const rec = payload.w[wIdx] || {};
        // Last recorded wave may be the wave the player died on (no draft pick)
        const isLast = wIdx === payload.w.length - 1;
        const hasDraft = Array.isArray(rec.dr) && rec.dr.length > 0;

        if (!hasDraft && isLast) {
          // Run combat only to check whether player died or stopped here
          const testRec = { pr: rec.pr, c: rec.c, dr: [["pk", 0]] };
          const r = verifySingleWaveCheckpoint(cp, testRec, env);
          if (!r.cleared) {
            waveLog.push({ wave: wIdx + 1, cleared: false, hpAfter: r.hpAfter, simSec: r.waveSimSec });
            break;
          }
          // Cleared last wave without draft
          verifiedWaves = wIdx + 1;
          cp = r.nextCp;
          waveLog.push({ wave: wIdx + 1, cleared: true, hpAfter: cp.hp, simSec: r.waveSimSec });
          break;
        }

        const r = verifySingleWaveCheckpoint(cp, rec, env);
        if (!r.cleared) {
          waveLog.push({ wave: wIdx + 1, cleared: false, hpAfter: r.hpAfter, simSec: r.waveSimSec });
          break;
        }
        verifiedWaves = wIdx + 1;
        cp = r.nextCp;
        picks.push(...r.picksAdded);
        waveLog.push({ wave: wIdx + 1, cleared: true, hpAfter: cp.hp, simSec: r.waveSimSec });
      }
    } catch (err) {
      return {
        ok: false,
        error: err.message,
        verifiedWaves,
        claimedWaves: typeof payload.cw === "number" ? payload.cw : null,
        tampered: true,
        waveLog,
      };
    }

    const claimedWaves = typeof payload.cw === "number" ? payload.cw : null;
    const tampered = claimedWaves !== null && claimedWaves !== verifiedWaves;
    const towers = (cp.pads || []).filter((p) => p.c).map((p) => p.c);

    return {
      ok: !tampered,
      error: tampered ? `声称通关 ${claimedWaves} 波，但官方引擎实测仅守住 ${verifiedWaves} 波（疑似改参数）` : null,
      verifiedWaves,
      claimedWaves,
      tampered,
      finalCoreHp: cp.hp,
      finalGold: cp.g,
      patchCount: cp.pc,
      picks,
      towers,
      seed: payload.s,
      waveLog,
    };
  }

  return {
    FIXED_DT,
    MAX_CORE_HP_CAP,
    PATCH_DMG_INC,
    TOKEN_PREFIX,
    mixSeed,
    mulberry32,
    rollDraftChoices,
    encodeReplay,
    decodeReplay,
    makeInitialCheckpoint,
    verifySingleWaveCheckpoint,
    verifyEndlessReplay,
  };
});


/* ============================================================================
 * CODE: PROTOCOL — 零信任防作弊 Cloudflare Worker 裁判（V2 逐波 HMAC 签名检查点）
 *
 * 五层防线（即使攻击者看完整个开源仓库也无法伪造）：
 *   1. 256-bit HMAC 密钥自动生成并仅存于私有 LB_KV (_hmac_secret_v1)，仓库零密钥
 *   2. 服务端签发真随机 seed 与单次会话 sid (/api/session/start)，堵死离线刷神图种子
 *   3. 逐波服务端权威重演 (/api/wave)：绝不信浏览器传来的血量/军费/伤害/波次，
 *      每波仅在云端跑 1 波物理 (~2-8ms CPU，完全贴合免费版 CPU 限制) 并签发新检查点
 *   4. 最小真实耗时反外挂校验：每波实耗时间 >= waveSimSec / 2.25（游戏最高 2× 速），
 *      堵死离线脚本 1 秒刷穿 10 波
 *   5. 仅单次使用 sid 提交 (/api/submit) + 严苛防 XSS/原型污染 + 联系方式仅存私有 KV
 * ============================================================================ */
const ReplayKit = globalThis.ReplayKit;

const BOUNTY_WAVES = [
  { id: "bounty_w10", wave: 10, prize: "🧋 蜜桃四季春 × 1 杯" },
];

const MAX_BODY_BYTES = 24576; // 24 KB hard limit per request
const MAX_SESSION_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_SPEED_FACTOR = 2.25; // Max game speed is 2.0x; allow 12.5% timer jitter margin

let cachedHmacKey = null;

function toHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function getOrCreateHmacKey(env) {
  if (cachedHmacKey) return cachedHmacKey;
  let secretHex = await env.LB_KV.get("_hmac_secret_v1");
  if (!secretHex || secretHex.length < 64) {
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    secretHex = toHex(raw);
    await env.LB_KV.put("_hmac_secret_v1", secretHex);
  }
  const keyBytes = fromHex(secretHex);
  cachedHmacKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  return cachedHmacKey;
}

async function signCheckpoint(key, cp) {
  const msg = new TextEncoder().encode(JSON.stringify(cp));
  const sigBuf = await crypto.subtle.sign("HMAC", key, msg);
  return toHex(new Uint8Array(sigBuf));
}

async function verifyCheckpointSig(key, cp, sigHex) {
  if (!cp || typeof cp !== "object" || typeof sigHex !== "string" || !/^[0-9a-f]{64}$/.test(sigHex)) {
    return false;
  }
  const msg = new TextEncoder().encode(JSON.stringify(cp));
  return crypto.subtle.verify("HMAC", key, fromHex(sigHex), msg);
}

function makeClaimCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "CLAIM-";
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  for (let i = 0; i < 6; i++) out += chars[buf[i] % chars.length];
  return out;
}

function randomSeed32() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] % 0x7ffffffd) + 1;
}

function cleanText(raw, maxLen) {
  return String(raw || "")
    .replace(/[<>"'`&\x00-\x1f\x7f]/g, "")
    .trim()
    .slice(0, maxLen);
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

function getOfficialEnv() {
  const win = globalThis.window;
  return {
    STAGES: win.STAGES,
    BASE_CLASSES: win.BASE_CLASSES,
    CLASS_SCHEMAS: win.CLASS_SCHEMAS,
    CHIPS: win.CHIPS,
    TARGET_MODES: win.TARGET_MODES,
    ROGUELIKE_AUGMENTS: win.ROGUELIKE_AUGMENTS,
    generateEndlessWave: win.generateEndlessWave,
    TDEngine: win.TDEngine,
    fakeCanvas: createHeadlessCanvas(),
  };
}

function sanitizeBoardForPublic(board) {
  const pubFirst = {};
  for (const [id, info] of Object.entries(board.firstClears || {})) {
    if (!info) continue;
    // STRICT: never expose private contact, claimCode, sid, or waveTimings to public!
    pubFirst[id] = {
      name: cleanText(info.name, 16) || "匿名架构师",
      waves: Number(info.waves) || 0,
      at: info.at,
    };
  }
  const pubEntries = (board.entries || []).map((e) => ({
    name: cleanText(e.name, 16) || "匿名架构师",
    waves: Number(e.waves) || 0,
    hp: Number(e.hp) || 0,
    picksCount: Number(e.picksCount) || 0,
    verified: true,
    at: e.at,
  }));
  return { entries: pubEntries, firstClears: pubFirst };
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  };
}

async function readJsonSafe(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new Error("请求体过大");
  if (!text) return {};
  return JSON.parse(text);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = corsHeaders(request.headers.get("Origin"));

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return new Response(
        JSON.stringify({ ok: true, engine: "CODE:PROTOCOL", mode: "signed-wave-checkpoint-v2", bountyWave: 10 }),
        { status: 200, headers }
      );
    }

    if (url.pathname === "/api/leaderboard" && request.method === "GET") {
      const raw = (await env.LB_KV.get("board_v1", "json")) || { entries: [], firstClears: {} };
      return new Response(JSON.stringify(sanitizeBoardForPublic(raw)), { status: 200, headers });
    }

    /* ===== 1. Start Verified Endless Session (Server-Issued Seed + Signed Checkpoint) ===== */
    if (url.pathname === "/api/session/start" && request.method === "POST") {
      try {
        const key = await getOrCreateHmacKey(env);
        const simEnv = getOfficialEnv();
        const seed = randomSeed32();
        const sid = crypto.randomUUID();
        const now = Date.now();
        const cp = ReplayKit.makeInitialCheckpoint(simEnv, seed, sid, now);
        const sig = await signCheckpoint(key, cp);
        return new Response(JSON.stringify({ ok: true, cp, sig }), { status: 200, headers });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers });
      }
    }

    /* ===== 2. Verify Single Cleared Wave & Issue Next Signed Checkpoint ===== */
    if (url.pathname === "/api/wave" && request.method === "POST") {
      try {
        const body = await readJsonSafe(request);
        const { cp, sig, pr, c, dr } = body;
        const key = await getOrCreateHmacKey(env);

        const validSig = await verifyCheckpointSig(key, cp, sig);
        if (!validSig) {
          return new Response(JSON.stringify({ ok: false, error: "检查点签名非法或已被篡改" }), { status: 403, headers });
        }

        const now = Date.now();
        if (typeof cp.iat !== "number" || now - cp.iat > MAX_SESSION_AGE_MS || now < cp.la - 5000) {
          return new Response(JSON.stringify({ ok: false, error: "会话已过期或时间戳异常" }), { status: 403, headers });
        }

        const simEnv = getOfficialEnv();
        const res = ReplayKit.verifySingleWaveCheckpoint(cp, { pr, c, dr }, simEnv);
        if (!res.cleared) {
          return new Response(
            JSON.stringify({ ok: false, error: `官方引擎重演未通过第 ${res.waveNum} 波（剩余核心生命 ${res.hpAfter}）` }),
            { status: 422, headers }
          );
        }

        // Anti-speedhack / Anti-bot wall-clock check: cannot beat a wave faster than 2.25x real speed!
        const elapsedMs = now - cp.la;
        const minExpectedMs = Math.floor((res.waveSimSec / MAX_SPEED_FACTOR) * 1000);
        if (elapsedMs < minExpectedMs) {
          return new Response(
            JSON.stringify({
              ok: false,
              error: `检测到异常加速/脚本提交（第 ${res.waveNum} 波耗时 ${(elapsedMs / 1000).toFixed(1)}s < 合法最短 ${(minExpectedMs / 1000).toFixed(1)}s）`,
            }),
            { status: 422, headers }
          );
        }

        const nextCp = res.nextCp;
        nextCp.la = now;
        nextCp.wt = [...(nextCp.wt || []), { w: res.waveNum, sim: res.waveSimSec, real: +(elapsedMs / 1000).toFixed(1) }].slice(-24);
        const nextSig = await signCheckpoint(key, nextCp);

        return new Response(
          JSON.stringify({ ok: true, verifiedWave: nextCp.w, cp: nextCp, sig: nextSig }),
          { status: 200, headers }
        );
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 422, headers });
      }
    }

    /* ===== 3. Final Leaderboard & First-Clear Bounty Submission (Signed Checkpoint ONLY!) ===== */
    if (url.pathname === "/api/submit" && request.method === "POST") {
      try {
        const body = await readJsonSafe(request);
        const { cp, sig } = body;
        const name = cleanText(body.name, 16) || "匿名架构师";
        const contact = cleanText(body.contact, 64);

        const key = await getOrCreateHmacKey(env);
        const validSig = await verifyCheckpointSig(key, cp, sig);
        if (!validSig) {
          return new Response(JSON.stringify({ ok: false, error: "提交拒绝：缺少合法的服务端逐波签名检查点" }), { status: 403, headers });
        }

        if (!Number.isInteger(cp.w) || cp.w < 1) {
          return new Response(JSON.stringify({ ok: false, error: "至少需要通过云端引擎验真守住第 1 波才能上榜" }), { status: 422, headers });
        }

        const now = Date.now();
        if (now - cp.iat > MAX_SESSION_AGE_MS) {
          return new Response(JSON.stringify({ ok: false, error: "会话已超过 2 小时有效期，无法提交" }), { status: 403, headers });
        }

        const totalMinMs = Math.floor(((cp.ts || 0) / MAX_SPEED_FACTOR) * 1000);
        if (now - cp.iat < totalMinMs) {
          return new Response(JSON.stringify({ ok: false, error: "总对局耗时异常（疑似加速脚本）" }), { status: 422, headers });
        }

        const board = (await env.LB_KV.get("board_v1", "json")) || { entries: [], firstClears: {}, usedSids: [] };
        if (!Array.isArray(board.entries)) board.entries = [];
        if (!board.firstClears || typeof board.firstClears !== "object") board.firstClears = {};
        if (!Array.isArray(board.usedSids)) board.usedSids = [];

        if (board.usedSids.includes(cp.sid)) {
          return new Response(JSON.stringify({ ok: false, error: "该局成绩已提交过，禁止重复刷榜" }), { status: 409, headers });
        }

        const nowIso = new Date(now).toISOString();
        const record = {
          name,
          waves: cp.w,
          hp: cp.hp,
          picksCount: cp.pk || 0,
          verified: true,
          sid: cp.sid,
          at: nowIso,
        };

        board.usedSids.push(cp.sid);
        if (board.usedSids.length > 500) board.usedSids = board.usedSids.slice(-500);

        board.entries.push(record);
        board.entries.sort((a, b) => (b.waves - a.waves) || (b.hp - a.hp));
        board.entries = board.entries.slice(0, 50);

        let wonBounty = null;
        for (const b of BOUNTY_WAVES) {
          if (cp.w >= b.wave && !board.firstClears[b.id]) {
            const claimCode = makeClaimCode();
            // Private fields (contact, claimCode, waveTimings) stored ONLY in LB_KV!
            board.firstClears[b.id] = {
              name,
              contact: contact || "(未填写，等待凭兑奖码联系)",
              waves: cp.w,
              at: nowIso,
              claimCode,
              sid: cp.sid,
              waveTimings: cp.wt || [],
            };
            wonBounty = { id: b.id, wave: b.wave, prize: b.prize, claimCode, hasContact: !!contact };
          }
        }

        await env.LB_KV.put("board_v1", JSON.stringify(board));
        const rank = board.entries.findIndex((e) => e.sid === cp.sid) + 1;
        const pub = sanitizeBoardForPublic(board);

        return new Response(
          JSON.stringify({
            ok: true,
            verifiedWaves: cp.w,
            rank: rank || null,
            wonBounty,
            entries: pub.entries,
            firstClears: pub.firstClears,
          }),
          { status: 200, headers }
        );
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 400, headers });
      }
    }

    return new Response(JSON.stringify({ ok: false, error: "Not Found" }), { status: 404, headers });
  },
};
