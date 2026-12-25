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
  1: Object.freeze({ baseName: '笔意', baseDesc: '消除祀后，下次换位 -1 能量', upgradeName: '起墨', upgradeDesc: '消除祀后，下次换位完全免费（不可自我刷新）' }),
  2: Object.freeze({ baseName: '血影标记', baseDesc: '消除洛茜标记 1 只剩余洛茜（消除 +3 分）', upgradeName: '燎影时刻', upgradeDesc: '下次自然消除追击标记洛茜及其 1 只相邻团团' }),
  3: Object.freeze({ baseName: '熔火余温', baseDesc: '每组消除莱万汀随机融化 2 块冰', upgradeName: '黄昏', upgradeDesc: '每消 6 只莱万汀全盘融冰；无冰则赋予爆破附着' }),
  4: Object.freeze({ baseName: '水龙卷', baseDesc: '消除汤汤卷走最高列露出端 1 只', upgradeName: '呼风唤浪', upgradeDesc: '同时卷走最高 2 列各 1 只露出端团团' }),
  5: Object.freeze({ baseName: '速冻充能', baseDesc: '消除伊冯后，下次碎冰额外 +1 能量', upgradeName: '冰冰弹·β型', upgradeDesc: '发射 2 枚冰弹优先碎冰消除，无冰击打最高列' }),
  6: Object.freeze({ baseName: '阵诀·智/意', baseDesc: '低能额外 +1 能量；高能该组得分 ×1.4', upgradeName: '破晦前奏', upgradeDesc: '低能 +2 能量；高能追加清除相邻最多 2 只' }),
  7: Object.freeze({ baseName: '惊霆诀', baseDesc: '每波含庄方宜获 1 剑，满 3 剑金色落雷清 3 目标', upgradeName: '惊霆无声', upgradeDesc: '满 3 剑金色雷柱贯穿清除整列（优先超线列）' }),
  8: Object.freeze({ baseName: '逆风借力', baseDesc: '消除提弗洛斯后，下次重力反转 -2 能量', upgradeName: '冰山呼告', upgradeDesc: '消除提弗洛斯后，下次重力反转免费（不可自我刷新）' }),
  9: Object.freeze({ baseName: '万能百搭', baseDesc: '可替代任意常规角色参与匹配', upgradeName: '构成序列', upgradeDesc: '自然消除后将本组主要常规角色复制为下一手' }),
  10: Object.freeze({ baseName: '噬冬', baseDesc: '吸 1 冰壳得 1 寒意（无冰 2 组得 1），满 3 爆发', upgradeName: '临终别礼', upgradeDesc: '满 3 寒意释放幻影横斩清除最多冰行/最密行' }),
  11: Object.freeze({ baseName: '悦心音调', baseDesc: '每波含梨诺获 1 音符，满 2 音符回 2 能量', upgradeName: '闪耀焦点', upgradeDesc: '满音符进入 4 投演唱：前 3 波各 +1 能，首红线 +2s' }),
  12: Object.freeze({ baseName: '归穹宇', baseDesc: '天生支持陈千语纵向 3+ 连消（纯纵消得分 80%、每 2 次充能 1 次）', upgradeName: '见天河', upgradeDesc: '纵消向两端各追加 1 格剑气，四连及以上各 2 格' }),
  13: Object.freeze({ baseName: '导电', baseDesc: '消除佩丽卡施加导电标记，相邻自然消除触发', upgradeName: '即时协议·闪链', upgradeDesc: '导电触发时蓝白电弧弹射清除附近 2 目标' }),
});

function standbyPets(pool) {
  return pool.length >= roster.squadLimit ? [] : ALL_NORMAL_PETS.filter(id => !pool.includes(id));
}

// Static definitions of 81 unique cards + dynamic `invite_<id>` partner recruitment contracts.
const STATIC_CARDS = [
  {
    id: 'rewrite', name: '命运改写', cat: 'squad', rarity: 'legendary', max: 1, icon: '🪶',
    benefit: '每 8 投可在卡组中指定当前伙伴一次，保留附着和冰封。获得时立即可用。',
    cost: '随机增援一位伙伴，不能改写管理员',
    eligible: r => standbyPets(r.pool).length > 0,
  },
  {
    id: 'dispatch', name: '紧急调度', cat: 'squad', rarity: 'rare', max: 1, icon: '📦',
    benefit: '每 10 投可在卡组中换掉当前伙伴，直接取用预告。获得时立即可用。',
    cost: '每次消耗 1 能量，原手牌及附着丢弃',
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
    benefit: '每投一次可暂存一次。空槽收起当前团团，有存货时与它互换。',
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
    benefit: '开启独立暂存槽 B。两槽合计每投可用两次，存入时破冰。',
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
    benefit: '每组 +1 分，连击每组再加 2 / 5 / 9 / 14… 分。第 3 波赠棱镜附着。',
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
    benefit: '连击加分翻倍，第 2 波起每波多回 1 能量。累计 3 波连击奖励后引爆九宫格。',
    cost: '第一波横消中，每组恰好 3 只时少得 1 分',
    eligible: (r, m) => m.comboScoreMult >= 1,
  },
  {
    id: 'energy_tank',
    name: '能量蓄水池',
    cat: 'core',
    rarity: 'common',
    max: 2,
    icon: '🔋',
    benefit: '能量上限 +3，立即回 5。每层可存 2 点溢出能量，付费发动技能后自动补回。',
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
    benefit: '能量上限 +5，溢出每点 +5 分。累计溢出 4 点后，下次自然消除放电攻击 2 格。',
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
    benefit: '横向第 4 只起每只每层 +5 分，回 1 能量。横四连赠爆破附着，每次操作限一次。',
    cost: '升到第 2 层时，自救时间缩短 0.5 秒',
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
    benefit: '同波消两组得 12 分、2 能量，发射两枚追踪弹。第 2 波只消一组也得 6 分、1 能量。',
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
    benefit: '立即获得 2 次重抽。下轮起每次可从 4 张牌里选 1 张。',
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
    benefit: '消除祀后，下一次换位完全免费（不可通过免费换位自我刷新）。',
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
    benefit: '下次任意自然消除时，追击并清除带狼爪标记的洛茜及其 1 只相邻团团。',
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
    benefit: '每自然消除 6 只莱万汀触发全盘融冰；若当前无冰，则为下一只普通团团赋予爆破附着。',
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
    benefit: '消除汤汤时，水龙卷同时卷走最高的 2 列各 1 只露出端团团（可随重力方向切换）。',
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
    benefit: '消除伊冯后发射 2 枚冰弹，优先摧毁冰封目标及冰壳；无冰时攻击最高列露出端 1 只。',
    cost: '',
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
    benefit: '能量不足一半时额外回 2 能量；达到一半时除得分加成外，追加清除相邻最多 2 只团团。',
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
    benefit: '能量上限 +2。集齐 3 柄青霆剑时，释放金色雷柱清除一整列（优先超线列，可碎冰毁岩）。',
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
    benefit: '消除提弗洛斯后，下一次重力反转完全免费（不可通过免费反转自我刷新）。',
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
    benefit: '管理员概率升至 15%。参与自然消除后，将该组主要常规角色复制为下一手牌。',
    cost: '随机增加 1 种常规伙伴。满编时改为自救时间缩短 0.5 秒',
    eligible: (r, m) => m.wild,
  },
  {
    id: 'pet_10',
    name: '别礼 · 临终别礼',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 10,
    benefit: '集齐 3 层寒意后释放幻影横斩，清除冰封最多的一行（无冰则清除最拥挤的非空行，可毁岩）。',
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
    benefit: '集满 2 枚音符回 2 能量时进入 4 投演唱：前 3 波自然消除各 +1 能量，首次红线 +2 秒。',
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
    benefit: '陈千语纵消时向两端各追加 1 格剑气，四连及以上各 2 格，可碎冰毁岩。',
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
    benefit: '导电标记被相邻自然消除触发时，蓝白色闪电向附近最多 2 个目标弹射清除（可碎冰毁岩）。',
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
    benefit: '选择一位伙伴获得专属纵消，最多训练两位。陈千语天生能纵消。',
    cost: '获得纵消的伙伴常规抽取权重略降；纯专属纵消得分 80%、每 2 次充能 1 次',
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
    benefit: '全局纵消初始 2 次，每波耗 1 次。横消每波补 1 次，最多 2 次。专属纵消始终免费。',
    cost: '增援 1 位（满编冰封 +8%）。纯全局纵消得分 70%，无基础回能，能力效率减半',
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
    benefit: '超过 5 人每多一人每组 +3 分，满编再 ×1.25。连续三波主角各异，赠棱镜并回 2 能量。',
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
    benefit: '指定一位伙伴移出发牌池。棋盘和预告保持不变。',
    cost: '能量上限 -1，扩容加成合计减半，向上取整且至少保留 1 点加成',
    eligible: (r, m) => r.pool.length >= 5 && !m.allVertical,
  },
  {
    id: 'spotlight',
    name: '焦点招募',
    cat: 'squad',
    rarity: 'common',
    max: 1,
    icon: '🌟',
    benefit: '指定一位焦点伙伴，提高抽取概率。自然消除每只 +3 分，每波额外回 1 能量。',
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
    benefit: '本波与上次主角不同，得分 ×1.6。累计两次换色，追击最高列 1 格。',
    cost: '与上次同色时，首波三消少得 1 分',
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
    benefit: '下一只变为管理员，以后有 10% 概率抽到它。可替代任意角色凑横排。',
    cost: '随机增援 1 位伙伴。满编时改为冰封率 +8%',
    eligible: (r, m) => !m.wild,
  },
  {
    id: 'wild_bridge',
    name: '双桥工程师',
    cat: 'wild',
    rarity: 'rare',
    max: 1,
    icon: '🌈',
    benefit: '管理员连起两种角色或参与五消，+15 分并回 2 能量。桥接两种角色时追加十字攻击。',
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
    benefit: '暂存管理员回 2 能量，冷却 3 投。取出后投放，含管理员的横消得分 ×1.5。',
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
    benefit: '每破 1 块冰得 5 分。同波破冰至少 2 块，回 1 能量并赠冰霜附着，每次操作限赠一次。',
    cost: '开启冰封山团团（14% 概率）',
    eligible: (r) => !r.cards.includes('ice_contract'),
  },
  {
    id: 'flame_ripple',
    name: '烈焰波纹',
    cat: 'ice',
    rarity: 'rare',
    max: 1,
    icon: '☄️',
    benefit: '消除也能震碎斜角的冰。每破 1 块冰额外得 2 分。',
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
    benefit: '冰封团团参与横消时直接消失，仍可获得破冰奖励。',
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
    benefit: '每次使用技能随机打碎最多 2 块冰，照常获得破冰奖励。',
    cost: '冰封率至少 26%，且无碎冰的首波三消少得 1 分',
    eligible: (r, m) => m.iceRate > 0 && !m.allSkillsDisabled,
  },
  {
    id: 'ice_museum',
    name: '冰雕收藏家',
    cat: 'ice',
    rarity: 'rare',
    max: 1,
    icon: '🏛️',
    benefit: '每块留冰每组 +1 分，最多 +8。留冰时消除庄方宜、莱万汀、别礼或梨诺，额外积累 1 层。',
    cost: '清底行消耗 +1',
    eligible: (r, m) => m.iceRate > 0,
  },
  {
    id: 'thermal_rec',
    name: '热能回收',
    cat: 'ice',
    rarity: 'common',
    max: 1,
    icon: '♨️',
    benefit: '每破 5 块冰回 2 能量。前 4 次各扩容 1 点并赠冰霜附着。',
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
    benefit: '换位少耗 1 能量，还能交换冰封团团。',
    cost: '清底行消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[0],
  },
  {
    id: 'swap_master',
    name: '移花接木',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '🔀',
    benefit: '换位引发自然消除得分 ×2，首波回 2 能量并在消除中心追加十字攻击。',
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
    benefit: '反转少耗 1 能量，反转消除得分 ×1.8。上浮时消除赠引力附着。',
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
    benefit: '反转首波消除发射 1 枚猎矢，第二波再射 2 枚，落回后得 15 分并返 3 能量。',
    cost: '失去「连锁共振」的额外充能',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[1],
  },
  {
    id: 'heat_sweep',
    name: '热浪清道夫',
    cat: 'skill',
    rarity: 'rare',
    max: 1,
    icon: '🧹',
    benefit: '清行少耗 1 能量，每清 3 只返 1 点，最多 3 点。向相邻未清行溅射最多 2 格。',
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
    benefit: '清底行一次清掉最下方两行，每只照常计分。',
    cost: '清底行消耗 +2（自动保障能量上限足够释放）',
    eligible: (r, m) => !m.allSkillsDisabled && !m.disabledSkills[2] && !r.cards.includes('all_in_sweep'),
  },
  {
    id: 'skill_tempo',
    name: '技能节拍器',
    cat: 'skill',
    rarity: 'common',
    max: 1,
    icon: '🎵',
    benefit: '每次技能 +5 分，前 3 次各扩容 1 点。每 3 次回 2 能量，下一次技能附带两枚追踪弹。',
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
    benefit: '连击第 2 波起每波记 1 次，累计 3 次后下个技能免费。',
    cost: '失去「连锁共振」的额外充能',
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
    benefit: '每列高达 6 层得分 +25%，并为蓄力角色额外积 1 层。解除红线再得 12 分和 2 能量。',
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
    benefit: '红线超时自动清除承重行。用掉后累计完成 4 次横向四连或连击波即可恢复。',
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
    benefit: '危险侧 4 行内自然消除得分 ×2，每波回 1 能量，追加十字攻击。',
    cost: '清底行消耗 +1',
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
    benefit: '立即解锁暂存和连击加分。所有消除得分 ×2.2。',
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
    benefit: '获得 2 次重抽，消除分 ×1.3。每 12 投随机获得爆破附着或冰封下一只普通伙伴。',
    cost: '随机 1 位待命伙伴入队（满编则 +8% 冰封），且自救时间最多 3.5 秒',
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
    benefit: '立即获得一次爆破附着，之后基础概率 9%。落地引发 3×3 爆破。',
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
    benefit: '解锁雷电附着（基础 6% 概率），落地后沿重力方向贯穿最多 4 格。',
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
    benefit: '解锁棱镜附着（基础 8% 概率），落地时智能变色匹配周围最优消除。',
    cost: '暂存上限最多 1 次，自救时间 -0.5 秒',
    eligible: () => true,
  },
  {
    id: 'attach_frost',
    name: '极寒弹药',
    cat: 'attach',
    rarity: 'rare',
    max: 1,
    icon: '❄️',
    benefit: '解锁冰霜附着（基础 6% 概率），落地后触发十字攻击并破冰。',
    cost: '冰封率 +4%（未开冰封时提前以 6% 开启）',
    eligible: () => true,
  },
  {
    id: 'attach_gravity',
    name: '引力奇点',
    cat: 'attach',
    rarity: 'rare',
    max: 1,
    icon: '🌀',
    benefit: '解锁引力附着（基础 8% 概率），落地后将同排两侧最近团团拉拢贴合。',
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
    benefit: '横纵交叉消除时，在交叉点追加一次 3×3 九宫格爆破（每投限 1 次）。',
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
    benefit: '满能量发动技能时，本回合自然消除得分 ×1.8、额外 +12 分并随机碎冰/碎岩最多 3 块。',
    cost: '释放后能量清零',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'emergency_repair',
    name: '应急维修',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '🛠️',
    benefit: '每 6 投自动摧毁 1 块岩石并得 3 分（无岩则融冰 1 块）。',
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
    benefit: '打出 3 Combo 及以上时，赋予下一只普通团团爆破附着（每投限 1 次）。',
    cost: '触发时 25% 概率落下一块岩石',
    eligible: (r, m) => m.comboScore || m.attachRates.blast > 0,
  },
  {
    id: 'secondary_ignition',
    name: '二次点火',
    cat: 'attach',
    rarity: 'legendary',
    max: 1,
    icon: '🎇',
    benefit: '爆破后沿十字四向追击 4 格内的首个残留目标，每投一次。',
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
    cost: '永久禁用暂存，冰封率 +6 个百分点，落石概率增加',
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
    benefit: '雷电附着增至 6 格；所有雷电攻击（庄方宜/佩丽卡/雷电附着）按 100% 计分并 +4 分。',
    cost: '岩石提前出现且棋盘岩石上限 +1',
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
    benefit: '反转减费 2，消除分 ×2.2，实付至少 2 点返 1 点。堆到 6 层时反转追击 2 格，每投限一次。',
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
    benefit: '清行一次扫除 3 行，基础消耗改为 8 能量。',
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
    benefit: '每次破冰额外 +4 分，单波破冰 ≥2 块时追加冰霜冲击高列。',
    cost: '冰封率升至至少 24%（上限 40%）',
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
    benefit: '爆破附着外扩 4 格，爆破与莱万汀「黄昏」各额外 +8 分。',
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
    benefit: '免费换位触发自然消除后，将附近 1 只普通团团转化为本波主要角色。',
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
    benefit: '单次操作达成 3 Combo 时，追加一次双目标狼爪追击。',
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
    benefit: '触发「黄昏」后，在棋盘最密集处追加一次 3×3 九宫格爆破。',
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
    benefit: '出现超线列时立刻对该列额外释放一次水龙卷自救（每 15 投限 1 次）。',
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
    benefit: '每累计碎冰 6 块，自动赋予下一只普通团团冰霜附着。',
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
    benefit: '消除诀时每完成 1 次智/意形态切换积 1 层阵诀，满 3 层在最拥挤处触发 3×3 清除。',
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
    benefit: '「惊霆无声」整列金色雷击时，向左右相邻两列各追加 2 格金色雷击。',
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
    benefit: '免费重力反转期间自然消除时，额外落下 3 枚猎矢清除高处目标。',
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
    benefit: '管理员桥接两种角色消除时，以管理员位置为中心追加十字 5 格清除。',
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
    benefit: '「临终别礼」横斩后留下幻影，下一波自然消除追加清除最多 3 只冰封/高列目标。',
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
    benefit: '演唱期间达成 3 Combo 时，演唱延长 +2 投且回能次数 +2（同段演唱限延长 1 次）。',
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
    benefit: '陈千语纵消累计 3 次触发十字斩，每个方向延伸 2 格。同波取最长一列，四连及以上计 2 次。',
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
    benefit: '导电闪链弹射增至 4 目标；若庄方宜在队，每次闪链额外补充 1 柄青霆剑。',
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
    benefit: '能量上限 +3、恢复 4 能量、消除分 +30%，首次消除该伙伴额外触发一次追击' +
      (STATIC_BY_ID['pet_' + petId] ? '，并解锁「' + name + '」专属应援牌' : '。'),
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
  const scaleCapGain = (v) => (slim ? Math.max(1, Math.ceil(v / 2)) : v);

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
  }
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
