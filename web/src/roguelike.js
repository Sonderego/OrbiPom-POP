// 消除！山团团！  Roguelike mode card pool, modifier aggregation, and smart draft engine (DOM-free).
'use strict';

const ROGUE_WIN_SCORE = 1000;
const DRAFT_THRESHOLDS = [20, 55, 100, 160, 240, 350, 490, 660, 840];
const CONTRACT_ROUNDS = new Set([2, 5, 8]); // 0-indexed: 3rd, 6th, 9th drafts
const ALL_NORMAL_PETS = [1, 2, 3, 4, 5, 6, 7, 8];
const PET_NAMES = ['', '祀', '洛茜', '莱万汀', '汤汤', '伊冯', '诀', '庄方宜', '提弗洛斯', '管理员'];

// Static definitions of 44 unique cards + dynamic `invite_<id>` partner recruitment contracts (= 45 distinct mechanics).
const STATIC_CARDS = [
  // 1. 基础机制与能量经济 (9)
  {
    id: 'hold_slot',
    name: '口袋暂存',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '📦',
    benefit: '解锁 HOLD 暂存槽（每回合限用 1 次，可暂存冰封团团）',
    cost: '',
    starter: true,
    eligible: (r, m) => m.holdLimit === 0,
  },
  {
    id: 'hold_warm',
    name: '暖手双槽',
    cat: 'core',
    rarity: 'rare',
    max: 1,
    icon: '🧤',
    benefit: '每回合可用 2 次 Hold，且冰封团团放入 Hold 立即融化冰壳',
    cost: '红线倒计时 -0.5 秒',
    eligible: (r, m) => m.holdLimit >= 1,
  },
  {
    id: 'combo_score',
    name: '余韵连击',
    cat: 'core',
    rarity: 'common',
    max: 1,
    icon: '🔥',
    benefit: '解锁阶梯连击加分（2/3/4/5+ Combo 每组 +2/+5/+9/+14）',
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
    benefit: '连击加分翻倍，且 2 Combo 起每波额外 +1 能量',
    cost: '普通 1 Combo 仅消 3 只时得分 -1',
    eligible: (r, m) => m.comboScoreMult >= 1,
  },
  {
    id: 'energy_tank',
    name: '能量蓄水池',
    cat: 'core',
    rarity: 'common',
    max: 2,
    icon: '🔋',
    benefit: '能量上限 +3，并立刻回复 +3 点能量',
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
    benefit: '能量上限 +5，满能量时每次溢出充能自动转为 +5 分',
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
    benefit: '横向消 4 只及以上时，超出 3 只的每只额外 +3 分，且 4+ 连额外 +1 能量',
    cost: '第 2 层起红线倒计时 -0.5 秒',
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
    benefit: '单轮同时消除 2 组及以上时，额外 +6 分并 +1 能量',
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
    benefit: '立刻 +2 次免费重抽，此后每次选牌变为 4 选 1',
    cost: '后续选牌分数门槛 +10%',
    eligible: () => true,
  },

  // 2. 九位角色专属应援牌 (9 · 轻融合终末地角色机制)
  {
    id: 'pet_1',
    name: '祀 · 谁都不许扫兴',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 1,
    benefit: '消除「祀」每组额外 +2 分，且令下一次发动技能消耗 -1（最低 1 点）',
    cost: '',
    starter: true,
    eligible: (r, m) => r.pool.includes(1) && !m.allSkillsDisabled,
  },
  {
    id: 'pet_2',
    name: '洛茜 · 狼群连斩',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 2,
    benefit: '2+ Combo 或换位触发消除「洛茜」时每只额外 +3 分；每消 6 只回 +1 能量',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(2),
  },
  {
    id: 'pet_3',
    name: '莱万汀 · 熔火焚灭',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 3,
    benefit: '每消 1 只「莱万汀」叠 1 层熔火，满 4 层触发焚灭：+10 分 +2 能量并融化 2 块冰',
    cost: '清底行消耗 +1',
    starter: true,
    eligible: (r) => r.pool.includes(3),
  },
  {
    id: 'pet_4',
    name: '汤汤 · 大当家水龙卷',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 4,
    benefit: '消除「汤汤」每组额外 +3 分，并卷走全场最高列顶端的 1 只山团团（直接计分，无视冰封）',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(4),
  },
  {
    id: 'pet_5',
    name: '伊冯 · 冰冰弹β型',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 5,
    benefit: '含「伊冯」的消除若同轮有碎冰额外 +2 能量 +5 分；未开冰封时伊冯消除每只 +2 分',
    cost: '若已开冰封则冰封率 +4%',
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
    benefit: '双形态：当前能量 ≥ 一半上限时含「诀」消除得分 ×1.8；能量不足一半时消除额外 +1 能量',
    cost: '',
    starter: true,
    eligible: (r) => r.pool.includes(6),
  },
  {
    id: 'pet_7',
    name: '庄方宜 · 惊霆青霆剑',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 7,
    benefit: '能量上限 +2；消「庄方宜」或 2+ Combo 攒青霆剑（上限 9），开技能倾泻每柄 +3 分',
    cost: '重力反转消耗 +1',
    starter: true,
    eligible: (r, m) => r.pool.includes(7) && !m.allSkillsDisabled,
  },
  {
    id: 'pet_8',
    name: '提弗洛斯 · 浮空猎矢',
    cat: 'pet',
    rarity: 'rare',
    max: 1,
    pet: 8,
    benefit: '重力反转（浮空）期间所有消除得分 ×1.8，且单轮双组同消额外 +8 分',
    cost: '换位消耗 +1',
    starter: true,
    eligible: (r, m) => r.pool.includes(8) && !m.allSkillsDisabled,
  },
  {
    id: 'pet_9',
    name: '管理员 · 终末轴心',
    cat: 'pet',
    rarity: 'legendary',
    max: 1,
    pet: 9,
    benefit: '管理员出现率升至 15%，含管理员消除整组 ×2 分，且每消 1 只管理员额外 +1 能量',
    cost: '未满 8 常规角色时随机增援 1 位（满编则红线 -0.5 秒）',
    eligible: (r, m) => m.wild,
  },

  // 3. 伙伴扩编与阵容策略 (4 静态 + 动态邀约 = 5)
  {
    id: 'full_bloom',
    name: '百花齐放',
    cat: 'squad',
    rarity: 'legendary',
    max: 1,
    icon: '🌸',
    benefit: '每比初始 5 种多 1 种常规伙伴，自然消除每组额外 +3 分（满 8 种再 ×1.25）',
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
    benefit: '从后续发牌池永久剔除 1 种随机常规伙伴（极易连消！）',
    cost: '能量上限 -1，且后续能量扩容收益减半',
    eligible: (r) => r.pool.length >= 5,
  },
  {
    id: 'spotlight',
    name: '焦点招募',
    cat: 'squad',
    rarity: 'common',
    max: 1,
    icon: '🌟',
    benefit: '随机钦定 1 位在队伙伴为焦点，掉落权重 +6% 且消除每只额外 +2 分',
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
    benefit: '连续两波消除不同主色时，本波得分 +40%',
    cost: '连续同色普通 3 连得分 -1',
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
    benefit: '解锁金色万能百搭「管理员」（10% 概率），并立刻把下一只替换为管理员',
    cost: '随机 1 位待命伙伴入队（满 8 位则开启/增加 +8% 冰封）',
    eligible: (r, m) => !m.wild,
  },
  {
    id: 'wild_bridge',
    name: '双桥工程师',
    cat: 'wild',
    rarity: 'rare',
    max: 1,
    icon: '🌈',
    benefit: '管理员桥接 5 只及以上（或同时桥接双色）时，额外 +10 分并 +2 能量',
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
    benefit: '将管理员放入 Hold 时回复 +2 能量（每 3 投限 1 次），放出触发消除 ×1.5 分',
    cost: '管理员出现率 -2%',
    eligible: (r, m) => m.wild && m.holdLimit >= 1,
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
    benefit: '每震碎 1 块冰壳立刻 +3 分，单轮碎冰 ≥ 2 块额外 +1 能量',
    cost: '开启冰封山团团（14% 概率）',
    eligible: (r, m) => m.iceRate === 0,
  },
  {
    id: 'flame_ripple',
    name: '烈焰波纹',
    cat: 'ice',
    rarity: 'rare',
    max: 1,
    icon: '☄️',
    benefit: '破冰范围扩至九宫格 8 格（含斜角），且每碎 1 块冰再额外 +1 分',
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
    benefit: '冰封团团参与横向三连直接连冰消除（取消两段破冰），且照常触发碎冰收益',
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
    benefit: '每次发动任意主动技能时，自动随机震碎场上 2 块冰壳并触发全部破冰收益',
    cost: '冰封率升至 26%，且无碎冰的普通 3 连得分 -1',
    eligible: (r, m) => m.iceRate > 0 && !m.allSkillsDisabled,
  },
  {
    id: 'ice_museum',
    name: '冰雕收藏家',
    cat: 'ice',
    rarity: 'rare',
    max: 1,
    icon: '🏛️',
    benefit: '棋盘上每留存 1 块冰封团团，所有自然消除整组额外 +1 分（最多 +8）',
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
    benefit: '每累计碎冰 5 块，能量上限 +1（最多 +4）并回复 +2 能量',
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
    benefit: '换位消耗 -1（最低 1），且允许直接换位冰封山团团',
    cost: '清底行消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'swap_master',
    name: '移花接木',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '🔀',
    benefit: '换位触发的消除（含连锁）得分 ×1.8，若触发消除立刻返还 1 能量',
    cost: '重力反转消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'zero_g_party',
    name: '失重狂欢',
    cat: 'skill',
    rarity: 'rare',
    max: 1,
    icon: '🌀',
    benefit: '重力反转消耗 -1，反转上浮与落回连锁期间所有消除得分 ×1.6',
    cost: '换位消耗 +1',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'gravity_echo',
    name: '天降回响',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '🌌',
    benefit: '重力反转触发 2+ Combo 时，落地后额外返还 +3 能量并奖励 +8 分',
    cost: '普通投放不触发 Combo 额外充能',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'heat_sweep',
    name: '热浪清道夫',
    cat: 'skill',
    rarity: 'rare',
    max: 1,
    icon: '🧹',
    benefit: '清底行消耗 -1，每清除 3 只底行团团返还 1 能量（满行返 3 点）',
    cost: '红线倒计时 -0.5 秒',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'double_sweep',
    name: '绝地双清',
    cat: 'skill',
    rarity: 'legendary',
    max: 1,
    icon: '💥',
    benefit: '清底行改为同时清除最下面两行且全额计分',
    cost: '清底行消耗 +2（自动保障能量上限足够释放）',
    eligible: (r, m) => !m.allSkillsDisabled,
  },
  {
    id: 'skill_tempo',
    name: '技能节拍器',
    cat: 'skill',
    rarity: 'common',
    max: 1,
    icon: '🎵',
    benefit: '前 3 次发动技能时每次能量上限 +1（共 +3），每次发动技能立刻 +2 分',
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
    benefit: '每累计打出 3 次 2+ Combo，获得 1 次免费技能（下次技能消耗为 0）',
    cost: '普通自然波最多充 1 能量',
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
    benefit: '棋盘每有 1 列高度 ≥ 6 层，全消除得分 +25%；超线成功脱险再奖 +12 分 +2 能量',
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
    benefit: '获得 1 层免死护盾（每过 3 轮选牌自动重充）：红线超时时自动清空底行保命',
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
    benefit: '在棋盘上半区（前 4 行）触发的横向消除得分 ×2 并额外 +1 能量',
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
    benefit: '立刻解锁 Hold 与连击加分，且全消除得分 ×2.2',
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
    benefit: '立刻 +2 次免费重抽，且全消除得分 ×1.35',
    cost: '随机 1 位待命伙伴入队（满编则 +8% 冰封），且红线缩至 3.5 秒',
    eligible: () => true,
  },
];

const STATIC_BY_ID = Object.fromEntries(STATIC_CARDS.map((c) => [c.id, c]));

function makeInviteCard(petId) {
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
    benefit: '能量上限 +3、立刻 +3 能量、全消除基础分 +20%，并解锁「' + name + '」专属应援牌',
    cost: '「' + name + '」加入发牌池（常规种类 +1）',
    eligible: (r) => !r.pool.includes(petId),
  };
}

function getCard(id) {
  if (STATIC_BY_ID[id]) return STATIC_BY_ID[id];
  const m = /^invite_([1-8])$/.exec(String(id || ''));
  if (m) return makeInviteCard(Number(m[1]));
  return null;
}

function isInviteId(id) {
  return /^invite_([1-8])$/.test(String(id || ''));
}

function cardCount(cards, id) {
  let n = 0;
  for (const c of cards) if (c === id) n++;
  return n;
}

function nextDraftThreshold(draftCount, scale = 1) {
  let base;
  if (draftCount < DRAFT_THRESHOLDS.length) {
    base = DRAFT_THRESHOLDS[draftCount];
  } else {
    // Endless milestones after 1000-pt victory: 1300, 1700, 2200, 2800, 3500, 4200...
    const k = draftCount - DRAFT_THRESHOLDS.length;
    let score = 1300;
    for (let i = 0; i < k; i++) score += Math.min(700, 400 + i * 100);
    base = score;
  }
  return Math.round(base * scale);
}

function isContractRound(draftCount) {
  return CONTRACT_ROUNDS.has(draftCount) || (draftCount >= 11 && (draftCount - 8) % 3 === 0);
}

function buildModifiers(rogue) {
  const cards = rogue.cards || [];
  const has = (id) => cards.includes(id);
  const cnt = (id) => cardCount(cards, id);
  const pool = rogue.pool && rogue.pool.length ? rogue.pool : [1, 2, 3, 4, 5];

  const allSkillsDisabled = has('minimalist');
  const slim = has('slim_squad');
  const scaleCapGain = (v) => (slim ? Math.max(1, Math.floor(v / 2)) : v);

  let cap = 7;
  let capGain = 0;
  capGain += cnt('energy_tank') * 3;
  if (has('super_cap')) capGain += 5;
  if (has('pet_7')) capGain += 2;
  const inviteCount = cards.filter(isInviteId).length;
  capGain += inviteCount * 3;
  capGain += rogue.thermalCapGain || 0;
  capGain += rogue.tempoCapGain || 0;
  cap += slim ? scaleCapGain(capGain) : capGain;

  if (slim) cap -= 1;
  if (has('spotlight')) cap -= 1;
  if (has('brittle_ice')) cap -= 1;
  cap = Math.max(5, Math.min(16, cap));

  // Base skill costs [swap, flip, clear]
  let c1 = 3,
    c2 = 4,
    c3 = 7;
  if (has('super_cap')) c1 += 1;
  if (has('pet_8')) c1 += 1;
  if (has('zero_g_party')) c1 += 1;
  if (has('nimble_swap')) c1 -= 1;

  if (has('pet_7')) c2 += 1;
  if (has('swap_master')) c2 += 1;
  if (has('zero_g_party')) c2 -= 1;

  if (has('pet_3')) c3 += 1;
  if (has('ice_museum')) c3 += 1;
  if (has('nimble_swap')) c3 += 1;
  if (has('high_altitude')) c3 += 1;
  if (has('heat_sweep')) c3 -= 1;
  if (has('double_sweep')) c3 += 2;

  c1 = Math.max(1, c1);
  c2 = Math.max(1, c2);
  c3 = Math.max(1, c3);

  // Double sweep guarantees enough cap to fire; general safety clamps every enabled skill <= cap.
  if (has('double_sweep') && cap < c3) cap = Math.min(16, c3);
  c1 = Math.min(cap, c1);
  c2 = Math.min(cap, c2);
  c3 = Math.min(cap, c3);

  // Dynamic single-use discounts (祀 & 连携免费轴)
  let eff1 = c1,
    eff2 = c2,
    eff3 = c3;
  if (rogue.freeSkill) {
    eff1 = eff2 = eff3 = 0;
  } else if (rogue.nextSkillDiscount > 0) {
    eff1 = Math.max(1, c1 - 1);
    eff2 = Math.max(1, c2 - 1);
    eff3 = Math.max(1, c3 - 1);
  }

  let holdLimit = 0;
  if (has('hold_slot') || has('minimalist')) holdLimit = 1;
  if (has('hold_warm')) holdLimit = 2;

  let comboScoreMult = 0;
  if (has('combo_score') || has('minimalist')) comboScoreMult = 1;
  if (has('combo_resonate')) comboScoreMult = 2;

  const wild = has('wild_contract');
  let wildRate = 0;
  if (wild) {
    wildRate = has('pet_9') ? 0.15 : 0.1;
    if (has('wild_vault')) wildRate = Math.max(0.05, wildRate - 0.02);
  }

  let iceRate = 0;
  if (has('ice_contract')) iceRate = 0.14;
  if (rogue.extraIce > 0) iceRate += rogue.extraIce;
  if (iceRate > 0) {
    if (has('pet_5')) iceRate += 0.04;
    if (has('flame_ripple')) iceRate += 0.06;
    if (has('brittle_ice')) iceRate += 0.05;
    if (has('polar_storm')) iceRate = Math.max(iceRate, 0.26);
    iceRate = Math.min(0.35, iceRate);
  }

  let overflowLimitMs = 5000;
  if (has('hold_warm')) overflowLimitMs -= 500;
  if (cnt('long_run') >= 2) overflowLimitMs -= 500;
  if (has('full_bloom')) overflowLimitMs -= 500;
  if (has('wild_bridge')) overflowLimitMs -= 500;
  if (has('heat_sweep')) overflowLimitMs -= 500;
  if (has('blade_dance')) overflowLimitMs -= 500;
  if (rogue.extraRedPenaltyMs) overflowLimitMs -= rogue.extraRedPenaltyMs;
  if (has('gambler_glass')) overflowLimitMs = Math.min(overflowLimitMs, 3500);
  overflowLimitMs = Math.max(3000, overflowLimitMs);

  // Multiplicative global score scaling
  let scoreMult = 1;
  scoreMult *= 1 + inviteCount * 0.2;
  if (has('full_bloom') && pool.length >= 8) scoreMult *= 1.25;
  if (has('minimalist')) scoreMult *= 2.2;
  if (has('gambler_glass')) scoreMult *= 1.35;

  const comboBonus =
    has('combo_resonate') && !has('gravity_echo') && !has('free_chain');

  const petCardsCount = cards.filter((id) => /^pet_[1-9]$/.test(id)).length;

  return {
    pool,
    types: pool.length,
    cap,
    baseCosts: [c1, c2, c3],
    costs: [eff1, eff2, eff3],
    disabledSkills: [allSkillsDisabled, allSkillsDisabled, allSkillsDisabled],
    allSkillsDisabled,
    holdLimit,
    hold: holdLimit > 0,
    holdMeltsIce: has('hold_warm'),
    comboScore: comboScoreMult > 0,
    comboScoreMult,
    comboBonus,
    wild,
    wildRate,
    iceRate,
    overflowLimitMs,
    scoreMult,
    overflowEnergyToScore: has('super_cap') ? 5 : 0,
    longRunLayers: cnt('long_run'),
    doubleSalute: has('double_salute'),
    draftChoices: has('fate_four') ? 4 : 3,
    thresholdScale: has('fate_four') ? 1.1 : 1,
    singleMatchPenalty:
      (has('combo_resonate') ? 1 : 0) + (has('polar_storm') ? 1 : 0),
    // Pet powers
    pet1: has('pet_1'),
    pet2: has('pet_2'),
    pet3: has('pet_3'),
    pet4: has('pet_4'),
    pet5: has('pet_5'),
    pet6: has('pet_6'),
    pet7: has('pet_7'),
    pet8: has('pet_8'),
    pet9: has('pet_9'),
    petCardsCount,
    // Squad & color
    fullBloomBonus: has('full_bloom') ? Math.max(0, pool.length - 5) * 3 : 0,
    spotlightPet: has('spotlight') ? rogue.spotlight || 0 : 0,
    colorWeave: has('color_weave'),
    // Wild extras
    wildBridge: has('wild_bridge'),
    wildVault: has('wild_vault'),
    // Ice extras
    iceBreakScore: (has('ice_contract') ? 3 : 0) + (has('flame_ripple') ? 1 : 0),
    iceBreakEnergy: has('ice_contract'),
    iceNineGrid: has('flame_ripple'),
    iceInstantClear: has('brittle_ice'),
    polarStorm: has('polar_storm'),
    iceMuseum: has('ice_museum'),
    thermalRec: has('thermal_rec'),
    // Skill extras
    swapFrozenAllowed: has('nimble_swap'),
    swapMaster: has('swap_master'),
    zeroGParty: has('zero_g_party'),
    gravityEcho: has('gravity_echo'),
    heatSweep: has('heat_sweep'),
    clearRowsCount: has('double_sweep') ? 2 : 1,
    skillTempo: has('skill_tempo'),
    freeChain: has('free_chain'),
    // Risk & shield
    bladeDance: has('blade_dance'),
    aegisShield: has('aegis_shield'),
    highAltitude: has('high_altitude'),
    capGrowthHalved: slim,
  };
}

function candidateList(rogue, mods) {
  const cards = rogue.cards || [];
  const list = [];
  for (const card of STATIC_CARDS) {
    if (cardCount(cards, card.id) >= card.max) continue;
    if (card.eligible && !card.eligible(rogue, mods)) continue;
    list.push(card);
  }
  for (const petId of ALL_NORMAL_PETS) {
    if (!rogue.pool.includes(petId)) {
      list.push(makeInviteCard(petId));
    }
  }
  return list;
}

function weightOf(card, round, isContract) {
  if (isContract) {
    if (card.invitePet) return 2.2;
    if (card.id === 'wild_contract' || card.id === 'ice_contract') return 3.2;
    return 2.0;
  }
  if (round === 0 && card.starter) return 3.6;
  if (card.rarity === 'common') return round <= 2 ? 3.0 : 1.7;
  if (card.rarity === 'rare') return round === 0 ? 1.8 : 2.6;
  // legendary
  if (round <= 1) return 0.35;
  if (round <= 4) return 1.0;
  return 2.1;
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
    // Prevent offering two separate invite cards at once unless it is a contract round with few options.
    const filtered = valid.filter((c) => {
      if (!c.invitePet) return true;
      const inviteInChosen = chosen.filter((x) => x.invitePet).length;
      return inviteInChosen < (contract ? 1 : 1);
    });
    const source = filtered.length ? filtered : valid;
    const weights = source.map((c) => weightOf(c, round, contract));
    const idx = pickWeighted(source, weights, rng);
    chosen.push(source[idx]);
    return true;
  };

  // Guaranteed slot rules per round pacing:
  if (round === 0 && !contract) {
    takeFrom(work.filter((c) => c.starter));
  } else if (round === 4 && !contract) {
    takeFrom(work.filter((c) => c.rarity === 'rare' || c.rarity === 'legendary'));
  } else if (round === 7 && !contract) {
    takeFrom(work.filter((c) => c.rarity === 'legendary'));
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
  const items = [];
  items.push('在队 ' + m.pool.length + ' 伙伴');
  items.push('能量上限 ' + m.cap);
  items.push(
    m.allSkillsDisabled
      ? '技能已禁用'
      : '消耗 ' + m.costs.join('/'),
  );
  if (m.holdLimit > 0) items.push('Hold×' + m.holdLimit);
  if (m.comboScoreMult > 0) items.push('连击分×' + m.comboScoreMult);
  if (m.wild) items.push('管理员 ' + Math.round(m.wildRate * 100) + '%');
  if (m.iceRate > 0) items.push('冰封 ' + Math.round(m.iceRate * 100) + '%');
  if (m.scoreMult > 1.001) items.push('总倍率 ×' + m.scoreMult.toFixed(2).replace(/\.?0+$/, ''));
  if (m.overflowLimitMs !== 5000) items.push('红线 ' + (m.overflowLimitMs / 1000).toFixed(1) + 's');
  return items;
}

const OrbiRogue = {
  ROGUE_WIN_SCORE,
  DRAFT_THRESHOLDS,
  CONTRACT_ROUNDS,
  ALL_NORMAL_PETS,
  PET_NAMES,
  STATIC_CARDS,
  getCard,
  isInviteId,
  makeInviteCard,
  cardCount,
  nextDraftThreshold,
  isContractRound,
  buildModifiers,
  candidateList,
  rollOffer,
  describeActiveSummary,
};
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiRogue;
if (typeof window !== 'undefined') window.OrbiRogue = OrbiRogue;
