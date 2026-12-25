'use strict';
const $ = (id) => document.getElementById(id);
const DEFAULT_SHARE_URL = 'https://sonderego.github.io/OrbiPom-POP/';
const hosted = /^https?:$/.test(location.protocol);
const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
const shareFallback = !hosted || isLoopback;
// Mirrors and Pages may use different subdirectories. Local previews fall back to the live Pages URL.
const url = shareFallback ? DEFAULT_SHARE_URL : location.origin + location.pathname;
let qrCanvas = null;
const board = $('board'),
  ctx = board.getContext('2d');
const modal = $('modal');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const touch = () => matchMedia('(pointer:coarse)').matches;
const { awaken, sound, setBgm, suspendBgm, duckBgm, setVoiceDuck } = OrbiAudio;
const pets = [];
for (const pet of OrbiPets.catalog) {
  const img = new Image();
  img.src = pet.src;
  img.alt = pet.name;
  pets[pet.id] = img;
}
const ALL_MODES = ['growth', 'rogue', 'daily', 'blitz', 'classic'];
const modeName = (m, daily = '') =>
  m === 'classic'
    ? '经典模式'
    : m === 'rogue'
      ? '零号委托'
      : m === 'blitz'
        ? '极速 120s'
        : m === 'daily'
          ? daily
            ? '今日挑战 ' + daily.slice(5)
            : '今日挑战'
          : '挑战模式';
const shortModeLabel = (m) =>
  m === 'classic'
    ? '经典最高'
    : m === 'rogue'
      ? '零号委托最高'
      : m === 'blitz'
        ? '极速最高'
        : m === 'daily'
          ? '今日最高'
          : '挑战最高';
const petNames = OrbiPets.names;
const backgrounds = [
  { id: 'christmas', name: '圣诞夜', mood: '飘雪', src: './assets/bg-christmas.webp' },
  { id: 'maple-onsen', name: '秋枫温泉', mood: '落枫', src: './assets/bg-maple-onsen.webp' },
  { id: 'glowwood', name: '萤火森境', mood: '森萤', src: './assets/bg-glowwood.webp' },
  { id: 'clouds', name: '星河垂钓', mood: '星辰', src: './assets/bg-clouds.webp' },
  { id: 'beach', name: '海盐汽水', mood: '气泡', src: './assets/bg-beach.webp' },
  { id: 'aurora-rail', name: '极光夜行列车', mood: '极光', src: './assets/bg-aurora-rail.webp' },
  { id: 'lantern-river', name: '花灯水巷', mood: '萤火', src: './assets/bg-lantern-river.webp' },
  { id: 'sky', name: '经典星空', mood: '星辰', src: './assets/sky.webp' },
];
const read = (k, d) => {
  try {
    return localStorage.getItem('orbipom.' + k) ?? d;
  } catch {
    return d;
  }
};
const save = (k, v) => {
  try {
    if (v === null) localStorage.removeItem('orbipom.' + k);
    else localStorage.setItem('orbipom.' + k, String(v));
    return true;
  } catch {
    return false;
  }
};
function readJSON(key) {
  try {
    return JSON.parse(read(key, 'null'));
  } catch {
    return null;
  }
}
let records = readJSON('records');
if (!Array.isArray(records)) records = [];
records = records
  .filter(
    (r) =>
      r &&
      [r.points, r.highest, r.drops, r.date].every(Number.isSafeInteger) &&
      r.date > 0 &&
      r.date < 8640000000000000 &&
      ALL_MODES.includes(r.mode),
  )
  .slice(0, 50);

const legacyBest = Math.max(0, Number(read('best', 0)) || 0);
const storedBests = readJSON('bests');
let bests = {
  growth: Math.max(0, Number(storedBests?.growth) || 0),
  rogue: Math.max(0, Number(storedBests?.rogue) || 0),
  daily: Math.max(0, Number(storedBests?.daily) || 0),
  blitz: Math.max(0, Number(storedBests?.blitz) || 0),
  classic: Math.max(0, Number(storedBests?.classic) || 0),
};
for (const r of records) {
  if (r.points > bests[r.mode]) bests[r.mode] = r.points;
}
if (legacyBest > Math.max(bests.growth, bests.rogue, bests.daily, bests.blitz, bests.classic)) {
  bests.growth = legacyBest;
}
const modeBest = (m) => bests[m] || 0;
let initial = 0,
  recordNotified = false,
  recordPopTimer = 0;

let achState = OrbiAchievements.normalize(readJSON('achievements'));
let achCat = 'all';
const achQueue = [];
let achToastTimer = 0;

const savedMode = read('mode', 'growth');
let selected = ALL_MODES.includes(savedMode) ? savedMode : 'growth';
const savedBg = read('bg', 'sky');
let vgaEnabled = read('vga', '0') === '1';
let showAllCards = read('draftStyle', 'single') === 'all';
let bgIndex = Math.max(
  0,
  backgrounds.findIndex((b) => b.id === savedBg),
);
let quiet = read('mute', '0') === '1',
  bgmOn = read('bgm', '1') !== '0',
  checkpoint = readJSON('checkpoint');
if (!OrbiGame.valid(checkpoint)) checkpoint = null;

// Phase 4 preferences, voice player & codex (zero permanent stat buffs).
const DEFAULT_PREFS = {
  voiceEnabled: true,
  voiceVolume: 0.9,
  animLevel: 'full',
  shakeEnabled: true,
  particleQuality: 'high',
  abilityBarMode: 'auto',
  verticalHint: true,
  attachTipMode: 'first',
};
const rawPrefs = readJSON('prefs');
const prefs = {
  voiceEnabled: typeof rawPrefs?.voiceEnabled === 'boolean' ? rawPrefs.voiceEnabled : DEFAULT_PREFS.voiceEnabled,
  voiceVolume: Number.isFinite(rawPrefs?.voiceVolume) ? Math.max(0, Math.min(1, rawPrefs.voiceVolume)) : DEFAULT_PREFS.voiceVolume,
  animLevel: ['full', 'compact', 'minimal'].includes(rawPrefs?.animLevel) ? rawPrefs.animLevel : DEFAULT_PREFS.animLevel,
  shakeEnabled: typeof rawPrefs?.shakeEnabled === 'boolean' ? rawPrefs.shakeEnabled : DEFAULT_PREFS.shakeEnabled,
  particleQuality: ['high', 'medium', 'low'].includes(rawPrefs?.particleQuality) ? rawPrefs.particleQuality : DEFAULT_PREFS.particleQuality,
  abilityBarMode: ['auto', 'always', 'collapsed'].includes(rawPrefs?.abilityBarMode) ? rawPrefs.abilityBarMode : DEFAULT_PREFS.abilityBarMode,
  verticalHint: typeof rawPrefs?.verticalHint === 'boolean' ? rawPrefs.verticalHint : DEFAULT_PREFS.verticalHint,
  attachTipMode: ['first', 'always', 'off'].includes(rawPrefs?.attachTipMode) ? rawPrefs.attachTipMode : DEFAULT_PREFS.attachTipMode,
};
const savePrefs = () => save('prefs', JSON.stringify(prefs));
let codexState = OrbiCodex.normalize(readJSON('codex'));
let codexTab = 'pets';
let codexCardFilter = 'all';
let statusExpanded = false;
let lastTipDropKey = '';
let evoOverlayTimer = 0;
const voices = OrbiVoices.createPlayer({
  isEnabled: () => prefs.voiceEnabled && !quiet,
  getVolume: () => prefs.voiceVolume,
  onDuck: () => setVoiceDuck(true),
  onUnduck: () => setVoiceDuck(false),
});
let achDirty = false;
let codexDirty = false;
function flushStorage() {
  if (achDirty) {
    achDirty = false;
    save('achievements', JSON.stringify(achState));
  }
  if (codexDirty) {
    codexDirty = false;
    save('codex', JSON.stringify(codexState));
  }
}
function saveCodex(immediate = false) {
  if (immediate) {
    codexDirty = false;
    save('codex', JSON.stringify(codexState));
  } else {
    codexDirty = true;
  }
  checkAchievements('codex', OrbiCodex.summary(codexState));
}
const ATTACH_TIP_TEXT = {
  blast: '💣 爆破附着：落地引发 3×3 九宫格爆破（可碎冰毁岩）',
  lightning: '⚡ 雷电附着：落地沿重力方向穿透前方最多 4 格目标（雷暴协议增至 6 格，可碎冰毁岩）',
  prism: '🌈 棱镜附着：落地自动变色为可触发最大消除的相邻常规伙伴（无消除时取相邻最多）',
  frost: '❄️ 冰霜附着：落地触发 5 格十字攻击（落点及上下左右，可碎冰毁岩）',
  gravity: '🌀 引力附着：落地将同行左右最近的团团拉至身旁（遇岩石阻挡）',
};
function vfxDuration(base) {
  return Math.round(base * (prefs.animLevel === 'minimal' ? 0.35 : prefs.animLevel === 'compact' ? 0.62 : 1));
}
function showEvoOverlay(card) {
  if (!card || prefs.animLevel === 'minimal') return;
  const el = $('evoOverlay');
  if (!el) return;
  const requirements = card.altRequires?.every(id => g.rogue.cards.includes(id)) ? card.altRequires : card.requires || [];
  const reqNames = requirements.map(id => OrbiRogue.getCard(id)?.name || id);
  el.style.setProperty('--evo-time', (reduced.matches ? 900 : vfxDuration(2400)) + 'ms');
  el.replaceChildren();
  const boxEl = document.createElement('div');
  boxEl.className = 'evoCardBox';
  const badge = document.createElement('div');
  badge.className = 'evoBadge';
  badge.textContent = '✨ 传奇进化达成 ✨';
  if (reqNames.length) {
    const ins = document.createElement('div');
    ins.className = 'evoInputs';
    reqNames.forEach((n, idx) => {
      if (idx > 0) {
        const plus = document.createTextNode('+');
        ins.append(plus);
      }
      const sp = document.createElement('span');
      const part = OrbiRogue.getCard(requirements[idx]);
      sp.append(cardArtNode(part), n);
      ins.append(sp);
    });
    boxEl.append(badge, ins);
  } else {
    boxEl.append(badge);
  }
  const title = document.createElement('b');
  title.className = 'evoTitle';
  title.textContent = (card.icon || '✨') + ' ' + card.name;
  const sub = document.createElement('div');
  sub.className = 'evoSub';
  sub.textContent = card.benefit || '';
  const portrait = pets[card.pet].cloneNode();
  portrait.className = 'evoPortrait';
  portrait.alt = '';
  boxEl.append(portrait, title, sub);
  el.append(boxEl);
  el.hidden = false;
  el.style.animation = 'none';
  boxEl.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  boxEl.style.animation = '';
  clearTimeout(evoOverlayTimer);
  evoOverlayTimer = setTimeout(() => {
    el.hidden = true;
  }, reduced.matches ? 900 : vfxDuration(2400));
  el.onclick = () => { el.hidden = true; clearTimeout(evoOverlayTimer); };
}
let historyTab = 'all';
let finalRecord,
  copyTimer,
  copyEpoch = 0,
  blitzDeltaTimer = 0,
  persistent = true;
const day = (stamp) =>
  new Date(stamp).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
function activeMode() {
  if (g && g.phase !== 'menu') return g.mode;
  return checkpoint ? checkpoint.mode : selected;
}
function saveAch(immediate = false) {
  if (immediate) {
    achDirty = false;
    save('achievements', JSON.stringify(achState));
  } else {
    achDirty = true;
  }
  $('achBadge').textContent = String(Object.keys(achState.unlocked).length);
}
function pumpAchToast() {
  if (achToastTimer || !achQueue.length) return;
  const ach = achQueue.shift();
  $('achToastIcon').textContent = ach.icon;
  $('achToastName').textContent = ach.name;
  $('achToastDesc').textContent = ach.desc;
  const el = $('achToast');
  el.hidden = false;
  sound('achieve');
  achToastTimer = setTimeout(() => {
    el.hidden = true;
    achToastTimer = 0;
    pumpAchToast();
  }, 2600);
}
function checkAchievements(eventName, payload) {
  const newly = OrbiAchievements.evaluate(achState, eventName, payload, g);
  saveAch(newly.length > 0 || eventName === 'victory' || eventName === 'over');
  if (newly.length) {
    achQueue.push(...newly);
    pumpAchToast();
    if (dialogType === 'ach' && modal.open) renderAchievements();
  }
}
function renderAchievements() {
  document.querySelectorAll('#achTabs button').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.cat === achCat));
  });
  const total = OrbiAchievements.ACHIEVEMENTS.length;
  const done = Object.keys(achState.unlocked).length;
  const pct = Math.round((done / total) * 100);
  const sum = $('achSummary');
  sum.innerHTML =
    '<div class="achSummaryTop"><span>已解锁成就 <b>' +
    done +
    ' / ' +
    total +
    '</b></span><span>累计消除 ' +
    achState.stats.totalCleared +
    ' 只 · ' +
    pct +
    '%</span></div><div class="achBar"><i style="width:' +
    pct +
    '%"></i></div>';

  const list = $('achList');
  list.replaceChildren();
  const tierText = { bronze: '铜', silver: '银', gold: '金' };
  const items = OrbiAchievements.ACHIEVEMENTS.filter((a) => achCat === 'all' || a.cat === achCat);
  for (const ach of items) {
    const unlockedAt = achState.unlocked[ach.id];
    const card = document.createElement('div');
    card.className = 'achCard tier-' + ach.tier + (unlockedAt ? ' unlocked' : '');
    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.textContent = unlockedAt ? ach.icon : '🔒';
    const meta = document.createElement('div');
    meta.className = 'meta';
    const titleRow = document.createElement('div');
    titleRow.className = 'titleRow';
    const title = document.createElement('strong');
    title.textContent = ach.name;
    const tag = document.createElement('span');
    tag.className = 'tierTag';
    tag.textContent = tierText[ach.tier];
    titleRow.append(title, tag);
    const desc = document.createElement('p');
    desc.textContent = ach.desc;
    meta.append(titleRow, desc);
    const prog = OrbiAchievements.progress(achState, ach);
    if (prog && !unlockedAt) {
      const pRow = document.createElement('div');
      pRow.className = 'prog';
      const bar = document.createElement('div');
      bar.className = 'achBar';
      const fill = document.createElement('i');
      fill.style.width = Math.round((prog.current / prog.target) * 100) + '%';
      bar.append(fill);
      const num = document.createElement('span');
      num.textContent = prog.current + ' / ' + prog.target;
      pRow.append(bar, num);
      meta.append(pRow);
    }
    card.append(badge, meta);
    if (unlockedAt) {
      const dt = document.createElement('span');
      dt.className = 'doneDate';
      dt.textContent = day(unlockedAt).slice(5);
      card.append(dt);
    }
    list.append(card);
  }
}
function saveCheckpoint() {
  const snap = g.snapshot();
  if (!snap) return;
  checkpoint = snap;
  persistent = save('checkpoint', JSON.stringify(snap));
  if (!persistent && !warned) {
    warned = true;
    toast('存储不可用，进度仅在本页保留');
  }
}
let warned = false;
function forget() {
  checkpoint = null;
  save('checkpoint', null);
}
function trimRecords(list) {
  const buckets = { growth: [], rogue: [], daily: [], blitz: [], classic: [] };
  const sorted = list
    .slice()
    .sort((a, b) => b.points - a.points || b.highest - a.highest || b.date - a.date);
  for (const r of sorted) {
    if (buckets[r.mode] && buckets[r.mode].length < 10) buckets[r.mode].push(r);
  }
  return [...buckets.growth, ...buckets.rogue, ...buckets.daily, ...buckets.blitz, ...buckets.classic].sort(
    (a, b) => b.points - a.points || b.highest - a.highest || b.date - a.date,
  );
}
function finish() {
  forget();
  const {
    points,
    highest,
    drops,
    mode,
    daily,
    skillsUsed,
    iceBroken,
    wildCleared,
    holdsUsed,
    blitzAddedMs,
    rogue,
  } = g;
  finalRecord = {
    points,
    highest,
    drops,
    mode,
    ...(daily ? { daily } : {}),
    ...(skillsUsed ? { skillsUsed } : {}),
    ...(iceBroken ? { iceBroken } : {}),
    ...(wildCleared ? { wildCleared } : {}),
    ...(holdsUsed ? { holdsUsed } : {}),
    ...(blitzAddedMs ? { blitzAddedMs } : {}),
    ...(rogue
      ? (() => {
          const analysis = OrbiRogue.analyzeBuild(rogue);
          return {
            rogueCards: rogue.cards.length,
            rogueWon: !!rogue.won,
            roguePool: rogue.pool.slice(),
            rogueWild: !!g.settings.wild,
            rogueArch: analysis.primary.icon + ' ' + analysis.primary.title,
          };
        })()
      : {}),
    date: Date.now(),
  };
  records.unshift(finalRecord);
  records = trimRecords(records);
  persistent = save('records', JSON.stringify(records));
  updateBest(false);
}
function renderModeBestBar() {
  const bar = $('modeBestBar');
  bar.replaceChildren();
  for (const [m, label] of [
    ['growth', '挑战'],
    ['rogue', '零号委托'],
    ['daily', '今日'],
    ['blitz', '极速'],
    ['classic', '经典'],
  ]) {
    const cell = document.createElement('div');
    const s = document.createElement('span'),
      b = document.createElement('b');
    s.textContent = label;
    b.textContent = digits(modeBest(m));
    cell.append(s, b);
    bar.append(cell);
  }
}
function showRecords() {
  document.querySelectorAll('#historyTabs button').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === historyTab));
  });
  renderModeBestBar();
  const filtered = (historyTab === 'all' ? records : records.filter((r) => r.mode === historyTab)).slice(
    0,
    10,
  );
  const scopeLabel =
    historyTab === 'all' ? '全部模式前 10 名' : modeName(historyTab) + '前 10 名';
  $('historyInfo').textContent = filtered.length
    ? persistent
      ? scopeLabel + ' · 同分按最高连击排序'
      : '本次记录仅在本页保留'
    : historyTab === 'all'
      ? '还没有战绩，完成一局就能上榜。'
      : '该模式还没有战绩，快去开一局吧。';
  $('records').replaceChildren();
  filtered.forEach((r, i) => {
    const row = document.createElement('div');
    const rank = document.createElement('b'),
      info = document.createElement('div'),
      pts = document.createElement('strong');
    rank.textContent = String(i + 1).padStart(2, '0');
    info.textContent =
      r.mode === 'daily' && r.daily
        ? '今日挑战 · ' + r.daily
        : modeName(r.mode, r.daily) + ' · ' + day(r.date);
    const detail = document.createElement('small');
    const extras = [];
    if (r.rogueWon) extras.push('🏆 通关');
    if (r.rogueArch) extras.push(r.rogueArch);
    if (r.rogueCards) extras.push(r.rogueCards + ' 张卡');
    if (r.blitzAddedMs) extras.push('加时 +' + Math.round(r.blitzAddedMs / 1000) + 's');
    if (r.iceBroken) extras.push('破冰 ' + r.iceBroken);
    if (r.skillsUsed) extras.push('技能 ' + r.skillsUsed);
    detail.textContent =
      '最高 ' +
      r.highest +
      ' 连击　投放 ' +
      r.drops +
      ' 次' +
      (extras.length ? '　' + extras.join(' · ') : '');
    info.append(detail);
    pts.textContent = digits(r.points);
    row.append(rank, info, pts);
    $('records').append(row);
  });
}
function formatDailyCountdown() {
  const now = Date.now();
  const bjNow = now + 8 * 3600000;
  const nextMidnight = Math.floor(bjNow / 86400000 + 1) * 86400000;
  const sec = Math.max(0, Math.floor((nextMidnight - bjNow) / 1000));
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return '今日 ' + dailyKey(now).slice(5) + ' · 距离刷新 ' + h + ':' + m + ':' + s;
}
function formatBlitzClock(ms) {
  const clamped = Math.max(0, ms);
  if (clamped < 10000) return (clamped / 1000).toFixed(1) + 's';
  const totalSec = Math.ceil(clamped / 1000);
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return m + ':' + s;
}
const modeIntro = {
  growth: '9 列棋盘，5 种伙伴开局。每消一只得 1 分，每波横消充 1 能量。50 分解锁第一位新伙伴。',
  daily: '每天北京时间零点换一副牌。今天所有人的出场顺序相同。',
  blitz: '120 秒内尽量多拿分，开局有 3 能量。连消 2、3、4 波以上分别加 2、4、6 秒，最多存 120 秒。',
  classic: '沿用 Nexys A7 的 8 列棋盘、5 种伙伴。每只 1 分，能量上限 7，没有暂存和连击加分。',
  rogue: '从 12 位伙伴中随机选 5 位开局（含天生能力、专属强化与传奇进化）。20 分首次选牌，通关前最多 12 轮，1500 分通关解锁无尽。',
};
function updateDailyMeta() {
  const mode = activeMode();
  $('dailyMeta').hidden = mode === 'classic';
  $('dailyMeta').textContent = {
    growth: '横排 3 只起消 · 竖排不消 · 得分解锁新伙伴',
    daily: formatDailyCountdown(),
    blitz: '120 秒冲分 · 连击加时 · 开局 3 能量',
    rogue: '20 分首次选牌 · 1500 分通关解锁无尽',
    classic: '',
  }[mode];
}
function isVga() {
  return vgaEnabled && g.mode === 'classic' && g.phase !== 'menu';
}
function syncVga() {
  const classic = activeMode() === 'classic';
  for (const button of document.querySelectorAll('.vgaToggle')) {
    button.hidden = !classic;
    button.setAttribute('aria-checked', String(vgaEnabled));
  }
  const active = isVga();
  $('game').classList.toggle('vga', active);
  document.body.classList.toggle('retro', active);
  if (active) OrbiVga.sync(g);
}
for (const button of document.querySelectorAll('.vgaToggle')) {
  button.onclick = () => {
    vgaEnabled = !vgaEnabled;
    save('vga', Number(vgaEnabled));
    syncVga();
    if (g.phase !== 'menu') draw();
  };
}
function renderHelp() {
  const mode = activeMode();
  const saved = g.phase === 'menu' ? checkpoint : null;
  const cfg = g.phase !== 'menu' ? g.settings
    : saved?.rogue ? OrbiRogue.buildModifiers(saved.rogue) : rules(mode, saved?.points || 0);
  const rogue = mode === 'rogue';
  const classic = mode === 'classic';
  for (const section of $('helpPanel').querySelectorAll('details')) section.open = false;
  $('modeRule').textContent = modeIntro[mode];
  $('helpPanel').querySelector('.matchRule').textContent = rogue
    ? '同排 3 只起消。上下有剑形箭头的伙伴也能竖消，斜排不消。'
    : '横排相同 3 只起消，竖排、斜排不消。';
  const seconds = cfg.overflowLimitMs / 1000;
  $('rescueRule').textContent =
    '同列堆到第 8 只就会超线。你有 ' + seconds + ' 秒让所有列降到 7 只以下。' +
    '满列不能再投，试着从旁边凑横排。换位选格和动画期间红线计时冻结，取消换位后继续。' +
    (mode === 'blitz' ? '选格时极速总时钟照常走。' : '');
  $('skillsTitle').textContent = cfg.hold ? '暂存与技能' : '能量与技能';
  $('skillRule').textContent =
    (cfg.hold ? '每次投放前可暂存或交换手牌 ' + cfg.holdLimit + ' 次。' : '') +
    (cfg.disabledSkills.every(Boolean) ? '极简大师已禁用全部技能。' :
      '横消可充能，当前上限 ' + cfg.cap + ' 点。');
  const list = $('skillList');
  list.replaceChildren();
  const skillsInfo = [
    ['换位', '依次点选两只或将一只拖到另一只上。再按换位取消。'],
    ['重力反转', g.baseGravityUp ? '重力异常中：临时向下压实并检查消除，结束后回到向上。' : '全盘上浮，在顶部消除，落回后再检查一次。'],
    [g.baseGravityUp ? '清顶行' : '清底行', '直接移除承重侧' + (['', '一行', '两行', '三行'][(cfg.rogue || cfg).clearRowsCount || 1]) + '，只计分，不提供基础充能。'],
  ];
  skillsInfo.forEach(([name, desc], i) => {
    if (cfg.disabledSkills[i]) return;
    const dt = document.createElement('dt');
    dt.textContent = name + ' · ' + cfg.costs[i] + ' 能量';
    const dd = document.createElement('dd');
    dd.textContent = desc;
    list.append(dt, dd);
  });
  list.hidden = !list.childElementCount;
  $('advancedTitle').textContent = classic ? '经典规则与 VGA 视效' : rogue ? '构筑、契约与无尽' : '连击、解锁与冰封';
  if (classic) {
    $('advancedRule').textContent = '本模式源自 Nexys A7-100T FPGA 课程作品。可在首页或暂停菜单打开 VGA 复古视效，给棋盘加上扫描线和像素边框。';
  } else if (rogue) {
    $('advancedRule').textContent = '陈千语与「定向训练」伙伴始终可纵消。「纵向突破」另提供 2 次全局纵消，每波用 1 次，横消补 1 次。用尽后，普通竖三连会等到横消补充后再结算。横竖交叉只计一次。过载起，环境事件提前 3 投预告。金色箭头列将从底部升起岩石，可通过相邻消除两次或直接攻击击碎。重力异常持续 5 投，改为向上投放，红线在下。第 8 轮起还需满足投放间隔，依次为 12、12、16、16、20 投。分数不会清零。卡组⁺表示主动卡可用，点开卡组即可操作。';
  } else {
    const [a, b, c, d] = cfg.milestones;
    $('advancedRule').textContent =
      '补位后再次消除算连击，第 2、3、4 波每组多得 2、5、9 分。' +
      a + ' 分解锁诀，' + b + ' 分解锁庄方宜，能量上限升到 10，连击额外充能。' +
      c + ' 分解锁提弗洛斯，技能消耗降至 3 / 3 / 6。' +
      d + ' 分解锁百搭管理员。' + cfg.iceStart + ' 分起出现冰封团团，' +
      '不能换位，参与横消时先碎冰。消除上下左右的邻居也可破冰。';
  }
  $('keyRule').textContent = '← → 或 A / D 选列，空格或回车投放。' +
    (cfg.hold ? 'C 或 Shift 暂存。' : '') +
    ((cfg.rogue || cfg).holdMeltsIce ? 'V 操作暂存槽 B。' : '') +
    (cfg.disabledSkills.every(Boolean) ? '' : '1–3 使用技能。换位时用方向键选格，空格确认，Esc 取消。') +
    'P 暂停，暂停时按 R 重开。';
}
function menuState() {
  const lineup = (checkpoint?.mode || selected) === 'rogue'
    ? [6, 10, 7, 11, 1, 12, 9, 13, 8]
    : [6, 3, 7, 2, 1, 5, 9, 4, 8];
  document.querySelectorAll('#gang img').forEach((img, i) => {
    const pet = pets[lineup[i]];
    if (img.src !== pet.src) {
      img.src = pet.src;
      img.alt = pet.alt;
    }
  });
  $('saved').hidden = $('fresh').hidden = !checkpoint;
  $('modes').hidden = !!checkpoint;
  $('startText').textContent = checkpoint
    ? '继续游戏'
    : selected === 'daily'
      ? '开始今日挑战'
      : selected === 'rogue'
        ? '开始零号委托'
        : selected === 'blitz'
          ? '开始极速 120s'
          : '开始游戏';
  $('saved').textContent = checkpoint
    ? modeName(checkpoint.mode, checkpoint.daily) +
      '　' +
      checkpoint.points +
      ' 分 · 投放 ' +
      checkpoint.drops +
      ' 次' +
      (checkpoint.mode === 'blitz'
        ? ' · 剩 ' + formatBlitzClock(checkpoint.timeLeftMs)
        : checkpoint.mode === 'rogue' && checkpoint.rogue
          ? ' · ' + checkpoint.rogue.cards.length + ' 张卡'
          : '')
    : '';
  document
    .querySelectorAll('[data-mode]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === selected)));
  updateDailyMeta();
  syncVga();
}
let g,
  dialogType = '',
  backTo = '',
  particles = [],
  spring = [],
  fly = [],
  vfx = [],
  stageBannerTimer = 0,
  bonusUntil = 0,
  comboTimer = 0,
  toastTimer = 0;
let time = 0,
  previous = 0,
  waiting = false,
  drag = null,
  dropGesture = null,
  swapDrag = null,
  shake = null,
  bufferedDropUntil = 0;
const digits = (n) => String(n).padStart(3, '0');
for (let i = 0; i < 44; i++) {
  const star = document.createElement('i'),
    w = 3 + Math.random() * 11;
  star.style.cssText =
    'width:' +
    w +
    'px;height:' +
    w +
    'px;left:' +
    Math.random() * 100 +
    '%;top:' +
    Math.random() * 96 +
    '%;animation-delay:-' +
    Math.random() * 6 +
    's;animation-duration:' +
    (2.6 + Math.random() * 4) +
    's';
  $('stars').append(star);
}
for (let i = 0; i < 16; i++) $('meter').append(document.createElement('i'));
const skills = Array.from(document.querySelectorAll('.skill'));
function triggerShake(amp = 5, dur = 180) {
  if (!prefs.shakeEnabled || reduced.matches) return;
  if (!shake || amp >= shake.amp) shake = { t: time, dur, amp };
}
function soundButton() {
  const label = quiet ? '开启音效' : '关闭音效';
  $('audio').setAttribute('aria-label', label);
  $('audio').title = label;
  $('audio')
    .querySelector('use')
    .setAttribute('href', quiet ? '#mute' : '#sound');
  OrbiAudio.mute(quiet);
  if (quiet) voices.stop();
}
function bgmButton() {
  const label = bgmOn ? '关闭背景音乐（相见欢）' : '开启背景音乐（相见欢）';
  $('bgmBtn').setAttribute('aria-label', label);
  $('bgmBtn').title = label;
  $('bgmBtn').classList.toggle('off', !bgmOn);
  $('bgmBtn')
    .querySelector('use')
    .setAttribute('href', bgmOn ? '#music' : '#musicOff');
  setBgm(bgmOn);
}
function renderThemeGrid() {
  const grid = $('themeGrid');
  if (!grid.children.length) {
    backgrounds.forEach((bg, idx) => {
      const btn = document.createElement('button');
      btn.className = 'themeCard';
      btn.dataset.bg = bg.id;
      const img = document.createElement('img');
      img.src = bg.src;
      img.alt = bg.name;
      img.loading = 'lazy';
      const cap = document.createElement('div');
      cap.className = 'label';
      const title = document.createElement('strong');
      title.textContent = bg.name;
      const mood = document.createElement('small');
      mood.textContent = bg.mood;
      cap.append(title, mood);
      btn.append(img, cap);
      btn.onclick = () => {
        bgIndex = idx;
        save('bg', bg.id);
        applyBg(true);
        awaken();
        sound('tap');
      };
      grid.append(btn);
    });
  }
  const current = backgrounds[bgIndex];
  for (const card of grid.children) {
    card.setAttribute('aria-pressed', String(card.dataset.bg === current.id));
  }
}
function applyBg(notify = false) {
  const current = backgrounds[bgIndex];
  document.body.dataset.bg = current.id;
  $('themeName').textContent = current.name;
  const label = '游戏设置（当前背景：' + current.name + '）';
  $('bgBtn').setAttribute('aria-label', label);
  $('bgBtn').title = label;
  renderThemeGrid();
  checkAchievements('theme', current.id);
  if (notify) toast('主题背景：' + current.name + ' · ' + current.mood, 0, 1150);
}
function toast(msg, pet = 0, ms = 1350) {
  clearTimeout(toastTimer);
  $('toast').textContent = msg;
  if (pet) $('toast').prepend(pets[pet].cloneNode());
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), ms);
}
function syncBestHeader() {
  const m = activeMode();
  const val = modeBest(m);
  $('bestLabel').textContent = shortModeLabel(m);
  $('best').textContent = digits(val);
  $('best').classList.toggle('long', val >= 10000);
}
function updateBest(celebrate = true) {
  const m = g.mode;
  const stored = readJSON('bests');
  if (stored && Number(stored[m]) > bests[m]) bests[m] = Number(stored[m]);
  if (g.points > bests[m]) bests[m] = g.points;
  const globalMax = Math.max(bests.growth, bests.rogue, bests.daily, bests.blitz, bests.classic);
  save('bests', JSON.stringify(bests));
  if (globalMax > 0) save('best', globalMax);
  syncBestHeader();
  if (celebrate && initial > 0 && g.points > initial && !recordNotified) {
    recordNotified = true;
    sound('record');
    toast('★ 刷新' + modeName(m) + '最高分！', 0, 1850);
    const badge = $('history');
    badge.classList.add('record-pop');
    clearTimeout(recordPopTimer);
    recordPopTimer = setTimeout(() => badge.classList.remove('record-pop'), 1900);
  }
}
function syncBlitzBar() {
  const bar = $('blitzBar');
  const active = g.phase !== 'menu' && g.settings.timed;
  bar.hidden = !active;
  if (!active) return;
  $('blitzTime').textContent = formatBlitzClock(g.timeLeftMs);
  bar.classList.toggle('urgent', g.timeLeftMs <= 10000 && g.phase !== 'over');
}
function syncRogueBar() {
  const isRogue = g.phase !== 'menu' && g.mode === 'rogue' && !!g.rogue;
  const bar = $('rogueBar');
  bar.hidden = !isRogue;
  if (!isRogue) return;
  const r = g.rogue;
  const m = g.settings.rogue;
  const goalEl = $('rogueGoal');
  const nextContract = OrbiRogue.isContractRound(r.draftCount);
  if (r.nextDraftAt === Number.MAX_SAFE_INTEGER) {
    goalEl.textContent = '无尽 · 卡池已集齐';
    goalEl.classList.remove('contract-next');
  } else if (!r.won && r.nextDraftAt >= OrbiRogue.ROGUE_WIN_SCORE) {
    const left = Math.max(0, OrbiRogue.ROGUE_WIN_SCORE - g.points);
    goalEl.textContent = '🏆 距通关还差 ' + left + ' 分';
    goalEl.classList.remove('contract-next');
  } else {
    const left = Math.max(0, r.nextDraftAt - g.points);
    goalEl.textContent = r.endless
      ? '🌠 无尽 · 距选牌 ' + left + ' 分'
      : '第 ' +
        (r.draftCount + 1) +
        ' 轮 · 距' +
        (nextContract ? '⚡契约 ' : '选牌 ') +
        left +
        ' 分';
    goalEl.classList.toggle('contract-next', !r.endless && nextContract);
  }
  const wait = (r.draftReadyDrop || 0) - g.drops;
  if (wait > 0 && (r.won || r.nextDraftAt < OrbiRogue.ROGUE_WIN_SCORE)) {
    const left = Math.max(0, r.nextDraftAt - g.points);
    goalEl.textContent = (nextContract ? '契约' : '选牌') + ' · ' + (left ? left + '分 / ' : '') + wait + '投';
    goalEl.title = '分数和投放次数都达成后开启选牌';
  } else goalEl.title = '';
  const ready = (r.cards.includes('dispatch') && !r.dispatchWait && g.energy) ||
    (r.cards.includes('rewrite') && !r.rewriteWait && g.current !== 9);
  $('deckBtn').classList.toggle('ready', !!ready);
  $('deckLabel').textContent = ready ? '卡组⁺' : '卡组';
  const squadEl = $('rogueSquad');
  const squadKey = r.pool.join(',') + '|' + (m.spotlightPet || 0) + '|' + (m.wild ? 1 : 0);
  if (squadEl.dataset.key !== squadKey) {
    squadEl.dataset.key = squadKey;
    squadEl.replaceChildren();
    for (const p of r.pool) {
      const img = document.createElement('img');
      img.src = pets[p].src;
      img.alt = petNames[p];
      img.title = petNames[p] + (m.spotlightPet === p ? '（焦点 +3分）' : '');
      if (m.spotlightPet === p) img.classList.add('spot');
      squadEl.append(img);
    }
    if (m.wild) {
      const img = document.createElement('img');
      img.src = pets[9].src;
      img.alt = '管理员';
      img.title = '金色百搭 · 管理员';
      img.classList.add('wild-pet');
      squadEl.append(img);
    }
  }
  const meter = $('verticalMeter');
  meter.hidden = !m.allVertical;
  meter.textContent = '纵消 ' + m.verticalCharges + '/2';
  meter.classList.toggle('empty', !m.verticalCharges);
  meter.title = '全局纵消每波用 1 次，横消补 1 次。专属纵消不消耗次数。';
  const stageEl = $('rogueStage');
  stageEl.hidden = false;
  stageEl.textContent = m.stageDef.roman + ' ' + m.stageDef.name;
  stageEl.title = m.stageDef.desc;
  const evEl = $('rogueEvent');
  bar.classList.toggle('has-event', !!(r.activeEvent || r.telegraph));
  if (r.activeEvent) {
    const meta = OrbiRogue.ENV_EVENTS[r.activeEvent.type];
    evEl.hidden = false;
    evEl.className = 'rogueEvent active';
    evEl.textContent = (meta?.icon || '⚠') + ' ' + (meta?.name || '') + ' · 剩' + r.activeEvent.dropsLeft + '投';
    evEl.title = meta?.desc || '';
  } else if (r.telegraph) {
    const meta = OrbiRogue.ENV_EVENTS[r.telegraph.type];
    evEl.hidden = false;
    evEl.className = 'rogueEvent';
    const colTxt = r.telegraph.targetCol !== undefined ? ' 第' + (r.telegraph.targetCol + 1) + '列' : '';
    evEl.textContent = '预警 ' + (meta?.icon || '!') + (meta?.name || '') + colTxt + ' ' + r.telegraph.dropsLeft + '投后';
    evEl.title = meta?.desc || '';
  } else {
    evEl.hidden = true;
  }
  // Compact live ability counters (respects prefs.abilityBarMode: auto / always / collapsed)
  const stEl = $('rogueStatus');
  if (prefs.abilityBarMode === 'collapsed') {
    stEl.hidden = true;
    $('deckCount').textContent = String(r.cards.length);
    return;
  }
  const always = prefs.abilityBarMode === 'always';
  const chips = [];
  if (m.evo12) chips.push({ text: '⚔ 冽风霜 ' + (r.evo12VertCount || 0) + '/3' });
  if (m.skillTempo && (always || r.tempoUses)) chips.push({ text: '♫ 节拍 ' + (r.tempoUses || 0) + '/3' });
  if (r.linuoSingDrops > 0) {
    chips.push({ text: '🎵 演唱 ' + r.linuoSingDrops + '投 · 回能' + r.linuoSingWaves + (r.linuoRescueReady ? ' · 救场+2s' : ''), cls: 'singing' });
  }
  if (r.freeSwap) chips.push({ text: '🖌 免费换位' });
  if (r.freeFlip) chips.push({ text: '🌪 免费反转' });
  if (r.pool.includes(7) && (r.swords > 0 || always)) chips.push({ text: '⚡ 青霆剑 ' + (r.swords || 0) + '/3' });
  if (m.pet3 && (r.laevCount > 0 || always)) chips.push({ text: '🔥 黄昏 ' + (r.laevCount || 0) + '/6' });
  if (r.pool.includes(10) && (r.bieliChill > 0 || always)) chips.push({ text: '❄️ 寒意 ' + (r.bieliChill || 0) + '/3' });
  if (r.pool.includes(11) && !(r.linuoSingDrops > 0) && (r.linuoNotes > 0 || always)) chips.push({ text: '🎵 音符 ' + (r.linuoNotes || 0) + '/2' });
  if (m.evo6 && ((r.jueSwitchCount || 0) > 0 || always)) chips.push({ text: '☯ 破晦 ' + (r.jueSwitchCount || 0) + '/3' });
  if (m.evo4 && (r.evo4Cooldown || 0) > 0) chips.push({ text: '🌊 救场冷却 ' + r.evo4Cooldown + '投' });
  if (r.tempoReady) chips.unshift({text:'节拍强化就绪'});
  if (r.bank) chips.push({text:'储能 ' + r.bank + '/' + m.tankSize});
  if (r.voltage) chips.push({text:'电容 ' + r.voltage + '/4'});
  if (r.resonance) chips.push({text:'共振 ' + r.resonance + '/3'});
  if (r.bloom?.length) chips.push({text:'百花 ' + r.bloom.length + '/3'});
  if (r.weave) chips.push({text:'协同 1/2'});
  if (m.aegisShield) chips.push({text:r.shield ? '护盾就绪' : '修复 ' + (r.shieldProgress || 0) + '/4'});
  if (r.cards.includes('gambler_glass')) chips.push({text:'沙漏 ' + (12 - (r.glassTurns || 0)) + '投'});
  const shown = statusExpanded ? chips : chips.slice(0, 3);
  stEl.hidden = !chips.length;
  stEl.replaceChildren();
  for (const ch of shown) {
    const sp = document.createElement('span');
    sp.textContent = ch.text;
    if (ch.cls) sp.className = ch.cls;
    stEl.append(sp);
  }
  if (chips.length > 3) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'statusMore';
    more.textContent = statusExpanded ? '收起' : '+' + (chips.length - 3);
    more.onclick = () => {
      statusExpanded = !statusExpanded;
      syncRogueBar();
    };
    stEl.append(more);
  }
  $('deckCount').textContent = String(r.cards.length);
}
function cardArtNode(card) {
  const art = document.createElement('div');
  art.className = 'draftArt';
  if (card.pet) {
    const img = document.createElement('img');
    img.src = pets[card.pet].src;
    img.alt = petNames[card.pet];
    art.append(img);
  } else {
    art.textContent = card.icon || '✨';
  }
  return art;
}
let pendingCard = null;
let draftOffer = null;
function renderDraftSetting() {
  for (const button of document.querySelectorAll('[data-draft-style]')) {
    button.setAttribute('aria-pressed', String((button.dataset.draftStyle === 'all') === showAllCards));
  }
  $('draftStyleHint').textContent = showAllCards
    ? '同时显示所有候选牌的效果和代价。空间不足时，本轮自动改为点开查看。'
    : '点一张牌查看效果和代价，再点可收起。两种方式都需要单独确认。';
  for (const btn of document.querySelectorAll('[data-pref]')) {
    const k = btn.dataset.pref;
    btn.setAttribute('aria-pressed', String(String(prefs[k]) === btn.dataset.val));
  }
  const volPct = Math.round(prefs.voiceVolume * 100);
  $('voiceVol').value = String(volPct);
  $('voiceVolText').textContent = volPct + '%';
}
for (const btn of document.querySelectorAll('[data-pref]')) {
  btn.onclick = () => {
    const k = btn.dataset.pref;
    const raw = btn.dataset.val;
    prefs[k] = raw === 'true' ? true : raw === 'false' ? false : raw;
    savePrefs();
    if (k === 'voiceEnabled' && !prefs.voiceEnabled) voices.stop();
    if (k === 'abilityBarMode' || k === 'verticalHint') {
      syncRogueBar();
      draw();
    }
    if (k === 'particleQuality') resize();
    renderDraftSetting();
    awaken();
    sound('tap');
  };
}
$('voiceVol').oninput = () => {
  const pct = Number($('voiceVol').value) || 0;
  prefs.voiceVolume = Math.max(0, Math.min(1, pct / 100));
  $('voiceVolText').textContent = pct + '%';
  savePrefs();
};
const CODEX_CARD_FILTERS = [
  ['all', '全部'],
  ['core', '核心'],
  ['pet', '角色'],
  ['mech', '机制'],
  ['contract', '契约'],
  ['invite', '增援'],
  ['evo', '进化'],
  ['unseen', '未发现'],
];
function renderCodex() {
  document.querySelectorAll('#codexTabs button').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.codexTab === codexTab));
  });
  const sum = OrbiCodex.summary(codexState);
  $('codexSummary').innerHTML =
    '<span>伙伴 <b>' + sum.petsUnlocked + '/' + sum.petsTotal + '</b></span>' +
    '<span>卡牌 <b>' + sum.cardsFound + '/' + sum.cardsTotal + '</b></span>' +
    '<span>流派通关 <b>' + sum.archetypesWon + '/' + sum.archetypesTotal + '</b></span>';

  const filterEl = $('codexCardFilters');
  filterEl.hidden = codexTab !== 'cards';
  if (codexTab === 'cards') {
    filterEl.replaceChildren();
    for (const [key, label] of CODEX_CARD_FILTERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('aria-pressed', String(codexCardFilter === key));
      b.onclick = () => {
        codexCardFilter = key;
        renderCodex();
        awaken();
        sound('tap');
      };
      filterEl.append(b);
    }
  }

  const body = $('codexBody');
  body.replaceChildren();
  if (codexTab === 'pets') {
    const grid = document.createElement('div');
    grid.className = 'codexPetGrid';
    for (const pet of OrbiPets.catalog) {
      const st = codexState.pets[String(pet.id)] || { seen: false, cleared: 0, ults: 0, bestRunScore: 0, wins: 0 };
      const ab = OrbiRogue.PET_ABILITIES[pet.id];
      const vEntry = OrbiVoices.CATALOG[String(pet.id)];
      const card = document.createElement('div');
      card.className = 'codexPetCard' + (st.seen ? '' : ' locked');

      const top = document.createElement('div');
      top.className = 'codexPetTop';
      const img = document.createElement('img');
      img.className = 'codexPetImg';
      img.src = pet.src;
      img.alt = st.seen ? pet.name : '未相遇伙伴';
      const meta = document.createElement('div');
      meta.className = 'codexPetMeta';
      const nameEl = document.createElement('b');
      nameEl.textContent = st.seen ? pet.name : '？？？';
      const subEl = document.createElement('small');
      subEl.textContent = st.seen
        ? (vEntry ? 'CV · ' + vEntry.cv : pet.kind === 'wild' ? '百搭' : '伙伴')
        : '在零号委托中相遇后解锁';
      meta.append(nameEl, subEl);
      top.append(img, meta);
      card.append(top);

      if (ab) {
        const desc = document.createElement('div');
        desc.className = 'codexPetDesc';
        desc.textContent = st.seen
          ? '天生「' + ab.baseName + '」' + ab.baseDesc + ' · 专属「' + ab.upgradeName + '」' + ab.upgradeDesc
          : '基础与专属能力将在相遇后记录。';
        card.append(desc);
        if (st.seen) {
          const evo = OrbiRogue.getCard('evo_' + pet.id);
          const route = document.createElement('details');
          route.className = 'codexRoute';
          const label = document.createElement('summary');
          label.textContent = '进化 · ' + evo.name.split(' · ').pop();
          const recipe = OrbiRogue.cardSynergies({cards:[]}, evo.id).recipeLine;
          route.append(label, recipe, document.createElement('br'), evo.benefit);
          card.append(route);
        }
      }

      const stats = document.createElement('div');
      stats.className = 'codexPetStats';
      for (const line of ['消除 ' + st.cleared, '触发 ' + st.triggers, '大招 ' + st.ults, '通关 ' + st.wins, '单局贡献 ' + st.contribution, '最高局分 ' + st.bestRunScore]) {
        const sp = document.createElement('span');
        sp.textContent = line;
        stats.append(sp);
      }
      card.append(stats);

      const vBtns = document.createElement('div');
      vBtns.className = 'codexVoiceBtns';
      for (const [cat, label] of [['enter', '入场'], ['skill', '技能'], ['ult', '大招'], ['special', '特殊']]) {
        const vb = document.createElement('button');
        vb.type = 'button';
        vb.textContent = label;
        const hasClips = !!(vEntry?.clips?.[cat]?.length);
        vb.disabled = !hasClips || !st.seen;
        vb.onclick = () => {
          awaken();
          const res = voices.preview(pet.id, cat);
          if (res?.clip) {
            const vl = $('codexVoiceLine');
            vl.hidden = false;
            vl.textContent = '🔊 ' + pet.name + ' · ' + (res.clip.label || label) + '：「' + res.clip.transcript + '」';
          }
        };
        vBtns.append(vb);
      }
      card.append(vBtns);
      grid.append(card);
    }
    body.append(grid);
  } else if (codexTab === 'cards') {
    const grid = document.createElement('div');
    grid.className = 'codexCardGrid';
    for (const c of OrbiCodex.catalog) {
      const st = codexState.cards[c.id] || { seen: false, picked: 0, wins: 0 };
      const isEvo = !!c.isEvolution;
      const isContract = !!c.contract;
      if (codexCardFilter === 'unseen' && st.seen) continue;
      if (codexCardFilter === 'evo' && !isEvo) continue;
      if (codexCardFilter === 'contract' && (!isContract || c.invitePet)) continue;
      if (codexCardFilter === 'invite' && !c.invitePet) continue;
      if (codexCardFilter === 'pet' && c.cat !== 'pet') continue;
      if (codexCardFilter === 'core' && !['core', 'squad', 'wild'].includes(c.cat)) continue;
      if (codexCardFilter === 'mech' && !['ice', 'skill', 'attach', 'mech', 'combo', 'vertical'].includes(c.cat)) continue;

      const el = document.createElement('div');
      el.className = 'codexMiniCard' + (st.seen ? '' : ' locked') + (isEvo ? ' is-evo' : '');
      const title = document.createElement('b');
      title.textContent = (c.icon || '🃏') + ' ' + (st.seen || isEvo ? c.name : '未发现卡牌');
      const p = document.createElement('p');
      p.textContent = st.seen || isEvo ? c.benefit : '在零号委托选牌中遇见后解锁。';
      const foot = document.createElement('small');
      if (isEvo && c.requires?.length) {
        foot.textContent = OrbiRogue.cardSynergies({cards:[]}, c.id).recipeLine + (st.seen ? ' · 选取 ' + st.picked + ' · 通关 ' + st.wins : '');
      } else {
        foot.textContent = '选取 ' + st.picked + ' 次 · 通关 ' + st.wins + ' 次';
      }
      if (st.seen && c.cost) p.textContent += ' 代价 · ' + c.cost;
      if (st.maxLevel) foot.textContent += ' · 最高 ' + st.maxLevel + '/' + c.max + ' 级';
      const links = OrbiRogue.EVOLUTION_CARDS.flatMap(e => [e.requires, e.altRequires]
        .filter(ids => ids?.includes(c.id))
        .map(ids => ids.filter(id => id !== c.id).map(id => OrbiRogue.getCard(id).name).join('＋') + ' → ' + e.name.split(' · ').pop()));
      if (st.seen && links.length) foot.textContent += ' · 搭配 ' + links.join('、');
      el.append(title, p, foot);
      grid.append(el);
    }
    body.append(grid);
  } else {
    const grid = document.createElement('div');
    grid.className = 'codexArchGrid';
    for (const [id, arch] of Object.entries(OrbiRogue.ARCHETYPES)) {
      const st = codexState.archetypes[id] || { wins: 0, bestScore: 0 };
      const el = document.createElement('div');
      el.className = 'codexArchCard' + (st.wins > 0 ? ' won' : '');
      const ic = document.createElement('div');
      ic.className = 'archIcon';
      ic.textContent = arch.icon;
      const nm = document.createElement('b');
      nm.textContent = arch.title;
      const info = document.createElement('span');
      info.textContent = st.wins > 0 ? '通关 ' + st.wins + ' 次 · 最高 ' + st.bestScore : '尚未通关';
      el.append(ic, nm, info);
      grid.append(el);
    }
    body.append(grid);
  }
}
for (const button of document.querySelectorAll('[data-draft-style]')) {
  button.onclick = () => {
    showAllCards = button.dataset.draftStyle === 'all';
    save('draftStyle', button.dataset.draftStyle);
    renderDraftSetting();
  };
}
function fillCardDetail(container, id) {
  const card = OrbiRogue.getCard(id);
  const changes = OrbiRogue.previewChanges(g.rogue, id);
  const syn = OrbiRogue.cardSynergies(g.rogue, id);
  for (const [kind, line] of [
    ['draftCompare', syn.compareLine],
    ['draftCompare', syn.recipeLine],
    ['draftBenefit', card.benefit],
    ['draftCost', card.cost && '代价 · ' + card.cost],
    ['draftSynergy', syn.synergyNotes.join(' · ')],
    ['draftChange', changes.join(' · ')],
  ]) {
    if (!line) continue;
    const item = document.createElement('div');
    item.className = kind;
    item.textContent = line;
    container.append(item);
  }
}
function fitDraft() {
  if (dialogType !== 'draft' || !modal.open || !$('targetPanel').hidden) return;
  const panel = $('draftPanel');
  const list = $('draftCards');
  const banner = $('draftBanner');
  // Measure this specific offer after layout, including wrapped costs and the fixed action bar.
  panel.classList.toggle('showAll', showAllCards);
  banner.textContent = banner.dataset.round + (showAllCards ? ' · 预选后确认' : ' · 点开查看，确认后生效');
  const fits =
    showAllCards &&
    list.scrollHeight <= list.clientHeight + 1 &&
    list.scrollWidth <= list.clientWidth + 1;
  if (showAllCards && !fits) {
    panel.classList.remove('showAll');
    banner.textContent = banner.dataset.round + ' · 空间不足，点开查看';
  }
  for (const button of list.children) {
    if (fits) {
      button.removeAttribute('aria-controls');
      button.removeAttribute('aria-expanded');
    } else {
      button.setAttribute('aria-controls', 'draftDetail');
      button.setAttribute('aria-expanded', String(button.dataset.card === pendingCard));
    }
  }
}
window.addEventListener('resize', fitDraft);
function showPartners(container, ids, onPick) {
  container.replaceChildren();
  for (const id of ids) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.partner = id;
    b.setAttribute('aria-pressed', 'false');
    const img = pets[id].cloneNode();
    img.alt = '';
    b.append(img, petNames[id]);
    b.onclick = () => {
      for (const tile of container.children) tile.setAttribute('aria-pressed', String(tile === b));
      sound('tap');
      onPick(id);
    };
    container.append(b);
  }
}
let pendingTarget = null;
function targetStep(show) {
  pendingTarget = null;
  $('targetPanel').hidden = $('targetBack').hidden = !show;
  $('draftSettings').hidden = $('draftDeckBtn').hidden = $('rerollBtn').hidden = show;
  $('draftPanel').querySelector('.draftBody').hidden = show;
  if (!show) return;
  const card = OrbiRogue.getCard(pendingCard);
  const label = { slim_squad:'移出', spotlight:'聚焦', focused_vertical:'训练' }[card.id];
  $('draftBanner').textContent = card.name + ' · 选择伙伴';
  $('targetTitle').textContent = '选择要' + label + '的伙伴';
  $('targetNote').textContent = card.benefit + ' ' + card.cost;
  const ok = $('confirmCard');
  ok.disabled = true;
  ok.textContent = '请先选择伙伴';
  showPartners($('targetGrid'), OrbiRogue.pickTargets(g.rogue, card.id), id => {
    pendingTarget = id;
    ok.disabled = false;
    ok.textContent = '确认' + label + ' · ' + petNames[id];
    if (card.id === 'slim_squad') {
      const bound = g.rogue.cards.map(OrbiRogue.getCard).filter(c => c.pet === id && !c.invitePet);
      $('targetNote').textContent = bound.length ? '移出后将失去该伙伴的后续发牌，影响 ' + bound.map(c=>c.name).join('、') : card.benefit;
    }
  });
  $('targetBack').focus({ preventScroll:true });
}
$('targetBack').onclick = () => { targetStep(false); previewCard(pendingCard); fitDraft(); };
function previewCard(id) {
  pendingCard = id;
  for (const button of $('draftCards').children) {
    button.setAttribute('aria-pressed', String(button.dataset.card === id));
    if (button.hasAttribute('aria-controls')) {
      button.setAttribute('aria-expanded', String(button.dataset.card === id));
    }
  }
  const detail = $('draftDetail');
  detail.replaceChildren();
  if (id) {
    fillCardDetail(detail, id);
    detail.scrollTop = 0;
  }
  const confirm = $('confirmCard');
  confirm.disabled = !id;
  if (OrbiRogue.pickTargets(g.rogue, id).length) {
    confirm.textContent = '下一步 · 选择伙伴';
    return;
  }
  confirm.textContent = id ? '确认选择 · ' + OrbiRogue.getCard(id).name : '请先选一张牌';
}
$('confirmCard').onclick = () => {
  if (dialogType !== 'draft' || !pendingCard || draftOffer !== g.rogue?.offer) return;
  awaken();
  const id = pendingCard;
  if ($('targetPanel').hidden && OrbiRogue.pickTargets(g.rogue, id).length) {
    targetStep(true);
    return;
  }
  const target = pendingTarget;
  targetStep(false);
  previewCard(null);
  g.chooseCard(id, target);
};
function renderDraft(meta = null) {
  if (!g.rogue || !g.rogue.offer) return;
  const r = g.rogue;
  targetStep(false);
  const round = meta?.round || r.draftCount + 1;
  const isContract = !!r.offerIsContract;
  if (draftOffer !== r.offer) {
    draftOffer = r.offer;
    pendingCard = null;
  }
  const banner = $('draftBanner');
  const blessing = meta?.blessing || r.blessing;
  banner.className = 'draftBanner' + (isContract ? ' contract' : blessing ? ' blessing' : '');
  banner.dataset.round = blessing ? '无尽赐福' : '第 ' + round + ' 轮';
  const boxEl = $('draftCards');
  boxEl.replaceChildren();
  const rarityLabel = { common: '普通', rare: '稀有', legendary: '传说' };
  for (const id of r.offer) {
    const card = OrbiRogue.getCard(id);
    if (!card) continue;
    const owned = OrbiRogue.cardCount(r.cards, id);
    const btn = document.createElement('button');
    btn.dataset.card = id;
    btn.className =
      'draftCard rarity-' +
      card.rarity +
      (card.contract ? ' is-contract' : '') +
      (card.isEvolution ? ' is-evolution' : '');
    const head = document.createElement('div');
    head.className = 'draftCardHead';
    const titleBox = document.createElement('div');
    titleBox.className = 'draftTitleBox';
    const name = document.createElement('strong');
    name.textContent = card.name + (owned > 0 ? ' Lv.' + (owned + 1) : '');
    const tags = document.createElement('div');
    tags.className = 'draftTags';
    const rTag = document.createElement('span');
    rTag.className = 'draftTag r-' + card.rarity;
    rTag.textContent = rarityLabel[card.rarity] || '普通';
    tags.append(rTag);
    if (card.isEvolution) {
      const eTag = document.createElement('span');
      eTag.className = 'draftTag r-evolution';
      eTag.textContent = '✨ 传奇进化';
      tags.append(eTag);
    } else if (card.contract) {
      const cTag = document.createElement('span');
      cTag.className = 'draftTag r-contract';
      cTag.textContent = '⚡ 契约';
      tags.append(cTag);
    }
    const archObj = OrbiRogue.ARCHETYPES[card.arch];
    if (archObj) {
      const aTag = document.createElement('span');
      aTag.className = 'draftTag r-arch';
      aTag.textContent = archObj.icon + archObj.name;
      tags.append(aTag);
    }
    if (card.cat === 'pet') {
      const pTag = document.createElement('span');
      pTag.className = 'draftTag';
      pTag.textContent = '专属强化';
      tags.append(pTag);
    }
    titleBox.append(name, tags);
    head.append(cardArtNode(card), titleBox);

    btn.append(head);
    if (showAllCards) fillCardDetail(btn, id);
    btn.onclick = () => {
      awaken();
      sound('tap');
      previewCard(pendingCard === id ? null : id);
    };
    boxEl.append(btn);
  }
  previewCard(pendingCard);
  const rerollBtn = $('rerollBtn');
  rerollBtn.textContent = '重抽 (' + r.rerolls + ')';
  rerollBtn.disabled = r.rerolls <= 0;
  $('draftDeckBtn').textContent = '卡组 (' + r.cards.length + ')';
}
function renderActiveCards(r) {
  const panel = $('activeCards');
  panel.replaceChildren();
  for (const id of ['rewrite','dispatch']) {
    if (!r.cards.includes(id)) continue;
    const card = OrbiRogue.getCard(id);
    const wait = r[id + 'Wait'] || 0;
    const rewrite = id === 'rewrite';
    const reason = wait ? '还需 ' + wait + ' 投' : g.phase !== 'aim' ? '投放前使用' :
      rewrite && g.current === 9 ? '管理员不可改写' : !rewrite && !g.energy ? '需要 1 能量' : '';
    const open = document.createElement('button');
    open.className = 'minor activeToggle';
    open.disabled = !!reason;
    open.textContent = card.name + ' · ' + (reason || (rewrite ? '指定伙伴' : '换成下一只'));
    const choices = document.createElement('div');
    choices.className = 'petChoices';
    choices.hidden = true;
    const ok = document.createElement('button');
    ok.className = 'minor activeConfirm';
    ok.hidden = true;
    let selected;
    open.onclick = () => {
      if (open.getAttribute('aria-expanded') === 'true') {
        open.setAttribute('aria-expanded', 'false');
        ok.hidden = choices.hidden = true;
        return;
      }
      for (const button of panel.querySelectorAll('.activeToggle[aria-expanded=true]')) button.click();
      open.setAttribute('aria-expanded', 'true');
      if (rewrite) {
        choices.hidden = false;
        showPartners(choices, r.pool.filter(p => p !== g.current), p => {
          selected = p;
          ok.hidden = false;
          ok.textContent = '确认改为' + petNames[p];
        });
      } else {
        ok.hidden = false;
        ok.textContent = '消耗 1 能量，丢弃当前手牌';
      }
    };
    ok.onclick = () => {
      if (g.useCard(id, selected)) {
        sound('cardPick');
        hideAll();
        saveCheckpoint();
      }
    };
    panel.append(open, choices, ok);
  }
  panel.hidden = !panel.children.length;
}
function renderDeck() {
  if (!g.rogue) return;
  const r = g.rogue;
  const m = g.settings.rogue;
  renderActiveCards(r);
  const squad = $('deckSquad');
  squad.replaceChildren();
  for (const p of r.pool) {
    const cell = document.createElement('div');
    cell.className = 'member' + (m.spotlightPet === p ? ' spot' : '');
    const img = document.createElement('img');
    img.src = pets[p].src;
    img.alt = petNames[p];
    const lbl = document.createElement('span');
    lbl.textContent = petNames[p] + (m.spotlightPet === p ? '★' : '');
    cell.append(img, lbl);
    squad.append(cell);
  }
  if (m.wild) {
    const cell = document.createElement('div');
    cell.className = 'member wild';
    const img = document.createElement('img');
    img.src = pets[9].src;
    img.alt = '管理员';
    const lbl = document.createElement('span');
    lbl.textContent = '管理员★';
    cell.append(img, lbl);
    squad.append(cell);
  }

  const sum = $('deckSummary');
  sum.replaceChildren();
  for (const txt of OrbiRogue.describeActiveSummary(r)) {
    const sp = document.createElement('span');
    sp.textContent = txt;
    sum.append(sp);
  }

  const counters = $('deckCounters');
  counters.replaceChildren();
  $('deckStats').open = false;
  const analysis = OrbiRogue.analyzeBuild(r);
  const archEl = $('deckArchetype');
  archEl.replaceChildren();
  archEl.hidden = false;
  const pBadge = document.createElement('span');
  pBadge.textContent = analysis.primary.icon + ' 主流派 · ' + analysis.primary.name + '（' + analysis.primary.title + '）';
  archEl.append(pBadge);
  const evoEl = $('deckEvolutions');
  evoEl.replaceChildren();
  const evoLines = [];
  for (const evo of analysis.readyEvolutions) {
    evoLines.push({ cls: 'ready', text: '✨ 可进化：' + evo.name + '（已集齐前置，即将出现）' });
  }
  for (const ne of analysis.nearEvolutions.slice(0, 3)) {
    const missName = ne.missing.map((mid) => OrbiRogue.getCard(mid)?.name || mid).join('＋');
    evoLines.push({ cls: '', text: '◇ 距「' + ne.evo.name + '」还差：' + missName });
  }
  evoEl.hidden = !evoLines.length;
  for (const ln of evoLines) {
    const div = document.createElement('div');
    if (ln.cls) div.className = ln.cls;
    div.textContent = ln.text;
    evoEl.append(div);
  }
  const cList = [];
  if (r.bank) cList.push('储能 ' + r.bank + '/' + m.tankSize);
  if (r.voltage) cList.push('电容 ' + r.voltage + '/4');
  if (r.linuoSingDrops > 0) cList.push('🎵 演唱剩 ' + r.linuoSingDrops + ' 投（回能' + r.linuoSingWaves + (r.linuoRescueReady ? ' · 救场+2s' : '') + '）');
  if (r.freeSwap) cList.push('🖌 下次换位免费');
  if (r.freeFlip) cList.push('🌪 下次反转免费');
  if (m.freeChain && !r.freeSkill) cList.push('连携 ' + r.comboChainCount + '/3');
  if (m.spotlightPet) cList.push('焦点 · ' + petNames[m.spotlightPet]);
  if (r.shield > 0) cList.push('🛡️ 应急护盾就绪');
  else if (m.aegisShield) cList.push('护盾修复 ' + (r.shieldProgress || 0) + '/4');
  if (r.weave) cList.push('协同 1/2');
  if (r.resonance) cList.push('共振 ' + r.resonance + '/3');
  if (r.bloom?.length) cList.push('百花 ' + r.bloom.map(id => petNames[id]).join(' → '));
  if (r.tempoReady) cList.push('下一次技能追加追踪弹');
  if (r.draftReadyDrop > g.drops && (r.won || r.nextDraftAt < OrbiRogue.ROGUE_WIN_SCORE))
    cList.push('距选牌还需 ' + Math.max(0,r.nextDraftAt - g.points) + ' 分、' + (r.draftReadyDrop - g.drops) + ' 投');
  if (r.freeSkill) cList.push('🔗 下次技能免费');
  if (r.nextSkillDiscount > 0) cList.push('🖌 下次技能 -1⚡');
  if (m.pet3) cList.push('🔥 黄昏 ' + (r.laevCount || 0) + '/6');
  if (r.pool.includes(7)) cList.push('⚡ 青霆剑 ' + (r.swords || 0) + '/3');
  if (r.pool.includes(10)) cList.push('❄️ 寒意 ' + (r.bieliChill || 0) + '/3');
  if (r.pool.includes(11) && !(r.linuoSingDrops > 0)) cList.push('🎵 音符 ' + (r.linuoNotes || 0) + '/2');
  if (m.allVertical) cList.push('全局纵消 ' + m.verticalCharges + '/2 · 横消补 1 次');
  if (m.verticalPets.length) cList.push('🗡 纵消 · ' + m.verticalPets.map((p) => petNames[p]).join('/'));
  if (m.thermalRec) cList.push('♨️ 热能上限 +' + r.thermalCapGain + '/4');
  if (m.skillTempo) cList.push('🎵 节拍上限 +' + r.tempoCapGain + '/3');
  if (r.tornadoTriggered > 0) cList.push('🌀 水龙卷已卷走 ' + r.tornadoTriggered + ' 只');
  counters.hidden = !cList.length;
  for (const txt of cList) {
    const sp = document.createElement('span');
    sp.textContent = txt;
    counters.append(sp);
  }

  const list = $('deckList');
  list.replaceChildren();
  if (!r.cards.length) {
    const empty = document.createElement('p');
    empty.textContent = '还没有选择卡牌，达到 20 分即可开启第 1 轮构筑！';
    list.append(empty);
    return;
  }
  const seen = new Map();
  for (const id of r.cards) seen.set(id, (seen.get(id) || 0) + 1);
  for (const [id, count] of seen.entries()) {
    const card = OrbiRogue.getCard(id);
    if (!card) continue;
    const row = document.createElement('details');
    row.setAttribute('name', 'deck-card');
    const summary = document.createElement('summary');
    row.className = 'deckItem rarity-' + card.rarity;
    const meta = document.createElement('div');
    meta.className = 'meta';
    const title = document.createElement('strong');
    title.textContent = card.name + (count > 1 ? ' ×' + count : '');
    const p = document.createElement('p');
    p.textContent = card.benefit;
    summary.append(cardArtNode(card), title);
    meta.append(p);
    const bound = id === 'focused_vertical' ? r.trainedVerticalPets :
      id === 'spotlight' && r.spotlight ? [r.spotlight] :
      id === 'slim_squad' && r.removedPet ? [r.removedPet] : null;
    if (bound?.length) {
      const info = document.createElement('p');
      info.textContent = (id === 'slim_squad' ? '已移出 · ' : '已选择 · ') + bound.map(p=>petNames[p]).join('、');
      meta.append(info);
    }
    if (card.cost) {
      const c = document.createElement('p');
      c.className = 'costNote';
      c.textContent = '代价：' + card.cost;
      meta.append(c);
    }
    row.append(summary, meta);
    list.append(row);
  }
}
function renderVictory() {
  $('victoryScore').textContent = digits(g.points);
  const analysis = g.rogue ? OrbiRogue.analyzeBuild(g.rogue) : null;
  const parts = [
    ...(analysis ? [analysis.primary.icon + ' ' + analysis.primary.title + '（' + analysis.primary.name + '）'] : []),
    '构筑卡牌 ' + (g.rogue?.cards.length || 0) + ' 张',
    '最高 ' + g.highest + ' 连击',
    '投放 ' + g.drops + ' 次',
  ];
  $('victoryInfo').textContent = parts.join(' · ');
}
function sync() {
  $('home').hidden = g.phase !== 'menu';
  $('game').hidden = g.phase === 'menu';
  $('pauseBtn').hidden = g.phase === 'menu' || g.phase === 'over';
  syncBestHeader();
  $('score').textContent = digits(g.points);
  const { cap, costs, level, hold, timed, milestones: msList, iceStart, iceHigh, disabledSkills } =
    g.settings;
  const isRogue = g.phase !== 'menu' && g.mode === 'rogue' && !!g.rogue;
  const arena = document.querySelector('.arena');
  arena.classList.toggle('no-hold', !hold);
  arena.classList.toggle('is-blitz', timed);
  arena.classList.toggle('is-rogue', isRogue);
  $('game').classList.toggle('is-blitz', timed);
  $('game').classList.toggle('is-rogue', isRogue);
  if (arena.style.getPropertyValue('--cols') !== String(g.cols)) {
    arena.style.setProperty('--cols', String(g.cols));
    board.setAttribute(
      'aria-label',
      g.cols + ' 列 ' + ROWS + ' 行棋盘，点击一列投放，或用左右方向键选列、空格投放',
    );
    resize();
  }
  $('well').classList.toggle('frozenTimer', g.overflowFrozen);
  $('well').classList.toggle('danger', g.phase !== 'menu' && g.phase !== 'over' && g.overflowing);

  // Hold slot UI
  $('holdBtn').hidden = !hold;
  const dual = !!(hold && g.settings.rogue?.holdMeltsIce);
  $('holdB').hidden = !dual;
  $('holdBtn').parentElement.classList.toggle('dual', dual);
  $('holdBtn').querySelector('.slotHead').firstChild.textContent = dual ? '暂存 A ' : '暂存 ';
  if (dual) {
    const other = g.rogue.reserve;
    $('holdB').classList.toggle('locked', g.holdUsed || g.phase !== 'aim');
    const icons = {blast:'💣', prism:'◇', frost:'❄', lightning:'⚡', gravity:'◎'};
    $('holdB').dataset.attach = icons[other?.attachment] || '';
    $('holdBImg').hidden = !other;
    $('holdBEmpty').hidden = !!other;
    if (other) {
      $('holdBImg').src = pets[other.type].src;
      $('holdBImg').alt = petNames[other.type];
    }
  }
  if (hold) {
    const locked = g.holdUsed || g.phase !== 'aim';
    $('holdBtn').classList.toggle('locked', locked);
    $('holdBtn').dataset.attach = ({blast:'💣', prism:'◇', frost:'❄', lightning:'⚡', gravity:'◎'})[g.holdAttachment] || '';
    $('holdWrap').classList.toggle('frozen', !!g.holdFrozen);
    if (g.hold) {
      if ($('holdImg').src !== pets[g.hold].src) $('holdImg').src = pets[g.hold].src;
      $('holdImg').hidden = false;
      $('holdImg').alt = (g.holdFrozen ? '暂存（冰封）：' : '暂存：') + petNames[g.hold];
      $('holdEmpty').hidden = true;
    } else {
      $('holdImg').hidden = true;
      $('holdEmpty').hidden = false;
    }
  }

  syncBlitzBar();
  syncRogueBar();
  const badge = $('milestone');
  badge.hidden = g.mode === 'classic' || g.mode === 'rogue' || timed || g.points >= iceHigh;
  if (!badge.hidden) {
    const image = badge.querySelector('img');
    if (level < 4) {
      const src = pets[6 + level].src;
      image.hidden = false;
      if (image.src !== src) image.src = src;
      image.alt = petNames[6 + level];
      badge.querySelector('span').textContent =
        '再得 ' + (msList[level] - g.points) + ' 分解锁 ' + petNames[6 + level];
    } else if (g.points < iceStart) {
      image.hidden = true;
      badge.querySelector('span').textContent = '❄ 再得 ' + (iceStart - g.points) + ' 分开启冰封';
    } else {
      image.hidden = true;
      badge.querySelector('span').textContent = '❄ 再得 ' + (iceHigh - g.points) + ' 分寒潮升级（18%）';
    }
  }
  if (g.phase === 'menu') menuState();
  else syncVga();
  $('power').textContent = g.energy + ' / ' + cap;
  $('score').classList.toggle('long', g.points >= 10000);
  $('meter').classList.toggle('mega', cap > 10);
  [...$('meter').children].forEach((p, i) => (p.hidden = i >= cap));
  [...$('meter').children].forEach((p, i) => p.classList.toggle('on', i < g.energy));
  const jammed = g.signalJammed;
  if ($('next').src !== pets[g.next].src) $('next').src = pets[g.next].src;
  $('nextWrap').classList.toggle('frozen', !jammed && !!g.nextFrozen);
  $('nextWrap').classList.toggle('jammed', jammed);
  $('nextJam').hidden = !jammed;
  $('next').alt = jammed ? '信号干扰中' : (g.nextFrozen ? '下一只（冰封）：' : '下一只：') + petNames[g.next];
  const overload = !!g.settings.rogue?.energyOverload;
  for (let i = 0; i < 3; i++) {
    const b = skills[i],
      active = g.phase === 'pick' && i === 0,
      dis = !!(disabledSkills && disabledSkills[i]),
      isFree = !dis && !!(
        (g.rogue && g.rogue.freeSkill) ||
        (i === 0 && g.rogue && g.rogue.freeSwap) ||
        (i === 1 && g.rogue && g.rogue.freeFlip)
      );
    b.querySelector('.cost').textContent = dis ? '禁' : isFree ? '免费' : String(costs[i]);
    const avail = !dis && g.energy >= costs[i] && (g.phase === 'aim' || active);
    b.classList.toggle('available', avail);
    b.classList.toggle('active', active);
    b.classList.toggle('free', isFree && avail);
    b.classList.toggle('overload', overload && !isFree && !dis);
    b.classList.toggle('disabled-skill', dis);
    b.setAttribute('aria-pressed', String(active));
    if (i === 0) b.querySelector('span').textContent = active ? '取消' : '换位';
    if (i === 2) {
      const count = g.settings.rogue?.clearRowsCount || 1;
      b.querySelector('span').textContent = (g.baseGravityUp ? '清顶' : '清底') + ['', '', '两', '三'][count] + '行';
    }
  }
  hint();
}
function rescueTime(ms) {
  return (Math.ceil(ms / 100) / 10).toFixed(1);
}
function hint() {
  const blockedCell = g.baseGravityUp ? g.board[(ROWS - 1) * g.cols + g.col] : g.board[g.col];
  const full = g.phase === 'aim' && !!blockedCell;
  const allowFrozenSwap = !!g.settings.rogue?.swapFrozenAllowed;
  const rockCursor = g.phase === 'pick' && g.board[g.cursor] === OrbiBoard.ROCK;
  const frozenCursor = g.phase === 'pick' && !!g.frozen[g.cursor] && !allowFrozenSwap;
  const preview = g.phase === 'aim' && !full ? g.previewDrop(g.col) : null;
  const willOverLine = !!(preview && preview.overLine && !preview.matches.length);
  const willMatch = !!(preview && preview.matches.length);
  const willVert = !!(preview && preview.verticalLines?.length);
  const overSec = g.overflowing ? rescueTime(g.overflowRemaining) : '';
  const urgentTime = g.settings.timed && g.timeLeftMs <= 10000;
  let msg = g.up
    ? g.baseGravityUp
      ? '重力反转 · 临时向下结算'
      : '重力反转 · 正在上浮'
    : g.phase === 'pick'
      ? rockCursor
        ? '岩石障碍无法换位 · 请选其他格子'
        : frozenCursor
          ? '冰封山团团无法换位 · 请选其他格子'
          : g.picked < 0
            ? '换位 · 点选或拖动两只山团团交换'
            : '换位 · 选择第二只（再点已选格可取消）'
      : g.overflowing
        ? g.overflowFrozen
          ? '红线计时已冻结 · 等待消除结算'
          : full
            ? '红线警报 ' + overSec + 's！该列已满，请换列消除或发动技能自救'
            : '红线警报！请在 ' + overSec + ' 秒内消除或使用技能退出红线'
        : full
          ? '该列已满 8 只（已开启防误触保护）· 请移至其他列'
          : willOverLine
            ? '落入此列将开启 ' + g.overflowLimit / 1000 + ' 秒红线倒计时'
            : willMatch
              ? willVert
                ? '⚔️ 落入此列可触发纵向消除！'
                : '✨ 落入此列可立即触发横向消除！'
              : g.baseGravityUp
                ? '⬆️ 重力异常！团团由底部向上投放，底部为红线危险区'
                : urgentTime
                  ? '⏱ 最后 10 秒冲刺！打出 2+ Combo 可奖励加时！'
                  : g.current === 9
                    ? '金色管理员 · 万能百搭，可与任意同排相邻凑三连！'
                    : g.currentFrozen
                      ? '❄ 冰封山团团 · 无法换位，参与三连先碎冰留原地，相邻消除也可破冰'
                      : touch()
                        ? g.settings.hold
                          ? '拖动选列，松手投放 · 拖入预览区或边缘取消'
                          : '轻点投放 · 拖出棋盘取消'
                        : g.settings.hold
                          ? '← → 选列　空格/回车投放　C/Shift 暂存　1/2/3 技能　P 暂停'
                          : '← → 选列　空格/回车投放　1 / 2 / 3 技能　P 暂停';
  if (g.phase === 'aim' && !g.drops && !g.overflowing && !willMatch && !willOverLine && !full) {
    msg = g.mode === 'rogue' ? '同排 3 只起消 · 剑形箭头伙伴也可纵消'
      : touch() ? '点列投放 · 横排 3 只起消，竖排不消' : '横排 3 只起消，竖排不消　← → 选列，空格投放';
  }
  if (g.phase === 'pick' && g.overflowing) {
    msg = '红线已冻结 · ' + (frozenCursor ? '冰封团团无法换位' : g.picked < 0 ? '选择第一只' : '选择第二只');
  } else if (g.phase === 'pick' && !frozenCursor && !touch()) {
    msg += '　WASD 移动，空格确认，右键取消';
  }
  if (g.phase === 'aim' && g.rogue && !full && !willOverLine && !g.overflowing && !willMatch) {
    if (g.rogue.telegraph?.type === 'uplift') msg = '金箭头列上升一格 · 提前清理';
    else if (g.rogue.activeEvent?.type === 'power_cut') msg = '能源封锁 · 暂停基础回能，额外回能仍有效';
    else if (g.rogue.verticalCharges === 0) msg = '横消补次数 · 专属纵消仍可用';
  }
  if (msg !== $('hint').textContent) $('hint').textContent = msg;
  $('hint').classList.toggle('warning', full || frozenCursor || g.overflowing || willOverLine || urgentTime);
}
// Keep labels away from the grid. Red-line guidance always wins over feedback.
let signatureUntil = 0;
function signature(label, detail = '', pet = 0, priority = false) {
  if (!priority && time < signatureUntil) return;
  const rail = $('cardBonus');
  rail.className = 'signature';
  rail.replaceChildren();
  if (pet && pets[pet]) {
    const avatar = pets[pet].cloneNode();
    avatar.alt = '';
    rail.append(avatar);
  }
  const title = document.createElement('b');
  title.textContent = label;
  rail.append(title);
  if (detail) {
    const body = document.createElement('span');
    body.textContent = detail;
    rail.append(body);
  }
  rail.hidden = false;
  signatureUntil = time + (priority ? 1050 : 640);
  bonusUntil = time + (priority ? 1700 : 1200);
}
function event(name, val) {
  if (!g) return;
  if (['menu', 'start', 'resume'].includes(name)) {
    voices.stop();
    initial = modeBest(g.mode);
    recordNotified = false;
    resetDrag();
    bufferedDropUntil = 0;
    shake = null;
    particles = [];
    spring = [];
    fly = [];
    vfx = [];
    statusExpanded = false;
    lastTipDropKey = '';
    $('evoOverlay').hidden = true;
    clearTimeout(evoOverlayTimer);
    $('stageBanner').hidden = true;
    clearTimeout(stageBannerTimer);
    $('cardBonus').hidden = true;
    signatureUntil = 0;
    comboTimer = 0;
    $('combo').classList.remove('pop');
    $('toast').hidden = true;
    $('blitzDelta').hidden = true;
    if (name !== 'menu') sound('start');
    if (g.mode === 'rogue' && g.rogue) {
      OrbiCodex.recordSquad(codexState, g.rogue.pool, !!g.settings.wild);
      saveCodex();
      if (name === 'start' && g.rogue.pool.length) {
        const greetPet = g.rogue.pool[Math.floor(Math.random() * g.rogue.pool.length)];
        voices.play(greetPet, 'enter');
      }
    }
  } else if (name === 'state' && g.overflowFrozen && g.overflowActive) {
    $('toast').hidden = true;
  } else if (name === 'state' && g.phase === 'aim') {
    if (g.mode === 'rogue' && g.currentAttachment && prefs.attachTipMode !== 'off') {
      const tipKey = g.drops + ':' + g.currentAttachment;
      if (tipKey !== lastTipDropKey) {
        lastTipDropKey = tipKey;
        const shouldShow =
          prefs.attachTipMode === 'always' ||
          OrbiCodex.markAttachTip(codexState, g.currentAttachment);
        if (shouldShow) {
          if (prefs.attachTipMode === 'first') saveCodex();
          toast(ATTACH_TIP_TEXT[g.currentAttachment] || '', 0, 2100);
        }
      }
    }
    if (g.drops || g.holdsUsed || g.rogue?.cards.length) saveCheckpoint();
    flushStorage();
    if (bufferedDropUntil > time) {
      bufferedDropUntil = 0;
      if (!g.overflowing && g.landingCell(g.col) >= 0) {
        const preview = g.previewDrop(g.col);
        if (!preview || !preview.overLine || preview.matches.length) {
          queueMicrotask(() => {
            if (g.phase === 'aim' && !modal.open) g.drop();
          });
        }
      }
    }
  } else if (name === 'hold') {
    sound('hold');
    checkAchievements('hold', null);
  } else if (name === 'holdLocked') {
    sound('bad');
    toast('本回合已暂存过，投放后再互换');
  } else if (name === 'unlock') {
    sound('unlock');
    toast(
      [
        '',
        '诀加入！',
        '庄方宜加入！上限 10 · 2 Combo +1 能量',
        '提弗洛斯加入！技能消耗 3 / 3 / 6',
        '管理员加入！金色万能百搭',
      ][val],
      5 + val,
      2400,
    );
  } else if (name === 'ice') {
    sound('unlock');
    const high = g.mode === 'blitz' ? 0.16 : 0.18;
    toast(
      val >= high
        ? '❄ 寒潮升级！冰封概率升至 ' + Math.round(val * 100) + '%'
        : '❄ 寒潮来袭！出现冰封山团团（无法换位）',
      0,
      2500,
    );
  } else if (name === 'bonus') {
    sound('bonus');
  } else if (name === 'timeAdd') {
    sound('timeAdd');
    const el = $('blitzDelta');
    el.textContent = '+' + val + 's!';
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(blitzDeltaTimer);
    blitzDeltaTimer = setTimeout(() => (el.hidden = true), 1000);
    fly.push({
      x: g.cols / 2,
      y: 2.3,
      t: time,
      text: '+' + val + 's!',
      isTime: true,
    });
    checkAchievements('timeAdd', val);
  } else if (name === 'timeWarn') {
    sound('warn', val <= 3 ? 1 : 2);
  } else if (name === 'danger') {
    bufferedDropUntil = 0;
    sound('danger');
    triggerShake(6, 220);
    toast('越过红线！' + g.overflowLimit / 1000 + ' 秒内消除或使用技能自救', 0, 1250);
  } else if (name === 'warn') {
    sound('warn', val);
  } else if (name === 'safe') {
    sound('safe');
    toast(
      typeof val === 'number' && val <= 1500
        ? '⚡ 极限自救！安全回到红线以下！'
        : '✓ 危机解除，安全回到红线以下！',
      0,
      1350,
    );
    if (typeof val === 'number' && val <= 1500 && g.mode === 'rogue' && g.rogue?.pool?.length) {
      voices.play(g.rogue.pool[Math.floor(Math.random() * g.rogue.pool.length)], 'special');
    }
    checkAchievements('safe', val);
  } else if (name === 'thaw') {
    sound('shatter');
    triggerShake(4.5, 160);
    for (const i of val) burst(i, 12, false, true);
    checkAchievements('thaw', val);
  } else if (name === 'wave') {
    if (g.mode === 'rogue' && val?.countsByPet) {
      OrbiCodex.recordWave(codexState, val.countsByPet, g.points, g.rogue.contributions);
      saveCodex();
    }
    if (val?.hasIntersection && val.lines?.intersections?.length) {
      vfx.push({ kind: 'cross_glint', targets: val.lines.intersections, t: time, life: vfxDuration(520) });
    }
    if (val?.clutchTop && g.mode === 'rogue' && g.rogue?.pool?.length) {
      voices.play(g.rogue.pool[Math.floor(Math.random() * g.rogue.pool.length)], 'special');
    }
    checkAchievements('wave', val);
  } else if (name === 'flash') {
    if (g.groups.length) sound('pop', g.direct ? 0 : g.combo);
    if (g.direct) triggerShake(7.5, 240);
    else if (g.combo >= 2) triggerShake(Math.min(11, 3.5 + g.combo * 1.6), 200);
    if (g.groups.length && g.combo > 1) {
      const b = $('combo');
      b.textContent = g.combo + ' Combo!';
      b.classList.remove('pop');
      void b.offsetWidth;
      b.classList.add('pop');
      comboTimer = time + 1260;
    }
    if (!reduced.matches) for (const i of val) burst(i, 6, true, !g.direct && !!g.frozen[i]);
  } else if (name === 'draft') {
    bufferedDropUntil = 0;
    if (g.rogue?.offer?.length) {
      OrbiCodex.recordCardOffer(codexState, g.rogue.offer);
      saveCodex(true);
    }
    saveCheckpoint();
    sound('draft');
    showDialog('draft', val);
  } else if (name === 'cardPicked') {
    sound('cardPick');
    if (g.mode === 'rogue') {
      OrbiCodex.recordCardPick(codexState, val, OrbiRogue.cardCount(g.rogue.cards, val));
      OrbiCodex.recordSquad(codexState, g.rogue.pool, !!g.settings.wild);
      const cardObj = OrbiRogue.getCard(val);
      if (val === 'wild_contract') {
        OrbiCodex.recordSquad(codexState, [], true);
        voices.play(9, 'enter');
      } else if (typeof val === 'string' && val.startsWith('invite_') && cardObj?.pet) {
        OrbiCodex.recordSquad(codexState, [cardObj.pet], false);
        voices.play(cardObj.pet, 'enter');
      }
      saveCodex();
    }
    checkAchievements('cardPicked', val);
    saveCheckpoint();
    if ((g.phase === 'aim' || g.phase === 'flash') && dialogType === 'draft') {
      hideAll();
      const card = OrbiRogue.getCard(val);
      const detail = val === 'spotlight' ? ' · ' + petNames[g.rogue.spotlight] : '';
      if (!card.isEvolution) toast('已加入 · ' + card.name + detail, card.pet, 1550);
    } else if (g.phase === 'draft') {
      $('draftBanner').dataset.round = '继续选牌 · 第 ' + (g.rogue.draftCount + 1) + ' 轮';
      fitDraft();
    }
  } else if (name === 'reroll') {
    sound('tap');
    saveCheckpoint();
  } else if (name === 'victory') {
    bufferedDropUntil = 0;
    if (g.mode === 'rogue' && g.rogue) {
      // Victory is emitted again on resume. Count the win only on the first crossing.
      if (!val?.restored) OrbiCodex.recordRunEnd(codexState, g.rogue, g.points, true, OrbiRogue.analyzeBuild(g.rogue));
      saveCodex(true);
      if (g.rogue.pool.length) {
        voices.play(g.rogue.pool[Math.floor(Math.random() * g.rogue.pool.length)], 'special', { force: true });
      }
    }
    updateBest(true);
    saveCheckpoint();
    sound('victory');
    checkAchievements('victory', null);
    showDialog('victory');
  } else if (name === 'endless') {
    sound('unlock');
    toast('🌠 进入无尽模式！先领取一份赐福卡牌', 0, 1800);
  } else if (name === 'shieldSave') {
    sound('shield');
    triggerShake(10, 320);
    toast('🛡️ 应急护盾发动！清空底行绝境保命！', 0, 2200);
    if (g.mode === 'rogue' && g.rogue?.pool?.length) {
      voices.play(g.rogue.pool[Math.floor(Math.random() * g.rogue.pool.length)], 'special');
    }
    checkAchievements('shieldSave', null);
  } else if (name === 'tornado') {
    sound('tornado');
    burst(val, 16, false, true);
    fly.push({
      x: (val % g.cols) + 0.5,
      y: Math.floor(val / g.cols) + 1.5,
      t: time,
      text: '🌀 +1',
      isTime: true,
    });
  } else if (name === 'cardBonus') {
    const extra = val.extra === 0 ? '' : '卡牌 ' + (val.extra > 0 ? '+' : '') + val.extra + ' 分';
    const gain = val.energy > 0 ? '本波 +' + val.energy + ' 能量' : '';
    if (time < signatureUntil) { sync(); return; }
    $('cardBonus').className = '';
    $('cardBonus').textContent = [extra, gain].filter(Boolean).join('  ·  ');
    $('cardBonus').hidden = false;
    bonusUntil = time + 1550;
  } else if (name === 'stageUp' && val?.def) {
    sound('stageUp');
    if (val.addedPets?.length) {
      OrbiCodex.recordSquad(codexState, val.addedPets, false);
      saveCodex();
      voices.play(val.addedPets[0], 'enter');
    }
    const el = $('stageBanner');
    const added = (val.addedPets || []).map((id) => petNames[id]).join('、');
    el.innerHTML =
      '<b>' +
      val.def.roman +
      '　' +
      val.def.name +
      '</b><span>' +
      (added ? '新伙伴 ' + added + ' 加入 · ' : '') +
      val.def.desc +
      '</span>';
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(stageBannerTimer);
    stageBannerTimer = setTimeout(() => (el.hidden = true), 2650);
  } else if (name === 'eventTelegraph' && val) {
    sound('eventWarn');
    const meta = OrbiRogue.ENV_EVENTS[val.type];
    const colTxt = val.targetCol !== undefined ? '（第 ' + (val.targetCol + 1) + ' 列）' : '';
    toast((meta?.icon || '⚠') + ' 环境预警：' + (meta?.name || val.type) + colTxt + ' · ' + val.dropsLeft + ' 投后', 0, 1750);
  } else if (name === 'eventTrigger' && val) {
    const meta = OrbiRogue.ENV_EVENTS[val.type];
    if (val.type === 'gravity_anomaly') {
      sound('flip');
      triggerShake(7, 260);
    } else if (val.type === 'falling_rock' || val.type === 'uplift') {
      sound('rockCrack');
      triggerShake(6, 200);
    } else {
      sound('eventWarn');
    }
    toast((meta?.icon || '⚠') + ' ' + (meta?.name || val.type) + ' 触发！' + (meta?.desc || ''), 0, 1850);
  } else if (name === 'eventEnd' && val) {
    if (val.type === 'gravity_anomaly') {
      sound('flip');
      toast('⬇️ 重力异常结束，恢复向下重力', 0, 1450);
    }
  } else if (name === 'rockSpawn' && val) {
    sound('rockCrack');
    burst(val.target, 8, true);
  } else if (name === 'rockDamage' && val) {
    if (val.broken?.length) {
      sound('rockBreak');
      triggerShake(5.5, 180);
      for (const i of val.broken) burst(i, 12, false);
    } else if (val.cracked?.length) {
      sound('rockCrack');
      for (const i of val.cracked) burst(i, 5, true);
    }
  } else if (name === 'evolution' && val?.card) {
    sound('evolution');
    triggerShake(8, 300);
    showEvoOverlay(val.card);
    const vPet = val.card.pet || (g.rogue?.pool?.length ? g.rogue.pool[0] : 0);
    if (vPet) voices.play(vPet, 'special', { force: true });
    signature('传奇进化', val.card.name, val.card.pet, true);
  } else if (name === 'blastProc') {
    checkAchievements('blastProc', val);
  } else if (name === 'attachment' && val) {
    if (val.kind === 'blast') {
      sound('blast');
      triggerShake(7, 220);
      vfx.push({ kind: 'cross_blast', center: val.target, targets: val.hits || [val.target], t: time, life: vfxDuration(540) });
    } else if (val.kind === 'lightning') {
      sound('arcChain');
      vfx.push({ kind: 'pet13_chain', origin: val.target, targets: val.hits || [], t: time, life: vfxDuration(480) });
    } else if (val.kind === 'frost') {
      sound('frostSlash');
    } else if (val.kind === 'prism' || val.kind === 'gravity') {
      sound('bonus');
    }
  } else if (name === 'roleEffect' && val) {
    const baseLife = val.kind === 'pet7_col' ? 850 : val.kind === 'pet3_dusk' ? 760 : val.kind === 'evo12_cross_slash' ? 620 : 520;
    vfx.push({ ...val, t: time, life: vfxDuration(baseLife) });
    // Codex & achievement tracking
    let resolvedPet = Number.isInteger(val.pet) ? val.pet : 0;
    if (!resolvedPet && typeof val.kind === 'string') {
      const mEvo = /^evo(\d+)/.exec(val.kind);
      if (mEvo) resolvedPet = Number(mEvo[1]);
    }
    const evolved = /^evo/.test(val.kind) || val.kind === 'pet13_loop' ||
      (val.kind === 'pet7_col' && g.settings.rogue?.evo7) || val.rescue;
    const isUlt = evolved || ['pet7_col','pet3_dusk','pet10_slash','pet11_sing'].includes(val.kind);
    if (val.card) {
      const card = OrbiRogue.getCard(val.card);
      signature(card.name, '命中 ' + val.targets.length + ' 格');
      sound(({card_heat:'duskMelt',card_arc:'arcChain',card_blast:'blast',card_arrow:'windArrows'})[val.kind] || 'swordCross');
    }
    if (resolvedPet >= 1 && resolvedPet <= 13) {
      const ability = OrbiRogue.PET_ABILITIES[resolvedPet];
      const effect = evolved ? OrbiRogue.getCard('evo_' + resolvedPet).name.split(' · ').pop() :
        g.rogue.cards.includes('pet_' + resolvedPet) ? ability.upgradeName : ability.baseName;
      const count = val.targets?.length || 0;
      const summary = val.kind === 'pet3_dusk' ? (count ? '融冰 ' + count : '爆破附着') :
        val.kind === 'pet11_sing' ? '演唱 4 投' : count ? '命中 ' + count + ' 格' : petNames[resolvedPet];
      signature(effect, summary, resolvedPet, isUlt);
      OrbiCodex.recordRoleProc(codexState, resolvedPet, isUlt);
      saveCodex();
    }
    checkAchievements('roleEffect', val);
    // Signature SFX (independent of voice toggle)
    if (val.kind === 'sec_ignite') signature('二次点火', '追击 ' + val.targets.length + ' 格');
    if (val.kind === 'pet7_col') {
      sound('thunderCol');
      triggerShake(11, 360);
    } else if (val.kind === 'pet7_3') {
      sound('lightning');
    } else if (val.kind === 'pet13_chain' || val.kind === 'pet13_spark' || val.kind === 'pet13_loop') {
      sound('arcChain');
    } else if (val.kind === 'pet3_dusk') {
      sound('duskMelt');
      triggerShake(9, 310);
    } else if (val.kind === 'pet12_qi' || val.kind === 'evo12_cross_slash') {
      sound('swordCross');
    } else if (val.kind === 'pet10_slash' || val.kind === 'evo10_phantom') {
      sound('frostSlash');
    } else if (val.kind === 'pet2_claw' || val.kind === 'evo2_double_claw') {
      sound('clawSlash');
    } else if (val.kind === 'pet4_tornado') {
      sound('tornado');
    } else if (val.kind === 'pet5_shot') {
      sound('shatter');
    } else if (val.kind === 'pet11_sing') {
      sound('sing');
    } else if (val.kind === 'pet1_ink') {
      sound('inkFlow');
    } else if (val.kind === 'pet8_flip' || val.kind === 'evo8_arrows') {
      sound('windArrows');
    } else if (val.kind === 'evo6_pohui' || val.kind === 'pet6_clear') {
      sound('pohuiBurst');
    } else if (val.kind === 'evo9_cross') {
      sound('wildResonance');
    } else if (val.kind === 'sec_ignite' || val.kind === 'cross_blast' || val.kind === 'evo3_ember_blast') {
      sound('blast');
      triggerShake(6.5, 210);
    }
    // Voice dispatch with priority (ult > skill; cooldown handled inside voices player)
    if (resolvedPet >= 1 && resolvedPet <= 13) {
      voices.play(resolvedPet, isUlt ? 'ult' : 'skill');
    }
  } else if (name === 'rogueProc' && val) {
    checkAchievements('rogueProc', val);
    if (val.id === 'evo_11') voices.play(11, 'ult');
    else if (val.id === 'evo_5') voices.play(5, 'ult');
    else if (val.id === 'evo_1') voices.play(1, 'ult');
    else if (val.id === 'pet_9') voices.play(9, 'skill');
    const id = Number(/^(?:evo|pet)_(\d+)/.exec(val.id)?.[1]);
    const special = ['evo_1','evo_5','evo_11'].includes(val.id);
    if (special || val.id === 'pet_9') {
      OrbiCodex.recordRoleProc(codexState, id, special);
      saveCodex();
    }
    if (val.target !== undefined) vfx.push({ kind:'ink_copy', targets:[val.target], t:time, life:vfxDuration(580) });
    signature(val.text, '', id, special);
  } else if (name === 'score') {
    updateBest(true);
    for (const i of val) burst(i, 14, false);
    for (const [idx, group] of g.groups.entries()) {
      const x = group.reduce((total, i) => total + (i % g.cols) + 0.5, 0) / group.length;
      const actualTotal = g.groupScores && g.groupScores[idx] ? g.groupScores[idx] : group.length + g.lastWaveBonus;
      fly.push({
        x,
        y: Math.floor(group[0] / g.cols) + (g.baseGravityUp ? 0.5 : 1.5),
        t: time,
        pts: group.length,
        totalPts: actualTotal,
        bonus: g.lastWaveBonus,
        combo: g.combo,
      });
    }
    if (!reduced.matches)
      $('score').animate?.([{ transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 275 });
    checkAchievements('score', val);
  } else if (name === 'land') {
    for (const m of val) spring[m.to] = { t: time, up: g.up };
  } else if (name === 'over') {
    bufferedDropUntil = 0;
    voices.stop();
    if (g.mode === 'rogue' && g.rogue) {
      OrbiCodex.recordRunEnd(
        codexState,
        g.rogue,
        g.points,
        false, // The victory dialog has already credited the win.
        OrbiRogue.analyzeBuild(g.rogue),
      );
      saveCodex(true);
    }
    finish();
    checkAchievements('over', val);
    duckBgm(1300);
    sound(val === 'victory' ? 'victory' : 'over');
    triggerShake(9, 300);
    showDialog('over');
  } else if (name === 'first') sound('tap');
  else if (name === 'unpick') sound('unpick');
  else if (['drop', 'flip', 'swap'].includes(name)) sound(name);
  else if (['few', 'vacant', 'same', 'empty', 'short', 'frozen', 'rockBlocked', 'full', 'disabled', 'noReroll'].includes(name)) {
    sound('bad');
    if (name === 'full') triggerShake(4, 140);
    toast(
      {
        few: '棋盘上至少需要两只可换位的山团团',
        vacant: '请选择有山团团的格子',
        same: '请选择另一只山团团',
        empty: g.baseGravityUp ? '顶行还没有山团团' : '底行还没有山团团',
        short: '还差 ' + val + ' 点能量',
        frozen: '冰封山团团无法换位',
        rockBlocked: '岩石障碍无法换位，可通过相邻消除/爆炸/技能摧毁',
        full: '该列已满 8 只！请移至其他列或使用技能自救',
        disabled: '极简大师生效中：主动技能已禁用',
        noReroll: '本局免费重抽次数已用完',
      }[name],
    );
  }
  sync();
}
g = new OrbiGame(event);
function showDialog(which, meta = null) {
  resetDrag();
  bufferedDropUntil = 0;
  if (!modal.open) backTo = '';
  else if (which !== dialogType) backTo = ['draft', 'victory', 'over'].includes(which) ? '' : dialogType;
  dialogType = which;
  copyEpoch++;
  clearTimeout(copyTimer);
  modal.classList.toggle('wide', which === 'draft' || which === 'codex');
  if (which === 'history') {
    if (!backTo) historyTab = activeMode();
    showRecords();
  }
  if (which === 'help') renderHelp();
  if (which === 'ach') {
    flushStorage();
    renderAchievements();
  }
  if (which === 'codex') {
    flushStorage();
    $('codexVoiceLine').hidden = true;
    renderCodex();
  }
  if (which === 'theme') {
    renderDraftSetting();
    $('themePicker').open = false;
    renderThemeGrid();
  }
  if (which === 'draft') renderDraft(meta);
  if (which === 'deck') renderDeck();
  if (which === 'victory') renderVictory();
  if (which === 'pause') {
    voices.stop();
    $('quit').textContent =
      g.drops || g.holdsUsed || (g.rogue && g.rogue.cards.length)
        ? persistent
          ? '保存并返回主菜单'
          : '返回主菜单（临时存档）'
        : '返回主菜单';
  }
  $('heading').textContent = {
    history: '本机战绩',
    ach: '成就图鉴',
    codex: '零号委托 · 图鉴',
    theme: '游戏设置',
    draft: g.rogue?.offerIsContract ? '零号委托 · 契约' : '零号委托 · 选牌',
    deck: '零号委托 · 卡组',
    victory: '零号委托通关！',
    fresh: '开始新对局？',
    help: modeName(activeMode()) + ' · 玩法',
    share: '分享游戏',
    over:
      g.endReason === 'victory'
        ? '🏆 零号委托通关！'
        : g.points > initial
          ? '刷新纪录！'
          : '本局结束',
    pause: '暂停一下',
  }[which];
  $('close').hidden = ['over', 'draft', 'victory'].includes(which);
  for (const id of [
    'help',
    'share',
    'over',
    'pause',
    'history',
    'ach',
    'codex',
    'fresh',
    'theme',
    'draft',
    'deck',
    'victory',
  ])
    $(id + 'Panel').hidden = which !== id;
  if (which === 'over') {
    $('resultText').textContent =
      g.endReason === 'victory'
        ? 'VICTORY · 突破 1500 分圆满通关！'
        : g.endReason === 'timeout'
          ? 'TIME UP · 120 秒极速冲分结束！'
          : 'OVERFLOW · 越过红线超时啦！';
    $('dropLine').textContent = modeName(g.mode, g.daily) + ' · 共投放 ' + g.drops + ' 次';
    const statParts = [];
    if (g.rogue) statParts.push('构筑 ' + g.rogue.cards.length + ' 张卡');
    if (g.rogue?.tornadoTriggered) statParts.push('水龙卷 ' + g.rogue.tornadoTriggered + ' 次');
    if (g.blitzAddedMs) statParts.push('加时 +' + Math.round(g.blitzAddedMs / 1000) + 's');
    if (g.skillsUsed) statParts.push('技能 ' + g.skillsUsed + ' 次');
    if (g.holdsUsed) statParts.push('暂存 ' + g.holdsUsed + ' 次');
    if (g.iceBroken) statParts.push('破冰 ' + g.iceBroken + ' 次');
    if (g.wildCleared) statParts.push('管理员消除 ' + g.wildCleared + ' 次');
    $('statLine').hidden = !statParts.length;
    $('statLine').textContent = statParts.join(' · ');
    $('cardStatus').hidden = true;
    $('final').textContent = digits(g.points);
    $('recordLine').textContent =
      shortModeLabel(g.mode) + ' ' + digits(modeBest(g.mode)) + '　·　最高连击 ' + g.highest + ' 轮';
  } else if (which === 'share') {
    $('shareLine').textContent =
      g.phase === 'over'
        ? g.mode === 'daily'
          ? '我在 ' + g.daily + ' 今日挑战得了 ' + g.points + ' 分，同盘来战！'
          : '我在' + modeName(g.mode) + '得了 ' + g.points + ' 分，扫码来挑战！'
        : '扫码即可开玩，或把链接发给朋友。';
    $('shareNote').hidden = !shareFallback;
    if (shareFallback) $('shareNote').textContent = '当前为本地试玩，二维码与链接已指向线上正式版。';
    $('url').value = url;
    $('copyQR').hidden = !(qrCanvas && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined');
    $('native').hidden = !navigator.share;
    $('copy').textContent = g.phase === 'over' ? '复制成绩和链接' : '复制链接';
  }
  if (!modal.open) modal.showModal();
  if (which === 'draft') fitDraft();
  modal.scrollTop = 0;
  const focusTarget = {
    history: 'historyDone',
    ach: 'achDone',
    codex: 'codexDone',
    theme: 'themeDone',
    draft: 'draftSettings',
    deck: 'deckDone',
    victory: 'goEndless',
    fresh: 'cancelNew',
    pause: 'resume',
    help: 'done',
    share: 'copy',
    over: 'again',
  }[which];
  if (which === 'draft') {
    const list = $('draftCards');
    const selectedCard = list.querySelector('[aria-pressed="true"]');
    if (selectedCard) selectedCard.scrollIntoView({ block: 'nearest' });
    else list.scrollTop = 0;
  }
  if (focusTarget) $(focusTarget).focus({ preventScroll: true });
}
function hideAll() {
  copyEpoch++;
  clearTimeout(copyTimer);
  modal.classList.remove('wide');
  modal.close();
  dialogType = '';
  backTo = '';
  previous = 0;
  document.activeElement?.blur();
}
function closeDialog() {
  if (backTo) {
    const last = backTo;
    backTo = '';
    dialogType = '';
    showDialog(last);
    backTo = '';
    return;
  }
  if (dialogType === 'draft' || dialogType === 'victory') return;
  if (dialogType === 'over') home();
  else hideAll();
}
function start(mode, continuing = false) {
  awaken();
  hideAll();
  selected = mode;
  save('mode', selected);
  if (!continuing || !g.restore(checkpoint)) {
    forget();
    g.reset('aim', mode);
  }
  resize();
  draw();
  loop();
}
function launch() {
  if (checkpoint) start(checkpoint.mode, true);
  else start(selected);
}
function home() {
  if (g.phase !== 'over' && (g.drops || g.holdsUsed || (g.rogue && g.rogue.cards.length))) {
    if (g.duration) g.settleAnimations();
    saveCheckpoint();
  }
  hideAll();
  g.reset('menu', selected);
  sync();
}
function act(n) {
  awaken();
  g.skill(n);
}
function shareText() {
  if (g.phase === 'over') {
    const bits = ['最高 ' + g.highest + ' 连击'];
    if (g.blitzAddedMs) bits.push('连击加时 +' + Math.round(g.blitzAddedMs / 1000) + 's');
    if (g.iceBroken) bits.push('破冰 ' + g.iceBroken + ' 次');
    const stats = bits.join(' · ');
    if (g.mode === 'daily')
      return (
        '🐾 《消除！山团团！》今日挑战（' +
        g.daily +
        '）' +
        g.points +
        ' 分（' +
        stats +
        '），同一套发牌顺序，你能超过我吗？'
      );
    return (
      '🐾 我在《消除！山团团！》' +
      modeName(g.mode) +
      '拿到了 ' +
      g.points +
      ' 分（' +
      stats +
      '），你能超过我吗？'
    );
  }
  return '来玩《消除！山团团！》吧！';
}
$('start').onclick = launch;
$('again').onclick = $('restart').onclick = () => start(g.mode);
$('history').onclick = () => showDialog('history');
$('achBtn').onclick = () => {
  awaken();
  sound('tap');
  showDialog('ach');
};
$('codexBtn').onclick = $('deckCodexBtn').onclick = () => {
  awaken();
  sound('tap');
  showDialog('codex');
};
$('historyDone').onclick =
  $('achDone').onclick =
  $('codexDone').onclick =
  $('deckDone').onclick =
  $('cancelNew').onclick =
  $('themeDone').onclick =
    closeDialog;
document.querySelectorAll('#codexTabs button').forEach(
  (btn) =>
    (btn.onclick = () => {
      codexTab = btn.dataset.codexTab;
      renderCodex();
      awaken();
      sound('tap');
    }),
);
$('deckBtn').onclick = $('draftDeckBtn').onclick = () => {
  awaken();
  sound('tap');
  showDialog('deck');
};
$('rerollBtn').onclick = () => {
  awaken();
  g.rerollDraft();
};
$('goEndless').onclick = () => {
  awaken();
  g.continueEndless();
};
$('finishVictory').onclick = () => {
  awaken();
  g.finishRogueVictory();
};
document.querySelectorAll('#historyTabs button').forEach(
  (btn) =>
    (btn.onclick = () => {
      historyTab = btn.dataset.tab;
      showRecords();
      awaken();
      sound('tap');
    }),
);
document.querySelectorAll('#achTabs button').forEach(
  (btn) =>
    (btn.onclick = () => {
      achCat = btn.dataset.cat;
      renderAchievements();
      awaken();
      sound('tap');
    }),
);
$('holdB').onclick = () => { awaken(); g.holdPiece(1); };
$('holdBtn').onclick = () => {
  awaken();
  g.holdPiece();
};
$('fresh').onclick = () => showDialog('fresh');
$('newGrowth').onclick = () => start('growth');
$('newRogue').onclick = () => start('rogue');
$('newDaily').onclick = () => start('daily');
$('newBlitz').onclick = () => start('blitz');
$('newClassic').onclick = () => start('classic');
$('card').onclick = exportCard;
$('draftSettings').onclick = $('bgBtn').onclick = () => {
  awaken();
  sound('tap');
  showDialog('theme');
};
$('bgmBtn').onclick = () => {
  bgmOn = !bgmOn;
  save('bgm', bgmOn ? 1 : 0);
  bgmButton();
  awaken();
  sound('tap');
  toast(bgmOn ? '背景音乐：相见欢（开）' : '背景音乐：已关闭', 0, 1150);
};
document.querySelectorAll('[data-mode]').forEach(
  (b) =>
    (b.onclick = () => {
      selected = b.dataset.mode;
      save('mode', selected);
      menuState();
      syncBestHeader();
      awaken();
      sound('tap');
    }),
);
$('quit').onclick = $('back').onclick = home;
$('audio').onclick = () => {
  quiet = !quiet;
  save('mute', quiet ? 1 : 0);
  soundButton();
  awaken();
  sound('tap');
};
$('shareBtn').onclick = $('homeShare').onclick = $('pauseShare').onclick = $('showScore').onclick = () => showDialog('share');
$('guide').onclick = $('pauseHelp').onclick = () => showDialog('help');
$('pauseBtn').onclick = () => showDialog('pause');
$('close').onclick = $('resume').onclick = $('done').onclick = closeDialog;
modal.oncancel = (e) => {
  e.preventDefault();
  closeDialog();
};
modal.onclick = (e) => {
  if (
    e.target === modal &&
    !['over', 'draft', 'victory'].includes(dialogType) &&
    !inside(modal, e)
  )
    closeDialog();
};
$('url').onclick = () => $('url').select();
$('copy').onclick = async () => {
  const epoch = ++copyEpoch,
    original = g.phase === 'over' ? '复制成绩和链接' : '复制链接';
  clearTimeout(copyTimer);
  const text = (g.phase === 'over' ? shareText() + ' ' : '') + url;
  try {
    await navigator.clipboard.writeText(text);
    if (copyEpoch !== epoch) return;
    $('copy').textContent = '已复制！';
  } catch {
    if (copyEpoch !== epoch) return;
    $('url').value = text;
    $('url').select();
    $('url').setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    $('copy').textContent = ok ? '已复制！' : '请长按复制上方链接';
  }
  copyTimer = setTimeout(() => {
    if (epoch === copyEpoch) {
      $('copy').textContent = original;
      $('url').value = url;
    }
  }, 1800);
};
$('copyQR').onclick = async () => {
  if (!qrCanvas || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return;
  const btn = $('copyQR');
  const prev = btn.textContent;
  try {
    const blob = await new Promise((resolve) => qrCanvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('PNG unavailable');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    btn.textContent = '已复制二维码！';
  } catch {
    btn.textContent = '请点击保存二维码';
  }
  setTimeout(() => {
    btn.textContent = prev;
  }, 1800);
};
$('native').onclick = async () => {
  try {
    await navigator.share({ title: '消除！山团团！', text: shareText(), url });
  } catch (e) {
    if (e.name !== 'AbortError') $('shareLine').textContent = '请复制链接或保存二维码';
  }
};
// Touch browsers may delay or suppress click immediately after a drag.
// Enter pick on press; only keyboard/assistive clicks should activate it again.
skills[0].onpointerdown = (e) => {
  if (e.isPrimary && e.button === 0 && !modal.open) act(1);
};
skills[0].onclick = (e) => {
  if (e.detail === 0 || !window.PointerEvent) act(1);
};
for (const button of skills.slice(1)) button.onclick = () => act(+button.dataset.skill);
for (const [i, b] of document.querySelectorAll('#gang div').entries())
  b.onclick = () => {
    awaken();
    sound('pop', (i % 4) + 1);
    if (!reduced.matches)
      b.querySelector('img').animate(
        [
          { transform: 'scale(1.14,.82)' },
          { transform: 'translateY(-28%) scale(.9,1.14)' },
          { transform: 'none' },
        ],
        { duration: 405 },
      );
  };
window.addEventListener('storage', (e) => {
  if (e.key === 'orbipom.best' || e.key === 'orbipom.bests') {
    const stored = readJSON('bests');
    if (stored) {
      for (const m of ALL_MODES) {
        bests[m] = Math.max(bests[m], Number(stored[m]) || 0);
      }
    }
    syncBestHeader();
  }
});
window.addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return;
  const key = e.key.toLowerCase();
  if (modal.open) {
    if (e.repeat && (key === ' ' || key === 'enter')) {
      e.preventDefault();
      return;
    }
    if (
      !e.repeat &&
      ((key === 'p' && dialogType === 'pause') ||
        (key === 'r' && ['pause', 'over'].includes(dialogType)))
    ) {
      e.preventDefault();
      key === 'p' ? closeDialog() : start(g.mode);
    }
    return;
  }
  if (
    (key === ' ' || key === 'enter') &&
    e.target.tagName === 'BUTTON' &&
    e.target.matches(':focus-visible')
  )
    return;
  if (
    ![
      'enter',
      ' ',
      'escape',
      'a',
      'd',
      'w',
      's',
      'c',
      'v',
      'shift',
      'arrowup',
      'arrowdown',
      'arrowleft',
      'arrowright',
      '1',
      '2',
      '3',
      'r',
      'p',
    ].includes(key)
  )
    return;
  e.preventDefault();
  if (e.repeat && !key.startsWith('arrow') && !['a', 'd', 'w', 's'].includes(key)) return;
  awaken();
  if (g.phase === 'menu' && (key === ' ' || key === 'enter')) {
    launch();
    return;
  }
  if (g.phase === 'menu') return;
  if (!$('evoOverlay').hidden) {
    $('evoOverlay').click();
    return;
  }
  if (key === 'escape' && g.phase === 'pick') {
    act(1);
    return;
  }
  if (key === 'escape' || key === 'r' || key === 'p') {
    showDialog('pause');
    return;
  }
  if (key === 'v' && !$('holdB').hidden) { g.holdPiece(1); return; }
  if (key === 'c' || key === 'shift') {
    if (g.phase === 'aim' && g.settings.hold) g.holdPiece();
    return;
  }
  if (['1', '2', '3'].includes(key)) {
    act(+key);
    return;
  }
  const x = key === 'arrowleft' || key === 'a' ? -1 : key === 'arrowright' || key === 'd' ? 1 : 0;
  const y = key === 'arrowup' || key === 'w' ? -1 : key === 'arrowdown' || key === 's' ? 1 : 0;
  if (!['aim', 'pick'].includes(g.phase)) {
    if (x) g.col = Math.min(g.cols - 1, Math.max(0, g.col + x));
    if ((key === ' ' || key === 'enter') && !e.repeat && !g.up && g.phase !== 'over') {
      bufferedDropUntil = time + 220;
    }
    return;
  }
  g.col = Math.min(g.cols - 1, Math.max(0, g.col + x));
  if (g.phase === 'pick') {
    g.cursor = Math.min(ROWS - 1, Math.max(0, Math.floor(g.cursor / g.cols) + y)) * g.cols + g.col;
    if (key === ' ' || key === 'enter') g.pick(g.cursor);
  } else if (key === ' ' || key === 'enter') {
    g.drop();
  }
  hint();
});
document.addEventListener('pointerup', (e) => {
  if (!modal.open) e.target.closest('button')?.blur();
});
function inside(el, e) {
  const r = el.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
}
function pointerCell(e) {
  const r = board.getBoundingClientRect();
  const c = Math.max(0, Math.min(g.cols - 1, Math.floor(((e.clientX - r.left) * g.cols) / r.width)));
  const rawRow = Math.floor(((e.clientY - r.top) * (ROWS + 1)) / r.height) - (g.baseGravityUp ? 0 : 1);
  const row = Math.max(0, Math.min(ROWS - 1, rawRow));
  const inBoard = e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
  return { c, row, inBoard, inGrid: inBoard && rawRow >= 0 && rawRow < ROWS, idx: g.cols * row + c };
}
function aim(e) {
  const { c, idx } = pointerCell(e);
  g.col = c;
  g.cursor = idx;
  hint();
}
document.addEventListener('contextmenu', (e) => {
  if (!modal.open && g.phase === 'pick') {
    e.preventDefault();
    resetDrag();
    act(1);
  } else if (e.target === board) e.preventDefault();
});
function resetDrag() {
  drag = swapDrag = dropGesture = null;
  $('cancelCue').hidden = true;
}
// Entering the preview strip from the grid cancels even if the finger drifts back.
// A tap starting on the preview itself remains a normal tap.
function cancelDrop(e) {
  if (!dropGesture) return false;
  const gesture = dropGesture;
  const { inGrid, inBoard } = pointerCell(e);
  const away = g.baseGravityUp ? e.clientY > gesture.y + 10 : e.clientY < gesture.y - 10;
  if (!inBoard || (!inGrid && (gesture.inGrid || away))) {
    gesture.cancelled = true;
    $('cancelCue').hidden = false;
  }
  if (inGrid) gesture.inGrid = true;
  return gesture.cancelled;
}
board.onpointerdown = (e) => {
  if (modal.open || drag !== null || !e.isPrimary || e.button !== 0 || !['aim', 'pick'].includes(g.phase)) return;
  e.preventDefault();
  awaken();
  drag = e.pointerId;
  board.setPointerCapture(drag);
  if (g.phase === 'aim') {
    dropGesture = { inGrid: pointerCell(e).inGrid, y: e.clientY, cancelled: false };
  }
  aim(e);
  if (g.phase === 'pick') {
    const cell = pointerCell(e);
    const allowFrozen = !!g.settings.rogue?.swapFrozenAllowed;
    if (cell.inGrid && g.board[cell.idx] > 0 && (allowFrozen || !g.frozen[cell.idx])) {
      swapDrag = { startIdx: cell.idx, moved: false };
    } else {
      swapDrag = null;
    }
  }
};
board.onpointermove = (e) => {
  if (drag !== null && (drag !== e.pointerId || cancelDrop(e))) return;
  if ((e.pointerType === 'mouse' || drag === e.pointerId) && ['aim', 'pick'].includes(g.phase)) {
    aim(e);
    if (swapDrag && drag === e.pointerId && g.cursor !== swapDrag.startIdx) {
      swapDrag.moved = true;
    }
  }
};
board.onpointerup = (e) => {
  if (e.pointerId !== drag) return;
  const activeSwapDrag = swapDrag;
  const cancelled = cancelDrop(e) || (dropGesture ? g.phase !== 'aim' : g.phase !== 'pick');
  resetDrag();
  if (cancelled || !inside(board, e) || modal.open) return;
  const cell = pointerCell(e);
  aim(e);
  if (g.phase === 'pick') {
    if (!cell.inGrid) return;
    const allowFrozen = !!g.settings.rogue?.swapFrozenAllowed;
    if (
      activeSwapDrag &&
      activeSwapDrag.moved &&
      cell.idx !== activeSwapDrag.startIdx &&
      g.board[cell.idx] > 0 &&
      (allowFrozen || !g.frozen[cell.idx])
    ) {
      g.picked = activeSwapDrag.startIdx;
      g.pick(cell.idx);
      return;
    }
    g.pick(cell.idx);
  } else {
    g.drop();
  }
};
board.onlostpointercapture = board.onpointercancel = (e) => {
  if (e.pointerId === drag) resetDrag();
};
document.addEventListener('visibilitychange', () => {
  suspendBgm(document.hidden);
  if (document.hidden) flushStorage();
  if (document.hidden && !modal.open && g.phase !== 'menu') showDialog('pause');
  previous = 0;
});
window.addEventListener('pagehide', flushStorage);

// Draw in cols*100 x (ROWS+1)*100 virtual pixels (y=0..100 incoming slot, y=100..200 red-line zone, y=200..900 safe zone).
const VIRTUAL_H = (ROWS + 1) * 100;
const RED_LINE_Y = 200;
const colors = ['#fff9dd', '#ffdb60', '#8dffe0', '#ff9ab9', '#bfa6ff'];
const iceColors = ['#f0fdff', '#a8f2ff', '#5cd6ff', '#ffffff'];
function burst(index, num, glow, icy = false) {
  if (reduced.matches) return;
  const maxParticles = prefs.particleQuality === 'low' ? 45 : prefs.particleQuality === 'medium' ? 100 : 180;
  const scale = prefs.particleQuality === 'low' ? 0.25 : prefs.particleQuality === 'medium' ? 0.55 : 1;
  const count = num > 0 ? Math.max(1, Math.round(num * scale)) : 0;
  if (particles.length >= maxParticles) return;
  const spawnCount = Math.min(count, maxParticles - particles.length);
  const palette = icy ? iceColors : colors;
  const yBase = (Math.floor(index / g.cols) + (g.baseGravityUp ? 0.5 : 1.5)) * 100;
  for (let i = 0; i < spawnCount; i++) {
    const angle = Math.random() * 2 * Math.PI,
      speed = 65 + Math.random() * 175;
    particles.push({
      x: ((index % g.cols) + 0.5) * 100,
      y: yBase,
      t: time,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 125,
      color: palette[Math.floor(Math.random() * palette.length)],
      size: 3 + Math.random() * 8,
      star: icy ? Math.random() > 0.35 : Math.random() > 0.53,
      life: glow ? 325 : 470 + Math.random() * 250,
    });
  }
}
function resize() {
  if ($('game').hidden) return;
  const maxDpr = prefs.particleQuality === 'low' ? 1.5 : 2;
  const dpr = Math.min(maxDpr, devicePixelRatio || 1);
  const pw = Math.min(2200, Math.round(board.clientWidth * dpr));
  const ph = Math.min(2200, Math.round(board.clientHeight * dpr));
  if (pw > 0 && ph > 0 && (board.width !== pw || board.height !== ph)) {
    board.width = pw;
    board.height = ph;
  }
  ctx.setTransform(board.width / (g.cols * 100), 0, 0, board.height / VIRTUAL_H, 0, 0);
  ctx.imageSmoothingQuality = 'high';
}
new ResizeObserver(resize).observe(board);
window.addEventListener('resize', resize);
function box(x, y, w, h, r, fill, line, width = 2) {
  ctx.beginPath();
  if (!isVga() && ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (line) {
    ctx.lineWidth = width;
    ctx.strokeStyle = line;
    ctx.stroke();
  }
}
function sparkle(x, y, r, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r * 0.83, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r * 0.83, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}
function frostBadge(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let a = 0; a < 3; a++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.stroke();
  }
  ctx.restore();
}
const attachMeta = {
  blast: { icon: '💣', bg: '#ff6e3a', edge: '#ffd69e' },
  lightning: { icon: '⚡', bg: '#e8b020', edge: '#fff3a0' },
  frost: { icon: '❄', bg: '#3cb4f0', edge: '#d4f8ff' },
  prism: { icon: '◆', bg: '#ff68d6', edge: '#fff2a6' },
  gravity: { icon: '◎', bg: '#45cfa6', edge: '#c8fff0' },
};
function drawRock(x, y, sx = 1, sy = 1, rot = 0, hp = 2) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sx, sy);
  box(-46, -42, 92, 88, 16, '#150d26aa');
  box(-45, -45, 90, 88, 15, hp <= 1 ? '#5e5062' : '#4a4658', '#221b2e', 3);
  // Faceted rock highlights
  ctx.fillStyle = hp <= 1 ? '#7d6e7f' : '#6f6a82';
  ctx.beginPath();
  ctx.moveTo(-36, -34);
  ctx.lineTo(10, -38);
  ctx.lineTo(36, -12);
  ctx.lineTo(-16, -2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#363242';
  ctx.beginPath();
  ctx.moveTo(-38, 22);
  ctx.lineTo(12, 8);
  ctx.lineTo(38, 30);
  ctx.lineTo(-22, 36);
  ctx.closePath();
  ctx.fill();
  if (hp <= 1) {
    // Cracked glowing fissures (HP 1)
    ctx.strokeStyle = '#ffcf7a';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-18, -32);
    ctx.lineTo(-4, -10);
    ctx.lineTo(16, -18);
    ctx.moveTo(-4, -10);
    ctx.lineTo(-12, 14);
    ctx.lineTo(12, 28);
    ctx.stroke();
  }
  ctx.fillStyle = hp <= 1 ? '#ffe4a8' : '#d6d2e6';
  ctx.font = 'bold 18px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(hp <= 1 ? '裂' : '岩', 0, 12);
  ctx.restore();
}
function tile(type, x, y, sx = 1, sy = 1, rot = 0, light = false, frozen = false, iceAlpha = 1, meta = null) {
  if (type === OrbiBoard.ROCK) {
    drawRock(x, y, sx, sy, rot, meta?.rockHp ?? 2);
    return;
  }
  if (isVga() && OrbiVga.tile(ctx, type, x, y, Math.min(1, (sx + sy) / 2))) return;
  const im = pets[type];
  if (!im?.naturalWidth) return;
  const wild = type === OrbiPets.wild;
  const rogueM = g.settings.rogue;
  const isVert = !!(prefs.verticalHint && rogueM && rogueM.verticalPets?.includes(type));
  const isJue = type === 6 && !!rogueM;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sx, sy);
  box(-47, -42, 94, 91, 21, '#20104479');
  box(-46, -45, 92, 91, 20, frozen ? '#5bb6eb' : wild ? '#e8a838' : '#eab5a4', '#321a57', 2.5);
  box(
    -45,
    -46,
    90,
    85,
    19,
    frozen ? '#dff8ff' : wild ? '#fff6bf' : light ? '#fbfff0' : '#fff1d6',
    frozen ? '#8ee8ff' : wild ? '#ffdc57' : light ? '#c1ffed' : '#fffdf2',
    3,
  );
  // 诀 (p6) stance ring: cyan-mint (< half energy) / gold (>= half energy)
  if (isJue) {
    const high = g.energy >= rogueM.cap / 2;
    box(-44, -45, 88, 83, 18, null, high ? '#ffcf38d8' : '#58f0d8c8', 3.4);
  }
  // Vertical-capable side sheen (Chen Qianyu / 定向训练)
  if (isVert) {
    box(-44, -26, 4, 44, 2, '#9ef7ffdd');
    box(40, -26, 4, 44, 2, '#9ef7ffdd');
  }
  const h = OrbiPets.byId[type].height,
    w = (h * im.naturalWidth) / im.naturalHeight;
  ctx.drawImage(im, -w / 2, -h / 2 - 3, w, h);
  if (wild) {
    sparkle(-31, -31, 8, '#ffcf33');
    sparkle(31, 24, 6, '#fff8c4');
  }
  // Small sword arrowheads at top & bottom for vertical-capable tiles
  if (isVert) {
    ctx.fillStyle = '#e8ffff';
    ctx.strokeStyle = '#1b5f78';
    ctx.lineWidth = 2;
    for (const dir of [-1, 1]) {
      const tipY = dir * 42;
      const baseY = dir * 32;
      ctx.beginPath();
      ctx.moveTo(0, tipY);
      ctx.lineTo(-7, baseY);
      ctx.lineTo(7, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  // Marks: 洛茜 wolf claw / 佩丽卡 conductive electric ring
  if (meta?.mark === 'wolf') {
    ctx.strokeStyle = '#ff4064';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    for (const dx of [-10, 0, 10]) {
      ctx.beginPath();
      ctx.moveTo(dx - 6, -34);
      ctx.lineTo(dx + 6, -14);
      ctx.stroke();
    }
  } else if (meta?.mark === 'conduct') {
    box(-42, -43, 84, 79, 17, null, '#8ce8ff', 3);
    box(16, -42, 24, 24, 8, '#1b62a8e6', '#c8f6ff', 1.8);
    ctx.fillStyle = '#e6fbff';
    ctx.font = 'bold 15px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('⚡', 28, -24);
  }
  // Special attachment corner badge
  if (meta?.attachment && attachMeta[meta.attachment]) {
    const am = attachMeta[meta.attachment];
    box(-42, -42, 26, 26, 8, am.bg, am.edge, 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(am.icon, -29, -23);
  }
  if (frozen && iceAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= iceAlpha;
    box(-45, -46, 90, 85, 19, 'rgba(130, 224, 255, 0.28)', '#9af0ff', 4);
    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-43, -44, 86, 81, 17);
    else ctx.rect(-43, -44, 86, 81);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
    ctx.beginPath();
    ctx.moveTo(-46, -12);
    ctx.lineTo(-10, -48);
    ctx.lineTo(6, -48);
    ctx.lineTo(-46, 4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-46, 18);
    ctx.lineTo(18, -48);
    ctx.lineTo(27, -48);
    ctx.lineTo(-46, 27);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    box(15, -43, 27, 27, 9, '#2b88c9d9', '#c8f8ff', 2);
    frostBadge(28.5, -29.5, 8);
    ctx.restore();
  }
  ctx.restore();
}
// Feedback is drawn in board coordinates and follows actual resolved targets.
function drawCardSignal(v, p, gridY, cols) {
  const width = cols * 100;
  const xOf = i => (i % cols + .5) * 100;
  const yOf = i => gridY + (Math.floor(i / cols) + .5) * 100;
  const ring = (x, y, r, tint, line) => {
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI * 2);
    ctx.strokeStyle = tint;
    ctx.lineWidth = line;
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (v.kind === 'pet11_sing') {
    for (let n = 0; n < 7; n++) {
      const x = (n + .5) * width / 7, y = gridY + 670 - p * 470 + Math.cos(n * 3 + p * 6) * 65;
      sparkle(x, y, 15 + 6 * Math.sin(p * Math.PI), '#fff1a2');
      ctx.font = 'bold 46px system-ui';
      ctx.fillStyle = '#f0c7ff';
      ctx.fillText(n % 2 ? '♫' : '♪', x + 24, y - 20);
    }
    return;
  }
  const colors = {card_arrow:'#6fffd7', card_missile:'#ffaf54', card_arc:'#64dfff',
    card_cross:'#fdcbff', card_blast:'#ff8346', card_heat:'#ff8641', pet5_shot:'#9cf6ff',
    pet6_clear:'#79ffbd', ink_copy:'#c2beff'};
  const tint = colors[v.kind];
  const u = reduced.matches ? 1 : Math.min(1, p * 2.8);
  if (v.center !== undefined) {
    const cx = xOf(v.center), cy = yOf(v.center);
    if (v.kind === 'card_blast') ring(cx,cy,35 + p * 155,tint,17 * (1 - p));
    else {
      ctx.beginPath();
      ctx.moveTo(cx - 145*u, cy); ctx.lineTo(cx + 145*u, cy);
      ctx.moveTo(cx, cy - 145*u); ctx.lineTo(cx, cy + 145*u);
      ctx.lineWidth = 12; ctx.strokeStyle = tint; ctx.stroke();
    }
  }
  for (const [n,i] of v.targets.entries()) {
    const x = xOf(i), y = yOf(i);
    if (['card_missile','card_arrow','card_arc','pet5_shot'].includes(v.kind)) {
      const side = n % 2 ? -1 : 1;
      const sx = v.kind === 'card_arrow' ? x + side*105 : width/2 + side*72;
      const sy = gridY + (g.gravityUp ? 790 : 10);
      ctx.beginPath(); ctx.moveTo(sx,sy);
      for (let s = 1; s <= 18; s++) {
        const t = (s/18) * u;
        const bend = v.kind === 'card_arc' ? (s%2 ? 19 : -19) : side * 140;
        ctx.lineTo(sx + (x-sx)*t + Math.sin(Math.PI*t)*bend,sy+(y-sy)*t);
      }
      ctx.strokeStyle = tint; ctx.lineWidth = 12 * (1-p); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * (1-p); ctx.stroke();
    }
    if (v.kind === 'card_heat') {
      ctx.fillStyle = '#ff873967';
      ctx.fillRect(x-47,y-47,94,94);
    }
    ring(x,y,12 + 38 * p,tint,6);
    sparkle(x,y,9 + 23 * Math.sin(p*Math.PI),'#fffbe9');
  }
}
function draw() {
  if (!board.width || g.phase === 'menu') return;
  const cols = g.cols,
    W = cols * 100,
    cells = g.size;
  const upBase = !!g.baseGravityUp;
  const gridY0 = upBase ? 0 : 100;
  const trayY = upBase ? ROWS * 100 : 0;
  const redLineY = upBase ? (ROWS - 1) * 100 : RED_LINE_Y;
  const dRow = upBase ? ROWS - 1 : 0;
  const cellY = (row) => gridY0 + row * 100;

  ctx.clearRect(0, 0, W, VIRTUAL_H);
  ctx.save();
  if (shake) {
    const k = (time - shake.t) / shake.dur;
    if (k >= 1) shake = null;
    else {
      const mag = shake.amp * (1 - k);
      ctx.translate((Math.random() * 2 - 1) * mag, (Math.random() * 2 - 1) * mag);
    }
  }
  const idle = g.phase === 'aim',
    picking = g.phase === 'pick',
    blocked = upBase ? !!g.board[(ROWS - 1) * cols + g.col] : !!g.board[g.col];
  const overList = g.overCols();
  const overSet = new Set(overList);
  const overflowing = overList.length > 0 && !g.up;
  const remain = g.overflowRemaining;
  const retro = isVga();
  const soft = reduced.matches || retro ? 0 : 1;
  const wave = Math.sin(time * 0.004) * soft;
  const dangerPulse = g.overflowFrozen ? 0.45 : 0.5 + 0.5 * Math.sin(time * (remain < 2000 ? 0.015 : 0.0085)) * soft;
  const preview = idle && !blocked ? g.previewDrop(g.col) : null;
  const previewMatchSet = new Set(preview ? preview.matches : []);
  const previewWillMatch = previewMatchSet.size > 0;
  const previewOverDanger = !!(preview && preview.overLine && !previewWillMatch);
  const tint = blocked || previewOverDanger ? '#ff879e' : previewWillMatch ? '#ffe375' : '#91ffdf';

  box(0, 0, W, VIRTUAL_H, 17, retro ? '#646' : '#201737');
  for (let i = 0; i < cells; i++) {
    const x = i % cols,
      y = Math.floor(i / cols);
    let color;
    if (y === dRow) {
      color = x % 2 ? '#44234a' : '#4d2853';
      if (g.gravityUp) color = x % 2 ? '#4d3a7f' : '#55438b';
    } else {
      color = (x + y) % 2 ? '#392957' : '#42315f';
      if (g.gravityUp) color = (x + y) % 2 ? '#48377b' : '#503f86';
    }
    if (idle && x === g.col) {
      color =
        blocked || previewOverDanger
          ? y === dRow
            ? '#9a2f52'
            : '#7c3252'
          : previewWillMatch
            ? y % 2
              ? '#5b5848'
              : '#65604d'
            : y === dRow
              ? '#3b5868'
              : y % 2
                ? '#38606b'
                : '#35616a';
    }
    if (retro) {
      const selectedLane = idle && x === g.col;
      const base = (x + y) % 2 ? '#434' : '#435';
      color = selectedLane
        ? blocked || previewOverDanger ? '#834' : previewWillMatch ? '#765' : '#465'
        : y === dRow ? '#53354a' : base;
    }
    box(x * 100 + 1, cellY(y) + 1, 98, 98, 7, color);
  }

  // Global vertical border shimmer rails
  if (prefs.verticalHint && g.settings.rogue?.verticalCharges > 0) {
    const railGrad = ctx.createLinearGradient(0, gridY0, 0, gridY0 + ROWS * 100);
    railGrad.addColorStop(0, 'rgba(130, 240, 255, 0)');
    railGrad.addColorStop(0.5, 'rgba(130, 240, 255, 0.72)');
    railGrad.addColorStop(1, 'rgba(130, 240, 255, 0)');
    box(0, gridY0, 6, ROWS * 100, 3, railGrad);
    box(W - 6, gridY0, 6, ROWS * 100, 3, railGrad);
  }

  // Falling rock telegraph highlight
  const tgRock = g.rogue?.telegraph?.type === 'falling_rock' ? g.rogue.telegraph : null;
  if (tgRock && tgRock.targetCol !== undefined) {
    const tc = tgRock.targetCol;
    ctx.save();
    ctx.setLineDash([10, 7]);
    box(tc * 100 + 4, gridY0 + 4, 92, ROWS * 100 - 8, 10, 'rgba(255, 190, 90, 0.08)', '#ffc658bb', 3);
    ctx.restore();
    ctx.fillStyle = '#ffda7a';
    ctx.font = 'bold 22px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('🪨 ' + tgRock.dropsLeft, tc * 100 + 50, gridY0 + 34);
  }

  // Breathing red column warning glow for every column crossing the red line (8 tiles high).
  for (const c of overList) {
    const grad = ctx.createLinearGradient(0, upBase ? gridY0 + ROWS * 100 : gridY0, 0, upBase ? gridY0 : gridY0 + ROWS * 100);
    grad.addColorStop(0, `rgba(255, 48, 90, ${(0.24 + 0.34 * dangerPulse).toFixed(3)})`);
    grad.addColorStop(0.28, `rgba(255, 48, 90, ${(0.12 + 0.2 * dangerPulse).toFixed(3)})`);
    grad.addColorStop(1, `rgba(255, 48, 90, ${(0.04 + 0.08 * dangerPulse).toFixed(3)})`);
    box(c * 100 + 2, gridY0 + 1, 96, ROWS * 100 - 3, 9, grad);
    box(
      c * 100 + 3,
      cellY(dRow) + 2,
      94,
      96,
      10,
      null,
      `rgba(255, 118, 146, ${(0.45 + 0.55 * dangerPulse).toFixed(3)})`,
      4.5,
    );
  }
  if (!g.up && !g.moves.length && g.phase !== 'ceiling') {
    const secondRow = upBase ? ROWS - 2 : 1;
    for (let c = 0; c < cols; c++) {
      if (!g.board[dRow * cols + c] && g.board[secondRow * cols + c]) {
        const nearPulse = 0.5 + 0.5 * Math.sin(time * 0.0055) * soft;
        box(
          c * 100 + 4,
          cellY(dRow) + 4,
          92,
          92,
          10,
          `rgba(255, 132, 92, ${(0.06 + 0.09 * nearPulse).toFixed(3)})`,
          `rgba(255, 152, 118, ${(0.24 + 0.24 * nearPulse).toFixed(3)})`,
          2,
        );
      }
    }
  }

  if (g.gravityUp && soft) {
    ctx.save();
    for (let c = 0; c < cols; c++) {
      const x = c * 100 + 50;
      const offset = (time * 0.45 + c * 97) % 720;
      const y = gridY0 + ROWS * 100 - offset;
      const gStream = ctx.createLinearGradient(x, y - 90, x, y + 30);
      gStream.addColorStop(0, 'rgba(182, 240, 255, 0)');
      gStream.addColorStop(0.5, 'rgba(196, 224, 255, 0.25)');
      gStream.addColorStop(1, 'rgba(182, 240, 255, 0)');
      ctx.strokeStyle = gStream;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x, y - 90);
      ctx.lineTo(x, y + 30);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (!retro) {
    for (let y = 1; y < ROWS; y++)
      for (let x = 1; x < cols; x++) sparkle(100 * x, gridY0 + 100 * y, 4.5, '#a88ac270');
  }

  box(0, trayY + (upBase ? 2 : 0), W, 98, 12, retro ? '#213' : '#271949');
  if (idle) {
    const x = g.col * 100;
    if (!retro) box(x + 2, gridY0 + 1, 96, ROWS * 100 - 3, 10, null, tint, 3);
    box(x + 10, upBase ? trayY + 2 : 94, 80, 5, 2, tint);
    if (preview && (!retro || previewWillMatch || previewOverDanger)) {
      const y = cellY(Math.floor(preview.target / cols)) + 50;
      ctx.save();
      ctx.setLineDash([9, 6]);
      box(
        x + 10,
        y - 40,
        80,
        80,
        17,
        previewWillMatch ? '#ffe87c36' : previewOverDanger ? '#ff547a2e' : '#93ffdc24',
        previewWillMatch ? '#ffe97be0' : previewOverDanger ? '#ff87a0dd' : '#a8ffe1b5',
        3.4,
      );
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = previewWillMatch ? 0.36 : 0.24;
      tile(g.current, x + 50, y, 0.79, 0.79, 0, false, g.currentFrozen, 1, { attachment: g.currentAttachment });
      ctx.restore();
      if (upBase) {
        for (let j = trayY - 43; j > y + 50; j -= 26)
          box(
            x + 47,
            j - Math.floor((time * 0.053) % 26) * soft,
            6,
            6,
            3,
            previewWillMatch ? '#ffe680aa' : previewOverDanger ? '#ff89a299' : '#a1ffdc77',
          );
      } else {
        for (let j = 143; j < y - 50; j += 26)
          box(
            x + 47,
            j + Math.floor((time * 0.053) % 26) * soft,
            6,
            6,
            3,
            previewWillMatch ? '#ffe680aa' : previewOverDanger ? '#ff89a299' : '#a1ffdc77',
          );
      }
      // White sword-light vertical match preview beam
      if (prefs.verticalHint && preview.verticalLines?.length) {
        ctx.save();
        for (const vline of preview.verticalLines) {
          const vc = vline[0] % cols;
          const minR = Math.min(...vline.map((i) => Math.floor(i / cols)));
          const maxR = Math.max(...vline.map((i) => Math.floor(i / cols)));
          ctx.strokeStyle = 'rgba(225, 255, 255, 0.85)';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(vc * 100 + 50, cellY(minR) + 18);
          ctx.lineTo(vc * 100 + 50, cellY(maxR) + 82);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    tile(g.current, x + 50, trayY + 49 + wave * 2, 0.92, 0.92 - 0.022 * wave, 0, true, g.currentFrozen, 1, { attachment: g.currentAttachment });
    if (blocked) {
      ctx.save();
      box(x + 15, trayY + 16, 70, 66, 16, '#64132ea8', '#ff94aa', 2.5);
      ctx.fillStyle = '#fff0f4';
      ctx.font = 'bold 26px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('已满', x + 50, trayY + 58);
      ctx.restore();
    }
  } else if (
    picking ||
    g.up ||
    g.direct ||
    g.phase === 'swap' ||
    g.phase === 'over' ||
    g.phase === 'draft' ||
    g.phase === 'victory'
  ) {
    ctx.font = 'bold 34px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle =
      g.phase === 'victory'
        ? '#ffe57a'
        : g.phase === 'draft'
          ? '#eabfff'
          : g.up
            ? '#e9ccff'
            : g.phase === 'over'
              ? '#ff99ae'
              : '#92f9e0';
    let text = picking
      ? g.picked === -1
        ? '选择第一只'
        : '选择第二只'
      : g.phase === 'draft'
        ? '构筑选牌中'
        : g.phase === 'victory'
          ? '通关达成！'
          : g.up
            ? '重力反转'
            : g.phase === 'over'
              ? g.endReason === 'victory'
                ? 'VICTORY!'
                : g.endReason === 'timeout'
                  ? 'TIME UP'
                  : 'OVERFLOW'
              : g.direct
                ? upBase ? '清除顶行' : '清除底行'
                : '换位中';
    ctx.fillText(text, W / 2, trayY + 63);
    sparkle(W / 2 - 183 + wave * 4, trayY + 50, 13, '#ffe18b');
    sparkle(W / 2 + 183 - wave * 4, trayY + 50, 13, '#ffe18b');
  }
  if (
    !idle &&
    !picking &&
    !g.up &&
    !g.direct &&
    !['over', 'swap', 'drop', 'draft', 'victory'].includes(g.phase)
  ) {
    tile(g.current, g.col * 100 + 50, trayY + 49 + wave * 2, 0.92, 0.92 - 0.022 * wave, 0, true, g.currentFrozen, 1, { attachment: g.currentAttachment });
  }

  const dt = g.duration ? g.elapsed / g.duration : 0;
  for (let i = 0; i < cells; i++) {
    const type = g.board[i];
    if (!type || g.moves.some((m) => m.from === i)) continue;
    const x = (i % cols) * 100 + 50,
      y = cellY(Math.floor(i / cols)) + 50;
    let sx = 1,
      sy = 1,
      oy = 0;
    if (spring[i]) {
      const k = (time - spring[i].t) / 245;
      if (k > 1) spring[i] = null;
      else {
        const f = Math.sin(k * 2.55 * Math.PI) * Math.pow(1 - k, 1.6) * soft;
        sx += 0.105 * f;
        sy -= 0.235 * f;
        oy = 10 * f * (spring[i].up ? -1 : 1);
      }
    }
    const clearing = g.marking.includes(i);
    const cracking = clearing && !g.direct && !!g.frozen[i];
    if (clearing) {
      if (cracking) {
        const pulse = 1 + 0.1 * Math.sin(dt * Math.PI) * soft;
        sx *= pulse;
        sy *= pulse;
        box(x - 48, y - 48, 96, 96, 20, '#8ee8ff48', '#b8f5ff', 3);
      } else {
        const r = 1 + 0.19 * Math.sin(dt * Math.PI) * soft - Math.pow(dt, 3.25);
        sx *= r;
        sy *= r;
        box(x - 48, y - 48, 96, 96, 20, '#ffeea447', '#ffe786', 3);
        ctx.globalAlpha = Math.min(1, (1 - dt) * 2.35);
      }
    }
    tile(
      type,
      x,
      y + oy,
      sx,
      sy,
      clearing ? (cracking ? 0.15 * Math.sin(dt * 18) : 0.14 * Math.sin(dt * 7)) * soft : 0,
      false,
      !!g.frozen[i],
      cracking ? Math.max(0, 1 - dt * 1.15) : 1,
      { attachment: g.attachments[i], rockHp: g.rocks[i], mark: g.marks[i] },
    );
    ctx.globalAlpha = 1;
    if (idle && previewMatchSet.has(i)) {
      const glow = 0.55 + 0.45 * Math.sin(time * 0.01) * soft;
      box(
        x - 47,
        y - 47,
        94,
        94,
        20,
        `rgba(255, 232, 118, ${(0.12 + 0.14 * glow).toFixed(3)})`,
        `rgba(255, 238, 128, ${(0.6 + 0.4 * glow).toFixed(3)})`,
        4,
      );
      sparkle(x + 32, y - 32, 7 + 2 * glow, '#fff5a6');
    }
    if (overSet.has(i % cols) && Math.floor(i / cols) === dRow) {
      box(
        x - 47,
        y - 47,
        94,
        94,
        20,
        `rgba(255, 45, 85, ${(0.08 + 0.18 * dangerPulse).toFixed(3)})`,
        `rgba(255, 110, 140, ${(0.55 + 0.45 * dangerPulse).toFixed(3)})`,
        4.5,
      );
    }
  }

  for (let k = 0; k < g.moves.length; k++) {
    const { from, to, type, frozen, attachment, rockHp, mark } = g.moves[k];
    const a = ((from % cols) + cols) % cols,
      b = to % cols,
      u = Math.floor(from / cols),
      v = Math.floor(to / cols);
    let t = dt,
      arc = 0;
    if (g.phase === 'swap') {
      t = dt * dt * (3 - 2 * dt);
      arc = 43 * Math.sin(t * Math.PI) * soft;
    } else t = dt * (0.54 + 0.46 * dt);
    const squish = g.phase === 'swap' ? 0 : Math.sin(dt * Math.PI) * soft;
    const norm = Math.hypot(v - u, b - a) || 1;
    tile(
      type,
      50 + 100 * (a + (b - a) * t) + (arc * (v - u)) / norm,
      gridY0 + 50 + 100 * (u + (v - u) * t) - (arc * (b - a)) / norm,
      1 - 0.09 * squish,
      1 + 0.14 * squish,
      0.07 * squish,
      false,
      !!frozen,
      1,
      { attachment, rockHp, mark },
    );
  }

  if (g.rogue?.telegraph?.type === 'uplift') {
    ctx.save();
    for (const col of g.rogue.telegraph.columns) {
      const x = col * 100 + 50, y = gridY0 + ROWS * 100 - 12;
      ctx.shadowColor = '#ffa21a';
      ctx.shadowBlur = 10;
      box(x - 45, y - 7, 90, 9, 4, '#ffe076');
      for (let j = 0; j < 2; j++) {
        const top = y - 15 - j * 16 - soft * 4 * Math.sin(time / 155);
        ctx.beginPath();
        ctx.moveTo(x - 17, top + 10);
        ctx.lineTo(x, top);
        ctx.lineTo(x + 17, top + 10);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#603118';
        ctx.lineWidth = 13;
        ctx.stroke();
        ctx.strokeStyle = '#ffe988';
        ctx.lineWidth = 7;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Red warning line: below row 0 normally, above row 7 during upward gravity anomaly.
  ctx.save();
  if (overflowing) {
    ctx.shadowColor = '#ff2652';
    ctx.shadowBlur = 14 + 14 * dangerPulse;
    ctx.strokeStyle = `rgba(255, 64, 102, ${(0.7 + 0.3 * dangerPulse).toFixed(3)})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(4, redLineY);
    ctx.lineTo(W - 4, redLineY);
    ctx.stroke();
    ctx.strokeStyle = '#ffd0da';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, redLineY);
    ctx.lineTo(W - 4, redLineY);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#ff4d72cc';
    ctx.lineWidth = 3.8;
    ctx.setLineDash([14, 9]);
    ctx.beginPath();
    ctx.moveTo(6, redLineY);
    ctx.lineTo(W - 6, redLineY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ff5c7ee0';
    ctx.beginPath();
    ctx.moveTo(4, redLineY - 7);
    ctx.lineTo(15, redLineY);
    ctx.lineTo(4, redLineY + 7);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W - 4, redLineY - 7);
    ctx.lineTo(W - 15, redLineY);
    ctx.lineTo(W - 4, redLineY + 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  if (picking) {
    const allowFrozen = !!g.settings.rogue?.swapFrozenAllowed;
    const cursorBlocked = g.board[g.cursor] === OrbiBoard.ROCK || (!!g.frozen[g.cursor] && !allowFrozen);
    const firstHighlight = swapDrag && swapDrag.moved ? swapDrag.startIdx : g.picked;
    for (const [index, color] of [
      [firstHighlight, '#ffdc48'],
      [g.cursor, cursorBlocked ? '#ff8ea8' : '#78ffdb'],
    ]) {
      if (index < 0) continue;
      const x = (index % cols) * 100,
        y = cellY(Math.floor(index / cols));
      const idxBlocked = g.board[index] === OrbiBoard.ROCK || (!!g.frozen[index] && !allowFrozen);
      box(
        x + 4,
        y + 4,
        92,
        92,
        19,
        index === firstHighlight ? '#ffca4250' : idxBlocked ? '#ff628444' : '#62ffe238',
        color,
        7,
      );
      if (index === firstHighlight) {
        box(x + 1, y + 1, 32, 32, 12, color);
        ctx.fillStyle = '#36264d';
        ctx.font = 'bold 24px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('1', x + 17, y + 26);
      }
    }
    if (
      swapDrag &&
      swapDrag.moved &&
      g.cursor !== swapDrag.startIdx &&
      g.board[g.cursor] > 0 &&
      (allowFrozen || !g.frozen[g.cursor])
    ) {
      const sx = (swapDrag.startIdx % cols) * 100 + 50,
        sy = cellY(Math.floor(swapDrag.startIdx / cols)) + 50;
      const tx = (g.cursor % cols) * 100 + 50,
        ty = cellY(Math.floor(g.cursor / cols)) + 50;
      ctx.save();
      ctx.strokeStyle = '#ffec7d';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.setLineDash([12, 9]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (overflowing && g.phase !== 'over') {
    const ratio = Math.max(0, Math.min(1, remain / g.overflowLimit));
    const urgent = !g.overflowFrozen && remain <= 2000;
    const fontSize = Math.min(40, Math.max(25, Math.round(13 * W / board.clientWidth)));
    const pillW = fontSize * 9,
      pillH = fontSize * 1.64,
      px = W / 2 - pillW / 2,
      py = redLineY - pillH / 2;
    const scale = urgent ? 1 + 0.055 * dangerPulse : 1;
    ctx.save();
    ctx.translate(W / 2, redLineY);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -redLineY);
    box(px, py, pillW, pillH, 22, '#2d0b1eee', urgent ? '#ff9eb2' : '#ff5f80', 3.5);
    const barW = (pillW - 14) * ratio;
    if (barW > 4) {
      box(px + 7, py + 7, barW, pillH - 14, 15, urgent ? '#ff2952d8' : '#e63360bb');
    }
    ctx.font = '900 ' + fontSize + 'px "Trebuchet MS",system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = urgent ? '#fff7a8' : '#ffffff';
    ctx.fillText((g.overflowFrozen ? '已冻结 ' : '⚠ 超线 ') + rescueTime(remain) + 's', W / 2, redLineY + 1);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  // Phase 4 character VFX layer (Zhuang Fangyi strictly gold/bright-white/warm-yellow, NEVER purple!)
  vfx = vfx.filter((v) => time - v.t < v.life);
  for (const v of vfx) {
    const p = (time - v.t) / v.life;
    const alpha = Math.min(1, (1 - p) * 2.2);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (v.kind.startsWith('card_') || ['pet5_shot','pet6_clear','pet11_sing','ink_copy'].includes(v.kind)) {
      drawCardSignal(v, p, gridY0, cols);
    } else if (v.kind === 'pet7_col' && v.col !== undefined) {
      const cx = v.col * 100 + 50;
      // 5-phase sequence: 0-0.12 dim -> 0.12-0.31 3 swords -> 0.31-0.49 gold arcs -> 0.49-0.66 main beam -> 0.66-1 dissipate
      if (p < 0.72) {
        ctx.fillStyle = `rgba(28, 20, 8, ${(0.34 * Math.sin(Math.min(1, p / 0.72) * Math.PI)).toFixed(3)})`;
        ctx.fillRect(0, gridY0, W, ROWS * 100);
      }
      if (p >= 0.08 && p < 0.56) {
        const sp = Math.min(1, (p - 0.08) / 0.23);
        const sAlpha = p < 0.46 ? 1 : (0.56 - p) / 0.1;
        ctx.save();
        ctx.globalAlpha = alpha * Math.max(0, sAlpha);
        for (const [k, ox] of [[-1, -38], [0, 0], [1, 38]]) {
          const shown = sp >= (k + 1) * 0.28;
          if (!shown) continue;
          const sx = cx + ox, sy = gridY0 + 66 + Math.abs(k) * 18;
          ctx.fillStyle = '#fff9d6';
          ctx.strokeStyle = '#ffbf33';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(sx, sy + 44);
          ctx.lineTo(sx - 9, sy - 16);
          ctx.lineTo(sx, sy - 34);
          ctx.lineTo(sx + 9, sy - 16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      if (p >= 0.28 && p < 0.62) {
        ctx.strokeStyle = '#ffe159';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cx - 46, gridY0 + 8);
        ctx.lineTo(cx - 46, gridY0 + ROWS * 100 - 8);
        ctx.moveTo(cx + 46, gridY0 + 8);
        ctx.lineTo(cx + 46, gridY0 + ROWS * 100 - 8);
        ctx.stroke();
      }
      if (p >= 0.42) {
        const bp = (p - 0.42) / 0.58;
        const beamW = 98 * (1 - bp * 0.52);
        const grad = ctx.createLinearGradient(cx - beamW / 2, 0, cx + beamW / 2, 0);
        grad.addColorStop(0, 'rgba(255, 198, 46, 0)');
        grad.addColorStop(0.24, 'rgba(255, 224, 86, 0.9)');
        grad.addColorStop(0.5, 'rgba(255, 255, 240, 1)');
        grad.addColorStop(0.76, 'rgba(255, 224, 86, 0.9)');
        grad.addColorStop(1, 'rgba(255, 198, 46, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(cx - beamW / 2, gridY0, beamW, ROWS * 100);
        if (Array.isArray(v.sideCols)) {
          for (const sc of v.sideCols) {
            const sx = sc * 100 + 50;
            const sw = 44 * (1 - bp * 0.5);
            ctx.fillStyle = `rgba(255, 226, 98, ${(0.55 * (1 - bp)).toFixed(3)})`;
            ctx.fillRect(sx - sw / 2, gridY0, sw, ROWS * 100);
          }
        }
        for (let s = -1; s <= 1; s++) {
          sparkle(cx + s * 32, gridY0 + 70 + bp * 540, 16 * (1 - bp * 0.45), '#fffbe0');
        }
      }
    } else if (v.kind === 'sec_ignite') {
      const x = v.center % cols * 100 + 50, y = cellY(Math.floor(v.center / cols)) + 50;
      ctx.strokeStyle = '#ffb64a';
      ctx.lineWidth = 14 * (1-p);
      for (const cell of v.targets) {
        const tx = cell % cols * 100 + 50, ty = cellY(Math.floor(cell / cols)) + 50;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
        sparkle(tx,ty,30 * (1-p),'#fff7ce');
      }
    } else if (v.kind === 'pet7_3') {
      for (const idx of v.targets || []) {
        const tx = (idx % cols) * 100 + 50, ty = cellY(Math.floor(idx / cols)) + 50;
        ctx.strokeStyle = '#ffdf5e';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(tx, gridY0);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        sparkle(tx, ty, 24 * (1 - p * 0.3), '#fffbe0');
      }
    } else if (v.kind === 'pet3_dusk') {
      // Warm crimson-orange edge glow + diagonal flaming greatsword + radial heatwave + melt rings
      const glowA = Math.sin(p * Math.PI) * 0.42;
      const edgeG = ctx.createRadialGradient(W / 2, gridY0 + ROWS * 50, 160, W / 2, gridY0 + ROWS * 50, W * 0.72);
      edgeG.addColorStop(0, 'rgba(255, 110, 40, 0)');
      edgeG.addColorStop(1, `rgba(255, 86, 36, ${glowA.toFixed(3)})`);
      ctx.fillStyle = edgeG;
      ctx.fillRect(0, gridY0, W, ROWS * 100);
      if (p < 0.45) {
        const sp = p / 0.45;
        ctx.strokeStyle = '#ff9842';
        ctx.lineWidth = 30 * (1 - sp * 0.4);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-40, gridY0 + ROWS * 100 - sp * 120);
        ctx.lineTo(W * sp + 40, gridY0 + ROWS * 100 * (1 - sp));
        ctx.stroke();
        ctx.strokeStyle = '#fff3b8';
        ctx.lineWidth = 10 * (1 - sp * 0.5);
        ctx.stroke();
      }
      const r = 100 + p * 560;
      ctx.strokeStyle = 'rgba(255, 130, 52, 0.85)';
      ctx.lineWidth = 22 * (1 - p * 0.7);
      ctx.beginPath();
      ctx.arc(W / 2, gridY0 + ROWS * 50, r, 0, Math.PI * 2);
      ctx.stroke();
      for (const idx of v.targets || []) {
        const tx = (idx % cols) * 100 + 50, ty = cellY(Math.floor(idx / cols)) + 50;
        ctx.strokeStyle = 'rgba(255, 198, 92, 0.85)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(tx, ty, 18 + p * 34, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (v.kind === 'pet1_ink' && v.from !== undefined && v.to !== undefined) {
      const x1 = (v.from % cols) * 100 + 50, y1 = cellY(Math.floor(v.from / cols)) + 50;
      const x2 = (v.to % cols) * 100 + 50, y2 = cellY(Math.floor(v.to / cols)) + 50;
      ctx.strokeStyle = 'rgba(235, 240, 255, 0.85)';
      ctx.lineWidth = 10 * (1 - p * 0.6);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 48, x2, y2);
      ctx.stroke();
      sparkle(x1, y1, 16 * (1 - p * 0.5), '#d0d8ff');
      sparkle(x2, y2, 16 * (1 - p * 0.5), '#d0d8ff');
    } else if (v.kind === 'pet8_flip') {
      ctx.strokeStyle = 'rgba(130, 255, 224, 0.72)';
      ctx.lineWidth = 8 * (1 - p * 0.6);
      for (let k = 0; k < 3; k++) {
        const cx = W * (0.2 + k * 0.3);
        ctx.beginPath();
        ctx.moveTo(cx - 22, gridY0 + ROWS * 95 * (1 - p));
        ctx.lineTo(cx, gridY0 + ROWS * 95 * (1 - p) - 40);
        ctx.lineTo(cx + 22, gridY0 + ROWS * 95 * (1 - p));
        ctx.stroke();
      }
    } else if (v.kind === 'cross_glint') {
      for (const idx of v.targets || []) {
        const cx = (idx % cols) * 100 + 50, cy = cellY(Math.floor(idx / cols)) + 50;
        sparkle(cx, cy, 34 * (1 - p * 0.35), '#ffe97a');
        ctx.strokeStyle = '#fff9d6';
        ctx.lineWidth = 6 * (1 - p * 0.6);
        ctx.beginPath();
        ctx.moveTo(cx - 48, cy); ctx.lineTo(cx + 48, cy);
        ctx.moveTo(cx, cy - 48); ctx.lineTo(cx, cy + 48);
        ctx.stroke();
      }
    } else if (v.kind === 'pet12_qi' && Number.isInteger(v.col)) {
      const cx = v.col * 100 + 50;
      ctx.strokeStyle = '#e8ffff';
      ctx.lineWidth = 18 * (1 - p * 0.5);
      ctx.beginPath();
      ctx.moveTo(cx, gridY0 + ROWS * 100);
      ctx.lineTo(cx, gridY0);
      ctx.stroke();
    } else if (v.kind === 'pet10_slash' && v.row !== undefined) {
      const ry = cellY(v.row) + 50;
      ctx.strokeStyle = '#b8f4ff';
      ctx.lineWidth = 26 * (1 - p * 0.6);
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(W, ry);
      ctx.stroke();
    } else if ((v.kind === 'pet13_chain' || v.kind === 'pet13_spark' || v.kind === 'pet13_loop') && v.targets?.length) {
      ctx.strokeStyle = '#9ee8ff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      const first = v.origin !== undefined ? v.origin : v.targets[0];
      ctx.moveTo((first % cols) * 100 + 50, cellY(Math.floor(first / cols)) + 50);
      for (const idx of v.targets) {
        ctx.lineTo((idx % cols) * 100 + 50, cellY(Math.floor(idx / cols)) + 50);
      }
      ctx.stroke();
      for (const idx of v.targets) {
        sparkle((idx % cols) * 100 + 50, cellY(Math.floor(idx / cols)) + 50, 18, '#e8fbff');
      }
    } else if (v.kind === 'pet2_claw' || v.kind === 'evo2_double_claw') {
      for (const idx of v.targets || []) {
        const tx = (idx % cols) * 100 + 50, ty = cellY(Math.floor(idx / cols)) + 50;
        ctx.strokeStyle = '#ff486c';
        ctx.lineWidth = 6;
        for (const d of [-16, 0, 16]) {
          ctx.beginPath();
          ctx.moveTo(tx + d - 18, ty - 28);
          ctx.lineTo(tx + d + 18, ty + 28);
          ctx.stroke();
        }
      }
    } else if (v.kind === 'pet4_tornado') {
      for (const idx of v.targets || []) {
        const cx = (idx % cols) * 100 + 50;
        ctx.strokeStyle = '#7cf7e4';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(cx - 26, gridY0 + ROWS * 100 * (1 - p));
        ctx.quadraticCurveTo(cx + 34, gridY0 + ROWS * 50, cx, gridY0);
        ctx.stroke();
      }
    } else if (
      v.kind === 'cross_blast' ||
      v.kind === 'evo3_ember_blast' ||
      v.kind === 'evo6_pohui' ||
      v.kind === 'evo9_cross'
    ) {
      const ctr = v.center !== undefined ? v.center : v.targets?.[0] ?? 0;
      const cx = (ctr % cols) * 100 + 50, cy = cellY(Math.floor(ctr / cols)) + 50;
      const rad = 45 + p * 125;
      ctx.strokeStyle = v.kind === 'evo9_cross' ? '#ffe878' : v.kind === 'evo6_pohui' ? '#8cffdf' : '#ff9848';
      ctx.lineWidth = 14 * (1 - p * 0.65);
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      sparkle(cx, cy, 30 * (1 - p * 0.3), '#fff8c8');
    } else if (v.kind === 'evo12_cross_slash') {
      const ctr = v.center !== undefined ? v.center : v.targets?.[0] ?? 0;
      const cx = (ctr % cols) * 100 + 50, cy = cellY(Math.floor(ctr / cols)) + 50;
      ctx.strokeStyle = '#e8ffff';
      ctx.lineWidth = 16 * (1 - p * 0.55);
      ctx.beginPath();
      ctx.moveTo(cx - 240, cy); ctx.lineTo(cx + 240, cy);
      ctx.moveTo(cx, cy - 240); ctx.lineTo(cx, cy + 240);
      ctx.stroke();
    } else if (v.kind === 'evo8_arrows' || v.kind === 'evo10_phantom' || v.kind === 'perma_shock') {
      for (const idx of v.targets || []) {
        const tx = (idx % cols) * 100 + 50, ty = cellY(Math.floor(idx / cols)) + 50;
        ctx.strokeStyle = v.kind === 'evo8_arrows' ? '#92ffdb' : '#b8eaff';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(tx - 18, ty - 70 * (1 - p * 0.5));
        ctx.lineTo(tx, ty);
        ctx.stroke();
        sparkle(tx, ty, 20 * (1 - p * 0.35), '#ffffff');
      }
    }
    ctx.restore();
  }

  particles = particles.filter((p) => time - p.t < p.life);
  for (const p of particles) {
    const elapsed = (time - p.t) / 1000,
      r = (time - p.t) / p.life;
    const x = p.x + elapsed * p.vx,
      y = p.y + elapsed * p.vy + 210 * elapsed * elapsed;
    ctx.globalAlpha = 1 - r * r;
    if (p.star) sparkle(x, y, p.size * (1 - r * 0.65), p.color);
    else box(x, y, p.size * 0.85, p.size * 0.85, 3, p.color);
  }
  fly = fly.filter((p) => time - p.t < 820);
  for (const p of fly) {
    const r = (time - p.t) / 820;
    const yPos = p.y * 100 - r * 68;
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, (1 - r) * 2.1);
    ctx.lineJoin = 'round';
    if (p.isTime) {
      ctx.font = '1000 50px "Trebuchet MS",system-ui';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#114d52';
      ctx.fillStyle = '#7dffe2';
      ctx.strokeText(p.text, p.x * 100, yPos);
      ctx.fillText(p.text, p.x * 100, yPos);
      continue;
    }
    const totalPts = p.totalPts !== undefined ? p.totalPts : p.pts + (p.bonus || 0);
    const crit = totalPts >= 15 || p.combo >= 3;
    const bonusSize = crit ? 54 : 46;
    ctx.font = '1000 ' + bonusSize + 'px system-ui';
    ctx.lineWidth = 8;
    ctx.strokeStyle = crit ? '#7f164c' : '#661a69';
    ctx.fillStyle = crit ? '#aefeff' : '#fff39a';
    ctx.strokeText('+' + totalPts, p.x * 100, yPos);
    ctx.fillText('+' + totalPts, p.x * 100, yPos);
    if (p.bonus > 0) {
      ctx.font = '900 24px system-ui';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#4f1252';
      ctx.fillStyle = '#ffdf73';
      ctx.strokeText('连击 +' + p.bonus, p.x * 100, yPos + 30);
      ctx.fillText('连击 +' + p.bonus, p.x * 100, yPos + 30);
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
function loop() {
  if (!waiting) {
    waiting = true;
    requestAnimationFrame(frame);
  }
}
let lastPaint = -100,
  lastHintUpdate = 0;
function frame(now) {
  waiting = false;
  if (g.phase === 'menu') return;
  if (!modal.open && !document.hidden) {
    const dt = previous ? Math.min(now - previous, 85) : 0;
    time += dt;
    if ($('evoOverlay').hidden) g.tick(dt);
    if (g.settings.timed) syncBlitzBar();
    if ((g.overflowing || (g.settings.timed && g.timeLeftMs <= 10000)) && now - lastHintUpdate >= 100) {
      hint();
      lastHintUpdate = now;
    }
    if (!$('cardBonus').hidden && time > bonusUntil) $('cardBonus').hidden = true;
    if (comboTimer && time > comboTimer) {
      $('combo').classList.remove('pop');
      comboTimer = 0;
    }
    const resting =
      !g.duration &&
      !g.overflowing &&
      !particles.length &&
      !fly.length &&
      !vfx.length &&
      !shake &&
      !spring.some(Boolean);
    if (!resting || now - lastPaint >= 30) {
      draw();
      lastPaint = now;
    }
  }
  previous = now;
  loop();
}
setInterval(() => {
  if (g.phase === 'menu' && !checkpoint && selected === 'daily' && !document.hidden) {
    updateDailyMeta();
  }
}, 1000);
saveAch();
soundButton();
bgmButton();
applyBg(false);
sync();
if (url && typeof qrMaker !== 'undefined') {
  const canvas = document.createElement('canvas');
  qrMaker.toCanvas(
    canvas,
    url,
    { errorCorrectionLevel: 'Q', margin: 4, scale: 18, color: { dark: '#20103e', light: '#ffffff' } },
    (err) => {
      if (err) {
        $('qr').hidden = true;
        $('saveQR').hidden = true;
        return;
      }
      qrCanvas = canvas;
      $('qr').src = $('saveQR').href = canvas.toDataURL('image/png');
    },
  );
  if (location.hash === '#showQR') showDialog('share');
} else {
  $('shareBtn').hidden = $('homeShare').hidden = $('pauseShare').hidden = $('showScore').hidden = true;
}

// Render independently of the viewport. All art uses the current origin.
async function makeCard(record) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1350;
  const p = c.getContext('2d');
  const sky = new Image();
  const bg = backgrounds[bgIndex];
  sky.src = bg.src;
  const logo = document.querySelector('h1 img');
  const { level } = rules(record.mode, record.points);
  let lineup;
  if (record.mode === 'rogue' && Array.isArray(record.roguePool) && record.roguePool.length) {
    const base = record.roguePool.slice(0, 5);
    if (record.rogueWild) {
      lineup = [base[0] || 1, base[1] || 2, 9, base[2] || 3, base[3] || 4];
    } else {
      lineup = base.length >= 5 ? base : [...base, 1, 2, 3, 4, 5].slice(0, 5);
    }
  } else {
    lineup =
      record.mode === 'classic' || level === 0
        ? [3, 2, 1, 5, 4]
        : level === 1
          ? [3, 2, 1, 6, 5]
          : level === 2
            ? [3, 6, 1, 7, 4]
            : level === 3
              ? [6, 2, 8, 7, 4]
              : [6, 7, 9, 8, 1];
  }
  await Promise.all([sky, logo, ...lineup.map((id) => pets[id])].map((i) => i.decode()));
  const fit = (img, x, y, w, h) => {
    const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const a = img.naturalWidth * scale,
      b = img.naturalHeight * scale;
    p.drawImage(img, x - a / 2, y - b / 2, a, b);
  };
  const label = (str, x, y, size, color, max = 920, align = 'center') => {
    p.fillStyle = color;
    p.textAlign = align;
    p.textBaseline = 'middle';
    p.font = '900 ' + size + 'px "Trebuchet MS","PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    p.fillText(str, x, y, max);
  };
  const plate = (x, y, w, h, r, color, edge) => {
    p.beginPath();
    if (p.roundRect) p.roundRect(x, y, w, h, r);
    else p.rect(x, y, w, h);
    p.fillStyle = color;
    p.fill();
    if (edge) {
      p.strokeStyle = edge;
      p.lineWidth = 4;
      p.stroke();
    }
  };
  const w = (sky.naturalWidth * 1350) / sky.naturalHeight;
  p.drawImage(sky, (1080 - w) * (bg.id === 'sky' ? 0.3 : 0.5), 0, w, 1350);
  p.fillStyle = '#1f11462b';
  p.fillRect(0, 0, 1080, 1350);
  plate(65, 330, 950, 934, 64, '#23144ef5', '#d9c0ff');
  fit(logo, 540, 171, 806, 260);
  const mint = '#95ffe1',
    cream = '#fff9ee',
    gold = '#ffe47a';
  label('OrbiPom! POP!   /   ' + modeName(record.mode, record.daily), 540, 405, 38, mint);
  label('最 终 得 分', 540, 488, 35, cream);
  p.shadowColor = '#b64468';
  p.shadowOffsetY = 9;
  label(digits(record.points), 540, 608, 180, gold, 815);
  p.shadowOffsetY = 0;
  for (const [x, value, caption] of [
    [327, record.highest, '最高连击'],
    [753, record.drops, '投放次数'],
  ]) {
    plate(x - 196, 735, 392, 136, 34, '#483583');
    label(caption, x, 777, 30, '#dfd6ff');
    label(String(value), x, 832, 54, cream, 325);
  }
  const extras = [];
  if (record.rogueWon) extras.push('🏆 零号委托通关');
  if (record.rogueArch) extras.push(record.rogueArch);
  if (record.rogueCards) extras.push('构筑 ' + record.rogueCards + ' 张卡');
  if (record.blitzAddedMs) extras.push('连击加时 +' + Math.round(record.blitzAddedMs / 1000) + 's');
  if (record.mode !== 'rogue') {
    if (level >= 4) extras.push('解锁金色管理员');
    else if (level > 0) extras.push('解锁至 ' + petNames[5 + level]);
  }
  if (record.skillsUsed) extras.push('技能 ' + record.skillsUsed + ' 次');
  if (record.iceBroken) extras.push('破冰 ' + record.iceBroken + ' 次');
  if (extras.length) {
    label(extras.join('  ·  '), 540, 908, 27, '#e2d7ff', 840);
  }
  const cx = url ? 414 : 540;
  for (const [i, id] of lineup.entries()) {
    const d = [118, 134, 162, 148, 118][i];
    fit(pets[id], cx + (i - 2) * 112, 1050 - (i === 2 ? 18 : 0), d, d);
  }
  label(day(record.date) + ' · ' + bg.name, cx, 1176, 30, cream);
  if (url) {
    const stamp = document.createElement('canvas');
    await qrMaker.toCanvas(stamp, url, {
      errorCorrectionLevel: 'Q',
      margin: 4,
      scale: 12,
      color: { dark: '#20103e', light: '#ffffff' },
    });
    p.imageSmoothingEnabled = false;
    p.drawImage(stamp, 719, 944, 236, 236);
    label('扫码来挑战', 837, 1210, 26, mint);
  }
  return c;
}
async function exportCard() {
  const msg = $('cardStatus');
  msg.hidden = false;
  msg.textContent = '正在制作战绩图…';
  try {
    const image = await makeCard(finalRecord);
    const blob = await new Promise((resolve) => image.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('PNG unavailable');
    const object = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = 'OrbiPom-' + finalRecord.points + '.png';
    a.href = object;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(object), 60000);
    msg.textContent = '已生成 PNG' + (hosted ? '' : ' · 离线文件没有公开网址');
    if (touch()) {
      msg.textContent += '。若未下载，可长按下图保存。';
      const img = new Image();
      img.alt = '战绩图';
      img.src = object;
      img.style.cssText = 'width:100%;margin-top:10px;pointer-events:auto;user-select:auto';
      msg.append(img);
    }
  } catch {
    msg.textContent = hosted
      ? '无法生成图片，请检查素材是否载入后重试。'
      : '浏览器限制本地图片导出，请用静态预览打开。';
  }
}
if (hosted && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () =>
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      /* Static hosting without service workers still supports play. */
    }),
  );
}
