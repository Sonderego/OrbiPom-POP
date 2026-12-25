// 消除！山团团！  Roguelike mode card pool, modifier aggregation, and smart draft engine (DOM-free).
'use strict';

const ROGUE_WIN_SCORE = 1500;
const DRAFT_THRESHOLDS = [20, 55, 110, 180, 270, 380, 510, 660, 830, 1020, 1230, 1400];
const CONTRACT_ROUNDS = new Set([2, 5, 8, 11]); // 0-indexed: 3rd, 6th, 9th, 12th drafts
const ATTACH_CAP = 0.15;
const roster = typeof module !== 'undefined' && module.exports ? require('./pets.js') : OrbiPets;
const ALL_NORMAL_PETS = roster.normal;
const PET_NAMES = roster.names;

// 11 Build Archetypes (used for smart draft weighting, UI badges, and victory titles).
const ARCHETYPES = Object.freeze({
  thunder: Object.freeze({ id: 'thunder', name: '雷霆流', title: '金霆贯日', icon: '⚡', pets: [7, 13] }),
  melt: Object.freeze({ id: 'melt', name: '熔火流', title: '黄昏余烬', icon: '🔥', pets: [3] }),
  frost: Object.freeze({ id: 'frost', name: '冰封流', title: '永冻领域', icon: '❄️', pets: [5, 10] }),
  float: Object.freeze({ id: 'float', name: '浮空流', title: '浮空猎手', icon: '🌪️', pets: [8] }),
  ink: Object.freeze({ id: 'ink', name: '水墨流', title: '墨染山河', icon: '🖌️', pets: [1] }),
  sword: Object.freeze({ id: 'sword', name: '剑术流', title: '双剑纵横', icon: '⚔️', pets: [12] }),
  pursuit: Object.freeze({ id: 'pursuit', name: '追击流', title: '血影追猎', icon: '🐺', pets: [2] }),
  control: Object.freeze({ id: 'control', name: '控场流', title: '极限控场', icon: '🌀', pets: [4, 11] }),
  resonance: Object.freeze({ id: 'resonance', name: '共鸣流', title: '弦音共振', icon: '🎵', pets: [6, 11] }),
  wild: Object.freeze({ id: 'wild', name: '百搭流', title: '源石轴心', icon: '🌟', pets: [9] }),
  risk: Object.freeze({ id: 'risk', name: '高压流', title: '孤峰绝技', icon: '🧘', pets: [] }),
});

// Archetype mapping for all static cards (keeps card definitions clean and concise).
const CARD_ARCH = Object.freeze({
  rewrite: 'control', dispatch: 'control',
  hold_slot: 'control', hold_warm: 'frost', combo_score: 'resonance', combo_resonate: 'resonance',
  energy_tank: 'resonance', super_cap: 'thunder', long_run: 'sword', double_salute: 'pursuit', fate_four: 'risk',
  pet_1: 'ink', pet_2: 'pursuit', pet_3: 'melt', pet_4: 'control', pet_5: 'frost', pet_6: 'resonance',
  pet_7: 'thunder', pet_8: 'float', pet_9: 'wild', pet_10: 'frost', pet_11: 'resonance', pet_12: 'sword', pet_13: 'thunder',
  focused_vertical: 'sword', global_vertical: 'sword', cross_resonance: 'sword',
  full_bloom: 'resonance', slim_squad: 'risk', extreme_compress: 'risk', spotlight: 'pursuit', color_weave: 'resonance',
  wild_contract: 'wild', wild_bridge: 'wild', wild_vault: 'wild',
  ice_contract: 'frost', flame_ripple: 'melt', brittle_ice: 'frost', polar_storm: 'frost',
  ice_museum: 'frost', thermal_rec: 'frost', permafrost_domain: 'frost',
  nimble_swap: 'ink', swap_master: 'ink', zero_g_party: 'float', gravity_echo: 'float', zero_g_domain: 'float',
  heat_sweep: 'control', double_sweep: 'control', all_in_sweep: 'control', skill_tempo: 'resonance',
  free_chain: 'ink', overload_core: 'resonance', emergency_repair: 'control',
  blade_dance: 'risk', aegis_shield: 'control', high_altitude: 'float', minimalist: 'risk', gambler_glass: 'risk',
  attach_blast: 'melt', attach_lightning: 'thunder', attach_prism: 'wild', attach_frost: 'frost', attach_gravity: 'control',
  chain_reaction: 'melt', secondary_ignition: 'melt', storm_protocol: 'thunder', meltdown_protocol: 'melt',
  evo_1: 'ink', evo_2: 'pursuit', evo_3: 'melt', evo_4: 'control', evo_5: 'frost', evo_6: 'resonance',
  evo_7: 'thunder', evo_8: 'float', evo_9: 'wild', evo_10: 'frost', evo_11: 'resonance', evo_12: 'sword', evo_13: 'thunder',
});

// Role classifications for balanced starter squads (<=2 pure support, >=1 direct clear).
const PURE_SUPPORT_PETS = Object.freeze([1, 6, 8, 11]);
const DIRECT_CLEAR_PETS = Object.freeze([2, 3, 4, 5, 7, 10, 12, 13]);

// 7 Environment Stages driven by max(scoreStage, dropStage).
const STAGES = Object.freeze([
  Object.freeze({ id: 0, roman: 'Ⅰ', name: '初启', score: 0, drops: 0, targetSquad: 5, iceRate: 0, rockRate: 0, rockCap: 0, eventGap: 0, scoreMult: 1.0, desc: '5 位伙伴 · 常规环境' }),
  Object.freeze({ id: 1, roman: 'Ⅱ', name: '拓荒', score: 100, drops: 45, targetSquad: 6, iceRate: 0, rockRate: 0, rockCap: 0, eventGap: 0, scoreMult: 2.2, desc: '第 6 位伙伴加入 · 得分 ×2.2' }),
  Object.freeze({ id: 2, roman: 'Ⅲ', name: '寒潮', score: 250, drops: 90, targetSquad: 6, iceRate: 0.03, rockRate: 0, rockCap: 0, eventGap: 0, scoreMult: 3.1, desc: '环境寒潮 · 冰封出现 · 得分 ×3.1' }),
  Object.freeze({ id: 3, roman: 'Ⅳ', name: '裂隙', score: 450, drops: 140, targetSquad: 7, iceRate: 0.05, rockRate: 0.05, rockCap: 2, eventGap: 0, scoreMult: 4.2, desc: '第 7 位伙伴加入 · 岩石出现 · 得分 ×4.2' }),
  Object.freeze({ id: 4, roman: 'Ⅴ', name: '过载', score: 700, drops: 195, targetSquad: 7, iceRate: 0.08, rockRate: 0.07, rockCap: 4, eventGap: 10, scoreMult: 5.4, desc: '环境事件开启 · 得分 ×5.4' }),
  Object.freeze({ id: 5, roman: 'Ⅵ', name: '临界', score: 1000, drops: 250, targetSquad: 8, iceRate: 0.15, rockRate: 0.10, rockCap: 5, eventGap: 8, scoreMult: 6.8, desc: '第 8 位伙伴加入 · 得分 ×6.8' }),
  Object.freeze({ id: 6, roman: 'Ⅶ', name: '无尽', score: 1500, drops: Infinity, targetSquad: 8, iceRate: 0.18, rockRate: 0.14, rockCap: 6, eventGap: 7, scoreMult: 8.2, desc: '环境持续升温 · 得分 ×8.2' }),
]);

function stageFor(points = 0, drops = 0) {
  let sStage = 0, dStage = 0;
  for (let i = 1; i < STAGES.length; i++) {
    if (points >= STAGES[i].score) sStage = i;
    if (drops >= STAGES[i].drops) dStage = i;
  }
  return Math.max(sStage, dStage);
}

// Environmental Events (telegraphed 3 drops ahead; no back-to-back strong events).
const ENV_EVENTS = Object.freeze({
  uplift: Object.freeze({ id: 'uplift', name: '地层隆起', icon: '⛰️', strong: true, telegraph: 3, desc: '金色箭头列底部升起岩石，整列上移一格' }),
  frost_front: Object.freeze({ id: 'frost_front', name: '霜线压境', icon: '🌨️', strong: false, telegraph: 3, desc: '冰封最高 3 列的顶端普通团团' }),
  power_cut: Object.freeze({ id: 'power_cut', name: '能源封锁', icon: '🔒', strong: true, telegraph: 3, duration: 4, desc: '接下来 4 投自然消除不提供基础能量，额外回能保留' }),
  cold_snap: Object.freeze({ id: 'cold_snap', name: '寒潮', icon: '❄️', strong: false, telegraph: 3, desc: '随机冰封 2 只普通团团' }),
  falling_rock: Object.freeze({ id: 'falling_rock', name: '落石', icon: '🪨', strong: true, telegraph: 3, desc: '在预警列落下一块岩石' }),
  energy_overload: Object.freeze({ id: 'energy_overload', name: '能源过载', icon: '⚡', strong: false, telegraph: 3, duration: 3, desc: '接下来 3 投技能消耗 +1' }),
  signal_jam: Object.freeze({ id: 'signal_jam', name: '信号干扰', icon: '📡', strong: false, telegraph: 3, duration: 3, desc: '接下来 3 投隐藏下一只预告' }),
  gravity_anomaly: Object.freeze({ id: 'gravity_anomaly', name: '重力异常', icon: '⬆️', strong: true, telegraph: 3, duration: 5, desc: '持续 5 投向上重力，红线翻至底部' }),
  permafrost: Object.freeze({ id: 'permafrost', name: '冻土扩散', icon: '🧊', strong: false, telegraph: 3, desc: '已有冰封向相邻格扩散' }),
});

// Scheme C: Innate base ability + exclusive upgrade card catalog for all 13 characters.
const PET_ABILITIES = Object.freeze({
  1: Object.freeze({ baseName: '笔意', baseDesc: '自然消除祀后，下次换位 -1 能量（最低 1 点）', upgradeName: '起墨', upgradeDesc: '自然消除祀后，下次换位免费（免费换位中触发改为 -1 能量）' }),
  2: Object.freeze({ baseName: '血影标记', baseDesc: '自然消除洛茜后标记 1 只场上洛茜（消除该标记格 +3 分）', upgradeName: '燎影时刻', upgradeDesc: '任意自然消除时追击场上带狼爪标记的洛茜及 1 个相邻目标' }),
  3: Object.freeze({ baseName: '熔火余温', baseDesc: '每波自然消除莱万汀随机融化 2 块冰', upgradeName: '黄昏', upgradeDesc: '每自然消除 6 只莱万汀全盘融冰，无冰赠爆破附着（未满仍融 2 冰）' }),
  4: Object.freeze({ baseName: '水龙卷', baseDesc: '自然消除汤汤卷走最高列露出端 1 格（优先超线列，可碎冰毁岩）', upgradeName: '呼风唤浪', upgradeDesc: '同时卷走优先超线列与最高 2 列各 1 格露出端目标（可碎冰毁岩）' }),
  5: Object.freeze({ baseName: '速冻充能', baseDesc: '自然消除伊冯后，下次破冰额外 +1 能量', upgradeName: '冰冰弹·β型', upgradeDesc: '消除伊冯发射 2 枚冰弹，优先清冰封格，不足补击最高列露出端' }),
  6: Object.freeze({ baseName: '阵诀·智/意', baseDesc: '消除前能量低于上限一半回 1 能量；达一半该组得分 ×1.4', upgradeName: '智识与意志', upgradeDesc: '低能回 2 能量；高能该组得分 ×1.4 并追加清除相邻最多 2 格' }),
  7: Object.freeze({ baseName: '惊霆诀', baseDesc: '每波自然消除庄方宜获 1 剑，满 3 剑金色落雷清 3 目标（优先超线列）', upgradeName: '惊霆无声', upgradeDesc: '能量上限 +2；满 3 剑金色雷柱清除整列（优先超线列，可碎冰毁岩）' }),
  8: Object.freeze({ baseName: '逆风借力', baseDesc: '自然消除提弗洛斯后，下次重力反转 -2 能量（最低 1 点）', upgradeName: '冰山呼告', upgradeDesc: '自然消除提弗洛斯后，下次反转免费（免费反转中触发改为 -2 能量）' }),
  9: Object.freeze({ baseName: '万能百搭', baseDesc: '可替代任意常规伙伴参与匹配（纵消需至少 2 只可纵消常规伙伴）', upgradeName: '构成序列', upgradeDesc: '出现率升至 15%，含管理员消除 ×2、每消 1 只 +1 能量并复制主力为下一只' }),
  10: Object.freeze({ baseName: '噬冬', baseDesc: '每组消除别礼吸 1 冰得 1 寒意（无冰 2 组得 1）；满 3 爆发 +6 分并融 2 冰', upgradeName: '临终别礼', upgradeDesc: '满 3 层寒意释放幻影横斩，清除冰封最多或最拥挤的整行（可碎冰毁岩）' }),
  11: Object.freeze({ baseName: '悦心音调', baseDesc: '每波自然消除梨诺获 1 音符，满 2 音符回 2 能量', upgradeName: '闪耀焦点', upgradeDesc: '满音符进入 4 投演唱（暂停积音符）：前 3 波各 +1 能量，首红线 +2 秒' }),
  12: Object.freeze({ baseName: '归穹宇', baseDesc: '天生支持陈千语纵向 3+ 连消（纯纵消得分 80%、每 2 次充能 1 次）', upgradeName: '见天河', upgradeDesc: '陈千语纵消向两端各追加 1 格剑气，四连及以上各 2 格（可碎冰毁岩）' }),
  13: Object.freeze({ baseName: '导电', baseDesc: '自然消除佩丽卡标记 1 只团团；标记格被消或相邻自然消除时电击清除 1 格', upgradeName: '即时协议·闪链', upgradeDesc: '导电触发时蓝白电弧额外弹射附近最多 2 个目标（含标记格最多 3 格）' }),
});

function standbyPets(pool) {
  return pool.length >= roster.squadLimit ? [] : ALL_NORMAL_PETS.filter(id => !pool.includes(id));
}

// Static definitions of 81 unique cards + dynamic `invite_<id>` partner recruitment contracts.
const STATIC_CARDS = [
  {
    id: 'rewrite', name: '命运改写', cat: 'squad', rarity: 'legendary', max: 1, icon: '🪶',
    benefit: '每 8 投可在「卡组」中将当前团团改为指定在队伙伴（保留附着与冰封）；获得时立即可用。',
    cost: '随机增援 1 位待命伙伴；不能改写管理员',
    eligible: r => standbyPets(r.pool).length > 0,
  },
  {
    id: 'dispatch', name: '紧急调度', cat: 'squad', rarity: 'rare', max: 1, icon: '📦',
    benefit: '每 10 投可在「卡组」中丢弃当前团团并立即取用下一只预告；获得时立即可用。',
    cost: '每次使用消耗 1 能量，原当前团团（含附着与冰封）丢弃',
    eligible: () => true,
  },
  // 1. 基础机制与能量经济 (9)
  {
    id: 'hold_slot',
    name: '口袋暂存',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '📦',
    benefit: '解锁暂存槽：每次投放前可暂存 1 次（空槽收起当前团团并补新牌，有存货时互换）。',
    cost: '',
    starter: true,
    eligible: (r, m) => !m.holdDisabled && m.holdLimit === 0,
  },
  {
    id: 'hold_warm',
    name: '暖手双用',
    cat: 'core',
    rarity: 'rare',
    max: 1,
    icon: '🧤',
    benefit: '开启独立暂存槽 B，A/B 两槽合计每投可用 2 次；将冰封团团存入任一槽立即破冰（触发破冰奖励）。',
    cost: '红线倒计时 -0.5 秒',
    eligible: (r, m) => !m.holdDisabled && m.holdLimit >= 1 && !r.cards.includes('attach_prism'),
  },
  {
    id: 'combo_score',
    name: '余韵连击',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '🔥',
    benefit: '自然消除每组 +1 分；第 2/3/4/5… 波连击每组再加 2/5/9/14… 分。达成 3 连击时赠 1 次棱镜附着（每次操作限 1 次）。',
    cost: '',
    starter: true,
    eligible: (r, m) => m.comboScoreMult === 0,
  },
  {
    id: 'combo_resonate',
    name: '连锁共振',
    cat: 'core',
    rarity: 'rare',
    max: 1,
    icon: '⚡',
    benefit: '连击阶梯加分翻倍（每组 +4/10/18/28… 分），第 2 波起自然消除多回 1 能量；每累计 3 波连击（第 2 波起计）在消除中心引发 3×3 爆破。',
    cost: '第 1 波自然三消（恰好 3 只）基础少得 1 分',
    eligible: (r, m) => m.comboScoreMult >= 1,
  },
  {
    id: 'energy_tank',
    name: '能量蓄水池',
    cat: 'core',
    rarity: 'common',
    max: 2,
    icon: '🔋',
    benefit: '能量上限 +3，立即回 5 能量。每层最多储存 2 点溢出能量，付费发动技能后自动补回（最多叠 2 层）。',
    cost: '',
    starter: true,
    eligible: (r, m) => !m.allSkillsDisabled && m.cap < 15,
  },
  {
    id: 'super_cap',
    name: '超导电容',
    cat: 'core',
    rarity: 'rare',
    max: 1,
    icon: '💠',
    benefit: '能量上限 +5，每溢出 1 点能量转为 5 分；每累计溢出 4 点（最多存 8 点），自然消除时放电清除高处最多 2 格（每次操作限 1 次）。',
    cost: '换位消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled && m.cap < 15,
  },
  {
    id: 'long_run',
    name: '长龙赏金',
    cat: 'core',
    rarity: 'common',
    max: 2,
    icon: '🐉',
    benefit: '横向 4 连及以上时，第 4 只起每只每层 +5 分，本波额外回 1 能量并赠 1 次爆破附着（每次操作限赠 1 次；最多叠 2 层）。',
    cost: '升至第 2 层时，红线倒计时 -0.5 秒',
    starter: true,
    eligible: () => true,
  },
  {
    id: 'double_salute',
    name: '双响礼炮',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '🎆',
    benefit: '单波自然消除 ≥2 组时，额外 +12 分、+2 能量并发射 2 枚追踪弹（优先击打高处目标）；第 2 波连击仅消 1 组时也得 +6 分、+1 能量。',
    cost: '',
    eligible: () => true,
  },
  {
    id: 'fate_four',
    name: '命运四选',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '🃏',
    benefit: '立即获得 2 次重抽；下轮选牌起每次可从 4 张牌中选 1 张。',
    cost: '',
    eligible: () => true,
  },

  // 2. 十三位角色专属强化牌 (13 · 方案 C 天生基础能力 + 专属强化)
  {
    id: 'pet_1',
    name: '祀 · 起墨',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 1,
    benefit: '自然消除祀后，下一次换位完全免费（不可通过免费换位自我刷新，免费换位中消除改为下次 -1 能量）。',
    cost: '',
    starter: true,
    eligible: (r, m) => r.pool.includes(1) && !m.allSkillsDisabled && !m.disabledSkills[0],
  },
  {
    id: 'pet_2',
    name: '洛茜 · 燎影时刻',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 2,
    benefit: '任意自然消除时，若场上已有狼爪标记的洛茜，追击清除它及随机 1 个相邻目标（可碎冰毁岩，每次操作限 1 次）。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(2),
  },
  {
    id: 'pet_3',
    name: '莱万汀 · 黄昏',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 3,
    benefit: '每自然消除 6 只莱万汀触发全盘融冰；若场上无冰则赠 1 次爆破附着（未满 6 只时仍每波随机融 2 块冰）。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(3),
  },
  {
    id: 'pet_4',
    name: '汤汤 · 呼风唤浪',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 4,
    benefit: '自然消除汤汤时，水龙卷优先锁定超线列与最高 2 列，各卷走 1 只露出端目标（随重力方向切换，可碎冰毁岩）。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(4),
  },
  {
    id: 'pet_5',
    name: '伊冯 · 冰冰弹·β型',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 5,
    benefit: '自然消除伊冯后发射 2 枚冰弹，优先清除最多 2 只冰封团团；不足 2 只时补击最高列的露出端目标（可碎冰毁岩）。',
    cost: '已开启冰封时，冰封概率 +4%',
    starter: true,
    eligible: (r) => r.pool.includes(5),
  },
  {
    id: 'pet_6',
    name: '诀 · 智识与意志',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 6,
    benefit: '自然消除诀时按消除前能量判定：低于上限一半额外回 2 能量；达到或超过一半该组得分 ×1.4，并追加清除相邻最多 2 格（可碎冰毁岩）。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(6),
  },
  {
    id: 'pet_7',
    name: '庄方宜 · 惊霆无声',
    cat: 'pet',
    rarity: 'legendary',
    max: 1,
    pet: 7,
    benefit: '能量上限 +2。集齐 3 柄青霆剑时，释放金色雷柱清除一整列（优先超线列，否则在最高 3 列中随机，可碎冰毁岩）。',
    cost: '',
    starter: true,
    eligible: (r, m) => r.pool.includes(7) && !m.allSkillsDisabled,
  },
  {
    id: 'pet_8',
    name: '提弗洛斯 · 冰山呼告',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 8,
    benefit: '自然消除提弗洛斯后，下一次重力反转完全免费（不可通过免费反转自我刷新，免费反转中消除改为下次 -2 能量）。',
    cost: '',
    starter: true,
    eligible: (r, m) => r.pool.includes(8) && !m.allSkillsDisabled && !m.disabledSkills[1],
  },
  {
    id: 'pet_9',
    name: '管理员 · 构成序列',
    cat: 'pet',
    rarity: 'legendary',
    max: 1,
    pet: 9,
    benefit: '管理员出现率升至 15%；含管理员的消除得分 ×2，每自然消除 1 只管理员额外回 1 能量，并将该组主要常规伙伴复制为下一只。',
    cost: '随机增援 1 位常规伙伴（满编时改为红线倒计时 -0.5 秒）',
    eligible: (r, m) => m.wild,
  },
  {
    id: 'pet_10',
    name: '别礼 · 临终别礼',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 10,
    benefit: '集齐 3 层寒意后释放幻影横斩，清除冰封最多的一行（无冰则清除最拥挤的非空行，可碎冰毁岩）。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(10),
  },
  {
    id: 'pet_11',
    name: '梨诺 · 闪耀焦点',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 11,
    benefit: '集满 2 枚音符回 2 能量时进入 4 投演唱（期间暂停积音符）：前 3 波自然消除各 +1 能量，首次进入红线警报自救时间 +2 秒。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(11),
  },
  {
    id: 'pet_12',
    name: '陈千语 · 见天河',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 12,
    benefit: '陈千语纵消时沿本列向上下各追加 1 格剑气攻击，纵向 4 连及以上各追加 2 格（可碎冰毁岩）。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(12),
  },
  {
    id: 'pet_13',
    name: '佩丽卡 · 即时协议·闪链',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 13,
    benefit: '导电标记被消除或被相邻自然消除触发时，蓝白电弧额外向附近最多 2 个目标弹射清除（含标记格最多 3 格，可碎冰毁岩）。',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(13),
  },

  // 2.5 纵向消除路线 (2)
  {
    id: 'focused_vertical',
    name: '定向训练',
    cat: 'vertical',
    rarity: 'rare',
    max: 2,
    icon: '🗡️',
    benefit: '自主指定 1 位在队常规伙伴获得专属纵向 3+ 连消（最多训练 2 位；陈千语天生具备）。',
    cost: '受训伙伴抽取权重略降（约 -18%）；纯专属纵消得分 80%、每 2 波充能 1 次',
    eligible: (r, m) =>
      !m.allVertical &&
      (r.trainedVerticalPets || []).length < 2 &&
      r.pool.some((p) => p !== 12 && !m.verticalPets.includes(p)),
  },
  {
    id: 'global_vertical',
    name: '纵向突破',
    cat: 'vertical',
    rarity: 'legendary',
    contract: true,
    max: 1,
    icon: '⚔️',
    benefit: '解锁全局纵消（初始 2 次，上限 2 次）：含非专属纵消的波次消耗 1 次，含横消的波次补充 1 次；专属纵消不耗次数。',
    cost: '随机增援 1 位伙伴（满编改冰封 +8%）；纯全局纵消得分 70%、无基础回能、每 2 波触发 1 次角色能力',
    eligible: (r, m) => !m.allVertical && !r.cards.includes('slim_squad') && !r.cards.includes('extreme_compress'),
  },

  // 3. 伙伴扩编与阵容策略 (4 静态 + 动态邀约 = 5)
  {
    id: 'full_bloom',
    name: '百花齐放',
    cat: 'squad',
    rarity: 'legendary',
    max: 1,
    icon: '🌸',
    benefit: '队伍超过 5 人后每多 1 人，自然消除每组 +3 分；满编 8 人时全部消除分再 ×1.25。连续 3 波首组主要伙伴各不相同，回 2 能量并赠 1 次棱镜附着（每次操作限赠 1 次）。',
    cost: '红线倒计时 -0.5 秒',
    eligible: (r) => r.pool.length >= 6,
  },
  {
    id: 'slim_squad',
    name: '精简编队',
    cat: 'squad',
    rarity: 'legendary',
    max: 1,
    icon: '✂️',
    benefit: '自主指定 1 位常规伙伴移出发牌池（棋盘与当前预告保持不变）。',
    cost: '能量上限 -1；所有扩容加成合计减半（向上取整，有扩容时至少保留 +1）',
    eligible: (r, m) => r.pool.length >= 5 && !m.allVertical,
  },
  {
    id: 'spotlight',
    name: '焦点招募',
    cat: 'squad',
    rarity: 'common',
    max: 1,
    icon: '🌟',
    benefit: '自主指定 1 位焦点伙伴，提高其抽取概率（约 +10%）；自然消除含该伙伴时，每只焦点伙伴 +3 分且本波额外回 1 能量。',
    cost: '能量上限 -1',
    eligible: (r) => r.pool.length >= 4,
  },
  {
    id: 'color_weave',
    name: '混编协同',
    cat: 'squad',
    rarity: 'rare',
    max: 1,
    icon: '🎨',
    benefit: '本波自然消除的首组主要伙伴与上波不同时，本波得分 ×1.6；每累计 2 次换色，追加发射 1 枚追踪弹击打高处目标。',
    cost: '与上波同色时，第 1 波自然三消（恰好 3 只）基础少得 1 分',
    eligible: () => true,
  },

  // 4. 金色百搭延伸 (3)
  {
    id: 'wild_contract',
    name: '管理员契约',
    cat: 'wild',
    rarity: 'rare',
    max: 1,
    pet: 9,
    contract: true,
    benefit: '下一只立刻变为管理员，之后以 10% 概率出现。可替代任意常规伙伴参与匹配（纵消需至少 2 只可纵消常规伙伴）。',
    cost: '随机增援 1 位伙伴（满编时改为冰封概率 +8%）',
    eligible: (r, m) => !m.wild,
  },
  {
    id: 'wild_bridge',
    name: '双桥工程师',
    cat: 'wild',
    rarity: 'rare',
    max: 1,
    icon: '🌈',
    benefit: '含管理员的自然消除达 5 连或同时连起 ≥2 种伙伴时，本波 +15 分、+2 能量；桥接 ≥2 种伙伴时再以管理员为中心追加十字攻击（上下左右各 1 格）。',
    cost: '红线倒计时 -0.5 秒',
    eligible: (r, m) => m.wild,
  },
  {
    id: 'wild_vault',
    name: '黄金储备',
    cat: 'wild',
    rarity: 'rare',
    max: 1,
    icon: '🏦',
    benefit: '将管理员存入暂存槽回 2 能量（冷却 3 投）；取出后当回合投放，含管理员的自然消除得分 ×1.5。',
    cost: '管理员出现率 -2%',
    eligible: (r, m) => !m.holdDisabled && m.wild && m.holdLimit >= 1,
  },

  // 5. 寒潮与破冰体系 (6)
  {
    id: 'ice_contract',
    name: '寒潮契约',
    cat: 'ice',
    rarity: 'rare',
    max: 1,
    icon: '❄️',
    contract: true,
    benefit: '每次非自动破冰 +5 分；单次破冰 ≥2 块时额外回 1 能量，并赠 1 次冰霜附着（每次操作限赠 1 次）。',
    cost: '将冰封概率提升至至少 14%',
    eligible: (r) => !r.cards.includes('ice_contract'),
  },
  {
    id: 'flame_ripple',
    name: '烈焰波纹',
    cat: 'ice',
    rarity: 'rare',
    max: 1,
    icon: '☄️',
    benefit: '消除破冰范围由十字扩至 3×3 九宫格（可震碎斜角冰壳）；每次非自动破冰额外 +2 分。',
    cost: '冰封概率 +6%',
    eligible: (r, m) => m.iceRate > 0,
  },
  {
    id: 'brittle_ice',
    name: '脆冰直碎',
    cat: 'ice',
    rarity: 'legendary',
    max: 1,
    icon: '🧊',
    benefit: '冰封团团参与自然消除时直接消失（无需先碎冰留原地），且仍触发全部破冰奖励。',
    cost: '能量上限 -1，冰封概率 +5%',
    eligible: (r, m) => m.iceRate > 0,
  },
  {
    id: 'polar_storm',
    name: '极地风暴',
    cat: 'ice',
    rarity: 'legendary',
    max: 1,
    icon: '🌨️',
    contract: true,
    benefit: '每次发动主动技能随机打碎场上最多 2 块冰壳，照常触发全部破冰奖励。',
    cost: '冰封概率升至至少 26%；且未碎冰的第 1 波自然三消基础少得 1 分',
    eligible: (r, m) => m.iceRate > 0 && !m.allSkillsDisabled,
  },
  {
    id: 'ice_museum',
    name: '冰雕收藏家',
    cat: 'ice',
    rarity: 'rare',
    max: 1,
    icon: '🏛️',
    benefit: '消除结算后场上每留 1 块冰，本波自然消除每组 +1 分（最多 +8）；有留冰时消除庄方宜/莱万汀/别礼/梨诺，其蓄力额外 +1（与刀尖舞者不叠加）。',
    cost: '清行消耗 +1',
    eligible: (r, m) => m.iceRate > 0,
  },
  {
    id: 'thermal_rec',
    name: '热能回收',
    cat: 'ice',
    rarity: 'common',
    max: 1,
    icon: '♨️',
    benefit: '每累计非自动破冰 5 块回 2 能量；前 4 次触发各能量上限 +1 并赠 1 次冰霜附着。',
    cost: '',
    eligible: (r, m) => m.iceRate > 0 && !m.allSkillsDisabled,
  },

  // 6. 三大技能特化与变异 (8)
  {
    id: 'nimble_swap',
    name: '灵巧指尖',
    cat: 'skill',
    rarity: 'rare',
    max: 1,
    icon: '✨',
    benefit: '换位消耗 -1，且允许选中并交换冰封团团。',
    cost: '清行消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[0],
  },
  {
    id: 'swap_master',
    name: '移花接木',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '🔀',
    benefit: '换位引发的自然消除全程得分 ×2；第 1 波额外回 2 能量，并在首组消除中心追加十字攻击（上下左右各 1 格，可碎冰毁岩）。',
    cost: '重力反转消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[0],
  },
  {
    id: 'zero_g_party',
    name: '失重狂欢',
    cat: 'skill',
    rarity: 'rare',
    max: 1,
    icon: '🌀',
    benefit: '重力反转消耗 -1，反转引发的自然消除得分 ×1.8（与失重领域取较高倍率）；上浮阶段消除赠 1 次引力附着（每次反转限 1 次）。',
    cost: '换位消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[1],
  },
  {
    id: 'gravity_echo',
    name: '天降回响',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '🌌',
    benefit: '重力反转第 1 波消除发射 1 枚猎矢（击打高处目标）；达成第 2 波连击时再射 2 枚，且落回稳定后额外 +15 分、返 3 能量。',
    cost: '失去「连锁共振」的连击额外充能',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[1],
  },
  {
    id: 'heat_sweep',
    name: '热浪清道夫',
    cat: 'skill',
    rarity: 'rare',
    max: 1,
    icon: '🧹',
    benefit: '清行消耗 -1，每清除 3 只返 1 能量（单次最多返 3 点）；并向紧邻未清行溅射清除最多 2 格（可碎冰毁岩）。',
    cost: '红线倒计时 -0.5 秒',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[2],
  },
  {
    id: 'double_sweep',
    name: '绝地双清',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '💥',
    benefit: '清行一次清除承重侧 2 行（直接清除，可碎冰毁岩，不充能）。',
    cost: '清行消耗 +2（自动保障能量上限足够释放）',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[2] && !r.cards.includes('all_in_sweep'),
  },
  {
    id: 'skill_tempo',
    name: '技能节拍器',
    cat: 'skill',
    rarity: 'common',
    max: 1,
    icon: '🎵',
    benefit: '每次发动主动技能 +5 分（前 3 次各能量上限 +1）；每满 3 次立即回 2 能量，且下一次技能额外发射 2 枚追踪弹（优先击打高处目标）。',
    cost: '',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'free_chain',
    name: '连携免费轴',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '🔗',
    benefit: '自然消除达成第 2 波及以上连击时每波记 1 次，累计 3 次后下一次主动技能免费。',
    cost: '失去「连锁共振」的连击额外充能',
    eligible: (r, m) => !m.allSkillsDisabled,
  },

  // 7. 高压博弈、护盾与特殊流派 (5)
  {
    id: 'blade_dance',
    name: '刀尖舞者',
    cat: 'risk',
    rarity: 'rare',
    max: 1,
    icon: '⚔️',
    contract: true,
    benefit: '消除前每有 1 列堆至 ≥6 层，本波全部消除得分 +25%；存在 ≥6 层列时，消除庄方宜/莱万汀/别礼/梨诺蓄力额外 +1。解除红线警报再得 +12 分、+2 能量。',
    cost: '红线倒计时 -0.5 秒',
    eligible: () => true,
  },
  {
    id: 'aegis_shield',
    name: '应急护盾',
    cat: 'risk',
    rarity: 'rare',
    max: 1,
    icon: '🛡️',
    benefit: '获得时自带 1 层护盾：红线超时自动清除整条承重行保命。消耗后累计 4 波达成「横向 4 连及以上」或「2 连击及以上」即可重充。',
    cost: '',
    eligible: () => true,
  },
  {
    id: 'high_altitude',
    name: '高位绝处逢生',
    cat: 'risk',
    rarity: 'rare',
    max: 1,
    icon: '🏔️',
    benefit: '包含危险侧 4 行（常规为上方 4 行）的自然消除组得分 ×2，本波额外回 1 能量，并在该组中心追加十字攻击（上下左右各 1 格，每次操作限 1 次）。',
    cost: '清行消耗 +1',
    eligible: () => true,
  },
  {
    id: 'minimalist',
    name: '极简大师',
    cat: 'risk',
    rarity: 'legendary',
    max: 1,
    icon: '🧘',
    contract: true,
    benefit: '解锁 1 格暂存与阶梯连击加分（不含余韵连击的每组 +1 与棱镜）；全部消除得分 ×2.2。',
    cost: '永久禁用全部 3 个主动技能',
    eligible: (r, m) => !m.allSkillsDisabled && r.draftCount >= 1,
  },
  {
    id: 'gambler_glass',
    name: '赌徒沙漏',
    cat: 'risk',
    rarity: 'rare',
    max: 1,
    icon: '⏳',
    contract: true,
    benefit: '立即获得 2 次重抽，全部消除得分 ×1.3；每 12 投各 50% 概率获得 1 次爆破附着或冰封下一只普通团团。',
    cost: '随机增援 1 位待命伙伴（满编改冰封 +8%），且红线自救时间最多 3.5 秒',
    eligible: () => true,
  },

  // 8. 五种特殊附着解锁牌 (5)
  {
    id: 'attach_blast',
    name: '爆破许可',
    cat: 'attach',
    rarity: 'rare',
    max: 1,
    icon: '💣',
    benefit: '立即获得 1 次爆破附着，之后以 9% 基础概率出现（全部附着共享 15% 总上限）。落地引发 3×3 九宫格爆破（可碎冰毁岩）。',
    cost: '能量上限 -1',
    eligible: () => true,
  },
  {
    id: 'attach_lightning',
    name: '雷电传导',
    cat: 'attach',
    rarity: 'rare',
    max: 1,
    icon: '⚡',
    benefit: '解锁雷电附着（基础 6% 概率，全部附着共享 15% 上限）：落地后沿重力方向穿透前方最多 4 格目标（不含自身，可碎冰毁岩）。',
    cost: '换位消耗 +1',
    eligible: () => true,
  },
  {
    id: 'attach_prism',
    name: '棱镜折射',
    cat: 'attach',
    rarity: 'rare',
    max: 1,
    icon: '🌈',
    benefit: '解锁棱镜附着（基础 8% 概率，全部附着共享 15% 上限）：落地自动变色为可触发最大消除的相邻常规伙伴（无消除时取相邻最多）。',
    cost: '每投暂存上限降至 1 次（无法再选暖手双用），红线倒计时 -0.5 秒',
    eligible: () => true,
  },
  {
    id: 'attach_frost',
    name: '极寒弹药',
    cat: 'attach',
    rarity: 'rare',
    max: 1,
    icon: '❄️',
    benefit: '解锁冰霜附着（基础 6% 概率，全部附着共享 15% 上限）：落地触发 5 格十字攻击（落点及上下左右，可碎冰毁岩）。',
    cost: '冰封概率 +4%（未开冰封时提前以 6% 开启）',
    eligible: () => true,
  },
  {
    id: 'attach_gravity',
    name: '引力奇点',
    cat: 'attach',
    rarity: 'rare',
    max: 1,
    icon: '🌀',
    benefit: '解锁引力附着（基础 8% 概率，全部附着共享 15% 上限）：落地将同行左右最近的团团拉至身旁（遇岩石阻挡）。',
    cost: '重力反转消耗 +1',
    eligible: () => true,
  },

  // 9. 三阶段新增重点机制牌 (5)
  {
    id: 'cross_resonance',
    name: '十字共鸣',
    cat: 'vertical',
    rarity: 'legendary',
    max: 1,
    icon: '✦',
    benefit: '横纵交叉消除时，在交叉点追加一次 3×3 九宫格爆破（可碎冰毁岩，每次操作限 1 次）。',
    cost: '',
    eligible: (r, m) => m.allVertical || m.verticalPets.length > 0,
  },
  {
    id: 'overload_core',
    name: '超载核心',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '☢️',
    benefit: '满能量发动主动技能时立即 +12 分、随机摧毁最多 3 块冰壳或岩石，且本次技能引发的自然消除得分 ×1.8。',
    cost: '释放后能量清零（本次不触发蓄水池回补）',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'emergency_repair',
    name: '应急维修',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '🛠️',
    benefit: '每 6 投自动摧毁场上随机 1 块岩石并 +3 分（无岩则融冰 1 块，触发破冰奖励）。',
    cost: '',
    eligible: (r, m) => (r.stage || 0) >= 3 || m.rockRisk > 0,
  },
  {
    id: 'chain_reaction',
    name: '连锁反应',
    cat: 'attach',
    rarity: 'legendary',
    max: 1,
    icon: '🧨',
    benefit: '打出 3 连击及以上时，赠 1 次爆破附着（每次操作限 1 次）。',
    cost: '触发时 25% 概率落下一块岩石；且自然岩石提前出现、落石概率 +5%',
    eligible: (r, m) => m.comboScore || m.attachRates.blast > 0,
  },
  {
    id: 'secondary_ignition',
    name: '二次点火',
    cat: 'attach',
    rarity: 'legendary',
    max: 1,
    icon: '🎇',
    benefit: '爆破附着引爆后，从爆心沿上下左右各向 2～4 格内追击首个残留目标（最多 4 格，可碎冰毁岩，每投限 1 次）。',
    cost: '爆破附着基础概率由 9% 降至 5%',
    eligible: (r, m) => m.attachRates.blast > 0,
  },

  // 10. 六张改变打法的高风险契约牌 (6)
  {
    id: 'extreme_compress',
    name: '极限压缩',
    cat: 'squad',
    rarity: 'legendary',
    contract: true,
    max: 1,
    icon: '🗜️',
    benefit: '随机移除 2 种常规伙伴（最低留 4 种），大幅提升凑三连与连击效率。',
    cost: '永久禁用暂存（清空已有暂存），冰封概率 +6%，自然岩石提前出现、落石概率 +5% 且岩石上限 +1',
    eligible: (r, m) => r.pool.length >= 6 && !m.allVertical,
  },
  {
    id: 'storm_protocol',
    name: '雷暴协议',
    cat: 'attach',
    rarity: 'legendary',
    contract: true,
    max: 1,
    icon: '🌩️',
    benefit: '雷电附着射程增至 6 格；庄方宜、佩丽卡与雷电附着的自动攻击由每格 0.5 分升为每格 1 分且每次额外 +4 分。',
    cost: '自然岩石提前出现、落石概率 +5% 且棋盘岩石上限 +1',
    eligible: (r, m) => m.attachRates.lightning > 0 || r.pool.includes(7) || r.pool.includes(13),
  },
  {
    id: 'zero_g_domain',
    name: '失重领域',
    cat: 'skill',
    rarity: 'legendary',
    contract: true,
    max: 1,
    icon: '🪐',
    benefit: '重力反转消耗 -2，反转引发的自然消除得分 ×2.2；实付 ≥2 能量返还 1 能量；存在 ≥6 层列时反转追加 2 枚猎矢击打高处目标（每投限 1 次）。',
    cost: '永久禁用清行技能',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[1] && !m.disabledSkills[2],
  },
  {
    id: 'all_in_sweep',
    name: '孤注一掷',
    cat: 'skill',
    rarity: 'legendary',
    contract: true,
    max: 1,
    icon: '☄️',
    benefit: '清行一次清除承重侧 3 行（消耗 +1，基础 7→8，自动保障能量上限足够释放；直接清除，可碎冰毁岩，不充能）。',
    cost: '永久禁用换位与重力反转',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[2] && !r.cards.includes('zero_g_domain'),
  },
  {
    id: 'permafrost_domain',
    name: '极寒领域',
    cat: 'ice',
    rarity: 'legendary',
    contract: true,
    max: 1,
    icon: '🏔️',
    benefit: '每次非自动破冰额外 +4 分；单次破冰 ≥2 块时，追加冰霜冲击清除最高 2 列各 1 只露出端目标（每次操作限 1 次，可碎冰毁岩）。',
    cost: '冰封概率升至至少 24%（冰封上限由 35% 升至 40%）',
    eligible: (r, m) => m.iceRate > 0 || r.pool.includes(5) || r.pool.includes(10),
  },
  {
    id: 'meltdown_protocol',
    name: '熔毁协议',
    cat: 'attach',
    rarity: 'legendary',
    contract: true,
    max: 1,
    icon: '🌋',
    benefit: '爆破附着向上下左右各再外扩 1 格（共 13 格范围）；每次爆破附着与莱万汀「黄昏」各额外 +8 分。',
    cost: '能量上限 -2',
    eligible: (r, m) => m.attachRates.blast > 0 || r.pool.includes(3),
  },

  // 11. 十三位角色传奇进化牌 (13 · 满足两张前置牌后解锁候选)
  {
    id: 'evo_1',
    name: '祀 · 墨魂映照',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 1,
    requires: ['pet_1', 'swap_master'],
    benefit: '由「起墨」免费换位触发自然消除时，将场上随机 1 只未冰封常规团团转化为本波首组主要伙伴。',
    cost: '',
  },
  {
    id: 'evo_2',
    name: '洛茜 · 利爪奇袭',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 2,
    requires: ['pet_2', 'combo_resonate'],
    benefit: '单次操作达成 3 连击及以上时，随机追击清除场上 2 只团团（可碎冰，每次操作限 1 次）。',
    cost: '',
  },
  {
    id: 'evo_3',
    name: '莱万汀 · 黄昏余烬',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 3,
    requires: ['pet_3', 'attach_blast'],
    benefit: '触发「黄昏」后，在棋盘最密集处追加一次 3×3 九宫格爆破（可碎冰毁岩）。',
    cost: '',
  },
  {
    id: 'evo_4',
    name: '汤汤 · 大当家盯着呢！',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 4,
    requires: ['pet_4', 'aegis_shield'],
    benefit: '出现超线列时立刻对该列释放 1 次水龙卷清除露出端目标自救（可碎冰毁岩，每 15 投限 1 次）。',
    cost: '',
  },
  {
    id: 'evo_5',
    name: '伊冯 · 速冻仔',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 5,
    requires: ['pet_5', 'attach_frost'],
    benefit: '每累计非自动破冰 6 块，自动赋予下一只普通团团冰霜附着。',
    cost: '',
  },
  {
    id: 'evo_6',
    name: '诀 · 破晦',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 6,
    requires: ['pet_6', 'color_weave'],
    benefit: '自然消除诀时每完成 1 次智/意形态切换（低能/高能交替）积 1 层阵诀，满 3 层在最拥挤处触发 3×3 清除（可碎冰毁岩）。',
    cost: '',
  },
  {
    id: 'evo_7',
    name: '庄方宜 · 天理合真',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 7,
    requires: ['pet_7', 'attach_lightning'],
    benefit: '「惊霆无声」整列金色雷击时，向左右相邻两列各追加最多 2 格金色雷击（可碎冰毁岩）。',
    cost: '',
  },
  {
    id: 'evo_8',
    name: '提弗洛斯 · 浮空猎矢',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 8,
    requires: ['pet_8', 'zero_g_party'],
    benefit: '由「冰山呼告」免费反转引发自然消除时，额外落下 3 枚猎矢清除最高 3 列各 1 只露出端目标（每次反转限 1 次，可碎冰毁岩）。',
    cost: '',
  },
  {
    id: 'evo_9',
    name: '管理员 · 源石共鸣',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 9,
    requires: ['pet_9', 'wild_bridge'],
    benefit: '管理员桥接 ≥2 种常规伙伴自然消除时，以管理员位置为中心追加十字 5 格清除（可碎冰毁岩，每次操作限 1 次）。',
    cost: '',
  },
  {
    id: 'evo_10',
    name: '别礼 · 严霜之舞',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 10,
    requires: ['pet_10', 'ice_contract'],
    benefit: '「临终别礼」横斩后留下幻影，下一波自然消除追加清除最多 3 只冰封团团（不足补击最高列露出端，可碎冰毁岩）。',
    cost: '',
  },
  {
    id: 'evo_11',
    name: '梨诺 · 安可演出',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 11,
    requires: ['pet_11', 'combo_score'],
    benefit: '演唱期间达成 3 连击及以上时，演唱延长 +2 投且剩余回能次数 +2（同段演唱限延长 1 次）。',
    cost: '',
  },
  {
    id: 'evo_12',
    name: '陈千语 · 冽风霜',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 12,
    requires: ['pet_12', 'focused_vertical'],
    benefit: '陈千语纵消累计 3 次触发双剑十字斩，向四向各延伸 2 格（可碎冰毁岩）；同波取最长一列，四连及以上计 2 次。',
    cost: '',
  },
  {
    id: 'evo_13',
    name: '佩丽卡 · 循环协议',
    cat: 'evolution',
    rarity: 'legendary',
    isEvolution: true,
    max: 1,
    pet: 13,
    requires: ['pet_13', 'super_cap'],
    benefit: '导电闪链额外弹射目标增至 3 个（含标记格最多 4 格，可碎冰毁岩）；若庄方宜在队，每次触发额外补充 1 柄青霆剑。',
    cost: '',
  },
];

function evolutionReady(card, cards) {
  if (!card?.isEvolution) return false;
  const hasAll = (reqs) => Array.isArray(reqs) && reqs.every((id) => cards.includes(id));
  return hasAll(card.requires) || hasAll(card.altRequires);
}

for (const card of STATIC_CARDS) {
  card.arch = CARD_ARCH[card.id] || 'resonance';
  if (card.isEvolution && !card.eligible) {
    card.eligible = (r) => evolutionReady(card, r.cards || []);
  }
}

const EVOLUTION_CARDS = STATIC_CARDS.filter((c) => c.isEvolution);

const STATIC_BY_ID = Object.fromEntries(STATIC_CARDS.map((c) => [c.id, c]));

function makeInviteCard(petId) {
  if (!ALL_NORMAL_PETS.includes(petId)) return null;
  const name = PET_NAMES[petId] || '伙伴';
  return {
    id: 'invite_' + petId,
    name: '战术增援 · ' + name,
    cat: 'squad',
    rarity: 'rare',
    max: 1,
    pet: petId,
    invitePet: petId,
    contract: true,
    benefit: '能量上限 +3、立即回 4 能量、全部消除分倍率 +30%；首次自然消除该伙伴时额外发射 1 枚追踪弹击打高处目标' +
      (STATIC_BY_ID['pet_' + petId] ? '，并解锁「' + name + '」专属应援牌。' : '。'),
    cost: '「' + name + '」加入发牌池（常规种类 +1）',
    eligible: (r) => standbyPets(r.pool).includes(petId),
  };
}

function isInviteId(id) {
  return typeof id === 'string' && id.startsWith('invite_') &&
    ALL_NORMAL_PETS.some(p => id === 'invite_' + p);
}

function getCard(id) {
  if (typeof id !== 'string') return null;
  if (Object.hasOwn(STATIC_BY_ID, id)) return STATIC_BY_ID[id];
  return isInviteId(id) ? makeInviteCard(Number(id.slice(7))) : null;
}

function cardCount(cards, id) {
  let n = 0;
  for (const c of cards) if (c === id) n++;
  return n;
}

// Gate late drafts by actual play, even if one cascade crosses several score thresholds.
function draftGap(count) {
  return count < 7 ? 0 : count < 9 ? 12 : count < 11 ? 16 : 20;
}
function pickTargets(r, id) {
  if (id === 'slim_squad' || id === 'spotlight') return r.pool.slice();
  if (id === 'focused_vertical') {
    const trained = buildModifiers(r).verticalPets;
    return r.pool.filter(p => p !== 12 && !trained.includes(p));
  }
  return [];
}
function nextDraftThreshold(draftCount, scale = 1) {
  let base;
  if (draftCount < DRAFT_THRESHOLDS.length) {
    base = DRAFT_THRESHOLDS[draftCount];
  } else {
    // Endless milestones after 1500-pt victory: 1950, 2500, 3150, 3900, 4750...
    const k = draftCount - DRAFT_THRESHOLDS.length;
    let score = 1950;
    for (let i = 0; i < k; i++) score += Math.min(950, 550 + i * 100);
    base = score;
  }
  return Math.round(base * scale);
}

function isContractRound(draftCount) {
  return CONTRACT_ROUNDS.has(draftCount) || (draftCount >= 14 && (draftCount - 11) % 3 === 0);
}

function buildModifiers(rogue) {
  const cards = rogue.cards || [];
  const has = (id) => cards.includes(id);
  const cnt = (id) => cardCount(cards, id);
  const pool = rogue.pool && rogue.pool.length ? rogue.pool : [1, 2, 3, 4, 5];

  const allSkillsDisabled = has('minimalist');
  const zeroGDomain = has('zero_g_domain');
  const allInSweep = has('all_in_sweep');
  const disabledSkills = [
    allSkillsDisabled || allInSweep,
    allSkillsDisabled || allInSweep,
    allSkillsDisabled || zeroGDomain,
  ];
  const slim = has('slim_squad');
  const scaleCapGain = (v) => (slim && v > 0 ? Math.max(1, Math.ceil(v / 2)) : v);

  let cap = 7;
  let capGain = 0;
  capGain += cnt('energy_tank') * 3;
  if (has('super_cap')) capGain += 5;
  if (has('pet_7')) capGain += 2;
  const inviteCount = cards.filter(isInviteId).length;
  capGain += inviteCount * 3;
  capGain += rogue.thermalCapGain || 0;
  capGain += rogue.tempoCapGain || 0;
  cap += scaleCapGain(capGain);

  if (slim) cap -= 1;
  if (has('spotlight')) cap -= 1;
  if (has('brittle_ice')) cap -= 1;
  if (has('attach_blast')) cap -= 1;
  if (has('meltdown_protocol')) cap -= 2;
  cap = Math.max(5, Math.min(16, cap));

  // Environment stage
  const stage = Math.max(0, Math.min(STAGES.length - 1, rogue.stage || 0));
  const stageDef = STAGES[stage];
  const energyOverload = rogue.activeEvent?.type === 'energy_overload';
  const signalJammed = rogue.activeEvent?.type === 'signal_jam';
  const gravityAnomaly = rogue.activeEvent?.type === 'gravity_anomaly';

  // Base skill costs [swap, flip, clear]
  let c1 = 3,
    c2 = 4,
    c3 = 7;
  if (has('super_cap')) c1 += 1;
  if (has('zero_g_party')) c1 += 1;
  if (has('nimble_swap')) c1 -= 1;
  if (has('attach_lightning')) c1 += 1;

  if (has('swap_master')) c2 += 1;
  if (has('zero_g_party')) c2 -= 1;
  if (has('attach_gravity')) c2 += 1;
  if (zeroGDomain) c2 -= 2;

  if (has('ice_museum')) c3 += 1;
  if (has('nimble_swap')) c3 += 1;
  if (has('high_altitude')) c3 += 1;
  if (has('heat_sweep')) c3 -= 1;
  if (!allInSweep && has('double_sweep')) c3 += 2;
  if (allInSweep) c3 += 1;

  if (energyOverload) {
    c1 += 1;
    c2 += 1;
    c3 += 1;
  }

  c1 = Math.max(1, c1);
  c2 = Math.max(1, c2);
  c3 = Math.max(1, c3);

  // Double sweep guarantees enough cap to fire; general safety clamps every enabled skill <= cap.
  if ((allInSweep || has('double_sweep')) && !disabledSkills[2])
    cap = Math.max(cap, Math.min(16, c3 - Number(energyOverload)));
  c1 = Math.min(cap, c1);
  c2 = Math.min(cap, c2);
  c3 = Math.min(cap, c3);

  // Dynamic single-use free charges & discounts (dedicated free charges take priority over freeSkill)
  const swapFree = !!(rogue.freeSwap || rogue.freeSkill);
  const flipFree = !!(rogue.freeFlip || rogue.freeSkill);
  const clearFree = !!rogue.freeSkill;
  const eff1 = swapFree
    ? 0
    : Math.max(1, c1 - Math.max(rogue.swapDiscount || 0, rogue.nextSkillDiscount > 0 ? 1 : 0));
  const eff2 = flipFree
    ? 0
    : Math.max(1, c2 - Math.max(rogue.flipDiscount || 0, rogue.nextSkillDiscount > 0 ? 1 : 0));
  const eff3 = clearFree ? 0 : Math.max(1, c3 - (rogue.nextSkillDiscount > 0 ? 1 : 0));

  const holdDisabled = has('extreme_compress');
  let holdLimit = 0;
  if (!holdDisabled) {
    if (has('hold_slot') || has('minimalist')) holdLimit = 1;
    if (has('hold_warm')) holdLimit = 2;
    if (has('attach_prism')) holdLimit = Math.min(holdLimit, 1);
  }

  let comboScoreMult = 0;
  if (has('combo_score') || has('minimalist')) comboScoreMult = 1;
  if (has('combo_resonate')) comboScoreMult = 2;

  const wild = has('wild_contract');
  let wildRate = 0;
  if (wild) {
    wildRate = has('pet_9') ? 0.15 : 0.1;
    if (has('wild_vault')) wildRate = Math.max(0.05, wildRate - 0.02);
  }

  const permafrostDomain = has('permafrost_domain');
  let iceRate = stageDef.iceRate;
  if (has('ice_contract')) iceRate = Math.max(iceRate, 0.14);
  if (has('extreme_compress')) iceRate += 0.06;
  if (rogue.extraIce > 0) iceRate += rogue.extraIce;
  if (has('attach_frost')) iceRate = iceRate > 0 ? iceRate + 0.04 : 0.06;
  if (iceRate > 0) {
    if (has('pet_5')) iceRate += 0.04;
    if (has('flame_ripple')) iceRate += 0.06;
    if (has('brittle_ice')) iceRate += 0.05;
    if (has('polar_storm')) iceRate = Math.max(iceRate, 0.26);
    if (permafrostDomain) iceRate = Math.max(iceRate, 0.24);
    iceRate = Math.min(permafrostDomain ? 0.40 : 0.35, iceRate);
  } else if (permafrostDomain) {
    iceRate = 0.24;
  }

  // Special attachment rates normalized to shared 15% cap.
  const rawAttach = {
    blast: has('attach_blast') ? (has('secondary_ignition') ? 0.05 : 0.09) : 0,
    lightning: has('attach_lightning') ? 0.06 : 0,
    prism: has('attach_prism') ? 0.08 : 0,
    frost: has('attach_frost') ? 0.06 : 0,
    gravity: has('attach_gravity') ? 0.08 : 0,
  };
  const rawTotal = Object.values(rawAttach).reduce((a, b) => a + b, 0);
  const attachScale = rawTotal > ATTACH_CAP ? ATTACH_CAP / rawTotal : 1;
  const attachRates = {
    blast: rawAttach.blast * attachScale,
    lightning: rawAttach.lightning * attachScale,
    prism: rawAttach.prism * attachScale,
    frost: rawAttach.frost * attachScale,
    gravity: rawAttach.gravity * attachScale,
  };
  const totalAttachRate = Math.min(ATTACH_CAP, rawTotal);

  let overflowLimitMs = 5000;
  if (has('hold_warm')) overflowLimitMs -= 500;
  if (cnt('long_run') >= 2) overflowLimitMs -= 500;
  if (has('full_bloom')) overflowLimitMs -= 500;
  if (has('wild_bridge')) overflowLimitMs -= 500;
  if (has('heat_sweep')) overflowLimitMs -= 500;
  if (has('blade_dance')) overflowLimitMs -= 500;
  if (has('attach_prism')) overflowLimitMs -= 500;
  if (rogue.extraRedPenaltyMs) overflowLimitMs -= rogue.extraRedPenaltyMs;
  if (has('gambler_glass')) overflowLimitMs = Math.min(overflowLimitMs, 3500);
  overflowLimitMs = Math.max(3000, overflowLimitMs);
  overflowLimitMs += rogue.linuoRescueBonusMs || 0;

  // Vertical match policy
  const allVertical = has('global_vertical') || !!rogue.allVertical;
  const trainedVerticalPets = (rogue.trainedVerticalPets || []).slice();
  const verticalSet = new Set(rogue.verticalPets || []);
  if (pool.includes(12)) verticalSet.add(12);
  for (const p of trainedVerticalPets) verticalSet.add(p);
  const verticalPets = [...verticalSet].filter((p) => ALL_NORMAL_PETS.includes(p));

  // Multiplicative global score scaling (stage risk-reward ramp + cards; Stage Ⅰ = 1.0)
  let scoreMult = stageDef.scoreMult || 1;
  scoreMult *= 1 + inviteCount * 0.3;
  if (has('full_bloom') && pool.length >= roster.squadLimit) scoreMult *= 1.25;
  if (has('minimalist')) scoreMult *= 2.2;
  if (has('gambler_glass')) scoreMult *= 1.3;

  const comboBonus =
    has('combo_resonate') && !has('gravity_echo') && !has('free_chain');

  const petCardsCount = cards.filter(id => STATIC_BY_ID[id]?.cat === 'pet').length;
  const stormProtocol = has('storm_protocol');
  const chainReaction = has('chain_reaction');

  return {
    pool,
    types: pool.length,
    stage,
    stageDef,
    energyOverload,
    signalJammed,
    gravityAnomaly,
    allVertical,
    verticalCharges: allVertical ? (rogue.verticalCharges ?? 2) : 0,
    verticalPets,
    trainedVerticalPets,
    cap,
    baseCosts: [c1, c2, c3],
    costs: [eff1, eff2, eff3],
    swapFree,
    flipFree,
    disabledSkills,
    allSkillsDisabled,
    holdDisabled,
    holdLimit,
    hold: holdLimit > 0,
    holdMeltsIce: has('hold_warm'),
    comboScore: comboScoreMult > 0,
    matchBonus: has('combo_score') ? 1 : 0,
    comboScoreMult,
    comboBonus,
    wild,
    wildRate,
    iceRate,
    attachRates,
    totalAttachRate,
    overflowLimitMs,
    scoreMult,
    tankSize: cnt('energy_tank') * 2,
    overflowEnergyToScore: has('super_cap') ? 5 : 0,
    longRunLayers: cnt('long_run'),
    doubleSalute: has('double_salute'),
    draftChoices: has('fate_four') ? 4 : 3,
    thresholdScale: 1,
    singleMatchPenalty:
      (has('combo_resonate') ? 1 : 0) + (has('polar_storm') ? 1 : 0),
    // Pet upgrade powers (all 13 active characters)
    pet1: has('pet_1'),
    pet2: has('pet_2'),
    pet3: has('pet_3'),
    pet4: has('pet_4'),
    pet5: has('pet_5'),
    pet6: has('pet_6'),
    pet7: has('pet_7'),
    pet8: has('pet_8'),
    pet9: has('pet_9'),
    pet10: has('pet_10'),
    pet11: has('pet_11'),
    pet12: has('pet_12'),
    pet13: has('pet_13'),
    // 13 Legendary evolutions
    evo1: has('evo_1'),
    evo2: has('evo_2'),
    evo3: has('evo_3'),
    evo4: has('evo_4'),
    evo5: has('evo_5'),
    evo6: has('evo_6'),
    evo7: has('evo_7'),
    evo8: has('evo_8'),
    evo9: has('evo_9'),
    evo10: has('evo_10'),
    evo11: has('evo_11'),
    evo12: has('evo_12'),
    evo13: has('evo_13'),
    petCardsCount,
    // Squad & color
    fullBloomBonus: has('full_bloom') ? Math.max(0, pool.length - 5) * 3 : 0,
    spotlightPet: has('spotlight') ? rogue.spotlight || 0 : 0,
    colorWeave: has('color_weave'),
    // Wild extras
    wildBridge: has('wild_bridge'),
    wildVault: has('wild_vault'),
    // Ice extras
    iceBreakScore: (has('ice_contract') ? 5 : 0) + (has('flame_ripple') ? 2 : 0) + (permafrostDomain ? 4 : 0),
    iceBreakEnergy: has('ice_contract'),
    iceNineGrid: has('flame_ripple'),
    iceInstantClear: has('brittle_ice'),
    polarStorm: has('polar_storm'),
    iceMuseum: has('ice_museum'),
    thermalRec: has('thermal_rec'),
    permafrostDomain,
    // Skill extras
    swapFrozenAllowed: has('nimble_swap'),
    swapMaster: has('swap_master'),
    zeroGParty: has('zero_g_party'),
    gravityEcho: has('gravity_echo'),
    zeroGDomain,
    heatSweep: has('heat_sweep'),
    clearRowsCount: allInSweep ? 3 : has('double_sweep') ? 2 : 1,
    allInSweep,
    skillTempo: has('skill_tempo'),
    freeChain: has('free_chain'),
    overloadCore: has('overload_core'),
    emergencyRepair: has('emergency_repair'),
    // Vertical & Attachment extras
    crossResonance: has('cross_resonance'),
    chainReaction,
    secondaryIgnition: has('secondary_ignition'),
    stormProtocol,
    meltdownProtocol: has('meltdown_protocol'),
    lightningRange: stormProtocol ? 6 : 4,
    blastExpanded: has('meltdown_protocol'),
    rockRisk: (stormProtocol ? 1 : 0) + (chainReaction ? 1 : 0) + Number(has('extreme_compress')),
    rockCapBonus: Number(stormProtocol) + Number(has('extreme_compress')),
    // Risk & shield
    bladeDance: has('blade_dance'),
    aegisShield: has('aegis_shield'),
    highAltitude: has('high_altitude'),
    capGrowthHalved: slim,
  };
}

// Compare actual capped values without consuming the run's RNG or changing the offer.
function previewChanges(rogue, id) {
  const before = buildModifiers(rogue);
  const next = { ...rogue, cards: [...rogue.cards, id], pool: rogue.pool.slice() };
  const card = getCard(id);
  if (card.invitePet) next.pool.push(card.invitePet);
  if (id === 'slim_squad') next.pool.pop(); // Only pool size affects the figures below.
  if (id === 'extreme_compress') while (next.pool.length > 4 && next.pool.length > rogue.pool.length - 2) next.pool.pop();
  if (['rewrite', 'gambler_glass', 'wild_contract', 'pet_9', 'global_vertical'].includes(id)) {
    const standby = standbyPets(next.pool)[0];
    if (standby) next.pool.push(standby);
    else if (id === 'pet_9') next.extraRedPenaltyMs = (next.extraRedPenaltyMs || 0) + 500;
    else next.extraIce = (next.extraIce || 0) + 0.08;
  }
  const after = buildModifiers(next);
  const changes = [];
  function compare(label, from, to, suffix = '') {
    if (from !== to) changes.push(label + ' ' + from + ' → ' + to + suffix);
  }
  if (!after.allSkillsDisabled) {
    compare('能量上限', before.cap, after.cap);
    ['换位', '反转', '清行'].forEach((name, i) => {
      if (after.disabledSkills[i] && !before.disabledSkills[i]) changes.push(name + ' 禁用');
      else if (!after.disabledSkills[i]) compare(name, before.baseCosts[i], after.baseCosts[i], ' 能量');
    });
  } else if (!before.allSkillsDisabled) {
    changes.push('主动技能 全部禁用');
  }
  if (!after.holdDisabled) compare('暂存', before.holdLimit, after.holdLimit, ' 次/投');
  compare('自救', before.overflowLimitMs / 1000, after.overflowLimitMs / 1000, ' 秒');
  compare('百搭', Math.round(before.wildRate * 100), Math.round(after.wildRate * 100), '%');
  compare('冰封', Math.round(before.iceRate * 100), Math.round(after.iceRate * 100), '%');
  compare('附着', Math.round(before.totalAttachRate * 100), Math.round(after.totalAttachRate * 100), '%');
  compare('倍率', +before.scoreMult.toFixed(2), +after.scoreMult.toFixed(2), ' 倍');
  if (id === 'global_vertical' && !before.allVertical) changes.push('全局纵消 2/2 · 横消补充');
  if (id === 'focused_vertical') changes.push('纵消 +1 伙伴');
  if (id === 'extreme_compress') changes.push('暂存 禁用');
  if (card.isEvolution) changes.push('✨ 传奇进化');
  return changes;
}

function analyzeBuild(rogue) {
  const cards = rogue.cards || [];
  const pool = rogue.pool || [];
  const scores = {};
  for (const id of Object.keys(ARCHETYPES)) scores[id] = 0;

  for (const pet of pool) {
    for (const [id, arch] of Object.entries(ARCHETYPES)) {
      if (arch.pets.includes(pet)) scores[id] += 1;
    }
  }
  if (cards.includes('wild_contract')) scores.wild += 2;
  for (const cid of cards) {
    const c = getCard(cid);
    if (!c || !c.arch || !ARCHETYPES[c.arch]) continue;
    scores[c.arch] = (scores[c.arch] || 0) + (c.isEvolution ? 4 : c.cat === 'pet' ? 3 : c.contract ? 2 : 1.5);
  }
  const ranked = Object.entries(scores)
    .filter(([id, v]) => ARCHETYPES[id] && v > 0)
    .sort((a, b) => b[1] - a[1]);
  const primary = ranked.length ? ARCHETYPES[ranked[0][0]] : ARCHETYPES.resonance;
  const tags = ranked.slice(0, 2).map(([id]) => ARCHETYPES[id]);

  const readyEvolutions = [];
  const nearEvolutions = [];
  for (const evo of EVOLUTION_CARDS) {
    if (cards.includes(evo.id)) continue;
    if (evolutionReady(evo, cards)) {
      readyEvolutions.push(evo);
      continue;
    }
    const sets = [evo.requires, ...(evo.altRequires ? [evo.altRequires] : [])];
    for (const reqs of sets) {
      const owned = reqs.filter((id) => cards.includes(id));
      const missing = reqs.filter((id) => !cards.includes(id));
      if (owned.length === 1 && missing.length === 1) {
        nearEvolutions.push({ evo, owned, missing, reqs });
        break;
      }
    }
  }
  return { primary, tags, scores, readyEvolutions, nearEvolutions };
}

function cardSynergies(rogue, id) {
  const card = getCard(id);
  if (!card) return { arch: null, compareLine: '', recipeLine: '', synergyNotes: [], unlocksEvo: [] };
  const cards = rogue.cards || [];
  const arch = ARCHETYPES[card.arch] || null;
  let compareLine = '';
  if (card.cat === 'pet' && card.pet && PET_ABILITIES[card.pet]) {
    const ab = PET_ABILITIES[card.pet];
    compareLine = ab.baseName + ' → ' + ab.upgradeName;
  }
  let recipeLine = '';
  if (card.isEvolution) {
    recipeLine = '合成：' + card.requires.map((rid) => getCard(rid)?.name || rid).join(' ＋ ');
    if (card.altRequires) {
      recipeLine += '（或 ' + card.altRequires.map((rid) => getCard(rid)?.name || rid).join(' ＋ ') + '）';
    }
  }
  const unlocksEvo = [];
  const synergyNotes = [];
  for (const evo of EVOLUTION_CARDS) {
    if (cards.includes(evo.id)) continue;
    const sets = [evo.requires, ...(evo.altRequires ? [evo.altRequires] : [])];
    for (const reqs of sets) {
      if (!reqs.includes(id)) continue;
      const other = reqs.filter((rid) => rid !== id);
      if (other.every((rid) => cards.includes(rid))) {
        unlocksEvo.push(evo.name);
        synergyNotes.push('可解锁进化：' + evo.name);
      } else {
        const otherNames = other.map((rid) => getCard(rid)?.name || rid).join('＋');
        synergyNotes.push('联动 ' + otherNames + ' → ' + evo.name);
      }
      break;
    }
  }
  return { arch, compareLine, recipeLine, synergyNotes: synergyNotes.slice(0, 2), unlocksEvo };
}

function candidateList(rogue, mods) {
  const cards = rogue.cards || [];
  const list = [];
  for (const card of STATIC_CARDS) {
    if (cardCount(cards, card.id) >= card.max) continue;
    if (card.eligible && !card.eligible(rogue, mods)) continue;
    list.push(card);
  }
  for (const petId of standbyPets(rogue.pool)) {
    if (!cards.includes('invite_' + petId)) {
      list.push(makeInviteCard(petId));
    }
  }
  return list;
}

function weightOf(card, round, isContract, analysis = null, stage = 0) {
  if (card.isEvolution) return 9.0;
  let w;
  if (isContract) {
    if (card.invitePet) w = 2.0;
    else if (card.id === 'wild_contract' || card.id === 'ice_contract' || card.id === 'global_vertical') w = 3.0;
    else w = 2.2;
  } else if (round === 0 && card.starter) {
    w = 3.6;
  } else if (card.rarity === 'common') {
    w = round <= 2 ? 3.0 : 1.5;
  } else if (card.rarity === 'rare') {
    w = round === 0 ? 1.8 : 2.6;
  } else {
    w = round <= 1 ? 0.35 : round <= 4 ? 1.0 : 2.2;
  }
  if (analysis) {
    if (analysis.nearEvolutions.some((ne) => ne.missing.includes(card.id))) w *= 2.4;
    if (analysis.tags.some((t) => t.id === card.arch)) w *= 1.7;
  }
  if (['double_salute', 'combo_resonate', 'wild_bridge', 'thermal_rec', 'long_run', 'wild_vault'].includes(card.id)) w *= 1.85;
  if (stage >= 3 && card.id === 'emergency_repair') w *= 1.4;
  return w;
}

function pickWeighted(items, weights, rng) {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return 0;
  let roll = rng() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return i;
  }
  return items.length - 1;
}

function rollOffer(rogue, rng, excludeIds = []) {
  const mods = buildModifiers(rogue);
  const analysis = analyzeBuild(rogue);
  const count = mods.draftChoices;
  const round = rogue.draftCount;
  const contract = isContractRound(round);
  const all = candidateList(rogue, mods);
  const exclude = new Set(excludeIds);

  let pool = contract ? all.filter((c) => c.contract) : all.filter((c) => !c.invitePet);
  if (pool.length < count) pool = all.slice();

  // Prefer cards not in previous rerolled offer when enough candidates exist.
  const fresh = pool.filter((c) => !exclude.has(c.id));
  const work = (fresh.length >= count ? fresh : pool).slice();

  const chosen = [];
  const takeFrom = (subset) => {
    const valid = subset.filter((c) => !chosen.some((x) => x.id === c.id));
    if (!valid.length) return false;
    // Prevent offering two separate invite cards at once unless few options exist.
    const filtered = valid.filter((c) => {
      if (!c.invitePet) return true;
      return chosen.filter((x) => x.invitePet).length < 1;
    });
    const source = filtered.length ? filtered : valid;
    const weights = source.map((c) => weightOf(c, round, contract, analysis, mods.stage));
    const idx = pickWeighted(source, weights, rng);
    chosen.push(source[idx]);
    return true;
  };

  // Guaranteed slot rules per round pacing (Section 11.3):
  if (!contract) {
    if (analysis.readyEvolutions.length > 0 && round >= 3) {
      takeFrom(work.filter((c) => c.isEvolution));
    }
    if (round === 0) {
      takeFrom(work.filter((c) => c.starter));
    } else if (round === 1) {
      takeFrom(work.filter((c) => c.cat === 'pet'));
    } else if (round === 4) {
      takeFrom(work.filter((c) => c.rarity === 'rare' || c.rarity === 'legendary'));
    } else if (round === 6) {
      takeFrom(work.filter((c) => c.cat === 'pet' || c.cat === 'attach' || c.cat === 'vertical'));
    } else if (round === 7) {
      takeFrom(work.filter((c) => c.rarity === 'legendary'));
    }
  }

  let guard = 0;
  while (chosen.length < count && guard++ < 40) {
    if (!takeFrom(work)) {
      if (!takeFrom(all)) break;
    }
  }

  return {
    offer: chosen.map((c) => c.id),
    isContract: contract,
  };
}

function describeActiveSummary(rogue) {
  const m = buildModifiers(rogue);
  const analysis = analyzeBuild(rogue);
  const items = [];
  items.push(m.stageDef.roman + ' ' + m.stageDef.name);
  items.push(analysis.primary.icon + ' ' + analysis.primary.name);
  items.push('在队 ' + m.pool.length + ' 伙伴');
  items.push('能量上限 ' + m.cap);
  items.push(
    m.allSkillsDisabled
      ? '技能已禁用'
      : '消耗 ' + m.costs.map((c, i) => (m.disabledSkills[i] ? '禁' : c)).join('/'),
  );
  if (m.allVertical) items.push('全局纵消 ' + m.verticalCharges + '/2');
  else if (m.verticalPets.length)
    items.push('纵消 ' + m.verticalPets.map((p) => PET_NAMES[p]).join('/'));
  if (m.totalAttachRate > 0) items.push('附着 ' + Math.round(m.totalAttachRate * 100) + '%');
  if (m.holdDisabled) items.push('暂存已禁');
  else if (m.holdLimit > 0) items.push('Hold×' + m.holdLimit);
  if (m.comboScoreMult > 0) items.push('连击分×' + m.comboScoreMult);
  if (m.wild) items.push('管理员 ' + Math.round(m.wildRate * 100) + '%');
  if (m.iceRate > 0) items.push('冰封 ' + Math.round(m.iceRate * 100) + '%');
  if (m.scoreMult > 1.001) items.push('总倍率 ×' + m.scoreMult.toFixed(2).replace(/\.?0+$/, ''));
  if (m.overflowLimitMs !== 5000) items.push('红线 ' + (m.overflowLimitMs / 1000).toFixed(1) + 's');
  const evoCount = (rogue.cards || []).filter((id) => STATIC_BY_ID[id]?.isEvolution).length;
  if (evoCount > 0) items.push('进化×' + evoCount);
  if (rogue.linuoSingDrops > 0) items.push('演唱剩 ' + rogue.linuoSingDrops + ' 投');
  if (rogue.activeEvent) items.push(ENV_EVENTS[rogue.activeEvent.type]?.name || rogue.activeEvent.type);
  return items;
}

const OrbiRogue = {
  ROGUE_WIN_SCORE,
  DRAFT_THRESHOLDS,
  CONTRACT_ROUNDS,
  ATTACH_CAP,
  ALL_NORMAL_PETS,
  PURE_SUPPORT_PETS,
  DIRECT_CLEAR_PETS,
  STAGES,
  stageFor,
  ENV_EVENTS,
  PET_ABILITIES,
  ARCHETYPES,
  EVOLUTION_CARDS,
  evolutionReady,
  analyzeBuild,
  cardSynergies,
  standbyPets,
  PET_NAMES,
  STATIC_CARDS,
  getCard,
  isInviteId,
  makeInviteCard,
  cardCount,
  draftGap, pickTargets,
  nextDraftThreshold,
  isContractRound,
  buildModifiers,
  candidateList,
  rollOffer,
  describeActiveSummary,
  previewChanges,
};
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiRogue;
if (typeof window !== 'undefined') window.OrbiRogue = OrbiRogue;
