'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  OrbiGame,
  matchRows,
  runs,
  compact,
  rules,
  colsFor,
  comboBonusPoints,
  blitzTimeBonusMs,
  ROWS,
  OVERFLOW_MS,
  BLITZ_MS,
  BLITZ_SPEED,
  dailyKey,
  dailySeed,
} = require('../src/game.js');
const OrbiAchievements = require('../src/achievements.js');
const OrbiRogue = require('../src/roguelike.js');

const empty = (cols = 9) => Array(cols * ROWS).fill(0);
const rowStart = (r, cols = 9) => r * cols;
const make = (seed = 42, mode = 'growth') => {
  const g = new OrbiGame();
  g.reset('aim', mode, seed);
  return g;
};
function settle(g) {
  g.settleAnimations();
  assert.equal(g.phase, 'aim');
}
function drop(g, c, t, frozen = false) {
  if (t) {
    g.current = t;
    g.currentFrozen = frozen;
  }
  g.drop(c);
  settle(g);
}
for (const [cols, lengths] of [
  [8, [3, 4, 5, 8]],
  [9, [3, 4, 5, 9]],
]) {
  for (const length of lengths) {
    test(cols + ' 列棋盘横向 ' + length + ' 连，每格只结算一次', () => {
      const b = empty(cols);
      const r4 = rowStart(4, cols);
      b.fill(2, r4, r4 + length);
      assert.deepEqual(
        matchRows(b, cols),
        Array.from({ length }, (_, i) => r4 + i),
      );
    });
  }
}
test('纵向、斜向、空格与跨行相邻均不匹配（8×8 与 9×8）', () => {
  const b8 = empty(8);
  for (const i of [0, 8, 16, 24, 1, 10, 19, 30, 31, 32, 33]) b8[i] = 4;
  assert.deepEqual(matchRows(b8, 8), []);

  const b9 = empty(9);
  for (const i of [0, 9, 18, 27, 1, 11, 21, 34, 35, 36, 37]) b9[i] = 4;
  assert.deepEqual(matchRows(b9, 9), []);
});
test('同轮分段提示、统一计分、只充一点（9×8）', () => {
  const g = make();
  assert.equal(g.cols, 9);
  assert.equal(ROWS, 8);
  assert.equal(g.size, 72);
  const bot = rowStart(7, 9),
    prev = rowStart(6, 9);
  g.board.splice(bot, 9, 1, 1, 1, 0, 2, 2, 2, 2, 0);
  g.board.fill(1, prev, prev + 3);
  assert.deepEqual(runs(g.board, g.cols), [
    [prev, prev + 1, prev + 2],
    [bot, bot + 1, bot + 2],
    [bot + 4, bot + 5, bot + 6, bot + 7],
  ]);
  g.check();
  assert.equal(g.groups.length, 3);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.highest], [10, 1, 1]);
});
test('顶部红线与 5 秒超线倒计时：7 只安全、8 只超线预警、满列防误触、自救解除与超时 OVERFLOW', () => {
  const events = [];
  const g = new OrbiGame((n, v) => events.push([n, v]), 42, 'growth');
  g.reset('aim', 'growth', 42);
  for (let i = 0; i < 7; i++) drop(g, 8, (i % 2) + 1);
  assert.equal(g.overflowing, false);
  assert.deepEqual(g.overCols(), []);
  g.tick(10000);
  assert.equal(g.phase, 'aim');

  events.length = 0;
  drop(g, 8, 3);
  assert.equal(g.overflowing, true);
  assert.deepEqual(g.overCols(), [8]);
  assert.ok(events.some(([n]) => n === 'danger'));

  const dropsBefore = g.drops;
  events.length = 0;
  g.drop(8);
  assert.equal(g.phase, 'aim');
  assert.equal(g.drops, dropsBefore);
  assert.ok(events.some(([n, v]) => n === 'full' && v === 8));

  events.length = 0;
  g.tick(3800);
  assert.equal(g.phase, 'aim');
  assert.equal(g.overflowMs, 3800);
  assert.ok(events.some(([n, v]) => n === 'warn' && v === 2));

  const snap = g.snapshot();
  assert.equal(snap.overflowMs, 3800);
  const restored = make(1, 'classic');
  assert.ok(restored.restore(snap));
  assert.equal(restored.overflowMs, 3800);
  assert.equal(restored.overflowing, true);

  // Rescue with only 1.2s left -> safe event reports savedRemain = 1200ms!
  g.energy = 7;
  events.length = 0;
  g.skill(3);
  settle(g);
  assert.equal(g.overflowing, false);
  assert.equal(g.overflowMs, 0);
  const safeEvt = events.find(([n]) => n === 'safe');
  assert.ok(safeEvt && safeEvt[1] === 1200);
  g.tick(10000);
  assert.equal(g.phase, 'aim');

  restored.tick(1199);
  assert.equal(restored.phase, 'aim');
  restored.tick(1);
  assert.equal(restored.phase, 'over');
  assert.equal(restored.endReason, 'overflow');
  assert.equal(restored.snapshot(), null);
});
test('第 8 只落入红线以上若直接凑成三连，消除后不触发超线倒计时并标记 clutchTop', () => {
  const waves = [];
  const g = new OrbiGame((n, v) => {
    if (n === 'wave') waves.push(v);
  }, 42, 'growth');
  g.reset('aim', 'growth', 42);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < 7; i++) drop(g, c, ((i + c) % 2) + 1);
  }
  drop(g, 0, 4);
  drop(g, 1, 4);
  assert.equal(g.overflowing, true);
  g.tick(2000);
  waves.length = 0;
  drop(g, 2, 4);
  assert.equal(g.overflowing, false);
  assert.equal(g.overflowMs, 0);
  assert.equal(g.points, 3);
  assert.ok(waves.some((w) => w.clutchTop));
});
test('落点预览 previewDrop：普通落点、三连高亮、红线预警与满列拦截', () => {
  const g = make();
  const bot = rowStart(7, 9);
  g.board[bot] = 2;
  g.board[bot + 1] = 2;
  g.current = 2;
  const pMatch = g.previewDrop(2);
  assert.equal(pMatch.target, bot + 2);
  assert.equal(pMatch.overLine, false);
  assert.deepEqual(pMatch.matches, [bot, bot + 1, bot + 2]);

  const pNormal = g.previewDrop(5);
  assert.equal(pNormal.target, bot + 5);
  assert.deepEqual(pNormal.matches, []);

  for (let r = 1; r < ROWS; r++) g.board[rowStart(r, 9) + 6] = (r % 2) + 3;
  const pOver = g.previewDrop(6);
  assert.equal(pOver.target, 6);
  assert.equal(pOver.overLine, true);

  g.board[6] = 5;
  assert.equal(g.previewDrop(6), null);
});
test('换位支持自动吸附可换位格、再点已选首格取消选中、合法换位消耗 3 再充 1 并计入统计', () => {
  const events = [];
  const g = new OrbiGame((n, v) => events.push([n, v]), 42, 'growth');
  g.reset('aim', 'growth', 42);
  const bot = rowStart(7, 9);
  g.energy = 3;
  g.skill(1);
  assert.equal(g.phase, 'aim');
  g.board.splice(bot, 3, 2, 1, 1);
  g.board[bot + 8] = 1;
  g.col = 4;
  g.skill(1);
  assert.equal(g.phase, 'pick');
  assert.ok(g.board[g.cursor] && !g.frozen[g.cursor]);
  g.pick(10);
  assert.equal(g.picked, -1);
  events.length = 0;
  g.pick(bot + 8);
  assert.equal(g.picked, bot + 8);
  g.pick(bot + 8);
  assert.equal(g.picked, -1);
  assert.equal(g.phase, 'pick');
  assert.ok(events.some(([n]) => n === 'unpick'));
  g.skill(1);
  assert.equal(g.phase, 'aim');
  assert.equal(g.energy, 3);
  g.skill(1);
  g.pick(bot);
  g.pick(bot + 8);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.board[bot + 8], g.skillsUsed], [3, 1, 2, 1]);
});
test('暂存槽 Hold：经典模式禁用，挑战模式每回合限用 1 次、保留冰封标记、投放后解锁且支持 v3 存档', () => {
  const c = make(7, 'classic');
  const origClassic = [c.current, c.next];
  assert.equal(c.holdPiece(), false);
  assert.deepEqual([c.current, c.next, c.hold], [...origClassic, 0]);

  const events = [];
  const g = new OrbiGame((n) => events.push(n), 7, 'growth');
  g.reset('aim', 'growth', 7);
  g.points = 260;
  g.current = 3;
  g.currentFrozen = true;
  g.next = 5;
  g.nextFrozen = false;

  // First hold stores current (with frozen state) and pulls next
  assert.equal(g.holdPiece(), true);
  assert.deepEqual([g.hold, g.holdFrozen, g.current, g.currentFrozen, g.holdUsed, g.holdsUsed], [
    3,
    true,
    5,
    false,
    true,
    1,
  ]);
  assert.ok(events.includes('hold'));

  // Second hold in the same turn is locked
  events.length = 0;
  assert.equal(g.holdPiece(), false);
  assert.ok(events.includes('holdLocked'));

  // Snapshot preserves hold, holdFrozen, holdUsed
  const snap = g.snapshot();
  assert.equal(snap.version, 4);
  assert.equal(snap.hold, 3);
  assert.equal(snap.holdFrozen, true);
  assert.equal(snap.holdUsed, true);
  assert.equal(OrbiGame.valid({ ...snap, mode: 'classic', board: empty(8), frozen: undefined, holdFrozen: undefined }), false);

  const r = make(99, 'classic');
  assert.ok(r.restore(snap));
  assert.deepEqual([r.hold, r.holdFrozen, r.holdUsed, r.holdsUsed], [3, true, true, 1]);

  // Dropping unlocks hold for the next turn; swapping exchanges current <-> hold including frozen state
  drop(g, 0);
  assert.equal(g.holdUsed, false);
  const beforeCur = g.current,
    beforeFrozen = g.currentFrozen;
  assert.equal(g.holdPiece(), true);
  assert.deepEqual([g.current, g.currentFrozen, g.hold, g.holdFrozen, g.holdsUsed], [
    3,
    true,
    beforeCur,
    beforeFrozen,
    2,
  ]);
});
test('连击得分加成：阶梯公式正确，挑战模式生效而经典模式保持原味不加分', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map(comboBonusPoints),
    [0, 2, 5, 9, 14, 20],
  );
  const unpack8x8 = (h) => [
    ...Array(8).fill(0),
    ...Array.from({ length: 56 }, (_, i) => Number((BigInt('0x' + h) >> BigInt(3 * i)) & 7n)),
  ];
  const b8 = unpack8x8('0d271909a8a40cb4a1098310060600000000000000');
  const b9 = empty(9);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < 8; c++) b9[r * 9 + c] = b8[r * 8 + c];

  // Growth mode 3-wave cascade: 9 base tiles + wave2 (+2) + wave3 (+5) = +16 pts!
  const g = make(42, 'growth');
  g.points = 100;
  g.board = b9.slice();
  g.energy = 4;
  g.skill(2);
  settle(g);
  assert.deepEqual([g.energy, g.points, g.highest], [5, 116, 3]);

  // Classic mode stays strictly 9 base tiles (+0 combo bonus) = 109 pts!
  const c = make(42, 'classic');
  c.points = 100;
  c.board = b8.slice();
  c.energy = 4;
  c.skill(2);
  settle(c);
  assert.deepEqual([c.energy, c.points, c.highest], [3, 109, 3]);
});
test('120 秒极速模式（Blitz）：加速动画、初始 3 能量、连击加时、动画期间不扣时、超时结束与存档', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(blitzTimeBonusMs), [0, 2000, 4000, 6000, 6000]);
  const events = [];
  const g = new OrbiGame((n, v) => events.push([n, v]), 42, 'blitz');
  g.reset('aim', 'blitz', 42);
  assert.equal(g.cols, 9);
  assert.equal(g.energy, 3);
  assert.equal(g.timeLeftMs, BLITZ_MS);
  assert.equal(g.settings.speed, BLITZ_SPEED);
  assert.equal(g.settings.timed, true);

  // Blitz compact milestones: 30/60/90/120, ice at 160/210
  assert.equal(rules('blitz', 29).types, 5);
  assert.equal(rules('blitz', 30).types, 6);
  assert.equal(rules('blitz', 60).cap, 10);
  assert.deepEqual(rules('blitz', 90).costs, [3, 3, 6]);
  assert.equal(rules('blitz', 120).wild, true);
  assert.equal(rules('blitz', 160).iceRate, 0.1);
  assert.equal(rules('blitz', 210).iceRate, 0.16);

  // All modes share the crisp 1.4x drop speed; Blitz also speeds up flash/swap and pauses timer during animations
  const normal = make(42, 'growth');
  const classic = make(42, 'classic');
  normal.drop(0);
  classic.drop(0);
  g.drop(0);
  assert.equal(normal.duration, g.duration);
  assert.equal(classic.duration, g.duration);
  assert.equal(g.duration, Math.round((105 + 40 * 7) / BLITZ_SPEED));
  const timeBefore = g.timeLeftMs;
  g.settleAnimations();
  assert.equal(g.timeLeftMs, timeBefore);

  // Spend 15 seconds thinking, then run a 3-wave cascade to verify +2s (wave 2) +4s (wave 3) = +6s bonus!
  g.tick(15000);
  assert.equal(g.timeLeftMs, BLITZ_MS - 15000);
  const unpack8x8 = (h) => [
    ...Array(8).fill(0),
    ...Array.from({ length: 56 }, (_, i) => Number((BigInt('0x' + h) >> BigInt(3 * i)) & 7n)),
  ];
  const b8 = unpack8x8('0d271909a8a40cb4a1098310060600000000000000');
  const b9 = empty(9);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < 8; c++) b9[r * 9 + c] = b8[r * 8 + c];
  g.board = b9;
  g.energy = 4;
  events.length = 0;
  g.skill(2);
  settle(g);
  assert.equal(g.blitzAddedMs, 6000);
  assert.equal(g.timeLeftMs, BLITZ_MS - 15000 + 6000);
  assert.deepEqual(
    events.filter(([n]) => n === 'timeAdd').map(([, v]) => v),
    [2, 4],
  );

  // Snapshot preserves timeLeftMs and blitzAddedMs
  const snap = g.snapshot();
  assert.equal(snap.timeLeftMs, g.timeLeftMs);
  assert.equal(snap.blitzAddedMs, 6000);
  assert.equal(OrbiGame.valid({ ...snap, timeLeftMs: 0 }), false);
  const r = make(1, 'growth');
  assert.ok(r.restore(snap));
  assert.equal(r.timeLeftMs, g.timeLeftMs);
  assert.equal(r.blitzAddedMs, 6000);

  // Drain to 0 -> emits timeWarn in final 10s then ends with endReason = 'timeout'
  events.length = 0;
  g.tick(g.timeLeftMs - 3000);
  assert.equal(g.phase, 'aim');
  assert.ok(events.some(([n, v]) => n === 'timeWarn' && v === 3));
  g.tick(3000);
  assert.equal(g.phase, 'over');
  assert.equal(g.endReason, 'timeout');
  assert.equal(g.timeLeftMs, 0);
});
test('重力反转不颠倒列内顺序，无匹配时原样返回，且全程（含顶部落回阶段）绝不误报越线警告', () => {
  const events = [];
  const g = new OrbiGame((n, v) => events.push([n, v]), 42, 'growth');
  g.reset('aim', 'growth', 42);
  drop(g, 4, 1);
  drop(g, 4, 2);
  drop(g, 2, 3);
  const before = g.board.slice();
  g.energy = 4;
  events.length = 0;
  g.skill(2);
  assert.ok(g.up);
  assert.equal(g.energy, 0);
  assert.equal(g.skillsUsed, 1);
  assert.deepEqual(g.newBoard, compact(before, true, null, 9).result);
  assert.deepEqual([g.newBoard[4], g.newBoard[13]], [2, 1]);
  // Step through every 16ms frame across rise, ceiling hover, and falling back to bottom:
  // overflowing must NEVER flicker true, and no 'danger' event may ever fire!
  let frames = 0;
  while (g.phase !== 'aim' && frames++ < 400) {
    assert.equal(
      g.overflowing,
      false,
      `false overflow warning during gravity flip at phase=${g.phase}, up=${g.up}`,
    );
    assert.deepEqual(g.overCols(), []);
    g.tick(16);
  }
  assert.equal(g.phase, 'aim');
  assert.equal(g.overflowing, false);
  assert.ok(!events.some(([n]) => n === 'danger'));
  assert.deepEqual(g.board, before);
  assert.equal(g.up, false);
});
test('直接清行只加分，后续自然消除正常充能', () => {
  const g = make();
  const bot = rowStart(7, 9),
    prev = rowStart(6, 9);
  g.energy = 7;
  g.skill(3);
  assert.equal(g.energy, 7);
  g.board[bot] = 5;
  g.board[prev] = 2;
  g.skill(3);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.board[bot], g.highest], [1, 0, 2, 0]);
  g.board.splice(bot, 3, 2, 3, 4);
  g.board.fill(5, prev, prev + 3);
  g.energy = 7;
  g.skill(3);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.highest], [7, 1, 1]);
});
test('初始技能边界（3/4/7）与七点封顶', () => {
  const g = make();
  const bot = rowStart(7, 9);
  g.board.splice(bot, 2, 3, 5);
  for (const [n, shortEnergy] of [
    [1, 2],
    [2, 3],
    [3, 6],
  ]) {
    g.energy = shortEnergy;
    g.skill(n);
    assert.equal(g.energy, shortEnergy);
    assert.equal(g.phase, 'aim');
  }
  g.energy = 7;
  g.board.fill(3, bot, bot + 3);
  g.check();
  settle(g);
  assert.equal(g.energy, 7);
});
test('挑战模式 9×8 四次解锁与冰封阶段，经典保留 8×8 五种（无 Hold/无连击加分），150 分起技能为 3/3/6', () => {
  assert.equal(colsFor('classic'), 8);
  assert.equal(colsFor('growth'), 9);
  assert.equal(colsFor('daily'), 9);
  assert.equal(colsFor('blitz'), 9);
  for (const [score, n, iceRate] of [
    [0, 5, 0],
    [49, 5, 0],
    [50, 6, 0],
    [99, 6, 0],
    [100, 7, 0],
    [149, 7, 0],
    [150, 8, 0],
    [199, 8, 0],
    [200, 9, 0],
    [249, 9, 0],
    [250, 9, 0.12],
    [299, 9, 0.12],
    [300, 9, 0.18],
  ]) {
    const r = rules('growth', score);
    assert.equal(r.cols, 9);
    assert.equal(r.types, n);
    assert.equal(r.cap, score >= 100 ? 10 : 7);
    assert.deepEqual(r.costs, score >= 150 ? [3, 3, 6] : [3, 4, 7]);
    assert.equal(r.comboBonus, score >= 100);
    assert.equal(r.comboScore, true);
    assert.equal(r.hold, true);
    assert.equal(r.wild, score >= 200);
    assert.equal(r.iceRate, iceRate);

    const c = rules('classic', score);
    assert.equal(c.cols, 8);
    assert.equal(c.types, 5);
    assert.equal(c.cap, 7);
    assert.deepEqual(c.costs, [3, 4, 7]);
    assert.equal(c.comboBonus, false);
    assert.equal(c.comboScore, false);
    assert.equal(c.hold, false);
    assert.equal(c.wild, false);
    assert.equal(c.iceRate, 0);

    const g = make();
    g.points = score;
    assert.equal(new Set(Array.from({ length: 500 }, () => g.roll())).size, n);
  }
  const bot = rowStart(7, 9);
  for (const [n, cost] of [
    [1, 3],
    [2, 3],
    [3, 6],
  ]) {
    const g = make();
    g.points = 151;
    g.board.splice(bot, 2, 1, 4);
    g.energy = cost - 1;
    g.skill(n);
    assert.equal(g.energy, cost - 1);
    assert.equal(g.phase, 'aim');
    g.energy = cost;
    g.skill(n);
    if (n === 1) {
      g.pick(bot);
      g.pick(bot + 1);
    }
    settle(g);
    assert.equal(g.energy, 0);
  }
});
test('跨越 100 时扩容，能量最多 10，分数可超过 999', () => {
  const g = make();
  const bot = rowStart(7, 9);
  g.points = 98;
  g.energy = 7;
  for (let i = 0; i < 5; i++) {
    g.board.fill(4, bot, bot + 3);
    g.check();
    settle(g);
    assert.equal(g.energy, Math.min(8 + i, 10));
  }
  g.points = 999;
  g.board.fill(9, bot, bot + 3);
  g.check();
  settle(g);
  assert.equal(g.points, 1002);
  assert.equal(g.energy, 10);
  assert.equal(g.wildCleared, 3);
});
test('固定种子和相同操作产生同一棋盘，恢复后后续序列相同', () => {
  const a = make(0),
    b = make(0);
  for (let i = 0; i < 28; i++) {
    drop(a, i % 9);
    drop(b, i % 9);
    assert.deepEqual(a.snapshot(), b.snapshot());
  }
  const state = JSON.parse(JSON.stringify(a.snapshot()));
  const restored = make(396, 'classic');
  assert.ok(restored.restore(state));
  assert.equal(restored.cols, 9);
  assert.deepEqual(restored.snapshot(), state);
  for (let i = 0; i < 200; i++) assert.equal(a.roll(), restored.roll());
  assert.notEqual(make(9).seed, make(10).seed);
});
test('v4 存档只接受对应 8 行尺寸且落稳的合法棋盘（向后兼容 v3 非零号委托），拒绝旧版存档，恢复时不共享数组', () => {
  const g = make(17, 'classic');
  assert.equal(g.cols, 8);
  drop(g, 4, 2);
  const s = g.snapshot();
  assert.equal(s.version, 4);
  assert.equal(s.board.length, 64);
  assert.equal(g.restore({ ...s, version: 1 }), false);
  assert.equal(g.restore({ ...s, version: 2 }), false);
  assert.ok(OrbiGame.valid({ ...s, version: 3 }));
  assert.equal(g.restore({ ...s, energy: 8 }), false);
  assert.equal(g.restore({ ...s, board: [0] }), false);
  assert.equal(g.restore({ ...s, board: empty(9) }), false);
  assert.equal(g.restore({ ...s, mode: 'growth' }), false);
  assert.equal(g.restore({ ...s, seed: -1 }), false);
  assert.equal(g.restore({ ...s, current: 7 }), false);
  assert.equal(g.restore({ ...s, overflowMs: 1000 }), false);
  assert.equal(g.restore({ ...s, overflowMs: OVERFLOW_MS }), false);
  assert.equal(g.restore({ ...s, board: Array(64).fill(5) }), false);
  assert.equal(g.restore({ ...s, board: [1, ...empty(8).slice(1)] }), false);
  assert.ok(g.restore(s));
  const bot4 = rowStart(7, 8) + 4;
  g.board[bot4] = 4;
  assert.equal(s.board[bot4], 2);
  g.drop(3);
  assert.equal(g.snapshot(), null);
});
const unpack8x8 = (h) => [
  ...Array(8).fill(0),
  ...Array.from({ length: 56 }, (_, i) => Number((BigInt('0x' + h) >> BigInt(3 * i)) & 7n)),
];
for (const [waves, points, source, result] of [
  [2, 7, '0034ca00265200008b000040000000000000000000', '00204a00004b000000000000000000000000000000'],
  [3, 9, '0d271909a8a40cb4a1098310060600000000000000', '0d269909b2110c8600098000060000000000000000'],
])
  test('经典模式 8×8（红线下 7 行）FPGA 反转样例 · ' + waves + ' 连击的逐格终局', () => {
    const g = make(42, 'classic');
    g.board = unpack8x8(source);
    g.energy = 4;
    g.skill(2);
    settle(g);
    assert.deepEqual([g.energy, g.points, g.highest], [waves, points, waves]);
    assert.deepEqual(g.board, unpack8x8(result));
  });

test('跨门槛的闪烁期间能量也不超过当前上限，预告的两只不被替换', () => {
  const g = make();
  const bot = rowStart(7, 9);
  g.points = 98;
  g.energy = 7;
  const pair = [g.current, g.next];
  g.board.fill(3, bot, bot + 3);
  g.check();
  g.tick(281);
  assert.deepEqual([g.energy, g.settings.cap], [7, 7]);
  g.tick(1);
  assert.deepEqual([g.energy, g.settings.cap], [8, 10]);
  assert.deepEqual([g.current, g.next], pair);
});
test('200 分解锁金色百搭「管理员」(p9)，经典模式不解锁且出现率约 8%', () => {
  const c = make(7, 'classic');
  c.points = 300;
  for (let i = 0; i < 500; i++) assert.ok(c.roll() <= 5);

  const g = make(7, 'growth');
  g.points = 200;
  const counts = Array(10).fill(0);
  const total = 20000;
  for (let i = 0; i < total; i++) counts[g.roll()]++;
  const wildRate = counts[9] / total;
  assert.ok(wildRate > 0.072 && wildRate < 0.088, 'wild rate out of range: ' + wildRate);
  for (let t = 1; t <= 8; t++) {
    const rate = counts[t] / total;
    assert.ok(rate > 0.105 && rate < 0.125, 'type ' + t + ' rate out of range: ' + rate);
  }
});
test('金色百搭横向匹配：单色、纯金、共享桥接不重复计分且不误消', () => {
  const bot = rowStart(7, 9);
  for (const seq of [
    [9, 1, 1],
    [1, 9, 1],
    [1, 1, 9],
    [9, 9, 1],
    [9, 1, 9],
    [1, 9, 9],
    [9, 9, 9],
  ]) {
    const b = empty(9);
    b.splice(bot, 3, ...seq);
    assert.deepEqual(runs(b, 9), [[bot, bot + 1, bot + 2]]);
  }
  for (const seq of [
    [1, 2, 9],
    [1, 9, 2],
    [9, 1, 2],
  ]) {
    const b = empty(9);
    b.splice(bot, 3, ...seq);
    assert.deepEqual(runs(b, 9), []);
  }
  {
    const waves = [];
    const g = new OrbiGame((n, v) => {
      if (n === 'wave') waves.push(v);
    }, 7, 'growth');
    g.reset('aim', 'growth', 7);
    g.points = 200;
    g.board.splice(bot, 5, 1, 1, 9, 2, 2);
    assert.deepEqual(runs(g.board, 9), [[bot, bot + 1, bot + 2, bot + 3, bot + 4]]);
    assert.deepEqual(matchRows(g.board, 9), [bot, bot + 1, bot + 2, bot + 3, bot + 4]);
    g.check();
    settle(g);
    assert.deepEqual([g.points, g.energy, g.wildCleared], [205, 1, 1]);
    assert.ok(waves.some((w) => w.wildBridge && w.maxGroupLen === 5));
  }
});
test('250/300 分冰封山团团生成概率（12% / 18%），金色管理员与经典模式不冰封', () => {
  const c = make(13, 'classic');
  c.points = 400;
  for (let i = 0; i < 1000; i++) assert.equal(c.rollPiece().frozen, false);

  const g = make(13, 'growth');
  g.points = 249;
  for (let i = 0; i < 1000; i++) assert.equal(g.rollPiece().frozen, false);

  for (const [score, low, high] of [
    [250, 0.11, 0.13],
    [300, 0.168, 0.192],
  ]) {
    g.points = score;
    let normal = 0,
      frozen = 0;
    for (let i = 0; i < 20000; i++) {
      const p = g.rollPiece();
      if (p.type === 9) {
        assert.equal(p.frozen, false);
      } else {
        normal++;
        if (p.frozen) frozen++;
      }
    }
    const rate = frozen / normal;
    assert.ok(rate > low && rate < high, `score ${score} ice rate out of range: ${rate}`);
  }
});
test('硬冰机制：无法换位、参与三连先碎冰留原地、相邻消除震碎冰壳、三连全冰两拍清且不刷假连击、反转与清底行正常', () => {
  const events = [];
  const g = new OrbiGame((name, val) => events.push([name, val]), 42, 'growth');
  g.reset('aim', 'growth', 42);
  g.points = 250;
  g.energy = 6;
  const bot = rowStart(7, 9),
    prev = rowStart(6, 9);

  g.board.splice(bot, 6, 1, 2, 2, 2, 4, 3);
  g.frozen.splice(bot, 6, 1, 0, 0, 1, 1, 0);
  g.board.splice(prev, 3, 6, 7, 8);
  g.frozen.splice(prev, 3, 1, 1, 0);

  g.skill(1);
  assert.equal(g.phase, 'pick');
  g.pick(bot);
  assert.equal(g.picked, -1);
  assert.equal(g.energy, 6);
  assert.ok(events.some(([n]) => n === 'frozen'));
  g.skill(1);
  assert.equal(g.phase, 'aim');

  events.length = 0;
  g.check();
  settle(g);

  assert.equal(g.points, 252);
  assert.equal(g.energy, 7);
  assert.equal(g.board[bot + 3], 2);
  assert.equal(g.frozen[bot + 3], 0);
  assert.equal(g.iceBroken, 4);
  const thawEvent = events.find(([n]) => n === 'thaw');
  assert.ok(thawEvent);
  assert.deepEqual(
    thawEvent[1].slice().sort((a, b) => a - b),
    [prev + 1, bot, bot + 3, bot + 4],
  );

  const g3 = make(42, 'growth');
  g3.points = 250;
  g3.energy = 0;
  g3.board.splice(bot, 3, 5, 5, 5);
  g3.frozen.splice(bot, 3, 1, 1, 1);
  g3.check();
  settle(g3);
  assert.deepEqual([g3.points, g3.energy, g3.highest, g3.iceBroken], [253, 1, 1, 3]);
  assert.deepEqual(g3.board.slice(bot, bot + 3), [0, 0, 0]);
});
test('今日挑战：按北京时间 00:00 切日，同日固定种子、采用 9×8 挑战规则且支持存档恢复', () => {
  assert.equal(dailyKey(Date.UTC(2026, 11, 24, 15, 59, 59)), '2026-12-24');
  assert.equal(dailyKey(Date.UTC(2026, 11, 24, 16, 0, 0)), '2026-12-25');
  assert.equal(dailySeed('2026-12-24'), dailySeed('2026-12-24'));
  assert.notEqual(dailySeed('2026-12-24'), dailySeed('2026-12-25'));

  for (const score of [0, 50, 100, 150, 200, 250, 300]) {
    assert.deepEqual(rules('daily', score), rules('growth', score));
  }

  const a = new OrbiGame();
  const b = new OrbiGame();
  a.reset('aim', 'daily', undefined, '2026-12-24');
  b.reset('aim', 'daily', undefined, '2026-12-24');
  assert.equal(a.cols, 9);
  assert.equal(a.daily, '2026-12-24');
  assert.equal(a.seed, b.seed);
  for (let i = 0; i < 12; i++) {
    drop(a, i % 9);
    drop(b, i % 9);
    assert.deepEqual(a.snapshot(), b.snapshot());
  }

  const snap = a.snapshot();
  assert.equal(snap.mode, 'daily');
  assert.equal(snap.daily, '2026-12-24');
  assert.equal(OrbiGame.valid({ ...snap, daily: undefined }), false);
  assert.equal(OrbiGame.valid({ ...snap, daily: 'bad-date' }), false);

  const restored = new OrbiGame();
  assert.ok(restored.restore(snap));
  assert.equal(restored.mode, 'daily');
  assert.equal(restored.daily, '2026-12-24');
  for (let i = 0; i < 50; i++) assert.equal(a.roll(), restored.roll());
});
test('成就系统：30 项成就完整定义、无重复发放、全部触发条件与进度追踪校验', () => {
  assert.equal(OrbiAchievements.ACHIEVEMENTS.length, 30);
  assert.equal(new Set(OrbiAchievements.ACHIEVEMENTS.map((a) => a.id)).size, 30);

  const state = OrbiAchievements.normalize(null);
  const g = make(42, 'growth');

  // Hold achievement (triggers once, never duplicates)
  assert.deepEqual(
    OrbiAchievements.evaluate(state, 'hold', null, g, 1000).map((a) => a.id),
    ['first_hold'],
  );
  assert.deepEqual(OrbiAchievements.evaluate(state, 'hold', null, g, 1001), []);

  // Clutch save achievement
  assert.deepEqual(OrbiAchievements.evaluate(state, 'safe', 2500, g, 1002), []);
  assert.deepEqual(
    OrbiAchievements.evaluate(state, 'safe', 1200, g, 1003).map((a) => a.id),
    ['clutch_save'],
  );

  // Wave combo + swap + bridge + clutchTop + 5-match + multi-group
  g.points = 65;
  g.skillsUsed = 0;
  g.wildCleared = 1;
  g.iceBroken = 15;
  const ids1 = OrbiAchievements.evaluate(
    state,
    'wave',
    {
      removedCount: 5,
      maxGroupLen: 5,
      groupCount: 2,
      combo: 5,
      direct: false,
      source: 'swap',
      wildBridge: true,
      clutchTop: true,
    },
    g,
    1004,
  ).map((a) => a.id);
  for (const expectId of [
    'first_pop',
    'combo_2',
    'combo_3',
    'combo_4',
    'combo_5',
    'long_5',
    'multi_group',
    'swap_combo',
    'wild_bridge',
    'top_match',
    'wild_clear',
    'ice_15',
    'no_skill_60',
  ]) {
    assert.ok(ids1.includes(expectId), 'missing achievement: ' + expectId);
  }

  // Flip 3+ combo & full-row direct clear
  const ids2 = OrbiAchievements.evaluate(
    state,
    'wave',
    { removedCount: 3, maxGroupLen: 3, groupCount: 1, combo: 3, direct: false, source: 'flip' },
    g,
    1005,
  ).map((a) => a.id);
  assert.ok(ids2.includes('flip_combo'));

  const ids3 = OrbiAchievements.evaluate(
    state,
    'wave',
    { removedCount: 9, maxGroupLen: 9, groupCount: 1, combo: 0, direct: true, directFullRow: true, source: 'clear' },
    g,
    1006,
  ).map((a) => a.id);
  assert.ok(ids3.includes('full_clear'));

  // Mode score milestones
  g.mode = 'classic';
  g.points = 100;
  assert.ok(OrbiAchievements.evaluate(state, 'score', [], g, 1007).some((a) => a.id === 'classic_100'));

  g.mode = 'daily';
  g.points = 300;
  const dIds = OrbiAchievements.evaluate(state, 'score', [], g, 1008).map((a) => a.id);
  assert.ok(dIds.includes('daily_100') && dIds.includes('cold_300'));

  g.mode = 'blitz';
  g.points = 150;
  g.blitzAddedMs = 20000;
  const bIds = OrbiAchievements.evaluate(state, 'timeAdd', 2, g, 1009).map((a) => a.id);
  assert.ok(bIds.includes('blitz_150') && bIds.includes('blitz_time20'));

  // Theme collection progress 1..8
  for (let i = 1; i <= 7; i++) {
    assert.deepEqual(OrbiAchievements.evaluate(state, 'theme', 't' + i, g, 1010 + i), []);
  }
  assert.deepEqual(
    OrbiAchievements.progress(state, OrbiAchievements.BY_ID.all_themes),
    { current: 7, target: 8 },
  );
  assert.deepEqual(
    OrbiAchievements.evaluate(state, 'theme', 't8', g, 1020).map((a) => a.id),
    ['all_themes'],
  );

  // Total cleared 500 progress
  OrbiAchievements.evaluate(state, 'wave', { removedCount: 490, direct: false }, g, 1021);
  assert.ok(state.unlocked.total_500);

  // Roguelike 6 achievements
  const rg = make(77, 'rogue');
  rg.rogue.cards.push('hold_slot');
  assert.ok(OrbiAchievements.evaluate(state, 'cardPicked', 'hold_slot', rg, 1022).some((a) => a.id === 'rogue_start'));
  rg.rogue.cards.push('pet_1', 'pet_2', 'energy_tank', 'aegis_shield');
  const rIds1 = OrbiAchievements.evaluate(state, 'cardPicked', 'aegis_shield', rg, 1023).map((a) => a.id);
  assert.ok(rIds1.includes('rogue_5cards') && rIds1.includes('rogue_synergy'));
  assert.ok(OrbiAchievements.evaluate(state, 'shieldSave', null, rg, 1024).some((a) => a.id === 'rogue_shield'));
  rg.rogue.won = true;
  rg.points = 1005;
  assert.ok(OrbiAchievements.evaluate(state, 'victory', null, rg, 1025).some((a) => a.id === 'rogue_win'));
  rg.rogue.endless = true;
  rg.points = 2010;
  assert.ok(OrbiAchievements.evaluate(state, 'score', [], rg, 1026).some((a) => a.id === 'rogue_endless'));

  assert.equal(Object.keys(state.unlocked).length, 30);
});

test('零号委托：卡池 45 类完整、随机首发 5 伙伴、无自动升级、智能过滤与防能量上限死锁', () => {
  assert.equal(OrbiRogue.STATIC_CARDS.length, 44); // + dynamic invite_<1..8> = 45 distinct card mechanics
  assert.equal(new Set(OrbiRogue.STATIC_CARDS.map((c) => c.id)).size, 44);

  const g = make(123, 'rogue');
  assert.equal(g.cols, 9);
  assert.equal(g.rogue.pool.length, 5);
  assert.equal(new Set(g.rogue.pool).size, 5);
  assert.equal(g.settings.hold, false);
  assert.equal(g.settings.comboScore, false);
  assert.equal(g.settings.wild, false);
  assert.equal(g.settings.iceRate, 0);
  assert.deepEqual(g.settings.costs, [3, 4, 7]);
  assert.equal(g.settings.cap, 7);

  // Different seeds produce varied starting 5-pet squads (not fixed 1..5).
  const squads = new Set();
  for (let s = 1; s <= 12; s++) squads.add(make(s, 'rogue').rogue.pool.join(','));
  assert.ok(squads.size >= 4);

  // Smart filtering: no ice cards when ice=0, no hold_warm without hold, pet cards only for active pool.
  const cands = OrbiRogue.candidateList(g.rogue, g.settings.rogue);
  assert.ok(!cands.some((c) => c.id === 'flame_ripple' || c.id === 'hold_warm' || c.id === 'pet_9'));
  for (const c of cands) {
    if (c.cat === 'pet' && c.pet <= 8) assert.ok(g.rogue.pool.includes(c.pet));
    if (c.invitePet) assert.ok(!g.rogue.pool.includes(c.invitePet));
  }

  // Energy cap deadlock protection: stacking penalties + double_sweep can never make an enabled skill unpayable.
  g.rogue.cards.push('slim_squad', 'spotlight', 'brittle_ice', 'pet_3', 'ice_museum', 'nimble_swap', 'double_sweep');
  const m = g.settings.rogue;
  assert.ok(m.cap >= 5);
  for (const cost of m.costs) {
    assert.ok(cost >= 1 && cost <= m.cap, `cost ${cost} exceeds cap ${m.cap}`);
  }
});

test('零号委托选牌节奏：20 分触发第 1 轮、第 3/6/9 轮为契约轮、重抽、v4 选牌存档防 S/L', () => {
  const g = make(88, 'rogue');
  const bot = rowStart(7, 9);
  g.points = 18;
  g.board.splice(bot, 3, g.rogue.pool[0], g.rogue.pool[0], g.rogue.pool[0]);
  g.check();
  g.settleAnimations();
  assert.equal(g.phase, 'draft');
  assert.equal(g.rogue.offer.length, 3);
  assert.equal(g.rogue.offerIsContract, false);

  // Snapshot during draft preserves exact offer; restore lands straight back in draft.
  const snap = g.snapshot();
  assert.equal(snap.version, 4);
  assert.deepEqual(snap.rogue.offer, g.rogue.offer);
  const restored = make(1, 'classic');
  assert.ok(restored.restore(snap));
  assert.equal(restored.phase, 'draft');
  assert.deepEqual(restored.rogue.offer, g.rogue.offer);

  // Reroll consumes 1 reroll and refreshes offer.
  const prevOffer = g.rogue.offer.slice();
  assert.equal(g.rerollDraft(), true);
  assert.equal(g.rogue.rerolls, 1);
  assert.notDeepEqual(g.rogue.offer, prevOffer);

  // Choose first offered card -> returns to aim and advances threshold to 55.
  const chosen = g.rogue.offer[0];
  assert.equal(g.chooseCard(chosen), true);
  assert.equal(g.phase, 'aim');
  assert.equal(g.rogue.draftCount, 1);
  assert.ok(g.rogue.cards.includes(chosen));

  // Verify 3rd, 6th, 9th drafts (0-indexed 2, 5, 8) are contract rounds!
  for (const roundIdx of [2, 5, 8]) {
    assert.equal(OrbiRogue.isContractRound(roundIdx), true);
    const rg = make(50 + roundIdx, 'rogue');
    rg.rogue.draftCount = roundIdx;
    const rolled = OrbiRogue.rollOffer(rg.rogue, () => rg.rand());
    assert.equal(rolled.isContract, true);
    for (const id of rolled.offer) {
      assert.equal(OrbiRogue.getCard(id).contract, true);
    }
  }
});

test('零号委托终末地角色应援牌：汤汤水龙卷削最高列、莱万汀熔火焚灭、庄方宜青霆剑、诀双形态、祀减费', () => {
  const bot = rowStart(7, 9);

  // 1) Tangtang (p4): removes topmost tile of the tallest/overflowing column!
  const g4 = make(10, 'rogue');
  g4.rogue.pool = [1, 2, 3, 4, 5];
  g4.rogue.cards = ['pet_4'];
  g4.rogue.nextDraftAt = 9999;
  // Build an 8-high overflowing tower on col 8
  for (let r = 0; r < ROWS; r++) g4.board[rowStart(r, 9) + 8] = (r % 2) + 1;
  g4.board.splice(bot, 3, 4, 4, 4);
  assert.equal(g4.overflowing, true);
  g4.check();
  settle(g4);
  // Row 0 on col 8 was swept away by water tornado -> no longer overflowing!
  assert.equal(g4.board[8], 0);
  assert.equal(g4.overflowing, false);
  assert.equal(g4.rogue.tornadoTriggered, 1);
  assert.equal(g4.points, 3 + 3 + 1); // 3 base + 3 Tangtang bonus + 1 tornado tile

  // 2) Laevatain (p3): 4 molten stacks explode for +10 pts, +2 energy, melt 2 ice!
  const g3 = make(11, 'rogue');
  g3.rogue.pool = [1, 2, 3, 4, 5];
  g3.rogue.cards = ['pet_3'];
  g3.rogue.nextDraftAt = 9999;
  g3.board[bot + 6] = 1;
  g3.frozen[bot + 6] = 1;
  g3.board[bot + 7] = 2;
  g3.frozen[bot + 7] = 1;
  g3.board.splice(bot, 4, 3, 3, 3, 3);
  g3.check();
  settle(g3);
  assert.equal(g3.rogue.molten, 0);
  assert.equal(g3.points, 14); // 4 base + 10 molten burst
  assert.equal(g3.energy, 3); // 1 wave + 2 molten
  assert.equal(g3.frozen[bot + 6], 0);
  assert.equal(g3.frozen[bot + 7], 0);

  // 3) Zhuang Fangyi (p7) & Si (p1): build swords, discount next skill, burst swords on skill use!
  const g7 = make(12, 'rogue');
  g7.rogue.pool = [1, 2, 3, 6, 7];
  g7.rogue.cards = ['pet_1', 'pet_7'];
  g7.rogue.nextDraftAt = 9999;
  assert.equal(g7.settings.cap, 9); // 7 + 2
  g7.board.splice(bot, 3, 1, 1, 1);
  g7.board.splice(bot + 4, 3, 7, 7, 7);
  g7.check();
  settle(g7);
  assert.equal(g7.rogue.nextSkillDiscount, 1);
  assert.equal(g7.rogue.swords, 1);
  assert.equal(g7.settings.costs[0], 2); // swap discounted 3 -> 2
  g7.energy = 5;
  g7.board[bot] = 2;
  g7.board[bot + 1] = 3;
  const ptsBeforeSkill = g7.points;
  g7.skill(2); // flip costs 5-1=4 (pet_7 adds +1 flip cost => 5, discounted by Si to 4!)
  assert.equal(g7.energy, 1);
  assert.equal(g7.rogue.nextSkillDiscount, 0);
  assert.equal(g7.rogue.swords, 0);
  assert.equal(g7.points, ptsBeforeSkill + 3); // 1 sword * 3 pts
  settle(g7);

  // 4) Jue (p6): dual stance (low energy => +1 energy, high energy => x1.8 score)
  const g6 = make(13, 'rogue');
  g6.rogue.pool = [1, 2, 3, 6, 7];
  g6.rogue.cards = ['pet_6'];
  g6.rogue.nextDraftAt = 9999;
  g6.energy = 0;
  g6.board.splice(bot, 3, 6, 6, 6);
  g6.check();
  settle(g6);
  assert.equal(g6.energy, 2); // 1 base + 1 Will stance
  assert.equal(g6.points, 3);
  g6.energy = 5; // >= 7/2 => Intellect stance x1.8
  g6.board.splice(bot, 3, 6, 6, 6);
  g6.check();
  settle(g6);
  assert.equal(g6.points, 3 + Math.round(3 * 1.8));
});

test('零号委托机制组合：暖手双用、冰封换位、脆冰九宫格破冰、超导溢出、绝地双清、极简大师', () => {
  const bot = rowStart(7, 9),
    prev = rowStart(6, 9);

  // Hold warm: 2 holds per turn + melts ice on stash
  const gh = make(20, 'rogue');
  gh.rogue.cards = ['hold_slot', 'hold_warm', 'ice_contract'];
  gh.rogue.nextDraftAt = 9999;
  gh.current = gh.rogue.pool[0];
  gh.currentFrozen = true;
  assert.equal(gh.holdPiece(), true);
  assert.equal(gh.holdFrozen, false);
  assert.equal(gh.iceBroken, 1);
  assert.equal(gh.points, 5); // ice_contract +5 per ice break
  assert.equal(gh.holdUsed, false); // 2nd hold still available
  assert.equal(gh.holdPiece(), true);
  assert.equal(gh.holdUsed, true);

  // Nimble swap allows swapping frozen tiles and carries frozen flag
  const gs = make(21, 'rogue');
  gs.rogue.cards = ['nimble_swap'];
  gs.rogue.nextDraftAt = 9999;
  gs.energy = 2; // discounted 3->2
  gs.board[bot] = 1;
  gs.frozen[bot] = 1;
  gs.board[bot + 1] = 2;
  gs.skill(1);
  gs.pick(bot);
  gs.pick(bot + 1);
  settle(gs);
  assert.deepEqual([gs.board[bot], gs.frozen[bot], gs.board[bot + 1], gs.frozen[bot + 1]], [2, 0, 1, 1]);

  // Brittle ice + 9-grid diagonal thaw + super_cap overflow to points
  const gi = make(22, 'rogue');
  gi.rogue.cards = ['ice_contract', 'flame_ripple', 'brittle_ice', 'super_cap'];
  gi.rogue.nextDraftAt = 9999;
  gi.energy = gi.settings.cap; // already full
  gi.board.splice(bot, 3, 2, 2, 2);
  gi.frozen[bot] = 1; // in-match frozen clears instantly with brittle_ice!
  gi.board[prev + 3] = 5;
  gi.frozen[prev + 3] = 1; // diagonal to bot+2 -> thawed by 9-grid flame_ripple!
  gi.check();
  settle(gi);
  assert.equal(gi.board[bot], 0);
  assert.equal(gi.frozen[prev + 3], 0);
  assert.equal(gi.iceBroken, 2);
  assert.ok(gi.points >= 3 + 2 * 4 + 5); // base + ice break score + overflow energy pts

  // Double sweep clears 2 bottom rows + heat_sweep refunds 1 energy per 3 tiles
  const gd = make(23, 'rogue');
  gd.rogue.cards = ['double_sweep', 'heat_sweep'];
  gd.rogue.nextDraftAt = 9999;
  gd.energy = gd.settings.costs[2];
  gd.board.splice(bot, 3, 1, 2, 3);
  gd.board.splice(prev, 3, 4, 5, 1);
  gd.skill(3);
  settle(gd);
  assert.equal(gd.board[bot], 0);
  assert.equal(gd.board[prev], 0);
  assert.equal(gd.energy, 2); // 6 cleared => +2 refund

  // Minimalist disables all skills but enables hold, combo score, and x2.2 points
  const gm = make(24, 'rogue');
  gm.rogue.cards = ['minimalist'];
  gm.rogue.nextDraftAt = 9999;
  gm.energy = 7;
  const ev = [];
  gm.emit = (n) => ev.push(n);
  gm.skill(1);
  assert.ok(ev.includes('disabled'));
  assert.equal(gm.settings.hold, true);
  assert.equal(gm.settings.comboScore, true);
  gm.board.splice(bot, 3, 1, 1, 1);
  gm.check();
  settle(gm);
  assert.equal(gm.points, Math.round(3 * 2.2));
});

test('零号委托应急护盾（名刀）红线保命重充 & 1000 分通关与无尽模式', () => {
  const g = make(30, 'rogue');
  const events = [];
  g.emit = (n, v) => events.push([n, v]);
  g.rogue.cards = ['aegis_shield'];
  g.rogue.shield = 1;
  g.rogue.nextDraftAt = 9999;

  // Stack col 0 to row 0 (overflowing)
  for (let r = 0; r < ROWS; r++) g.board[rowStart(r, 9)] = (r % 2) + 1;
  g.overflowActive = true;
  // Let red-line timer expire -> Aegis Shield triggers instead of Game Over!
  g.tick(g.overflowLimit);
  assert.ok(events.some(([n]) => n === 'shieldSave'));
  assert.equal(g.rogue.shield, 0);
  settle(g);
  assert.equal(g.phase, 'aim');
  assert.equal(g.overflowing, false);

  // Reach 1000 points -> triggers Victory phase!
  g.points = 998;
  g.board.splice(rowStart(7, 9), 3, 2, 2, 2);
  g.check();
  g.settleAnimations();
  assert.equal(g.phase, 'victory');
  assert.equal(g.rogue.won, true);

  // Option 1: continueEndless enters endless mode with immediate blessing draft.
  const copyEnd = make(1, 'classic');
  assert.ok(copyEnd.restore(g.snapshot()));
  assert.equal(copyEnd.phase, 'victory');
  assert.equal(copyEnd.continueEndless(), true);
  assert.equal(copyEnd.rogue.endless, true);
  assert.equal(copyEnd.phase, 'draft');

  // Option 2: finishRogueVictory concludes run with victory endReason.
  assert.equal(g.finishRogueVictory(), true);
  assert.equal(g.phase, 'over');
  assert.equal(g.endReason, 'victory');
});

test('换位选格立即冻结红线，取消按剩余时间继续，极速总时钟独立', () => {
  for (const mode of ['growth', 'classic', 'daily', 'blitz', 'rogue']) {
    const g = make(101, mode);
    for (let r = 0; r < ROWS; r++) g.board[r * g.cols] = 1 + (r % 2);
    g.check();
    g.energy = 3;
    g.tick(4999);
    const before = g.timeLeftMs;
    g.skill(1);
    g.tick(6000);
    g.pick(0);
    g.tick(3000);
    assert.equal(g.phase, 'pick');
    assert.equal(g.overflowRemaining, 1);
    assert.ok(OrbiGame.valid(g.snapshot()));
    if (mode === 'blitz') assert.equal(g.timeLeftMs, before - 9000);
    g.skill(1);
    assert.equal(g.phase, 'aim');
    assert.equal(g.overflowRemaining, 1);
    g.tick(1);
    assert.equal(g.endReason, 'overflow');
  }
});

test('最后 1 毫秒换位三消或清底行，动画及补位完成前不判负', () => {
  for (const skill of [1, 3]) {
    const g = make();
    const bot = rowStart(7);
    for (let r = 0; r < ROWS; r++) g.board[r * 9] = 1;
    g.board.splice(bot + 1, 3, 1, 2, 1);
    g.energy = 7;
    g.check();
    g.tick(4999.8);
    assert.ok(OrbiGame.valid(g.snapshot()));
    g.skill(skill);
    if (skill === 1) {
      g.pick(bot + 2);
      g.pick(bot + 3);
    }
    const phases = new Set();
    while (g.duration) {
      phases.add(g.phase);
      assert.equal(g.overflowMs, 4999.8);
      g.tick(g.duration - g.elapsed);
    }
    assert.ok(phases.has('flash') && phases.has('settle'));
    assert.equal(g.phase, 'aim');
    assert.equal(g.overflowing, false);
    assert.equal(g.overflowMs, 0);
  }
});

test('未消除超线列的动画只暂停计时，不重置剩余时间', () => {
  const g = make();
  for (let r = 0; r < ROWS; r++) g.board[r * 9] = 2;
  g.check();
  g.tick(4750);
  g.board.splice(rowStart(7) + 3, 3, 3, 3, 3);
  g.check();
  settle(g);
  assert.equal(g.overflowRemaining, 250);
  g.tick(250);
  assert.equal(g.endReason, 'overflow');
});

test('零号委托选牌通知时已切回投放，连续跨档则进入新的一轮，存档同步', () => {
  const g = make(105, 'rogue');
  const phases = [];
  g.emit = (event) => {
    if (event !== 'cardPicked') return;
    const snap = g.snapshot();
    assert.ok(OrbiGame.valid(snap));
    const restored = new OrbiGame();
    assert.ok(restored.restore(snap));
    assert.equal(restored.phase, g.phase);
    phases.push(g.phase);
  };
  g.points = 65;
  g.check();
  assert.ok(!g.chooseCard('not_in_offer'));
  assert.ok(g.chooseCard(g.rogue.offer[0]));
  assert.deepEqual(phases, ['draft']);
  const id = g.rogue.offer[0];
  assert.ok(g.chooseCard(id));
  assert.deepEqual(phases, ['draft', 'aim']);
  assert.equal(g.rogue.cards.length, 2);
  assert.ok(!g.chooseCard(id));
  assert.equal(g.rogue.offer, null);
});

test('零号委托选牌预览不改变发牌或存档，缩短红线的契约保留剩余比例', () => {
  const g = make(14, 'rogue');
  for (let r = 0; r < ROWS; r++) g.board[r * 9] = 2;
  g.check();
  g.tick(4500);
  g.points = 20;
  g.check();
  g.rogue.offer = ['gambler_glass', 'energy_tank', 'wild_contract'];
  const snap = g.snapshot();
  for (const id of g.rogue.offer) {
    const changes = OrbiRogue.previewChanges(g.rogue, id);
    assert.ok(changes.length);
    assert.deepEqual(g.snapshot(), snap);
  }
  assert.ok(g.chooseCard('gambler_glass'));
  assert.equal(g.overflowRemaining, 350);
  assert.equal(g.settings.rogue.scoreMult, 1.5);
  assert.ok(OrbiGame.valid(g.snapshot()));
});

test('零号委托新数值与反馈一致，额外分只算一次', () => {
  const g = make(120, 'rogue');
  g.points = 20;
  g.check();
  g.rogue.offer = ['energy_tank'];
  g.chooseCard('energy_tank');
  assert.equal(g.energy, 5);
  assert.equal(g.settings.cap, 10);
  g.rogue.cards.push('long_run', 'double_salute', 'combo_score');
  const bonuses = [];
  g.emit = (key, value) => { if (key === 'cardBonus') bonuses.push(value); };
  g.board.splice(rowStart(7), 9, 1, 1, 1, 1, 0, 2, 2, 2, 0);
  g.check();
  settle(g);
  assert.equal(g.points, 20 + 7 + 5 + 12 + 2);
  assert.equal(g.energy, 9);
  assert.deepEqual(bonuses, [{ extra: 19, energy: 4 }]);
});
