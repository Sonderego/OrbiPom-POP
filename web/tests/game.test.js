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
  WILD,
  ROCK,
  OVERFLOW_MS,
  BLITZ_MS,
  BLITZ_SPEED,
  dailyKey,
  dailySeed,
} = require('../src/game.js');
const OrbiAchievements = require('../src/achievements.js');
const OrbiRogue = require('../src/roguelike.js');
const OrbiVoices = require('../src/voices.js');
const OrbiCodex = require('../src/codex.js');
const fs = require('node:fs');
const path = require('node:path');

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
test('成就系统：40 项成就完整定义、无重复发放、全部触发条件与进度追踪校验', () => {
  assert.equal(OrbiAchievements.ACHIEVEMENTS.length, 40);
  assert.equal(new Set(OrbiAchievements.ACHIEVEMENTS.map((a) => a.id)).size, 40);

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

test('零号委托：卡池 81 类完整、随机首发 5 伙伴、无自动升级、智能过滤与防能量上限死锁', () => {
  assert.equal(OrbiRogue.STATIC_CARDS.length, 81); // + dynamic invite_<normal ID>
  assert.equal(new Set(OrbiRogue.STATIC_CARDS.map((c) => c.id)).size, 81);
  assert.equal(OrbiRogue.EVOLUTION_CARDS.length, 13);
  assert.equal(OrbiRogue.ROGUE_WIN_SCORE, 1500);
  assert.equal(OrbiRogue.DRAFT_THRESHOLDS.length, 12);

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
    if (c.cat === 'pet' && c.pet !== 9) assert.ok(g.rogue.pool.includes(c.pet));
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

test('零号委托选牌节奏：20 分触发第 1 轮、第 3/6/9 轮为契约轮、重抽、v5 选牌存档防 S/L', () => {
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
  assert.equal(snap.version, 5);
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

  // Verify 3rd, 6th, 9th, 12th drafts (0-indexed 2, 5, 8, 11) are contract rounds!
  for (const roundIdx of [2, 5, 8, 11]) {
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

test('零号委托二阶段角色能力（方案 C：天生能力 + 专属强化，覆盖全部 13 位角色）', () => {
  const bot = rowStart(7, 9);

  // 1) 祀 (p1): base -1 swap; upgrade free swap, cannot self-refresh, consumes freeSwap before generic freeSkill
  const g1 = make(101, 'rogue');
  g1.rogue.pool = [1, 2, 3, 4, 5];
  g1.rogue.nextDraftAt = 9999;
  g1.board.splice(bot, 3, 1, 1, 1);
  g1.check(); settle(g1);
  assert.equal(g1.rogue.swapDiscount, 1);
  assert.equal(g1.settings.costs[0], 2);
  g1.rogue.cards = ['pet_1'];
  g1.rogue.freeSkill = true;
  g1.board.splice(bot, 3, 1, 1, 1);
  g1.check(); settle(g1);
  assert.equal(g1.rogue.freeSwap, 1);
  assert.equal(g1.settings.costs[0], 0);
  // Swap using freeSwap preserves generic freeSkill and cannot self-refresh freeSwap
  g1.board.splice(bot, 4, 1, 1, 2, 1);
  g1.skill(1); g1.pick(bot + 2); g1.pick(bot + 3); settle(g1);
  assert.equal(g1.rogue.freeSwap, 0);
  assert.equal(g1.rogue.freeSkill, true); // dedicated freeSwap consumed FIRST!
  assert.equal(g1.rogue.swapDiscount, 1);

  // 2) 洛茜 (p2): base marks remaining 洛茜 (+3 bonus when cleared); upgrade pursues marked + adjacent
  const g2 = make(102, 'rogue');
  g2.rogue.pool = [1, 2, 3, 4, 5];
  g2.rogue.nextDraftAt = 9999;
  g2.board.splice(bot, 3, 2, 2, 2);
  g2.board[bot + 6] = 2;
  g2.check(); settle(g2);
  assert.equal(g2.marks[bot + 6], 'wolf');
  g2.rogue.cards = ['pet_2'];
  g2.board[bot + 7] = 5;
  g2.board.splice(bot, 3, 3, 3, 3);
  g2.check(); settle(g2);
  assert.equal(g2.board[bot + 6], 0); // pursued!
  assert.equal(g2.board[bot + 7], 0); // adjacent cleared!

  // 3) 莱万汀 (p3): base melts 2 ice; upgrade 6 clears -> full melt; 0 ice -> blast attachment
  const g3 = make(103, 'rogue');
  g3.rogue.pool = [1, 2, 3, 4, 5];
  g3.rogue.nextDraftAt = 9999;
  g3.board[bot + 5] = 1; g3.frozen[bot + 5] = 1;
  g3.board[bot + 6] = 2; g3.frozen[bot + 6] = 1;
  g3.board[bot + 7] = 4; g3.frozen[bot + 7] = 1;
  g3.board.splice(bot, 3, 3, 3, 3);
  g3.check(); settle(g3);
  assert.equal(g3.frozen.filter(Boolean).length, 1); // melted 2 of 3
  g3.rogue.cards = ['pet_3'];
  g3.rogue.laevCount = 3;
  for (let c = 4; c < 9; c++) { g3.board[bot + c] = (c % 2) + 1; g3.frozen[bot + c] = 1; }
  g3.board.splice(bot, 3, 3, 3, 3);
  g3.check(); settle(g3);
  assert.equal(g3.frozen.filter(Boolean).length, 0); // full-board melt!
  // Now 0 ice on board -> grants blast attachment to next normal piece
  g3.rogue.laevCount = 3;
  g3.next = 4; g3.nextFrozen = false; g3.nextAttachment = null;
  g3.board.splice(bot, 3, 3, 3, 3);
  g3.check(); settle(g3);
  assert.equal(g3.nextAttachment, 'blast');

  // 4) 汤汤 (p4): base sweeps 1 tallest col tip; upgrade sweeps 2 tallest col tips
  const g4 = make(104, 'rogue');
  g4.rogue.pool = [1, 2, 3, 4, 5];
  g4.rogue.nextDraftAt = 9999;
  for (let r = 0; r < ROWS; r++) g4.board[rowStart(r, 9) + 8] = (r % 2) + 1;
  g4.board.splice(bot, 3, 4, 4, 4);
  assert.equal(g4.overflowing, true);
  g4.check(); settle(g4);
  assert.equal(g4.board[8], 0);
  assert.equal(g4.overflowing, false);
  assert.equal(g4.rogue.tornadoTriggered, 1);
  assert.equal(g4.points, 4); // 3 natural + ceil(1/2) auto wave
  g4.rogue.cards = ['pet_4'];
  g4.roleProcsThisDrop = {};
  for (let r = 0; r < ROWS; r++) { g4.board[rowStart(r, 9) + 7] = 0; g4.board[rowStart(r, 9) + 8] = 0; }
  for (let r = 2; r < ROWS; r++) { g4.board[rowStart(r, 9) + 7] = 1; g4.board[rowStart(r, 9) + 8] = 2; }
  g4.board.splice(bot, 3, 4, 4, 4);
  g4.check(); settle(g4);
  assert.equal(g4.board[rowStart(2, 9) + 7], 0);
  assert.equal(g4.board[rowStart(2, 9) + 8], 0);

  // 5) 伊冯 (p5): base next ice break +1 energy; upgrade 2 ice shots prioritize frozen
  const g5 = make(105, 'rogue');
  g5.rogue.pool = [1, 2, 3, 4, 5];
  g5.rogue.nextDraftAt = 9999;
  g5.board.splice(bot, 3, 5, 5, 5);
  g5.check(); settle(g5);
  assert.equal(g5.rogue.yvonneReady, true);
  g5.board[bot + 6] = 1; g5.frozen[bot + 6] = 1;
  const eBeforeYv = g5.energy;
  g5.meltRandomIce(1);
  assert.equal(g5.rogue.yvonneReady, false);
  assert.equal(g5.energy, eBeforeYv + 1);
  g5.rogue.cards = ['pet_5'];
  g5.board[bot + 5] = 2; g5.frozen[bot + 5] = 1;
  g5.board[bot + 6] = 3; g5.frozen[bot + 6] = 1;
  g5.board.splice(bot, 3, 5, 5, 5);
  g5.check(); settle(g5);
  assert.equal(g5.board[bot + 5], 0);
  assert.equal(g5.board[bot + 6], 0);

  // 6) 诀 (p6): low energy +1/+2; high energy x1.4 score + upgrade clears 2 adjacent
  const g6 = make(106, 'rogue');
  g6.rogue.pool = [1, 2, 3, 6, 7];
  g6.rogue.nextDraftAt = 9999;
  g6.energy = 0;
  g6.board.splice(bot, 3, 6, 6, 6);
  g6.check(); settle(g6);
  assert.equal(g6.energy, 2); // 1 base + 1 innate
  g6.rogue.cards = ['pet_6'];
  g6.energy = 0;
  g6.board.splice(bot, 3, 6, 6, 6);
  g6.check(); settle(g6);
  assert.equal(g6.energy, 3); // 1 base + 2 upgraded
  g6.energy = 5;
  g6.board.splice(bot, 4, 6, 6, 6, 2);
  g6.board[rowStart(6, 9)] = 3;
  g6.check(); settle(g6);
  assert.equal(g6.board[bot + 3], 0);
  assert.equal(g6.board[rowStart(6, 9)], 0);

  // 7) 庄方宜 (p7): base 3 swords -> 3 targets; upgrade 3 swords -> full column (prioritizes overflow, breaks rocks & ice)
  const g7 = make(107, 'rogue');
  g7.rogue.pool = [1, 2, 3, 6, 7];
  g7.rogue.cards = ['pet_7'];
  g7.rogue.nextDraftAt = 9999;
  assert.equal(g7.settings.cap, 9);
  for (let r = 0; r < ROWS; r++) g7.board[rowStart(r, 9) + 8] = (r % 2) + 1;
  g7.board[rowStart(3, 9) + 8] = ROCK; g7.rocks[rowStart(3, 9) + 8] = 2;
  g7.board[rowStart(5, 9) + 8] = 4; g7.frozen[rowStart(5, 9) + 8] = 1;
  g7.rogue.swords = 2;
  g7.board.splice(bot, 3, 7, 7, 7);
  g7.check(); settle(g7);
  for (let r = 0; r < ROWS; r++) assert.equal(g7.board[rowStart(r, 9) + 8], 0);

  // 8) 提弗洛斯 (p8): base -2 flip; upgrade free flip, cannot self-refresh
  const g8 = make(108, 'rogue');
  g8.rogue.pool = [1, 2, 3, 4, 8];
  g8.rogue.nextDraftAt = 9999;
  g8.board.splice(bot, 3, 8, 8, 8);
  g8.check(); settle(g8);
  assert.equal(g8.settings.costs[1], 2);
  g8.rogue.cards = ['pet_8'];
  g8.board.splice(bot, 3, 8, 8, 8);
  g8.check(); settle(g8);
  assert.equal(g8.rogue.freeFlip, 1);
  assert.equal(g8.settings.costs[1], 0);
  g8.skill(2); settle(g8);
  assert.equal(g8.rogue.freeFlip, 0);

  // 9) 管理员 (p9): upgrade 构成序列 copies main matched regular pet to next
  const g9 = make(109, 'rogue');
  g9.rogue.pool = [1, 2, 3, 4, 5];
  g9.rogue.cards = ['wild_contract', 'pet_9'];
  g9.rogue.nextDraftAt = 9999;
  g9.next = 1;
  g9.board.splice(bot, 3, 4, WILD, 4);
  g9.check(); settle(g9);
  assert.equal(g9.next, 4);

  // 10) 别礼 (p10): base absorbs ice -> chill (or 2 groups without ice); upgrade 3 chill clears iciest/densest row
  const g10 = make(110, 'rogue');
  g10.rogue.pool = [1, 2, 3, 4, 10];
  g10.rogue.cards = ['pet_10'];
  g10.rogue.nextDraftAt = 9999;
  g10.board[rowStart(6, 9) + 1] = 2; g10.frozen[rowStart(6, 9) + 1] = 1;
  g10.board[rowStart(6, 9) + 2] = 3; g10.frozen[rowStart(6, 9) + 2] = 1;
  g10.rogue.bieliChill = 2;
  g10.board[bot + 5] = 4; g10.frozen[bot + 5] = 1;
  g10.board.splice(bot, 3, 10, 10, 10);
  g10.check(); settle(g10);
  assert.equal(g10.board[rowStart(6, 9) + 1], 0);
  assert.equal(g10.board[rowStart(6, 9) + 2], 0);

  // 11) 梨诺 (p11): base 2 notes -> +2 energy; upgrade singing (4 drops, 3 waves +1 energy, +2s first red-line)
  const g11 = make(111, 'rogue');
  g11.rogue.pool = [1, 2, 3, 4, 11];
  g11.rogue.cards = ['pet_11'];
  g11.rogue.nextDraftAt = 9999;
  g11.energy = 0;
  g11.board.splice(bot, 3, 11, 11, 11);
  g11.check(); settle(g11);
  assert.equal(g11.rogue.linuoNotes, 1);
  g11.board.splice(bot, 3, 11, 11, 11);
  g11.check(); settle(g11);
  assert.equal(g11.rogue.linuoSingDrops, 4);
  assert.equal(g11.rogue.linuoSingWaves, 3);
  assert.equal(g11.rogue.linuoRescueReady, true);
  assert.equal(g11.energy, 4); // wave 1 (1) + wave 2 (1) + note burst (2)
  // During singing, note stays 0 and next natural wave gives +1 extra energy
  g11.linuoJustStarted = false;
  g11.board.splice(bot, 3, 11, 11, 11);
  g11.check(); settle(g11);
  assert.equal(g11.rogue.linuoNotes, 0);
  assert.equal(g11.energy, 6); // +1 wave + 1 singing bonus
  assert.equal(g11.rogue.linuoSingWaves, 2);
  // First red-line alert gets +2s extra rescue time
  for (let r = 0; r < ROWS; r++) g11.board[rowStart(r, 9) + 8] = (r % 2) + 1;
  g11.check();
  assert.equal(g11.overflowLimit, 7000);
  assert.equal(g11.rogue.linuoRescueReady, false);

  // 12) 陈千语 (p12): innate vertical 3+/4+ (80% score, energy every 2nd pure excl-vert wave);
  //     upgrade 见天河 extends 1 cell up & down for triples & breaks rock
  const g12 = make(112, 'rogue');
  g12.rogue.pool = [1, 2, 3, 4, 12];
  g12.rogue.cards = ['pet_12'];
  g12.rogue.nextDraftAt = 9999;
  g12.energy = 0;
  g12.board[rowStart(2, 9)] = 1;
  g12.board[rowStart(3, 9)] = ROCK; g12.rocks[rowStart(3, 9)] = 2;
  g12.board[rowStart(4, 9)] = 12;
  g12.board[rowStart(5, 9)] = 12;
  g12.board[rowStart(6, 9)] = 12;
  g12.board[rowStart(7, 9)] = 3;
  g12.check(); settle(g12);
  assert.equal(g12.board[rowStart(7, 9)], 1); // rock (r3), 3x12 (r4-6), and bottom 3 (r7) all cleared; r2 '1' dropped to r7!
  assert.equal(g12.board[rowStart(6, 9)], 0);
  assert.equal(g12.board[rowStart(2, 9)], 0);
  assert.equal(g12.energy, 0); // wave 1 pure exclusive vertical gives 0 energy
  assert.equal(g12.rogue.exclVertEnergyTick, 1);

  // Verify pure exclusive vertical base score (80%) & alternating energy + 2-cell extension on 4-match
  const g12b = make(1120, 'rogue');
  g12b.rogue.pool = [1, 2, 3, 4, 12];
  g12b.rogue.cards = [];
  g12b.rogue.nextDraftAt = 9999;
  g12b.energy = 0;
  g12b.board[rowStart(5, 9)] = 12;
  g12b.board[rowStart(6, 9)] = 12;
  g12b.board[rowStart(7, 9)] = 12;
  g12b.check(); settle(g12b);
  assert.equal(g12b.points, Math.round(3 * 0.8)); // 2 < horizontal 3
  assert.equal(g12b.energy, 0);
  g12b.board[rowStart(5, 9)] = 12;
  g12b.board[rowStart(6, 9)] = 12;
  g12b.board[rowStart(7, 9)] = 12;
  g12b.check(); settle(g12b);
  assert.equal(g12b.points, Math.round(3 * 0.8) * 2);
  assert.equal(g12b.energy, 1); // wave 2 pure exclusive vertical grants +1 energy

  const g12c = make(1121, 'rogue');
  g12c.rogue.pool = [1, 2, 3, 4, 12];
  g12c.rogue.cards = ['pet_12'];
  g12c.rogue.nextDraftAt = 9999;
  g12c.board[rowStart(1, 9)] = 2; // 2 cells above r3-r6 -> within the extended reach of a four-match
  g12c.board[rowStart(2, 9)] = 4; // 1 cell above -> cleared
  g12c.board[rowStart(3, 9)] = 12;
  g12c.board[rowStart(4, 9)] = 12;
  g12c.board[rowStart(5, 9)] = 12;
  g12c.board[rowStart(6, 9)] = 12;
  g12c.board[rowStart(7, 9)] = 3; // 1 cell below -> cleared
  g12c.check(); settle(g12c);
  assert.equal(g12c.board[rowStart(7, 9)], 0); // four-match hits two cells above
  assert.equal(g12c.board[rowStart(6, 9)], 0);

  // 13) 佩丽卡 (p13): base conductive mark triggered by adjacent natural match; upgrade chains to 2 nearby
  const g13 = make(113, 'rogue');
  g13.rogue.pool = [1, 2, 3, 4, 13];
  g13.rogue.cards = ['pet_13'];
  g13.rogue.nextDraftAt = 9999;
  g13.board[bot + 6] = 2;
  g13.board[bot + 7] = 3;
  g13.board[bot + 8] = 4;
  g13.marks[bot + 6] = 'conduct';
  g13.board.splice(bot + 3, 3, 1, 1, 1); // adjacent to conduct mark at bot+6!
  g13.check(); settle(g13);
  assert.equal(g13.board[bot + 6], 0);
  assert.equal(g13.board[bot + 7], 0);
  assert.equal(g13.board[bot + 8], 0);
});

test('二阶段双路线纵消、百搭纵消限制、定向训练与纵向突破互斥', () => {
  // Vertical wildcard requires >= 2 eligible regular tiles!
  const b1 = empty(9);
  b1[rowStart(5, 9)] = 12; b1[rowStart(6, 9)] = WILD; b1[rowStart(7, 9)] = 12;
  assert.equal(boardOps.scan(b1, 9, { verticalPets: [12] }).vertical.length, 1);
  const b2 = empty(9);
  b2[rowStart(5, 9)] = 12; b2[rowStart(6, 9)] = WILD; b2[rowStart(7, 9)] = WILD;
  assert.equal(boardOps.scan(b2, 9, { verticalPets: [12] }).vertical.length, 0);
  const b3 = empty(9);
  b3[rowStart(5, 9)] = WILD; b3[rowStart(6, 9)] = WILD; b3[rowStart(7, 9)] = WILD;
  assert.equal(boardOps.scan(b3, 9, { allVertical: true }).vertical.length, 0);
  // Horizontal wildcards remain fully allowed!
  const bh = empty(9);
  bh.splice(rowStart(7, 9), 3, WILD, WILD, WILD);
  assert.equal(boardOps.scan(bh, 9).horizontal.length, 1);

  // focused_vertical grants exclusive vertical up to +2; global_vertical mutually exclusive with slim_squad
  const g = make(201, 'rogue');
  g.rogue.pool = [1, 2, 3, 4, 12];
  g.rogue.nextDraftAt = 9999;
  g.phase = 'draft'; g.rogue.offer = ['focused_vertical'];
  assert.ok(g.chooseCard('focused_vertical', OrbiRogue.pickTargets(g.rogue, 'focused_vertical')[0]));
  assert.equal(g.rogue.trainedVerticalPets.length, 1);
  g.phase = 'draft'; g.rogue.offer = ['focused_vertical'];
  assert.ok(g.chooseCard('focused_vertical', OrbiRogue.pickTargets(g.rogue, 'focused_vertical')[0]));
  assert.equal(g.rogue.trainedVerticalPets.length, 2);
  assert.ok(!OrbiRogue.candidateList(g.rogue, g.settings.rogue).some((c) => c.id === 'focused_vertical'));
  g.phase = 'draft'; g.rogue.offer = ['global_vertical'];
  assert.ok(g.chooseCard('global_vertical'));
  assert.equal(g.settings.rogue.allVertical, true);
  assert.ok(!OrbiRogue.candidateList(g.rogue, g.settings.rogue).some((c) => c.id === 'slim_squad'));

  // Pure global vertical gives 0 base energy, 70% score, half role efficiency
  const gv = make(202, 'rogue');
  gv.rogue.pool = [1, 2, 3, 4, 5];
  gv.rogue.cards = ['global_vertical'];
  gv.rogue.nextDraftAt = 9999;
  gv.energy = 0;
  gv.board[rowStart(5, 9)] = 1;
  gv.board[rowStart(6, 9)] = 1;
  gv.board[rowStart(7, 9)] = 1;
  gv.check(); settle(gv);
  assert.equal(gv.energy, 0);
  assert.equal(gv.points, Math.round(3 * 0.7));
  assert.equal(gv.rogue.swapDiscount, 0); // odd tick skipped (50% efficiency)
  gv.board[rowStart(5, 9)] = 1;
  gv.board[rowStart(6, 9)] = 1;
  gv.board[rowStart(7, 9)] = 1;
  gv.check(); settle(gv);
  assert.equal(gv.rogue.swapDiscount, 1); // even tick procs!
});

test('二阶段环境难度成长、首发阵容保护、岩石障碍与环境事件', () => {
  // Starter squad guard across 100 seeds
  for (let s = 0; s < 100; s++) {
    const g = make(s, 'rogue');
    const pure = g.rogue.pool.filter((p) => OrbiRogue.PURE_SUPPORT_PETS.includes(p)).length;
    const direct = g.rogue.pool.filter((p) => OrbiRogue.DIRECT_CLEAR_PETS.includes(p)).length;
    assert.ok(pure <= 2, 'too many pure supports: ' + g.rogue.pool);
    assert.ok(direct >= 1, 'no direct clear: ' + g.rogue.pool);
  }

  // Dual-metric stage progression
  assert.equal(OrbiRogue.stageFor(0, 0), 0);
  assert.equal(OrbiRogue.stageFor(100, 0), 1);
  assert.equal(OrbiRogue.stageFor(0, 45), 1);
  assert.equal(OrbiRogue.stageFor(0, 140), 3);
  assert.equal(OrbiRogue.stageFor(700, 0), 4);
  assert.equal(OrbiRogue.stageFor(1500, 0), 6);

  const gs = make(301, 'rogue');
  gs.rogue.nextDraftAt = 9999;
  gs.drops = 45;
  gs.syncRogueStage();
  assert.equal(gs.rogue.stage, 1);
  assert.equal(gs.rogue.pool.length, 6);
  gs.points = 1000;
  gs.syncRogueStage();
  assert.equal(gs.rogue.stage, 5);
  assert.equal(gs.rogue.pool.length, 8);
  assert.ok(gs.settings.iceRate >= 0.15);

  // Rocks: cannot match-3, cannot swap, adjacent natural match cracks (2->1) then breaks (1->0), direct clear destroys
  const gr = make(302, 'rogue');
  gr.rogue.nextDraftAt = 9999;
  const bot = rowStart(7, 9);
  gr.board[bot] = 1; gr.board[bot + 1] = 2; // ensure >=2 swappable pets exist
  gr.board[bot + 3] = ROCK; gr.rocks[bot + 3] = 2;
  gr.board[bot + 4] = ROCK; gr.rocks[bot + 4] = 2;
  gr.board[bot + 5] = ROCK; gr.rocks[bot + 5] = 2;
  assert.equal(boardOps.scan(gr.board, 9).horizontal.length, 0);
  const events = [];
  gr.emit = (n) => events.push(n);
  gr.energy = 7;
  gr.skill(1); gr.pick(bot + 3);
  assert.ok(events.includes('rockBlocked'));
  gr.skill(1);
  gr.board.splice(bot, 3, 1, 1, 1);
  gr.check(); settle(gr);
  assert.equal(gr.rocks[bot + 3], 1); // cracked!
  gr.board.splice(bot, 3, 1, 1, 1);
  gr.check(); settle(gr);
  assert.equal(gr.board[bot + 3], 0); // broken!
  // Save & restore validates rocks cleanly
  const snap = gr.snapshot();
  assert.ok(OrbiGame.valid(snap));
  const copy = make();
  assert.ok(copy.restore(snap));
  assert.deepEqual(copy.rocks, gr.rocks);
  snap.rocks[bot + 4] = 0; // mismatch with ROCK tile
  assert.ok(!OrbiGame.valid(snap));

  // Direct clear row destroys intact rock instantly
  gr.board[bot + 4] = ROCK; gr.rocks[bot + 4] = 2;
  gr.energy = 7;
  gr.skill(3); settle(gr);
  assert.equal(gr.board[bot + 4], 0);

  // Environmental events: energy_overload, signal_jam, falling_rock
  const ge = make(303, 'rogue');
  ge.rogue.nextDraftAt = 9999;
  ge.rogue.stage = 4;
  ge.rogue.telegraph = { type: 'energy_overload', dropsLeft: 1 };
  drop(ge, 0, 1);
  assert.equal(ge.rogue.activeEvent.type, 'energy_overload');
  assert.equal(ge.settings.costs[0], 4); // 3 + 1
  ge.rogue.telegraph = { type: 'signal_jam', dropsLeft: 1 };
  ge.rogue.activeEvent = null;
  drop(ge, 1, 2);
  assert.equal(ge.signalJammed, true);
  ge.rogue.activeEvent = null;
  ge.rogue.telegraph = { type: 'falling_rock', dropsLeft: 1, targetCol: 5 };
  drop(ge, 2, 3);
  assert.equal(ge.board[rowStart(7, 9) + 5], ROCK);
});

test('二阶段重力异常：持续 5 投向上投放、红线翻至底部、清顶行、反转技能不耗回合、纵消生效与存档恢复', () => {
  const g = make(401, 'rogue');
  g.rogue.pool = [1, 2, 3, 4, 12];
  g.rogue.nextDraftAt = 9999;
  g.rogue.stage = 4;
  g.board[rowStart(7, 9)] = 1;
  g.board[rowStart(6, 9)] = 2;
  g.rogue.telegraph = { type: 'gravity_anomaly', dropsLeft: 1 };

  // Trigger gravity anomaly with 1 drop -> compacts upward immediately, starts 5-drop upward duration!
  drop(g, 8, 3);
  assert.equal(g.baseGravityUp, true);
  assert.equal(g.rogue.activeEvent.type, 'gravity_anomaly');
  assert.equal(g.rogue.activeEvent.dropsLeft, 5);
  assert.equal(g.board[0], 2); // compacted to top row 0!
  assert.equal(g.board[rowStart(1, 9)], 1);

  // Drops enter from bottom and land upward
  g.current = 12;
  assert.equal(g.landingCell(4), 4);
  drop(g, 4, 12);
  assert.equal(g.board[4], 12);
  assert.equal(g.rogue.activeEvent.dropsLeft, 4);

  // Chen Qianyu vertical matching works under upward gravity!
  g.current = 12;
  drop(g, 4, 12); // row 1 col 4
  assert.equal(g.rogue.activeEvent.dropsLeft, 3);
  drop(g, 4, 12); // row 2 col 4 -> 3-vert clears!
  assert.equal(g.board[4], 0);
  assert.equal(g.rogue.activeEvent.dropsLeft, 2);

  // Skill #2 (Gravity Flip) temporarily compacts downward then restores upward WITHOUT consuming event drops!
  g.energy = 7;
  g.skill(2);
  settle(g);
  assert.equal(g.baseGravityUp, true);
  assert.equal(g.rogue.activeEvent.dropsLeft, 2);
  assert.equal(g.board[0], 2); // still compacted upward after flip returns!

  // Bottom row (row 7) is danger zone during upward gravity!
  for (let r = 0; r < ROWS; r++) g.board[rowStart(r, 9) + 6] = (r % 2) + 1;
  g.check();
  assert.deepEqual(g.overCols(), [6]);
  assert.equal(g.overflowing, true);

  // Save & restore mid-anomaly validates cleanly!
  const snap = g.snapshot();
  assert.ok(OrbiGame.valid(snap));
  const copy = make();
  assert.ok(copy.restore(snap));
  assert.equal(copy.baseGravityUp, true);
  assert.deepEqual(copy.overCols(), [6]);

  // Clear skill clears TOP row (row 0, load-bearing side) during upward gravity!
  g.energy = 7;
  g.skill(3); settle(g);
  assert.equal(g.board[0], 1); // row 0 '2' cleared, row 1 '1' compacted up into row 0!
  assert.equal(g.board[rowStart(1, 9)], 0);
  assert.equal(g.board[rowStart(7, 9) + 6], 0); // compacted upward off bottom danger row!

  // Remaining 2 drops finish the anomaly and restore downward gravity!
  drop(g, 2, 1);
  assert.equal(g.baseGravityUp, true);
  assert.equal(g.rogue.activeEvent.dropsLeft, 1);
  drop(g, 2, 3);
  assert.equal(g.baseGravityUp, false);
  assert.equal(g.rogue.activeEvent, null);
  assert.equal(g.board[rowStart(7, 9) + 2], 3); // compacted back downward!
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

test('零号委托应急护盾（名刀）红线保命重充 & 1500 分通关与无尽模式', () => {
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

  // Reach 1500 points -> triggers Victory phase!
  g.points = 1498;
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
  assert.equal(g.settings.rogue.scoreMult, 1.3);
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

const boardOps = require('../src/board.js');
const registry = require('../src/pets.js');

test('12 位常规伙伴首发及增援，管理员独立，满编不再发增援牌', () => {
  assert.deepEqual(registry.names.slice(10), ['别礼', '梨诺', '陈千语', '佩丽卡']);
  const seen = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const g = make(seed, 'rogue');
    assert.equal(new Set(g.rogue.pool).size, 5);
    g.rogue.pool.forEach(p => seen.add(p));
  }
  assert.deepEqual(seen, new Set(registry.normal));
  assert.equal(seen.size, 12);
  for (const id of ['invite_9', 'invite_01', 'invite_14']) assert.equal(OrbiRogue.getCard(id), null);
  const g = make(4, 'rogue');
  g.rogue.pool = [1, 2, 3, 4, 10];
  for (const id of [11, 12, 13]) {
    const card = 'invite_' + id;
    assert.ok(OrbiRogue.candidateList(g.rogue, g.settings.rogue).some(c => c.id === card));
    g.phase = 'draft';
    g.rogue.offer = [card];
    assert.ok(g.chooseCard(card));
    assert.ok(OrbiGame.valid(g.snapshot()));
  }
  assert.equal(g.rogue.pool.length, 8);
  assert.ok(!g.addRandomStandbyPet());
  assert.ok(!OrbiRogue.candidateList(g.rogue, g.settings.rogue).some(c => c.invitePet));
});

test('旧版 v4 契约轮原样续局，迁移后可确认并再次恢复', () => {
  const snap = require('./rogue-v4.json');
  const g = make();
  assert.ok(g.restore(snap));
  assert.equal(g.phase, 'draft');
  const { version, attachments, ...rest } = g.snapshot();
  assert.equal(version, 5);
  assert.deepEqual({ version: 4, ...rest }, snap);
  assert.ok(attachments.board.every(x => x === null));
  assert.ok(g.chooseCard('invite_7'));
  assert.ok(make().restore(g.snapshot()));
});

test('附着跟随预告、暂存、换位、上下压实和存档，不允许空格、冰封、管理员携带', () => {
  const g = make(2, 'rogue');
  g.rogue.cards = ['hold_slot', 'wild_contract'];
  g.current = 10;
  g.currentAttachment = 'blast';
  g.next = 11;
  g.nextAttachment = 'prism';
  g.board[63] = 12;
  g.board[64] = 13;
  g.attachments[63] = 'lightning';
  assert.ok(g.holdPiece());
  assert.equal(g.holdAttachment, 'blast');
  assert.equal(g.currentAttachment, 'prism');
  g.energy = 7;
  g.skill(1);
  g.pick(63);
  g.pick(64);
  settle(g);
  assert.equal(g.attachments[64], 'lightning');
  g.skill(2);
  g.tick(g.duration);
  assert.equal(g.attachments[1], 'lightning');
  settle(g);
  const snap = g.snapshot();
  const copy = make();
  assert.ok(copy.restore(snap));
  assert.deepEqual(copy.snapshot(), snap);
  for (const id of [0, 9, 99]) {
    snap.board[64] = id;
    assert.ok(!OrbiGame.valid(snap));
  }
  snap.board[64] = 12;
  snap.currentFrozen = true;
  assert.ok(!OrbiGame.valid(snap));
  snap.currentFrozen = false;
  snap.attachments.current = 'invalid';
  assert.ok(!OrbiGame.valid(snap));
  assert.equal(copy.currentAttachment, 'prism');
});

test('按规则开启纵消，换位形成陈千语四连，保留完整方向且交叉点只算一次', () => {
  const g = make(13, 'rogue');
  g.rogue.verticalPets = [12];
  g.energy = 3;
  [36, 54, 63, 64].forEach(i => g.board[i] = 12);
  g.board[45] = 10;
  g.skill(1);
  g.pick(45);
  g.pick(64);
  g.tick(g.duration);
  g.tick(g.duration);
  assert.deepEqual(g.wave.lines.vertical, [[36, 45, 54, 63]]);
  settle(g);
  assert.deepEqual([g.points, g.energy], [3, 0]);
  g.board[54] = g.board[63] = g.board[65] = g.board[56] = 12;
  g.board[55] = g.board[64] = 12;
  g.current = 12;
  const preview = g.previewDrop(1);
  assert.equal(preview.matches.length, 7);
  drop(g, 1);
  assert.equal(g.clearedCount, 11);
  assert.equal(g.points, 10);
  g.board[54] = g.board[63] = g.current = 11;
  assert.equal(g.previewDrop(0).matches.length, 0);
  g.rogue.allVertical = true;
  assert.equal(g.previewDrop(0).matches.length, 3);
  drop(g, 0);
  assert.deepEqual([g.points, g.energy], [12, 1]);
});

test('附着攻击不重复计分或刷新技能，随后自然消除照常计分充能', () => {
  const g = make(10, 'rogue');
  const events = [];
  g.emit = (name, data) => { if (name === 'wave') events.push(data.effectSource); };
  g.rogue.cards = ['heat_sweep', 'pet_7', 'ice_contract'];
  g.board[63] = g.board[64] = 7;
  g.board[54] = g.board[55] = 7;
  g.board[45] = g.board[46] = g.board[65] = 10;
  g.frozen[63] = 1;
  g.currentAttachment = 'blast';
  drop(g, 2, 7);
  assert.deepEqual(events, ['attachment']);
  assert.equal(g.energy, 0);
  assert.equal(g.rogue.swords, 0);
  assert.equal(g.clearedCount, 5);
  assert.equal(g.points, 3); // 5 direct hits at half value, rounded up once.
  const h = make(18, 'rogue');
  h.board[63] = h.board[64] = 11;
  h.board[65] = 7;
  h.currentAttachment = 'lightning';
  drop(h, 2, 11);
  assert.deepEqual([h.points, h.energy, h.clearedCount], [4, 1, 4]);
  assert.ok(h.attachments.every(a => a === null));
});

test('边角爆破不跨行，冰霜十字、棱镜变色和引力预览与落点一致', () => {
  const b = Array(72).fill(1);
  assert.deepEqual(new Set(boardOps.landing(b, 9, 63, 'blast').hits), new Set([54, 55, 63, 64]));
  assert.deepEqual(new Set(boardOps.landing(b, 9, 10, 'frost').hits), new Set([1, 9, 10, 11, 19]));
  for (const kind of ['prism', 'gravity']) {
    const g = make(12, 'rogue');
    g.board[63] = g.board[kind === 'prism' ? 64 : 68] = 10;
    g.current = kind === 'prism' ? 11 : 10;
    g.currentAttachment = kind;
    const saved = g.snapshot();
    assert.equal(g.previewDrop(2).matches.length, 3);
    assert.deepEqual(g.snapshot(), saved);
    drop(g, 2);
    assert.equal(g.clearedCount, 3);
  }
});

test('三阶段附着卡解锁、15% 共享概率上限、熔毁/雷暴/二次点火与机制卡', () => {
  const g = make(501, 'rogue');
  g.rogue.cards = ['attach_blast', 'attach_lightning', 'attach_prism', 'attach_frost', 'attach_gravity'];
  g.rogue.nextDraftAt = 9999;
  const m = g.settings.rogue;
  assert.ok(m.totalAttachRate <= 0.1500001 && m.totalAttachRate > 0.14);
  const sumRates = Object.values(m.attachRates).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumRates - m.totalAttachRate) < 1e-9);
  assert.equal(m.cap, 6); // 7 - 1 (attach_blast)

  // Naturally rolled attachments only spawn on normal unfrozen tiles (never WILD or frozen)
  let attached = 0;
  for (let i = 0; i < 600; i++) {
    const p = g.rollPiece();
    if (p.attachment) {
      attached++;
      assert.ok(p.type !== WILD && !p.frozen);
      assert.ok(boardOps.attachments.includes(p.attachment));
    }
  }
  assert.ok(attached >= 40 && attached <= 140, 'unexpected attach count: ' + attached);

  // Expanded blast (meltdown_protocol) hits distance-2 orthogonal cells +8 pts; secondary_ignition adds follow-up cross!
  const b = Array(72).fill(1);
  const expHits = boardOps.landing(b, 9, 40, 'blast', false, {}, { blastExpanded: true }).hits;
  for (const idx of [22, 38, 42, 58]) assert.ok(expHits.includes(idx));
  const lHits = boardOps.landing(b, 9, 4, 'lightning', false, {}, { lightningRange: 6 }).hits;
  assert.equal(lHits.length, 6);

  const gm = make(502, 'rogue');
  gm.rogue.cards = ['attach_blast', 'meltdown_protocol', 'secondary_ignition'];
  gm.rogue.nextDraftAt = 9999;
  gm.board[rowStart(6, 9) + 4] = 1;
  gm.board[rowStart(7, 9) + 2] = 2;
  gm.currentAttachment = 'blast';
  drop(gm, 4, 3);
  assert.ok(gm.points >= 8); // meltdown_protocol +8 + blast hits

  // Storm protocol gives full score +4 for lightning role/attachment hits
  const gs = make(503, 'rogue');
  gs.rogue.pool = [1, 2, 3, 4, 7];
  gs.rogue.cards = ['attach_lightning', 'storm_protocol'];
  gs.rogue.nextDraftAt = 9999;
  gs.board[rowStart(7, 9) + 4] = 1;
  gs.board[rowStart(6, 9) + 4] = 2;
  gs.currentAttachment = 'lightning';
  drop(gs, 4, 3);
  assert.equal(gs.points, 2 + 4); // full length 2 + 4 storm boost

  // Overload core bursts on full-energy skill and drains energy to 0
  const go = make(504, 'rogue');
  go.rogue.cards = ['overload_core'];
  go.rogue.nextDraftAt = 9999;
  go.board[rowStart(7, 9)] = 1; go.board[rowStart(7, 9) + 1] = 2;
  go.board[rowStart(7, 9) + 4] = ROCK; go.rocks[rowStart(7, 9) + 4] = 2;
  go.energy = go.settings.cap;
  go.skill(1); go.pick(rowStart(7, 9)); go.pick(rowStart(7, 9) + 1); settle(go);
  assert.equal(go.energy, 0);
  assert.ok(go.points >= 12);

  // Emergency repair breaks 1 rock (+3 pts) every 6 drops
  const gr = make(505, 'rogue');
  gr.rogue.cards = ['emergency_repair'];
  gr.rogue.nextDraftAt = 9999;
  gr.rogue.repairDrops = 5;
  gr.board[rowStart(7, 9) + 8] = ROCK; gr.rocks[rowStart(7, 9) + 8] = 2;
  drop(gr, 0, 1);
  assert.equal(gr.board[rowStart(7, 9) + 8], 0);
  assert.equal(gr.points, 3);

  // Cross resonance triggers 3x3 blast on horizontal+vertical intersection
  const gc = make(506, 'rogue');
  gc.rogue.pool = [1, 2, 3, 4, 12];
  gc.rogue.cards = ['cross_resonance'];
  gc.rogue.nextDraftAt = 9999;
  gc.board[rowStart(7, 9) + 4] = 12; gc.board[rowStart(6, 9) + 4] = 12;
  gc.board[rowStart(7, 9) + 3] = 2; gc.board[rowStart(6, 9) + 3] = 3; gc.board[rowStart(5, 9) + 3] = 12;
  gc.board[rowStart(7, 9) + 5] = 3; gc.board[rowStart(6, 9) + 5] = 2; gc.board[rowStart(5, 9) + 5] = 12;
  gc.current = 12;
  drop(gc, 4, 12);
  assert.equal(gc.board[rowStart(6, 9) + 3], 0); // blasted by cross resonance!
  assert.equal(gc.board[rowStart(6, 9) + 5], 0);
});

test('三阶段改变打法契约互斥：极限压缩、失重领域、孤注一掷、极寒领域', () => {
  // 1) extreme_compress removes 2 pets (min 4) and disables Hold
  const ge = make(601, 'rogue');
  ge.rogue.pool = [1, 2, 3, 4, 5, 6];
  ge.rogue.cards = ['hold_slot'];
  ge.rogue.nextDraftAt = 9999;
  ge.hold = 1;
  ge.phase = 'draft'; ge.rogue.offer = ['extreme_compress'];
  assert.ok(ge.chooseCard('extreme_compress'));
  assert.equal(ge.rogue.pool.length, 4);
  assert.equal(ge.settings.hold, false);
  assert.equal(ge.hold, 0);
  assert.ok(!OrbiRogue.candidateList(ge.rogue, ge.settings.rogue).some((c) => c.id === 'hold_warm'));

  // 2) zero_g_domain disables Clear skill, reduces Flip cost by 2, refunds 1 energy, x2.2 score
  const gz = make(602, 'rogue');
  gz.rogue.cards = ['zero_g_domain'];
  gz.rogue.nextDraftAt = 9999;
  assert.equal(gz.settings.disabledSkills[2], true);
  assert.equal(gz.settings.costs[1], 2);
  assert.ok(!OrbiRogue.candidateList(gz.rogue, gz.settings.rogue).some((c) => c.id === 'double_sweep' || c.id === 'heat_sweep'));
  gz.energy = 2;
  gz.skill(2); settle(gz);
  assert.equal(gz.energy, 1); // 2 - 2 + 1 refund

  // 3) all_in_sweep clears 3 rows and disables Swap & Flip
  const ga = make(603, 'rogue');
  ga.rogue.cards = ['all_in_sweep'];
  ga.rogue.nextDraftAt = 9999;
  assert.deepEqual(ga.settings.disabledSkills, [true, true, false]);
  assert.ok(!OrbiRogue.candidateList(ga.rogue, ga.settings.rogue).some((c) => c.id === 'nimble_swap' || c.id === 'zero_g_party'));
  ga.board[rowStart(5, 9)] = 1;
  ga.board[rowStart(6, 9)] = 2;
  ga.board[rowStart(7, 9)] = 3;
  ga.energy = ga.settings.costs[2];
  ga.skill(3); settle(ga);
  assert.equal(ga.board[rowStart(5, 9)], 0);
  assert.equal(ga.board[rowStart(6, 9)], 0);
  assert.equal(ga.board[rowStart(7, 9)], 0);

  // 4) permafrost_domain enforces >= 24% iceRate and shocks on 2+ ice breaks
  const gp = make(604, 'rogue');
  gp.rogue.cards = ['permafrost_domain'];
  gp.rogue.nextDraftAt = 9999;
  assert.ok(gp.settings.iceRate >= 0.24);
  gp.board[rowStart(7, 9) + 6] = 2;
  gp.board[rowStart(6, 9) + 6] = 3;
  gp.board[rowStart(7, 9)] = 1; gp.frozen[rowStart(7, 9)] = 1;
  gp.board[rowStart(7, 9) + 1] = 1; gp.frozen[rowStart(7, 9) + 1] = 1;
  gp.board[rowStart(7, 9) + 2] = 1;
  gp.check(); settle(gp);
  assert.equal(gp.board[rowStart(6, 9) + 6], 0); // permafrost shock hit highest column tip!
});

test('三阶段全部 13 项传奇进化前置校验、关键触发与智能选牌流派分析', () => {
  const bot = rowStart(7, 9);

  // Verify all 13 evolutions unlock only when prerequisites are met
  for (const evo of OrbiRogue.EVOLUTION_CARDS) {
    const g = make(700, 'rogue');
    g.rogue.cards = [evo.requires[0]];
    assert.equal(OrbiRogue.evolutionReady(evo, g.rogue.cards), false, evo.id + ' should not be ready');
    g.rogue.cards = [...evo.requires];
    assert.equal(OrbiRogue.evolutionReady(evo, g.rogue.cards), true, evo.id + ' should be ready');
  }
  // evo_12 strictly requires pet_12 + focused_vertical (per original Section 9)
  assert.equal(OrbiRogue.evolutionReady(OrbiRogue.getCard('evo_12'), ['pet_12', 'global_vertical']), false);

  // Evo 1: 墨魂映照 converts a tile on free swap natural match
  const g1 = make(701, 'rogue');
  g1.rogue.pool = [1, 2, 3, 4, 5];
  g1.rogue.cards = ['pet_1', 'swap_master', 'evo_1'];
  g1.rogue.nextDraftAt = 9999;
  g1.rogue.freeSwap = 1;
  g1.board.splice(bot, 4, 2, 2, 3, 2);
  g1.board[bot + 7] = 4;
  g1.skill(1); g1.pick(bot + 2); g1.pick(bot + 3); settle(g1);
  assert.equal(g1.board[bot + 7], 2);

  // Evo 3: 黄昏余烬 blasts 3x3 after dusk
  const g3 = make(703, 'rogue');
  g3.rogue.pool = [1, 2, 3, 4, 5];
  g3.rogue.cards = ['pet_3', 'attach_blast', 'evo_3'];
  g3.rogue.nextDraftAt = 9999;
  g3.rogue.laevCount = 3;
  g3.board[bot + 6] = 1; g3.board[bot + 7] = 2; g3.board[bot + 8] = 4;
  g3.board.splice(bot, 3, 3, 3, 3);
  g3.check(); settle(g3);
  assert.equal(g3.board[bot + 7], 0);

  // Evo 4: 大当家盯着呢！auto-tornado rescues overflowing col (15-drop cooldown)
  const g4 = make(704, 'rogue');
  g4.rogue.pool = [1, 2, 3, 4, 5];
  g4.rogue.cards = ['pet_4', 'aegis_shield', 'evo_4'];
  g4.rogue.nextDraftAt = 9999;
  for (let r = 0; r < ROWS; r++) g4.board[rowStart(r, 9) + 8] = (r % 2) + 1;
  g4.check(); settle(g4);
  assert.equal(g4.board[8], 0);
  assert.equal(g4.rogue.evo4Cooldown, 15);

  // Evo 5: 速冻仔 gives frost attachment every 6 ice breaks
  const g5 = make(705, 'rogue');
  g5.rogue.pool = [1, 2, 3, 4, 5];
  g5.rogue.cards = ['pet_5', 'attach_frost', 'evo_5'];
  g5.rogue.nextDraftAt = 9999;
  g5.next = 2; g5.nextFrozen = false; g5.nextAttachment = null;
  g5.applyIceBreakRewards(6);
  assert.equal(g5.nextAttachment, 'frost');

  // Evo 7: 天理合真 hits adjacent columns alongside main golden lightning column
  const g7 = make(707, 'rogue');
  g7.rogue.pool = [1, 2, 3, 4, 7];
  g7.rogue.cards = ['pet_7', 'attach_lightning', 'evo_7'];
  g7.rogue.nextDraftAt = 9999;
  for (let r = 0; r < ROWS; r++) g7.board[rowStart(r, 9) + 7] = (r % 2) + 1;
  g7.board[rowStart(6, 9) + 6] = 4;
  g7.board[rowStart(6, 9) + 8] = 5;
  g7.rogue.swords = 2;
  g7.board.splice(bot, 3, 7, 7, 7);
  g7.check(); settle(g7);
  assert.equal(g7.board[rowStart(6, 9) + 6], 0);
  assert.equal(g7.board[rowStart(6, 9) + 8], 0);

  // Evo 11: 安可演出 extends singing by +2 drops & +2 waves on 3 combo (once)
  const g11 = make(711, 'rogue');
  g11.rogue.pool = [1, 2, 3, 4, 11];
  g11.rogue.cards = ['pet_11', 'combo_score', 'evo_11'];
  g11.rogue.nextDraftAt = 9999;
  g11.rogue.linuoSingDrops = 2;
  g11.rogue.linuoSingWaves = 1;
  g11.combo = 2;
  g11.board.splice(bot, 3, 1, 1, 1);
  g11.check(); settle(g11);
  assert.equal(g11.rogue.linuoExtended, true);
  assert.equal(g11.rogue.linuoSingDrops, 4);
  assert.equal(g11.rogue.linuoSingWaves, 2); // 1 - 1 wave + 2 encore!

  // Evo 12: 冽风霜 accumulates three charges, four-match counts twice
  const g12 = make(712, 'rogue');
  g12.rogue.pool = [1, 2, 3, 4, 12];
  g12.rogue.cards = ['pet_12', 'focused_vertical', 'evo_12'];
  g12.rogue.nextDraftAt = 9999;
  g12.board[rowStart(5, 9) + 4] = 12;
  g12.board[rowStart(6, 9) + 4] = 12;
  g12.board[rowStart(7, 9) + 4] = 12;
  g12.board[rowStart(7, 9) + 2] = 4; g12.board[rowStart(6, 9) + 2] = 2;
  g12.board[rowStart(7, 9) + 6] = 4; g12.board[rowStart(6, 9) + 6] = 3;
  g12.check(); settle(g12);
  // 3-match must NOT trigger cross slash (side tiles stay supported at row 6)
  assert.equal(g12.board[rowStart(6, 9) + 2], 2);
  assert.equal(g12.board[rowStart(6, 9) + 6], 3);
  assert.equal(g12.rogue.evo12VertCount, 1);
  // 4-match completes the meter for a cross slash (midR = floor((4+7)/2) = 5)
  g12.board[rowStart(4, 9) + 4] = 12;
  g12.board[rowStart(5, 9) + 4] = 12;
  g12.board[rowStart(6, 9) + 4] = 12;
  g12.board[rowStart(7, 9) + 4] = 12;
  g12.board[rowStart(6, 9) + 2] = 1; g12.board[rowStart(5, 9) + 2] = 2;
  g12.board[rowStart(6, 9) + 6] = 1; g12.board[rowStart(5, 9) + 6] = 3;
  g12.check(); settle(g12);
  assert.equal(g12.board[rowStart(5, 9) + 2], 0);
  assert.equal(g12.board[rowStart(5, 9) + 6], 0);
  assert.equal(g12.board[rowStart(6, 9) + 2], 1);
  assert.equal(g12.board[rowStart(6, 9) + 6], 1);

  // Evo 13: 循环协议 chains to 4 targets + grants +1 sword to Zhuang Fangyi
  const g13 = make(713, 'rogue');
  g13.rogue.pool = [1, 2, 7, 4, 13];
  g13.rogue.cards = ['pet_13', 'super_cap', 'evo_13'];
  g13.rogue.nextDraftAt = 9999;
  g13.board[bot + 5] = 2; g13.marks[bot + 5] = 'conduct';
  g13.board[bot + 6] = 3; g13.board[bot + 7] = 4; g13.board[bot + 8] = 5;
  g13.board.splice(bot + 2, 3, 1, 1, 1);
  g13.check(); settle(g13);
  assert.equal(g13.board[bot + 8], 0);
  assert.equal(g13.rogue.swords, 1);

  // Archetype analysis & round-10 guaranteed ready evolution offer
  const ga = make(799, 'rogue');
  ga.rogue.pool = [1, 2, 3, 7, 13];
  ga.rogue.cards = ['pet_7', 'attach_lightning'];
  const analysis = OrbiRogue.analyzeBuild(ga.rogue);
  assert.equal(analysis.primary.id, 'thunder');
  assert.ok(analysis.readyEvolutions.some((e) => e.id === 'evo_7'));
  const syn = OrbiRogue.cardSynergies(ga.rogue, 'evo_7');
  assert.ok(syn.recipeLine.includes('庄方宜'));
  ga.rogue.draftCount = 9; // round 10
  const offer10 = OrbiRogue.rollOffer(ga.rogue, () => ga.rand());
  assert.ok(offer10.offer.includes('evo_7'));
  // Round 2 guarantees a pet upgrade card
  const gb = make(800, 'rogue');
  gb.rogue.draftCount = 1;
  const offer2 = OrbiRogue.rollOffer(gb.rogue, () => gb.rand());
  assert.ok(offer2.offer.some((id) => OrbiRogue.getCard(id).cat === 'pet'));
});

test('四阶段语音系统：13 角色 129 条音频清单完整、优先级抢占、冷却与 BGM 压低', () => {
  const voiceDir = path.resolve(__dirname, '../assets/voices');
  assert.equal(Object.keys(OrbiVoices.CATALOG).length, 13);
  let totalClips = 0;
  for (let id = 1; id <= 13; id++) {
    const entry = OrbiVoices.CATALOG[String(id)];
    assert.ok(entry && entry.clips, 'missing catalog entry ' + id);
    for (const cat of ['enter', 'skill', 'ult', 'special']) {
      assert.ok(entry.clips[cat].length >= 1, `p${id} missing ${cat}`);
      for (const clip of entry.clips[cat]) {
        const fp = path.join(voiceDir, clip.file);
        assert.ok(fs.existsSync(fp) && fs.statSync(fp).size > 1000, 'missing audio file ' + fp);
        totalClips++;
      }
    }
  }
  assert.equal(totalClips, 129);

  // Mock audio lifecycle
  let clock = 10000;
  let enabled = true;
  let ducks = 0;
  let unducks = 0;
  const created = [];
  const player = OrbiVoices.createPlayer({
    isEnabled: () => enabled,
    getVolume: () => 0.8,
    onDuck: () => ducks++,
    onUnduck: () => unducks++,
    now: () => clock,
    createAudio: (src) => {
      const listeners = {};
      const a = {
        src, volume: 1, currentTime: 0, paused: true,
        addEventListener: (ev, fn) => { listeners[ev] = fn; },
        removeEventListener: (ev) => { delete listeners[ev]; },
        play: () => { a.paused = false; return Promise.resolve(); },
        pause: () => { a.paused = true; },
        _end: () => listeners.ended?.(),
      };
      created.push(a);
      return a;
    },
  });

  // Disabled -> no-op for play(), allowed for preview()
  enabled = false;
  assert.equal(player.play(7, 'ult'), null);
  assert.ok(player.preview(7, 'ult', 0));
  assert.equal(ducks, 1);
  player.stop();
  assert.equal(unducks, 1);

  // Skill plays, lower/same priority skipped while active, ult preempts skill without unduck flicker
  enabled = true;
  const r1 = player.play(7, 'skill');
  assert.ok(r1);
  assert.equal(player.play(3, 'skill'), null);
  const r2 = player.play(7, 'ult');
  assert.ok(r2);
  assert.equal(ducks, 2); // did not unduck+reduck on preemption
  assert.equal(unducks, 1);
  created[created.length - 1]._end();
  assert.equal(unducks, 2);
  assert.equal(player.isPlaying(), false);

  // Cooldowns: global 1.6s, per-pet 6s (preview bypasses cooldown)
  clock += 500;
  assert.equal(player.play(3, 'skill'), null);
  clock += 2000;
  assert.ok(player.play(3, 'skill'));
  created[created.length - 1]._end();
  clock += 2000;
  assert.equal(player.play(3, 'skill'), null); // per-pet cooldown still active
  assert.ok(player.preview(3, 'skill'));
  player.stop();
});

test('四阶段图鉴系统：角色/卡牌/流派统计、首提附着、防脏数据与无永久数值加成', () => {
  const st = OrbiCodex.normalize({
    pets: { 1: { seen: true, cleared: -5, ults: 'bad' } },
    cards: { nonexistent_card: { seen: true, picked: 9 }, pet_7: { seen: true, picked: 2 } },
    archetypes: { bogus: { wins: 3 }, thunder: { wins: 1, bestScore: 1550 } },
    seenAttachTips: { blast: true, fake: true },
  });
  assert.equal(st.pets['1'].seen, true);
  assert.equal(st.pets['1'].cleared, 0);
  assert.equal(st.pets['1'].ults, 0);
  assert.equal(st.cards.nonexistent_card, undefined);
  assert.equal(st.cards.pet_7.picked, 2);
  assert.equal(st.archetypes.bogus, undefined);
  assert.equal(st.archetypes.thunder.wins, 1);
  assert.equal(st.seenAttachTips.fake, undefined);

  OrbiCodex.recordSquad(st, [1, 2, 7, 12, 13], true);
  OrbiCodex.recordWave(st, { 7: 3, 13: 3 }, 120);
  OrbiCodex.recordRoleProc(st, 7);
  OrbiCodex.recordCardOffer(st, ['pet_7', 'attach_lightning', 'invite_4']);
  OrbiCodex.recordCardPick(st, 'attach_lightning');
  assert.equal(OrbiCodex.markAttachTip(st, 'lightning'), true);
  assert.equal(OrbiCodex.markAttachTip(st, 'lightning'), false);

  const g = make(901, 'rogue');
  g.rogue.pool = [1, 2, 7, 12, 13];
  g.rogue.cards = ['pet_7', 'attach_lightning', 'wild_contract'];
  OrbiCodex.recordRunEnd(st, g.rogue, 1620, false, OrbiRogue.analyzeBuild(g.rogue));
  assert.equal(st.pets['7'].bestRunScore, 1620);
  assert.equal(st.pets['7'].wins, 0);

  OrbiCodex.recordRunEnd(st, g.rogue, 1680, true, OrbiRogue.analyzeBuild(g.rogue));
  assert.equal(st.pets['7'].wins, 1);
  assert.equal(st.pets['9'].wins, 1);
  assert.equal(st.cards.pet_7.wins, 1);
  assert.equal(st.archetypes.thunder.wins, 2);
  assert.equal(st.archetypes.thunder.bestScore, 1680);

  const sum = OrbiCodex.summary(st);
  assert.equal(sum.petsUnlocked, 6);
  assert.equal(sum.petsTotal, 13);
  assert.equal(sum.cardsTotal, OrbiRogue.STATIC_CARDS.length + 12);
  assert.equal(sum.archetypesWon, 1);
});

test('四阶段 10 项新成就与遥测触发：仅零号委托生效且进度准确', () => {
  const state = OrbiAchievements.normalize(null);
  const gr = make(950, 'rogue');
  gr.freeFlipsUsed = 5;

  const r1 = OrbiAchievements.evaluate(state, 'roleEffect', { kind: 'pet7_col', clearedInMainCol: 8 }, gr, 1000).map((a) => a.id);
  assert.ok(r1.includes('rogue_thunder_col'));
  assert.ok(r1.includes('rogue_full_col'));
  assert.ok(OrbiAchievements.evaluate(state, 'roleEffect', { kind: 'pet3_dusk', targets: [0, 1, 2, 3, 4, 5, 6, 7] }, gr, 1001).some((a) => a.id === 'rogue_dusk_8'));
  assert.ok(OrbiAchievements.evaluate(state, 'rogueProc', { id: 'evo_11' }, gr, 1002).some((a) => a.id === 'rogue_encore'));
  assert.ok(OrbiAchievements.evaluate(state, 'blastProc', 3, gr, 1003).some((a) => a.id === 'rogue_blast_3'));

  const wIds = OrbiAchievements.evaluate(
    state,
    'wave',
    { removedCount: 5, combo: 3, direct: false, hasIntersection: true, actionFreeTag: 'freeSwap', countsByPet: { 12: 5 } },
    gr,
    1004,
  ).map((a) => a.id);
  assert.ok(wIds.includes('rogue_cross_match'));
  assert.ok(wIds.includes('rogue_ink_combo_3'));
  assert.ok(wIds.includes('rogue_free_flips_5'));

  const cIds = OrbiAchievements.evaluate(state, 'codex', { petsUnlocked: 13, archetypesWon: 5 }, gr, 1005).map((a) => a.id);
  assert.ok(cIds.includes('codex_all_pets'));
  assert.ok(cIds.includes('codex_5_archs'));
  assert.deepEqual(OrbiAchievements.progress(state, OrbiAchievements.BY_ID.codex_all_pets), { current: 13, target: 13 });
  assert.deepEqual(OrbiAchievements.progress(state, OrbiAchievements.BY_ID.codex_5_archs), { current: 5, target: 5 });

  // Non-rogue classic mode never triggers rogue_free_flips_5
  const state2 = OrbiAchievements.normalize(null);
  const gc = make(951, 'classic');
  gc.freeFlipsUsed = 9;
  assert.equal(OrbiAchievements.evaluate(state2, 'score', [0, 1, 2], gc, 1006).some((a) => a.id === 'rogue_free_flips_5'), false);

  // Real OrbiGame telemetry: cross intersection + countsByPet
  const evs = [];
  const gt = new OrbiGame((n, v) => evs.push([n, v]), 952, 'rogue');
  gt.reset('aim', 'rogue', 952);
  gt.rogue.pool = [1, 2, 3, 4, 12];
  gt.rogue.nextDraftAt = 9999;
  gt.board[rowStart(7, 9) + 4] = 12; gt.board[rowStart(6, 9) + 4] = 12;
  gt.board[rowStart(7, 9) + 3] = 2; gt.board[rowStart(6, 9) + 3] = 3; gt.board[rowStart(5, 9) + 3] = 12;
  gt.board[rowStart(7, 9) + 5] = 3; gt.board[rowStart(6, 9) + 5] = 2; gt.board[rowStart(5, 9) + 5] = 12;
  gt.current = 12;
  drop(gt, 4, 12);
  const waveEv = evs.find(([n]) => n === 'wave')?.[1];
  assert.ok(waveEv && waveEv.hasIntersection === true);
  assert.equal(waveEv.countsByPet[12], 5);
});

test('五阶段蒙特卡洛模拟器健康度、确定性复现与增援牌流派分析回归', () => {
  const OrbiSim = require('../tools/simulate.js');
  // Regression for real crash bug found by Monte Carlo: invite_<id> cards have no arch
  const gi = make(990, 'rogue');
  gi.rogue.pool = [1, 2, 3, 4, 5, 6];
  gi.rogue.cards = ['invite_6'];
  const an = OrbiRogue.analyzeBuild(gi.rogue);
  assert.ok(an.primary && OrbiRogue.ARCHETYPES[an.primary.id]);
  assert.ok(an.tags.every((t) => !!t && !!OrbiRogue.ARCHETYPES[t.id]));
  assert.ok(OrbiRogue.rollOffer(gi.rogue, () => gi.rand()).offer.length >= 3);

  // Determinism & zero stalls across all 4 AI profiles
  for (const tier of OrbiSim.TIER_ORDER) {
    const r1 = OrbiSim.runGame(12345, tier);
    const r2 = OrbiSim.runGame(12345, tier);
    assert.equal(r1.stalled, false, tier + ' stalled');
    assert.equal(r1.points, r2.points);
    assert.equal(r1.drops, r2.drops);
    assert.equal(r1.won, r2.won);
    assert.ok(Number.isFinite(r1.points) && r1.drops >= 0);
  }
});

test('纵向突破每波最多耗一次，横消补充，次数用尽仍能专属纵消与存档', () => {
  const g = make(81, 'rogue');
  g.rogue.pool = [1, 2, 3, 4, 12];
  g.rogue.nextDraftAt = 99999;
  g.rogue.offer = ['global_vertical'];
  g.phase = 'draft';
  for (let i = 45; i <= 63; i += 9) {
    g.board[i] = 1;
    g.board[i + 1] = 2;
  }
  assert.ok(g.chooseCard('global_vertical'));
  assert.equal(g.phase, 'flash');
  settle(g);
  assert.equal(g.settings.rogue.verticalCharges, 1);
  assert.ok(OrbiGame.valid(g.snapshot()));
  g.board[45] = g.board[54] = g.board[63] = 1;
  g.check(); settle(g);
  assert.equal(g.settings.rogue.verticalCharges, 0);
  g.board[54] = g.board[63] = g.current = 1;
  assert.deepEqual(g.previewDrop(0).matches, []);
  drop(g, 0);
  const copy = make();
  assert.ok(copy.restore(g.snapshot()));
  copy.board[55] = copy.board[64] = copy.current = 12;
  assert.equal(copy.previewDrop(1).matches.length, 3);
  drop(copy, 1);
  assert.equal(copy.rogue.verticalCharges, 0);
  assert.equal(copy.board[63], 1);
  copy.board[66] = copy.board[67] = 3;
  drop(copy, 5, 3);
  assert.ok(copy.board.every(x => !x));
  assert.equal(copy.rogue.verticalCharges, 0);
  copy.board[66] = copy.board[67] = 3;
  drop(copy, 5, 3);
  assert.equal(copy.rogue.verticalCharges, 1);
  copy.board[54] = copy.board[63] = copy.board[46] = copy.board[47] = 1;
  copy.current = 1;
  drop(copy, 0);
  assert.equal(copy.rogue.verticalCharges, 1);
  assert.equal(OrbiGame.valid({ ...copy.snapshot(), rogue: { ...copy.rogue, verticalCharges: 3 } }), false);
});

test('过载首次预告与续局一致，隆起不覆盖满列，红线在动画结束后计时', () => {
  const g = make(86, 'rogue');
  assert.equal(OrbiRogue.stageFor(1499, 800), 5);
  assert.equal(OrbiRogue.stageFor(1500, 100), 6);
  g.rogue.stage = 4;
  g.rogue.rockCooldown = 100;
  g.rogue.nextDraftAt = 9999;
  drop(g, 8, 2);
  const snap = g.snapshot();
  assert.equal(snap.rogue.telegraph.type, 'uplift');
  assert.equal(snap.rogue.telegraph.columns.length, 3);
  assert.equal(snap.rogue.telegraph.dropsLeft, 3);
  const copy = make();
  assert.ok(copy.restore(snap));
  snap.rogue.telegraph.columns = [0, 0];
  assert.ok(!OrbiGame.valid(snap));
  const [a, b, c] = copy.rogue.telegraph.columns;
  for (let r = 0; r < ROWS; r++) {
    copy.board[r * 9 + a] = 1;
    if (r) copy.board[r * 9 + b] = 2;
  }
  copy.board[63 + c] = 4;
  copy.frozen[63 + c] = 1;
  copy.marks[63 + c] = 'conduct';
  const other = [0,1,2,3,4,5,6,7].find(i => ![a,b,c].includes(i));
  drop(copy, other, 5); drop(copy, other, 1);
  copy.tick(1500);
  const remaining = copy.overflowRemaining;
  copy.current = 5;
  copy.drop(other);
  copy.tick(copy.duration);
  copy.tick(copy.duration);
  assert.equal(copy.phase, 'settle');
  assert.equal(copy.overflowRemaining, remaining);
  settle(copy);
  assert.equal(copy.overflowRemaining, remaining);
  assert.equal(copy.board[63 + a], 1);
  assert.equal(copy.board[b], 2);
  assert.equal(copy.board[63 + b], ROCK);
  assert.equal(copy.rocks[63 + b], 2);
  assert.equal(copy.frozen[54 + c], 1);
  assert.equal(copy.marks[54 + c], 'conduct');
  assert.ok(OrbiGame.valid(copy.snapshot()));
});

test('能源封锁只暂停基础回能，霜线压境选最高三个有效列', () => {
  const g = make(88, 'rogue');
  Object.assign(g.rogue, { stage: 4, rockCooldown: 100, nextDraftAt: 99999,
    telegraph: { type: 'power_cut', dropsLeft: 1 }, cards: ['long_run'] });
  drop(g, 8, 1);
  g.board.splice(63, 3, 1, 1, 1);
  drop(g, 3, 1);
  assert.equal(g.energy, 1);
  assert.equal(g.rogue.activeEvent.dropsLeft, 3);
  assert.equal(g.nextAttachment, 'blast');
  assert.ok(make().restore(g.snapshot()));
  g.nextAttachment = null; // isolate frost targeting from the newly granted blast
  drop(g, 4, 2); drop(g, 5, 1); drop(g, 6, 2);
  assert.equal(g.rogue.activeEvent, null);
  g.rogue.telegraph = { type: 'frost_front', dropsLeft: 1 };
  drop(g, 8, 3);
  assert.equal(g.frozen.filter(Boolean).length, 3);
  assert.equal(g.frozen[62], 1);
});

test('角色标记和已开裂岩石随补位与反转移动，别礼无冰每两组积一层寒意', () => {
  const g = make(90, 'rogue');
  g.rogue.pool = [1, 2, 3, 4, 10];
  g.rogue.nextDraftAt = 99999;
  g.board[54] = ROCK;
  g.rocks[54] = 1;
  g.board[55] = 2;
  g.marks[55] = 'wolf';
  g.settle(); settle(g);
  assert.equal(g.rocks[63], 1);
  assert.equal(g.marks[64], 'wolf');
  g.energy = 5;
  g.skill(2); g.tick(g.duration);
  assert.equal(g.rocks[0], 1);
  assert.equal(g.marks[1], 'wolf');
  settle(g);
  assert.ok(OrbiGame.valid(g.snapshot()));
  for (let n = 1; n <= 2; n++) {
    g.board.splice(68, 3, 10, 10, 10);
    g.check(); settle(g);
    assert.equal(g.rogue.bieliChill, Math.floor(n / 2));
  }
});

test('孤注一掷与热浪清道夫最多返 3 能量，双响礼炮追加连击奖励，节拍器每三次返能', () => {
  const g = make(93, 'rogue');
  g.rogue.cards = ['all_in_sweep', 'heat_sweep'];
  g.rogue.nextDraftAt = 99999;
  g.board.fill(1, 45);
  g.energy = g.settings.costs[2];
  assert.equal(g.energy, 7);
  g.skill(3); settle(g);
  assert.equal(g.energy, 3);
  g.rogue.cards = ['skill_tempo'];
  g.rogue.tempoUses = 2;
  g.energy = 4;
  g.skill(2); settle(g);
  assert.equal(g.energy, 2);
  g.rogue.cards = ['double_salute'];
  g.rogue.pool = [1,2,3,4,5];
  g.board.splice(63, 3, 1,1,1);
  g.combo = 1;
  const before = g.points;
  g.check(); settle(g);
  assert.equal(g.points - before, 9);
  assert.equal(g.energy, 4);
});

function cardGame(cards, pool = [1,2,3,6,7]) {
  const g = make(802, 'rogue');
  Object.assign(g.rogue, {cards, pool, nextDraftAt:99999});
  g.current = 2;
  g.next = 3;
  g.effects = [];
  g.emit = (name, data) => { if (name === 'roleEffect') g.effects.push(data); };
  return g;
}
test('自主选人必须确认有效伙伴，重开存档后保留焦点、训练与移出结果', () => {
  for (const id of ['focused_vertical','spotlight','slim_squad']) {
    const g = cardGame([], [1,2,3,6,12]);
    g.phase = 'draft';
    g.rogue.offer = [id];
    const before = g.snapshot();
    assert.equal(g.chooseCard(id), false);
    assert.equal(g.chooseCard(id, id === 'focused_vertical' ? 12 : 7), false);
    assert.deepEqual(g.snapshot(), before);
    assert.ok(g.chooseCard(id, 3));
    const copy = make();
    assert.ok(copy.restore(g.snapshot()));
    if (id === 'focused_vertical') assert.deepEqual(copy.rogue.trainedVerticalPets, [3]);
    if (id === 'spotlight') assert.equal(copy.rogue.spotlight, 3);
    if (id === 'slim_squad') assert.ok(!copy.rogue.pool.includes(3));
  }
});
test('双暂存槽独立交换，B 槽附着及破冰在续局后有效', () => {
  const g = cardGame(['hold_slot','hold_warm']);
  g.currentFrozen = true;
  g.nextAttachment = 'blast';
  assert.ok(g.holdPiece());
  assert.ok(g.holdPiece(1));
  assert.equal(g.hold, 2);
  assert.deepEqual(g.rogue.reserve, {type:3,attachment:'blast'});
  assert.equal(g.iceBroken, 1);
  assert.equal(g.holdPiece(1), false);
  const copy = make();
  assert.ok(copy.restore(g.snapshot()));
  drop(copy, 2, 1);
  assert.ok(copy.holdPiece(1));
  assert.equal(copy.currentAttachment, 'blast');
  assert.equal(copy.hold, 2);
  const invalid = copy.snapshot();
  invalid.rogue.reserve.type = 42;
  assert.ok(!OrbiGame.valid(invalid));
});
test('命运改写保留手牌状态，紧急调度消耗能量，冷却只按有效投放递减', () => {
  const g = cardGame(['rewrite','dispatch']);
  g.currentAttachment = 'frost';
  assert.ok(!g.useCard('dispatch'));
  assert.ok(!g.useCard('rewrite', 9));
  assert.ok(g.useCard('rewrite', 7));
  assert.equal(g.currentAttachment, 'frost');
  assert.equal(g.current, 7);
  assert.ok(!g.useCard('rewrite', 3));
  g.energy = 2;
  assert.ok(g.useCard('dispatch'));
  assert.equal(g.current, 3);
  assert.equal(g.energy, 1);
  assert.equal(g.currentAttachment, null);
  assert.ok(!g.useCard('dispatch'));
  drop(g, 1);
  const copy = make();
  assert.ok(copy.restore(g.snapshot()));
  assert.equal(copy.rogue.dispatchWait, 9);
  assert.equal(copy.rogue.rewriteWait, 7);
});
test('横四连赋予爆破，二次点火从空爆区向外追击且不绕行', () => {
  const g = cardGame(['long_run','attach_blast','secondary_ignition']);
  g.board.splice(63,4,1,1,1,1);
  g.check(); settle(g);
  assert.equal(g.nextAttachment, 'blast');
  drop(g, 8, 2);
  g.board[66] = 1;
  g.board[62] = 3;
  drop(g, 0);
  assert.equal(g.effects.find(e=>e.kind==='sec_ignite').targets.join(), '66');
  assert.equal(g.board[66], 0);
  assert.equal(g.board[62], 3);
});
test('双响礼炮锁定两个高位目标，角色贡献不包含卡牌自动攻击', () => {
  const g = cardGame(['double_salute']);
  g.board.splice(63,9,1,1,1,0,2,2,2,0,6);
  g.board[54] = 7;
  g.board[62] = 3;
  g.check(); settle(g);
  assert.deepEqual(g.effects.find(e=>e.kind==='card_missile').targets, [54,62]);
  assert.deepEqual(g.rogue.contributions, {1:3,2:3});
  assert.ok(OrbiGame.valid(g.snapshot()));
});
test('留冰蓄力、热能回收、超导放电、储能回补和强化技能', () => {
  const g = cardGame(['ice_museum','thermal_rec','super_cap','energy_tank','skill_tempo']);
  g.applyIceBreakRewards(5);
  assert.equal(g.nextAttachment,'frost');
  g.energy = g.settings.cap;
  g.addEnergy(4);
  assert.equal(g.rogue.bank,2);
  g.board.splice(63,7,7,7,7,0,2,3,6);
  g.frozen[69] = 1;
  g.check(); settle(g);
  assert.equal(g.rogue.swords,2);
  assert.ok(g.effects.find(e=>e.kind==='card_arc'));
  const energy = g.energy;
  g.rogue.tempoUses = 2;
  g.skill(2); settle(g);
  assert.equal(g.rogue.bank,0);
  assert.equal(g.energy,energy);
  assert.equal(g.rogue.tempoReady,1);
  g.skill(2); settle(g);
  assert.ok(g.effects.some(e=>e.card==='skill_tempo'));
});
test('上浮首波射箭、引力附着、清行溅射与换位十字实际命中', () => {
  const g = cardGame(['gravity_echo','zero_g_party']);
  g.board.splice(63,5,1,2,1,0,7);
  g.board[55] = 1;
  g.energy = 7;
  g.skill(2); settle(g);
  assert.equal(g.nextAttachment,'gravity');
  assert.ok(g.effects.some(e=>e.kind==='card_arrow'));
  const h = cardGame(['heat_sweep']);
  h.board.splice(63,3,2,1,3);
  h.board.splice(54,3,3,2,1);
  h.energy = 7;
  h.skill(3); settle(h);
  assert.equal(h.effects.find(e=>e.kind==='card_heat').targets.length,2);
  const s = cardGame(['swap_master']);
  s.board.splice(63,5,1,2,1,0,1);
  s.board[55]=3;
  s.energy = 7;
  s.skill(1); s.pick(64); s.pick(67); settle(s);
  assert.equal(s.effects.find(e=>e.kind==='card_cross').targets[0],55);
});
test('连锁共振引爆，连击充盾，三色触发百花，储存附着不覆盖预告', () => {
  const g = cardGame(['combo_score','combo_resonate','aegis_shield','full_bloom','color_weave']);
  g.rogue.resonance = 2;
  g.rogue.shieldProgress = 3;
  g.combo = 1;
  g.board.splice(63,3,1,1,1);
  g.board[54] = 6;
  g.check(); settle(g);
  assert.ok(g.effects.some(e=>e.kind==='card_blast'));
  assert.equal(g.rogue.shield,1);
  g.nextAttachment = 'gravity';
  g.board.splice(63,3,2,2,2); g.check(); settle(g);
  g.board.splice(63,3,3,3,3); g.check(); settle(g);
  assert.equal(g.nextAttachment,'gravity');
  assert.deepEqual(g.rogue.gifts,['prism']);
  assert.ok(OrbiGame.valid(g.snapshot()));
});
test('后期跨多档分数仍需完成投放间隔，通关优先且可续局', () => {
  const g = cardGame([]);
  g.phase = 'draft';
  g.drops=190; g.points=1120;
  g.rogue.draftCount=6;
  g.rogue.offer=['energy_tank'];
  g.chooseCard('energy_tank');
  assert.equal(g.phase,'aim');
  assert.equal(g.rogue.draftReadyDrop,202);
  const copy = make();
  assert.ok(copy.restore(g.snapshot()));
  copy.drops=201; copy.resolveMilestone(); assert.equal(copy.phase,'aim');
  copy.drops++; copy.resolveMilestone(); assert.equal(copy.phase,'draft');
  g.points=1500; g.resolveMilestone(); assert.equal(g.phase,'victory');
});
test('图鉴区分大招和普通触发、单局贡献、最高卡级与动态增援', () => {
  const c = OrbiCodex.normalize({pets:{7:{ults:5}}});
  OrbiCodex.recordRoleProc(c,7,false);
  OrbiCodex.recordRoleProc(c,7,true);
  OrbiCodex.recordWave(c,{7:3},460,{7:63});
  OrbiCodex.recordCardPick(c,'energy_tank',2);
  OrbiCodex.recordCardPick(c,'invite_11');
  const saved = OrbiCodex.normalize(c);
  assert.equal(saved.pets[7].ults,1);
  assert.equal(saved.pets[7].triggers,7);
  assert.equal(saved.pets[7].contribution,63);
  assert.equal(saved.cards.energy_tank.maxLevel,2);
  assert.equal(saved.cards.invite_11.picked,1);
});

test('失重领域高列救场每投一次，失重狂欢叠加不能靠返能无限反转', () => {
  const g = cardGame(['zero_g_party','zero_g_domain']);
  for (let i=0; i<8; i++) g.board[i*9] = i%2+1;
  g.energy = 3;
  g.skill(2); settle(g);
  assert.equal(g.energy,2);
  assert.equal(g.colHeight(0),6);
  g.skill(2); settle(g);
  assert.equal(g.colHeight(0),6);
  assert.equal(g.energy,1);
  assert.equal(g.effects.filter(e=>e.card==='zero_g_domain').length,1);
});
test('寒潮契约同波碎双冰给予一次冰霜附着，无尽赐福后按独立门槛选牌', () => {
  const g = cardGame(['ice_contract']);
  g.board.splice(63,3,1,1,1);
  g.board.splice(54,2,2,3);
  g.frozen[54]=g.frozen[55]=1;
  g.check();settle(g);
  assert.equal(g.nextAttachment,'frost');
  g.rogue.draftCount=9;
  g.points=1501;
  g.resolveMilestone();
  assert.ok(g.continueEndless());
  g.rogue.offer=['long_run'];
  assert.ok(g.chooseCard('long_run'));
  assert.equal(g.rogue.nextDraftAt,1950);
  assert.equal(g.rogue.draftReadyDrop,20);
});

test('没有暂存槽时选择棱镜也能续局，兼容旧存档误记的暂存锁', () => {
  const g = cardGame([]);
  g.phase='draft';
  g.rogue.offer=['attach_prism'];
  assert.ok(g.chooseCard('attach_prism'));
  assert.equal(g.holdUsed,false);
  const snap = g.snapshot();
  assert.ok(OrbiGame.valid(snap));
  const copy = make();
  assert.ok(copy.restore({...snap,holdUsed:true}));
  assert.equal(copy.holdUsed,false);
  assert.equal(copy.holdUsesThisTurn,0);
});

test('纯纵四消不触发长龙赏金，双桥攻击只结算真实桥接', () => {
  const g = cardGame(['long_run'], [1,2,3,6,12]);
  for (const i of [36,45,54,63]) g.board[i]=12;
  g.check(); settle(g);
  assert.equal(g.energy,0);
  assert.equal(g.nextAttachment,null);
  assert.equal(g.points,3);
  const h = cardGame(['wild_contract','wild_bridge']);
  h.board.splice(63,5,1,1,WILD,2,2);
  h.board[56]=3;
  h.check(); settle(h);
  assert.deepEqual(h.effects.find(a=>a.card==='wild_bridge').targets,[56]);
});

test('战术增援首次自然消除追击一次，沙漏跨存档按投放结算', () => {
  const g = cardGame(['gambler_glass']);
  g.rogue.glassTurns=11;
  g.phase='draft'; g.rogue.offer=['invite_11'];
  assert.ok(g.chooseCard('invite_11'));
  const copy = cardGame([]);
  assert.ok(copy.restore(g.snapshot()));
  copy.rogue.nextDraftAt=9999;
  copy.board.splice(63,2,11,11);
  copy.board[71]=2;
  drop(copy,2,11);
  assert.equal(copy.effects.filter(e=>e.card==='invite_11').length,1);
  assert.equal(copy.rogue.glassTurns,0);
  assert.ok(copy.nextFrozen || copy.nextAttachment==='blast' || copy.rogue.glassIce);
  copy.board.splice(63,3,11,11,11);
  copy.board[71]=3;
  copy.check(); settle(copy);
  assert.equal(copy.effects.filter(e=>e.card==='invite_11').length,1);
});

test('精简编队无扩容时正确扣除能量上限，选牌预览与图鉴名称保持一致', () => {
  const g = cardGame([], [1, 2, 3, 4, 5]);
  assert.equal(g.settings.cap, 7);
  const slimPreview = OrbiRogue.previewChanges(g.rogue, 'slim_squad');
  assert.ok(slimPreview.includes('能量上限 7 → 6'));
  const miniPreview = OrbiRogue.previewChanges(g.rogue, 'minimalist');
  assert.ok(miniPreview.includes('主动技能 全部禁用'));
  assert.ok(miniPreview.includes('暂存 0 → 1 次/投'));
  const holdPreview = OrbiRogue.previewChanges(g.rogue, 'hold_slot');
  assert.ok(holdPreview.includes('暂存 0 → 1 次/投'));

  g.rogue.cards = ['slim_squad'];
  assert.equal(g.settings.cap, 6);
  g.rogue.cards = ['slim_squad', 'energy_tank'];
  assert.equal(g.settings.cap, 8); // 7 + ceil(3/2) - 1 = 8

  const h = cardGame(['hold_slot', 'hold_warm']);
  const prismPreview = OrbiRogue.previewChanges(h.rogue, 'attach_prism');
  assert.ok(prismPreview.includes('暂存 2 → 1 次/投'));

  for (let id = 1; id <= 13; id++) {
    const ab = OrbiRogue.PET_ABILITIES[id];
    const card = OrbiRogue.getCard('pet_' + id);
    assert.ok(ab && card);
    assert.equal(card.name.split(' · ').pop(), ab.upgradeName);
  }
  for (const c of OrbiRogue.STATIC_CARDS) {
    assert.ok(c.name && c.benefit, c.id + ' missing text');
  }
});
