/* 自顶向下 OOP 继承架构：class Character -> 4 大基础类(物伤/法伤分离) -> 13 个继承子类 · 全 7 关 */
(function () {
  /* ============================================================================
   * 🎛️ 全局数值平衡参数中心（直接改这里，然后运行 `node balance_test.js` 一键检验全 7 关！）
   * ============================================================================ */
  const BALANCE_CONFIG = {
    // 1. 群伤 / 群体效果最大命中人数上限（设为 999 表示无上限）
    cannonMaxTargets: 3,         // 重炮台（含焦土/震荡/集束）单发炮弹最多命中敌人数
    lavaPoolMaxTargets: 3,       // 焦土炮熔岩地面每次灼烧最多命中敌人数
    vanguardBlastMaxTargets: 3,  // 爆破营士兵阵亡自爆最多命中敌人数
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
    fireBurnDps: 22,             // 烈焰法持续灼烧每秒法伤
    iceSlowFactor: 0.50,         // 寒冰法减速后剩余移速比例（0.50 = 减速 50%）
    cannonShellDmg: 50,          // 重炮高爆弹基础物伤
    lavaImpactMul: 0.82,         // 焦土炮初爆倍率
    lavaPoolTickDmg: 10,         // 焦土炮地面每跳基础伤害
    clusterBonusMul: 0.68,       // 集束炮二次分裂伤害倍率
    quakeStunDur: 0.50,          // 震荡炮眩晕时长（秒）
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
