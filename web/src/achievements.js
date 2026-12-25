// 消除！山团团！  Achievement definitions and evaluation engine (DOM-free).
'use strict';
const ACHIEVEMENTS = [
  // 消除与连击
  {
    id: 'first_pop',
    name: '初试身手',
    desc: '完成首次横向消除',
    cat: 'combo',
    tier: 'bronze',
    icon: '✨',
  },
  {
    id: 'combo_2',
    name: '连消起步',
    desc: '单次操作打出 2 Combo',
    cat: 'combo',
    tier: 'bronze',
    icon: '🔥',
  },
  {
    id: 'combo_3',
    name: '三连协奏',
    desc: '单局达成 3 Combo',
    cat: 'combo',
    tier: 'silver',
    icon: '⚡',
  },
  {
    id: 'combo_4',
    name: '连锁大师',
    desc: '单局达成 4 Combo',
    cat: 'combo',
    tier: 'gold',
    icon: '🌟',
  },
  {
    id: 'combo_5',
    name: '天降奇观',
    desc: '单局达成 5 Combo 及以上',
    cat: 'combo',
    tier: 'gold',
    icon: '👑',
  },
  {
    id: 'long_5',
    name: '一字长蛇',
    desc: '单次横向消除 5 只及以上相同山团团',
    cat: 'combo',
    tier: 'silver',
    icon: '📏',
  },
  // 技巧与极限
  {
    id: 'multi_group',
    name: '一石二鸟',
    desc: '同一波同时消除 2 组及以上山团团',
    cat: 'skill',
    tier: 'bronze',
    icon: '🎯',
  },
  {
    id: 'first_hold',
    name: '以退为进',
    desc: '首次使用暂存槽（Hold）调整手牌',
    cat: 'skill',
    tier: 'bronze',
    icon: '📦',
  },
  {
    id: 'swap_combo',
    name: '移花接木',
    desc: '使用「换位」触发 2 Combo 及以上连击',
    cat: 'skill',
    tier: 'silver',
    icon: '🔀',
  },
  {
    id: 'flip_combo',
    name: '逆转乾坤',
    desc: '单次「重力反转」触发 3 Combo 及以上连击',
    cat: 'skill',
    tier: 'gold',
    icon: '🌀',
  },
  {
    id: 'full_clear',
    name: '彻底扫除',
    desc: '使用「清底行」一次消满整行（8 或 9 只）',
    cat: 'skill',
    tier: 'silver',
    icon: '🧹',
  },
  {
    id: 'clutch_save',
    name: '悬崖勒马',
    desc: '红线倒计时剩余不足 1.5 秒时成功自救脱险',
    cat: 'skill',
    tier: 'gold',
    icon: '⏱️',
  },
  {
    id: 'top_match',
    name: '绝处逢生',
    desc: '第 8 只落入红线以上直接凑成三连消除',
    cat: 'skill',
    tier: 'gold',
    icon: '💎',
  },
  // 进阶与破冰
  {
    id: 'no_skill_60',
    name: '无招胜有招',
    desc: '不使用任何技能单局达到 60 分',
    cat: 'growth',
    tier: 'silver',
    icon: '🍃',
  },
  {
    id: 'wild_clear',
    name: '金色传说',
    desc: '解锁并消除金色百搭「管理员」',
    cat: 'growth',
    tier: 'silver',
    icon: '🏅',
  },
  {
    id: 'wild_bridge',
    name: '双桥齐飞',
    desc: '用金色管理员同时桥接消除两种不同颜色',
    cat: 'growth',
    tier: 'gold',
    icon: '🌈',
  },
  {
    id: 'ice_15',
    name: '破冰先锋',
    desc: '单局碎冰次数达到 15 次',
    cat: 'growth',
    tier: 'gold',
    icon: '❄️',
  },
  {
    id: 'cold_300',
    name: '寒潮征服者',
    desc: '挑战或今日模式单局突破 300 分',
    cat: 'growth',
    tier: 'gold',
    icon: '🏔️',
  },
  // 模式与收集
  {
    id: 'classic_100',
    name: '原教旨主义',
    desc: '经典模式单局突破 100 分',
    cat: 'mode',
    tier: 'gold',
    icon: '🕹️',
  },
  {
    id: 'daily_100',
    name: '同盘高手',
    desc: '今日挑战单局达到 100 分',
    cat: 'mode',
    tier: 'silver',
    icon: '📅',
  },
  {
    id: 'blitz_150',
    name: '极速闪电',
    desc: '120 秒极速模式单局达到 150 分',
    cat: 'mode',
    tier: 'gold',
    icon: '🚀',
  },
  {
    id: 'blitz_time20',
    name: '时间魔术师',
    desc: '极速模式单局累计连击加时达到 20 秒',
    cat: 'mode',
    tier: 'silver',
    icon: '⌛',
  },
  {
    id: 'all_themes',
    name: '风景收藏家',
    desc: '体验过全部 8 套主题风景背景',
    cat: 'mode',
    tier: 'silver',
    icon: '🖼️',
    stat: 'themes',
    target: 8,
  },
  {
    id: 'total_500',
    name: '团团挚友',
    desc: '累计消除总数达到 500 只山团团',
    cat: 'mode',
    tier: 'gold',
    icon: '🐾',
    stat: 'totalCleared',
    target: 500,
  },
  // 零号委托专属成就 (6)
  {
    id: 'rogue_start',
    name: '初次接单',
    desc: '在零号委托中完成首次卡牌构筑选择',
    cat: 'mode',
    tier: 'bronze',
    icon: '🃏',
  },
  {
    id: 'rogue_5cards',
    name: '牌组初成',
    desc: '在一局零号委托中收集 5 张及以上构筑卡牌',
    cat: 'mode',
    tier: 'silver',
    icon: '🎴',
  },
  {
    id: 'rogue_synergy',
    name: '终末羁绊',
    desc: '在一局零号委托中同时拥有 2 张及以上角色专属应援牌',
    cat: 'growth',
    tier: 'gold',
    icon: '💫',
  },
  {
    id: 'rogue_shield',
    name: '名刀司命',
    desc: '在零号委托触发「应急护盾」红线绝境保命',
    cat: 'skill',
    tier: 'silver',
    icon: '🛡️',
  },
  {
    id: 'rogue_win',
    name: '终末构筑师',
    desc: '零号委托突破 1000 分成功通关',
    cat: 'mode',
    tier: 'gold',
    icon: '🏆',
  },
  {
    id: 'rogue_endless',
    name: '无尽传说',
    desc: '零号委托无尽模式单局突破 2000 分',
    cat: 'mode',
    tier: 'gold',
    icon: '🌠',
  },
];

const BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

function normalize(raw) {
  const unlocked = {};
  if (raw && typeof raw.unlocked === 'object' && raw.unlocked) {
    for (const [id, ts] of Object.entries(raw.unlocked)) {
      if (BY_ID[id] && Number.isSafeInteger(ts) && ts > 0) unlocked[id] = ts;
    }
  }
  const totalCleared = Math.max(0, Number(raw?.stats?.totalCleared) || 0);
  const visitedThemes = Array.isArray(raw?.stats?.visitedThemes)
    ? [...new Set(raw.stats.visitedThemes.filter((s) => typeof s === 'string' && s.length < 32))].slice(
        0,
        16,
      )
    : [];
  return { unlocked, stats: { totalCleared, visitedThemes } };
}

function progress(state, ach) {
  if (!ach.target) return null;
  const cur =
    ach.stat === 'themes'
      ? state.stats.visitedThemes.length
      : ach.stat === 'totalCleared'
        ? state.stats.totalCleared
        : 0;
  return { current: Math.min(cur, ach.target), target: ach.target };
}

function evaluate(state, eventName, payload, game, now = Date.now()) {
  const newly = [];
  const grant = (id) => {
    if (!BY_ID[id] || state.unlocked[id]) return;
    state.unlocked[id] = now;
    newly.push(BY_ID[id]);
  };

  if (eventName === 'theme' && typeof payload === 'string') {
    if (!state.stats.visitedThemes.includes(payload)) {
      state.stats.visitedThemes.push(payload);
    }
    if (state.stats.visitedThemes.length >= 8) grant('all_themes');
    return newly;
  }

  if (eventName === 'hold') {
    grant('first_hold');
    return newly;
  }

  if (eventName === 'shieldSave') {
    grant('rogue_shield');
    return newly;
  }

  if (eventName === 'cardPicked') {
    grant('rogue_start');
  }

  if (eventName === 'victory') {
    grant('rogue_win');
  }

  if (eventName === 'safe' && typeof payload === 'number' && payload <= 1500) {
    grant('clutch_save');
    return newly;
  }

  if (eventName === 'wave' && payload) {
    if (payload.removedCount > 0) {
      grant('first_pop');
      state.stats.totalCleared += payload.removedCount;
      if (state.stats.totalCleared >= 500) grant('total_500');
    }
    if (!payload.direct) {
      if (payload.combo >= 2) grant('combo_2');
      if (payload.combo >= 3) grant('combo_3');
      if (payload.combo >= 4) grant('combo_4');
      if (payload.combo >= 5) grant('combo_5');
      if (payload.maxGroupLen >= 5) grant('long_5');
      if (payload.groupCount >= 2) grant('multi_group');
      if (payload.source === 'swap' && payload.combo >= 2) grant('swap_combo');
      if (payload.source === 'flip' && payload.combo >= 3) grant('flip_combo');
      if (payload.wildBridge) grant('wild_bridge');
      if (payload.clutchTop) grant('top_match');
    } else if (payload.directFullRow) {
      grant('full_clear');
    }
  }

  if (game) {
    if (game.wildCleared >= 1) grant('wild_clear');
    if (game.iceBroken >= 15) grant('ice_15');
    if (game.points >= 60 && game.skillsUsed === 0) grant('no_skill_60');
    if (game.mode === 'classic' && game.points >= 100) grant('classic_100');
    if (game.mode === 'daily' && game.points >= 100) grant('daily_100');
    if ((game.mode === 'growth' || game.mode === 'daily') && game.points >= 300) grant('cold_300');
    if (game.mode === 'blitz' && game.points >= 150) grant('blitz_150');
    if (game.mode === 'blitz' && game.blitzAddedMs >= 20000) grant('blitz_time20');
    if (game.mode === 'rogue' && game.rogue) {
      if (game.rogue.cards.length >= 1) grant('rogue_start');
      if (game.rogue.cards.length >= 5) grant('rogue_5cards');
      const petCards = game.rogue.cards.filter((id) => /^pet_[1-9]$/.test(id)).length;
      if (petCards >= 2) grant('rogue_synergy');
      if (game.rogue.won || game.points >= 1000) grant('rogue_win');
      if (game.rogue.endless && game.points >= 2000) grant('rogue_endless');
    }
  }

  return newly;
}

const OrbiAchievements = {
  ACHIEVEMENTS,
  BY_ID,
  normalize,
  progress,
  evaluate,
};
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiAchievements;
if (typeof window !== 'undefined') window.OrbiAchievements = OrbiAchievements;
