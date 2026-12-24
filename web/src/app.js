'use strict';
const $ = (id) => document.getElementById(id);
const hosted = /^https?:$/.test(location.protocol);
// Mirrors and Pages may use different subdirectories. Never share tokens or hashes.
const url = hosted ? location.origin + location.pathname : '';
const board = $('board'),
  ctx = board.getContext('2d');
const modal = $('modal');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const touch = () => matchMedia('(pointer:coarse)').matches;
const { awaken, sound } = OrbiAudio;
const pets = [
  null,
  ...Array.from({ length: 9 }, (_, i) => {
    const img = new Image();
    img.src = './assets/p' + (i + 1) + '.webp';
    return img;
  }),
];
const modeName = (m, daily = '') =>
  m === 'classic' ? '经典模式' : m === 'daily' ? (daily ? '今日挑战 ' + daily.slice(5) : '今日挑战') : '挑战模式';
const petNames = ['', '祀', '洛茜', '莱万汀', '汤汤', '伊冯', '诀', '庄方宜', '提弗洛斯', '管理员'];
const backgrounds = [
  { id: 'christmas', name: '圣诞', src: './assets/bg-christmas.webp' },
  { id: 'beach', name: '海滩', src: './assets/bg-beach.webp' },
  { id: 'clouds', name: '云海', src: './assets/bg-clouds.webp' },
  { id: 'sky', name: '星空', src: './assets/sky.webp' },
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
let best = Math.max(0, Number(read('best', 0)) || 0),
  initial = best;
const savedMode = read('mode', 'growth');
let selected = ['classic', 'daily', 'growth'].includes(savedMode) ? savedMode : 'growth';
const savedBg = read('bg', 'christmas');
let bgIndex = Math.max(
  0,
  backgrounds.findIndex((b) => b.id === savedBg),
);
let quiet = read('mute', '0') === '1',
  checkpoint = readJSON('checkpoint');
if (!OrbiGame.valid(checkpoint)) checkpoint = null;
let records = readJSON('records');
if (!Array.isArray(records)) records = [];
records = records
  .filter(
    (r) =>
      r &&
      [r.points, r.highest, r.drops, r.date].every(Number.isSafeInteger) &&
      r.date > 0 &&
      r.date < 8640000000000000 &&
      ['classic', 'growth', 'daily'].includes(r.mode),
  )
  .slice(0, 10);
let finalRecord,
  copyTimer,
  copyEpoch = 0,
  persistent = true;
const day = (stamp) =>
  new Date(stamp).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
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
function finish() {
  forget();
  const { points, highest, drops, mode, daily } = g;
  finalRecord = { points, highest, drops, mode, ...(daily ? { daily } : {}), date: Date.now() };
  records.unshift(finalRecord);
  records.sort((a, b) => b.points - a.points || b.highest - a.highest || b.date - a.date);
  records = records.slice(0, 10);
  persistent = save('records', JSON.stringify(records));
}
function showRecords() {
  $('historyInfo').textContent = records.length
    ? persistent
      ? '本机前 10 名 · 同分按最高连击排序'
      : '本次记录仅在本页保留'
    : '还没有战绩，完成一局就能上榜。';
  $('records').replaceChildren();
  records.forEach((r, i) => {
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
    detail.textContent = '最高 ' + r.highest + ' 连击　投放 ' + r.drops + ' 次';
    info.append(detail);
    pts.textContent = digits(r.points);
    row.append(rank, info, pts);
    $('records').append(row);
  });
}
function menuState() {
  $('saved').hidden = $('fresh').hidden = !checkpoint;
  $('modes').hidden = !!checkpoint;
  $('startText').textContent = checkpoint
    ? '继续游戏'
    : selected === 'daily'
      ? '开始今日挑战'
      : '开始游戏';
  $('saved').textContent = checkpoint
    ? modeName(checkpoint.mode, checkpoint.daily) +
      '　' +
      checkpoint.points +
      ' 分 · 投放 ' +
      checkpoint.drops +
      ' 次'
    : '';
  document
    .querySelectorAll('[data-mode]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === selected)));
}
let g,
  dialogType = '',
  backTo = '',
  particles = [],
  spring = [],
  fly = [],
  comboTimer = 0,
  toastTimer = 0;
let time = 0,
  previous = 0,
  waiting = false,
  drag = null;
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
    Math.random() * 4 +
    's;animation-duration:' +
    (2 + Math.random() * 3) +
    's';
  $('stars').append(star);
}
for (let i = 0; i < 10; i++) $('meter').append(document.createElement('i'));
const skills = Array.from(document.querySelectorAll('.skill'));
function soundButton() {
  const label = quiet ? '开启音效' : '关闭音效';
  $('audio').setAttribute('aria-label', label);
  $('audio').title = label;
  $('audio')
    .querySelector('use')
    .setAttribute('href', quiet ? '#mute' : '#sound');
  OrbiAudio.mute(quiet);
}
function applyBg(notify = false) {
  const current = backgrounds[bgIndex];
  document.body.dataset.bg = current.id;
  const label = '切换背景（当前：' + current.name + '）';
  $('bgBtn').setAttribute('aria-label', label);
  $('bgBtn').title = label;
  if (notify) toast('背景：' + current.name, 0, 1050);
}
function toast(msg, pet = 0, ms = 1350) {
  clearTimeout(toastTimer);
  $('toast').textContent = msg;
  if (pet) $('toast').prepend(pets[pet].cloneNode());
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), ms);
}
function updateBest() {
  best = Math.max(best, g.points, Number(read('best', 0)) || 0);
  $('best').textContent = digits(best);
  if (best > 0) save('best', best);
}
function sync() {
  $('home').hidden = g.phase !== 'menu';
  $('game').hidden = g.phase === 'menu';
  $('pauseBtn').hidden = g.phase === 'menu' || g.phase === 'over';
  $('best').textContent = digits(best);
  $('score').textContent = digits(g.points);
  const { cap, costs, level } = g.settings;
  const badge = $('milestone');
  badge.hidden = g.mode === 'classic' || level === 4;
  if (!badge.hidden) {
    const image = badge.querySelector('img'),
      src = pets[6 + level].src;
    if (image.src !== src) image.src = src;
    image.alt = petNames[6 + level];
    badge.querySelector('span').textContent =
      '再得 ' + (milestones[level] - g.points) + ' 分解锁 ' + petNames[6 + level];
  }
  if (g.phase === 'menu') menuState();
  $('power').textContent = g.energy + ' / ' + cap;
  $('score').classList.toggle('long', g.points >= 10000);
  $('best').classList.toggle('long', best >= 10000);
  [...$('meter').children].forEach((p, i) => (p.hidden = i >= cap));
  [...$('meter').children].forEach((p, i) => p.classList.toggle('on', i < g.energy));
  if ($('next').src !== pets[g.next].src) $('next').src = pets[g.next].src;
  $('next').alt = '下一只：' + petNames[g.next];
  for (let i = 0; i < 3; i++) {
    const b = skills[i],
      active = g.phase === 'pick' && i === 0;
    b.querySelector('.cost').textContent = String(costs[i]);
    const avail = g.energy >= costs[i] && (g.phase === 'aim' || active);
    b.classList.toggle('available', avail);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
    if (!i) b.querySelector('span').textContent = active ? '取消' : '换位';
  }
  hint();
}
function hint() {
  const full = g.phase === 'aim' && !!g.board[g.col];
  let msg = g.up
    ? '重力反转 · 正在上浮'
    : g.phase === 'pick'
      ? g.picked < 0
        ? '换位 · 选择第一只山团团'
        : '换位 · 选择第二只山团团'
      : full
        ? '这列已满！再次投放会结束本局'
        : touch()
          ? '轻点投放 · 拖动选列后松手投放'
          : '← → 选列　空格投放　1 / 2 / 3 技能　P 暂停';
  if (g.phase === 'pick' && !touch()) msg += '　WASD 移动，空格确认，右键取消';
  if (msg !== $('hint').textContent) $('hint').textContent = msg;
  $('hint').classList.toggle('warning', full);
}
function event(name, val) {
  if (!g) return;
  if (['menu', 'start', 'resume'].includes(name)) {
    initial = best;
    drag = null;
    particles = [];
    spring = [];
    fly = [];
    comboTimer = 0;
    $('combo').classList.remove('pop');
    $('toast').hidden = true;
    if (name !== 'menu') sound('start');
  } else if (name === 'state' && g.phase === 'aim') {
    if (g.drops) saveCheckpoint();
  } else if (name === 'unlock') {
    toast(
      [
        '',
        '诀加入！',
        '庄方宜加入！上限 10 · 2 Combo +1 能量',
        '提弗洛斯加入！技能消耗 2 / 3 / 6',
        '管理员加入！金色万能百搭',
      ][val],
      5 + val,
      2400,
    );
  } else if (name === 'flash') {
    sound('pop', g.direct ? 0 : Math.min(4, g.combo));
    if (g.combo > 1) {
      const b = $('combo');
      b.textContent = g.combo + ' Combo!';
      b.classList.remove('pop');
      void b.offsetWidth;
      b.classList.add('pop');
      comboTimer = time + 1260;
    }
    if (!reduced.matches) for (const i of val) burst(i, 6, true);
  } else if (name === 'score') {
    updateBest();
    for (const i of val) burst(i, 14, false);
    for (const group of g.groups) {
      const x = group.reduce((total, i) => total + (i % 8) + 0.5, 0) / group.length;
      fly.push({ x, y: (group[0] >> 3) + 1.5, t: time, pts: group.length });
    }
    if (!reduced.matches)
      $('score').animate?.([{ transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 275 });
  } else if (name === 'land') {
    for (const m of val) spring[m.to] = { t: time, up: g.up };
  } else if (name === 'over') {
    finish();
    sound('over');
    showDialog('over');
  } else if (name === 'first') sound('tap');
  else if (['drop', 'flip', 'swap'].includes(name)) sound(name);
  else if (['few', 'vacant', 'same', 'empty', 'short'].includes(name)) {
    sound('bad');
    toast(
      {
        few: '棋盘上至少需要两只山团团',
        vacant: '请选择有山团团的格子',
        same: '请选择另一只山团团',
        empty: '底行还没有山团团',
        short: '还差 ' + val + ' 点能量',
      }[name],
    );
  }
  sync();
}
g = new OrbiGame(event);
function showDialog(which) {
  drag = null;
  if (!modal.open) backTo = '';
  else if (which !== dialogType) backTo = dialogType;
  dialogType = which;
  copyEpoch++;
  clearTimeout(copyTimer);
  if (which === 'history') showRecords();
  if (which === 'pause')
    $('quit').textContent = g.drops
      ? persistent
        ? '保存并返回主菜单'
        : '返回主菜单（临时存档）'
      : '返回主菜单';
  $('heading').textContent = {
    history: '本机战绩',
    fresh: '开始新对局？',
    help: '玩法说明',
    share: '分享游戏',
    over: g.points > initial ? '刷新纪录！' : '本局结束',
    pause: '暂停一下',
  }[which];
  $('close').hidden = which === 'over';
  for (const id of ['help', 'share', 'over', 'pause', 'history', 'fresh'])
    $(id + 'Panel').hidden = which !== id;
  if (which === 'over') {
    $('resultText').textContent = 'OVERFLOW · 山团团溢出棋盘啦！';
    $('dropLine').textContent = modeName(g.mode, g.daily) + ' · 共投放 ' + g.drops + ' 次';
    $('cardStatus').hidden = true;
    $('final').textContent = digits(g.points);
    $('recordLine').textContent = '最高分 ' + digits(best) + '　·　最高连击 ' + g.highest + ' 轮';
  } else if (which === 'share') {
    $('shareLine').textContent =
      g.phase === 'over'
        ? g.mode === 'daily'
          ? '我在 ' + g.daily + ' 今日挑战得了 ' + g.points + ' 分，同盘来战！'
          : '我得了 ' + g.points + ' 分，扫码来挑战！'
        : '扫码即可开玩，或把链接发给朋友。';
    $('url').value = url;
    $('native').hidden = !navigator.share;
    $('copy').textContent = g.phase === 'over' ? '复制成绩和链接' : '复制链接';
  }
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  $(
    {
      history: 'historyDone',
      fresh: 'cancelNew',
      pause: 'resume',
      help: 'done',
      share: 'copy',
      over: 'again',
    }[which],
  ).focus({ preventScroll: true });
}
function hideAll() {
  copyEpoch++;
  clearTimeout(copyTimer);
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
  // Let a committed move settle before leaving through Pause.
  if (g.phase !== 'over' && g.drops) {
    if (g.duration) g.tick(120000);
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
    if (g.mode === 'daily')
      return (
        '我在《消除！山团团！》今日挑战（' +
        g.daily +
        '）拿到了 ' +
        g.points +
        ' 分，同一套发牌顺序，你能超过我吗？'
      );
    return '我在《消除！山团团！》拿到了 ' + g.points + ' 分，你能超过我吗？';
  }
  return '来玩《消除！山团团！》吧！';
}
$('start').onclick = launch;
$('again').onclick = $('restart').onclick = () => start(g.mode);
$('history').onclick = () => showDialog('history');
$('historyDone').onclick = $('cancelNew').onclick = closeDialog;
$('fresh').onclick = () => showDialog('fresh');
$('newGrowth').onclick = () => start('growth');
$('newDaily').onclick = () => start('daily');
$('newClassic').onclick = () => start('classic');
$('card').onclick = exportCard;
$('bgBtn').onclick = () => {
  bgIndex = (bgIndex + 1) % backgrounds.length;
  save('bg', backgrounds[bgIndex].id);
  applyBg(true);
  awaken();
  sound('tap');
};
document.querySelectorAll('[data-mode]').forEach(
  (b) =>
    (b.onclick = () => {
      selected = b.dataset.mode;
      save('mode', selected);
      menuState();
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
$('shareBtn').onclick = $('showScore').onclick = () => showDialog('share');
$('guide').onclick = $('pauseHelp').onclick = () => showDialog('help');
$('pauseBtn').onclick = () => showDialog('pause');
$('close').onclick = $('resume').onclick = $('done').onclick = closeDialog;
modal.oncancel = (e) => {
  e.preventDefault();
  closeDialog();
};
modal.onclick = (e) => {
  if (e.target === modal && dialogType !== 'over' && !inside(modal, e)) closeDialog();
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
$('native').onclick = async () => {
  try {
    await navigator.share({ title: '消除！山团团！', text: shareText(), url });
  } catch (e) {
    if (e.name !== 'AbortError') $('shareLine').textContent = '请复制链接或保存二维码';
  }
};
skills.forEach((b) => (b.onclick = () => act(+b.dataset.skill)));
for (const [i, b] of [...$('gang').children].entries())
  b.onclick = () => {
    awaken();
    sound('pop', (i % 4) + 1);
    if (!reduced.matches)
      b.animate(
        [
          { transform: 'scale(1.14,.82)' },
          { transform: 'translateY(-28%) scale(.9,1.14)' },
          { transform: 'none' },
        ],
        { duration: 405 },
      );
  };
window.addEventListener('storage', (e) => {
  if (e.key === 'orbipom.best') updateBest();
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
  if (key === 'escape' && g.phase === 'pick') {
    act(1);
    return;
  }
  if (key === 'escape' || key === 'r') {
    showDialog('pause');
    return;
  }
  if (key === 'p') {
    showDialog('pause');
    return;
  }
  if (['1', '2', '3'].includes(key)) {
    act(+key);
    return;
  }
  if (!['aim', 'pick'].includes(g.phase)) return;
  const x = key === 'arrowleft' || key === 'a' ? -1 : key === 'arrowright' || key === 'd' ? 1 : 0;
  const y = key === 'arrowup' || key === 'w' ? -1 : key === 'arrowdown' || key === 's' ? 1 : 0;
  g.col = Math.min(7, Math.max(0, g.col + x));
  if (g.phase === 'pick') {
    g.cursor = Math.min(6, Math.max(0, (g.cursor >> 3) + y)) * 8 + g.col;
    if (key === ' ' || key === 'enter') g.pick(g.cursor);
  } else if (key === ' ') g.drop();
  hint();
});
document.addEventListener('pointerup', (e) => {
  if (!modal.open) e.target.closest('button')?.blur();
});
function inside(el, e) {
  const r = el.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
}
function aim(e) {
  const r = board.getBoundingClientRect();
  const c = Math.max(0, Math.min(7, Math.floor(((e.clientX - r.left) * 8) / r.width)));
  const row = Math.max(0, Math.min(6, Math.floor(((e.clientY - r.top) * 8) / r.height) - 1));
  g.col = c;
  g.cursor = 8 * row + c;
  hint();
}
document.addEventListener('contextmenu', (e) => {
  if (!modal.open && g.phase === 'pick') {
    e.preventDefault();
    drag = null;
    act(1);
  } else if (e.target === board) e.preventDefault();
});
board.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0 || !['aim', 'pick'].includes(g.phase)) return;
  e.preventDefault();
  awaken();
  drag = e.pointerId;
  board.setPointerCapture(drag);
  aim(e);
};
board.onpointermove = (e) => {
  if ((e.pointerType === 'mouse' || drag === e.pointerId) && ['aim', 'pick'].includes(g.phase)) aim(e);
};
board.onpointerup = (e) => {
  if (e.pointerId !== drag) return;
  drag = null;
  if (!inside(board, e) || modal.open) return;
  aim(e);
  if (g.phase === 'pick') {
    if (e.clientY >= board.getBoundingClientRect().top + board.clientHeight / 8) g.pick(g.cursor);
  } else g.drop();
};
board.onlostpointercapture = board.onpointercancel = () => {
  drag = null;
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !modal.open && g.phase !== 'menu') showDialog('pause');
  previous = 0;
});

// Draw in 800 virtual pixels. The first 100 are the incoming piece.
const colors = ['#fff9dd', '#ffdb60', '#8dffe0', '#ff9ab9', '#bfa6ff'];
function burst(index, num, glow) {
  if (reduced.matches) return;
  for (let i = 0; i < num; i++) {
    const angle = Math.random() * 2 * Math.PI,
      speed = 65 + Math.random() * 175;
    particles.push({
      x: ((index % 8) + 0.5) * 100,
      y: ((index >> 3) + 1.5) * 100,
      t: time,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 125,
      color: colors[Math.floor(Math.random() * 5)],
      size: 3 + Math.random() * 8,
      star: Math.random() > 0.53,
      life: glow ? 325 : 470 + Math.random() * 250,
    });
  }
}
function resize() {
  if ($('game').hidden) return;
  const px = Math.min(2000, Math.round(board.clientWidth * (devicePixelRatio || 1)));
  if (px > 0 && board.width !== px) board.width = board.height = px;
  ctx.setTransform(board.width / 800, 0, 0, board.height / 800, 0, 0);
  ctx.imageSmoothingQuality = 'high';
}
new ResizeObserver(resize).observe(board);
window.addEventListener('resize', resize);
function box(x, y, w, h, r, fill, line, width = 2) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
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
function tile(type, x, y, sx = 1, sy = 1, rot = 0, light = false) {
  const im = pets[type];
  if (!im?.naturalWidth) return;
  const wild = type === 9;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sx, sy);
  box(-47, -42, 94, 91, 21, '#20104479');
  box(-46, -45, 92, 91, 20, wild ? '#e8a838' : '#eab5a4', '#321a57', 2.5);
  box(
    -45,
    -46,
    90,
    85,
    19,
    wild ? '#fff6bf' : light ? '#fbfff0' : '#fff1d6',
    wild ? '#ffdc57' : light ? '#c1ffed' : '#fffdf2',
    3,
  );
  const h = [0, 91, 82, 83, 88, 83, 70, 87, 98, 108][type],
    w = (h * im.naturalWidth) / im.naturalHeight;
  ctx.drawImage(im, -w / 2, -h / 2 - 3, w, h);
  if (wild) {
    sparkle(-31, -31, 8, '#ffcf33');
    sparkle(31, 24, 6, '#fff8c4');
  }
  ctx.restore();
}
function draw() {
  if (!board.width || g.phase === 'menu') return;
  ctx.clearRect(0, 0, 800, 800);
  const idle = g.phase === 'aim',
    picking = g.phase === 'pick',
    blocked = !!g.board[g.col];
  const tint = blocked ? '#ff879e' : '#91ffdf';
  const soft = reduced.matches ? 0 : 1;
  const wave = Math.sin(time * 0.004) * soft;
  box(0, 0, 800, 800, 17, '#201737');
  for (let i = 0; i < 56; i++) {
    const x = i % 8,
      y = i >> 3;
    let color = (x + y) % 2 ? '#392957' : '#42315f';
    if (g.up) color = (x + y) % 2 ? '#48377b' : '#503f86';
    if (idle && x === g.col) color = blocked ? '#8d395b' : y % 2 ? '#38606b' : '#35616a';
    box(x * 100 + 1, y * 100 + 101, 98, 98, 7, color);
  }
  for (let y = 2; y <= 7; y++) for (let x = 1; x <= 7; x++) sparkle(100 * x, 100 * y, 4.5, '#a88ac270');
  box(0, 0, 800, 98, 12, '#271949');
  if (idle) {
    let x = g.col * 100;
    box(x + 2, 101, 96, 697, 10, null, tint, 3);
    box(x + 5, 94, 90, 5, 2, tint);
    if (!blocked) {
      let i = g.col;
      while (i < 48 && !g.board[i + 8]) i += 8;
      const y = (i >> 3) * 100 + 150;
      ctx.save();
      ctx.setLineDash([9, 6]);
      box(x + 10, y - 40, 80, 80, 17, '#93ffdc24', '#a8ffe1b5', 3.2);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.24;
      tile(g.current, x + 50, y, 0.79, 0.79);
      ctx.restore();
      for (let j = 143; j < y - 50; j += 26)
        box(x + 47, j + Math.floor((time * 0.053) % 26) * soft, 6, 6, 3, '#a1ffdc77');
    }
    tile(g.current, x + 50, 49 + wave * 2, 0.92, 0.92 - 0.022 * wave, 0, true);
  } else if (picking || g.up || g.direct || g.phase === 'swap' || g.phase === 'over') {
    ctx.font = 'bold 34px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = g.up ? '#e9ccff' : '#92f9e0';
    let text = picking
      ? g.picked === -1
        ? '选择第一只'
        : '选择第二只'
      : g.up
        ? '重力反转'
        : g.phase === 'over'
          ? 'OVERFLOW'
          : g.direct
            ? '清除底行'
            : '换位中';
    ctx.fillText(text, 400, 63);
    sparkle(217 + wave * 4, 50, 13, '#ffe18b');
    sparkle(583 - wave * 4, 50, 13, '#ffe18b');
  }
  if (!idle && !picking && !g.up && !g.direct && !['over', 'swap', 'drop'].includes(g.phase)) {
    tile(g.current, g.col * 100 + 50, 49 + wave * 2, 0.92, 0.92 - 0.022 * wave, 0, true);
  }
  const dt = g.duration ? g.elapsed / g.duration : 0;
  for (let i = 0; i < 56; i++) {
    const type = g.board[i];
    if (!type || g.moves.some((m) => m.from === i)) continue;
    const x = (i % 8) * 100 + 50,
      y = (i >> 3) * 100 + 150;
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
    if (clearing) {
      const r = 1 + 0.19 * Math.sin(dt * Math.PI) * soft - Math.pow(dt, 3.25);
      sx *= r;
      sy *= r;
      box(x - 48, y - 48, 96, 96, 20, '#ffeea447', '#ffe786', 3);
      ctx.globalAlpha = Math.min(1, (1 - dt) * 2.35);
    }
    tile(type, x, y + oy, sx, sy, clearing ? 0.14 * Math.sin(dt * 7) * soft : 0);
    ctx.globalAlpha = 1;
  }
  for (let k = 0; k < g.moves.length; k++) {
    const { from, to, type } = g.moves[k];
    const a = (from + 8) % 8,
      b = to % 8,
      u = Math.floor(from / 8),
      v = to >> 3;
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
      150 + 100 * (u + (v - u) * t) - (arc * (b - a)) / norm,
      1 - 0.09 * squish,
      1 + 0.14 * squish,
      0.07 * squish,
    );
  }
  if (picking) {
    for (const [index, color] of [
      [g.picked, '#ffdc48'],
      [g.cursor, '#78ffdb'],
    ]) {
      if (index < 0) continue;
      const x = (index % 8) * 100,
        y = (index >> 3) * 100 + 100;
      box(x + 4, y + 4, 92, 92, 19, index === g.picked ? '#ffca4250' : '#62ffe238', color, 7);
      if (index === g.picked) {
        box(x + 1, y + 1, 32, 32, 12, color);
        ctx.fillStyle = '#36264d';
        ctx.font = 'bold 24px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('1', x + 17, y + 26);
      }
    }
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
  fly = fly.filter((p) => time - p.t < 730);
  for (const p of fly) {
    const r = (time - p.t) / 730;
    ctx.font = '1000 48px system-ui';
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, (1 - r) * 2);
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#661a69';
    ctx.fillStyle = '#fff39a';
    ctx.strokeText('+' + p.pts, p.x * 100, p.y * 100 - r * 65);
    ctx.fillText('+' + p.pts, p.x * 100, p.y * 100 - r * 65);
  }
  ctx.globalAlpha = 1;
}
function loop() {
  if (!waiting) {
    waiting = true;
    requestAnimationFrame(frame);
  }
}
let lastPaint = -100;
function frame(now) {
  waiting = false;
  if (g.phase === 'menu') return;
  if (!modal.open && !document.hidden) {
    const dt = previous ? Math.min(now - previous, 85) : 0;
    time += dt;
    g.tick(dt);
    if (comboTimer && time > comboTimer) {
      $('combo').classList.remove('pop');
      comboTimer = 0;
    }
    // At rest the only movement is the idle bob and aiming guide.
    const resting = !g.duration && !particles.length && !fly.length && !spring.some(Boolean);
    if (!resting || now - lastPaint >= 30) {
      draw();
      lastPaint = now;
    }
  }
  previous = now;
  loop();
}
soundButton();
applyBg(false);
sync();
if (hosted) {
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
      $('qr').src = $('saveQR').href = canvas.toDataURL('image/png');
    },
  );
  if (location.hash === '#showQR') showDialog('share');
} else {
  $('shareBtn').hidden = $('showScore').hidden = true;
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
  await Promise.all([sky, logo, ...pets.slice(1, 6)].map((i) => i.decode()));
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
  label('OrbiPom! POP!   /   ' + modeName(record.mode, record.daily), 540, 407, 39, mint);
  label('最 终 得 分', 540, 498, 36, cream);
  p.shadowColor = '#b64468';
  p.shadowOffsetY = 9;
  label(digits(record.points), 540, 623, 184, gold, 815);
  p.shadowOffsetY = 0;
  for (const [x, value, caption] of [
    [327, record.highest, '最高连击'],
    [753, record.drops, '投放次数'],
  ]) {
    plate(x - 196, 755, 392, 145, 34, '#483583');
    label(caption, x, 799, 31, '#dfd6ff');
    label(String(value), x, 856, 57, cream, 325);
  }
  const cx = hosted ? 414 : 540;
  for (const [i, id] of [3, 2, 1, 5, 4].entries()) {
    const d = [117, 134, 158, 155, 115][i];
    fit(pets[id], cx + (i - 2) * 112, 1036 - (i === 2 ? 21 : 0), d, d);
  }
  label(day(record.date), cx, 1164, 33, cream);
  if (hosted) {
    const stamp = document.createElement('canvas');
    await qrMaker.toCanvas(stamp, url, {
      errorCorrectionLevel: 'Q',
      margin: 4,
      scale: 12,
      color: { dark: '#20103e', light: '#ffffff' },
    });
    p.imageSmoothingEnabled = false;
    p.drawImage(stamp, 719, 938, 236, 236);
    label('扫码来挑战', 837, 1206, 26, mint);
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
