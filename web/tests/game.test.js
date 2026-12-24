'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OrbiGame, matchRows, runs, compact, rules, dailyKey, dailySeed } = require('../src/game.js');
const empty = () => Array(56).fill(0);
const make = (seed = 42, mode = 'growth') => {
  const g = new OrbiGame();
  g.reset('aim', mode, seed);
  return g;
};
function settle(g) {
  g.tick(30000);
  assert.equal(g.phase, 'aim');
}
function drop(g, c, t) {
  if (t) g.current = t;
  g.drop(c);
  settle(g);
}
for (const length of [3, 4, 5, 8]) {
  test('横向 ' + length + ' 连，每格只结算一次', () => {
    const b = empty();
    b.fill(2, 24, 24 + length);
    assert.deepEqual(
      matchRows(b),
      Array.from({ length }, (_, i) => 24 + i),
    );
  });
}
test('纵向、斜向、空格与跨行相邻均不匹配', () => {
  const b = empty();
  for (const i of [0, 8, 16, 24, 1, 10, 19, 30, 31, 32, 33]) b[i] = 4;
  assert.deepEqual(matchRows(b), []);
});
test('同轮分段提示、统一计分、只充一点', () => {
  const g = make();
  g.board.splice(48, 8, 1, 1, 1, 0, 2, 2, 2, 2);
  g.board.fill(1, 40, 43);
  assert.deepEqual(runs(g.board), [
    [40, 41, 42],
    [48, 49, 50],
    [52, 53, 54, 55],
  ]);
  g.check();
  assert.equal(g.groups.length, 3);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.highest], [10, 1, 1]);
});
test('第七只合法，已满列外可投，第八只触发 OVERFLOW', () => {
  const g = make();
  for (let i = 0; i < 7; i++) drop(g, 2, 1);
  drop(g, 1, 3);
  assert.equal(g.points, 0);
  g.drop(2);
  assert.equal(g.phase, 'over');
  assert.equal(g.drops, 8);
  assert.equal(g.snapshot(), null);
});
test('换位允许取消、空格和同一格不扣能量，合法换位消耗 3 再充 1', () => {
  const g = make();
  g.energy = 3;
  g.skill(1);
  assert.equal(g.phase, 'aim');
  g.board.splice(48, 3, 2, 1, 1);
  g.board[55] = 1;
  g.skill(1);
  g.pick(10);
  assert.equal(g.picked, -1);
  g.pick(55);
  g.pick(55);
  g.skill(1);
  assert.equal(g.energy, 3);
  g.skill(1);
  g.pick(48);
  g.pick(55);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.board[55]], [3, 1, 2]);
});
test('重力反转不颠倒列内顺序，无匹配时原样返回', () => {
  const g = make();
  drop(g, 4, 1);
  drop(g, 4, 2);
  const before = g.board.slice();
  g.energy = 4;
  g.skill(2);
  assert.ok(g.up);
  assert.equal(g.energy, 0);
  assert.deepEqual(g.newBoard, compact(before, true).result);
  assert.deepEqual([g.newBoard[4], g.newBoard[12]], [2, 1]);
  settle(g);
  assert.deepEqual(g.board, before);
  assert.equal(g.up, false);
});
test('直接清行只加分，后续自然消除正常充能', () => {
  const g = make();
  g.energy = 7;
  g.skill(3);
  assert.equal(g.energy, 7);
  g.board[48] = 5;
  g.board[40] = 2;
  g.skill(3);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.board[48], g.highest], [1, 0, 2, 0]);
  g.board.splice(48, 3, 2, 3, 4);
  g.board.fill(5, 40, 43);
  g.energy = 7;
  g.skill(3);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.highest], [7, 1, 1]);
});
test('初始技能边界（3/4/7）与七点封顶', () => {
  const g = make();
  g.board.splice(48, 2, 3, 5);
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
  g.board.fill(3, 48, 51);
  g.check();
  settle(g);
  assert.equal(g.energy, 7);
});
test('挑战模式四次解锁，经典固定五种，150 分起技能降为 2/3/6', () => {
  for (const [score, n] of [
    [0, 5],
    [49, 5],
    [50, 6],
    [99, 6],
    [100, 7],
    [149, 7],
    [150, 8],
    [199, 8],
    [200, 9],
  ]) {
    const r = rules('growth', score);
    assert.equal(r.types, n);
    assert.equal(r.cap, score >= 100 ? 10 : 7);
    assert.deepEqual(r.costs, score >= 150 ? [2, 3, 6] : [3, 4, 7]);
    assert.equal(r.comboBonus, score >= 100);
    assert.equal(r.wild, score >= 200);
    assert.deepEqual(rules('classic', score), rules('growth', 0));
    const g = make();
    g.points = score;
    assert.equal(new Set(Array.from({ length: 500 }, () => g.roll())).size, n);
  }
  for (const [n, cost] of [
    [1, 2],
    [2, 3],
    [3, 6],
  ]) {
    const g = make();
    g.points = 151;
    g.board.splice(48, 2, 1, 4);
    g.energy = cost - 1;
    g.skill(n);
    assert.equal(g.energy, cost - 1);
    assert.equal(g.phase, 'aim');
    g.energy = cost;
    g.skill(n);
    if (n === 1) {
      g.pick(48);
      g.pick(49);
    }
    settle(g);
    assert.equal(g.energy, 0);
  }
});
test('跨越 100 时扩容，能量最多 10，分数可超过 999', () => {
  const g = make();
  g.points = 98;
  g.energy = 7;
  for (let i = 0; i < 5; i++) {
    g.board.fill(4, 48, 51);
    g.check();
    settle(g);
    assert.equal(g.energy, Math.min(8 + i, 10));
  }
  g.points = 999;
  g.board.fill(9, 48, 51);
  g.check();
  settle(g);
  assert.equal(g.points, 1002);
  assert.equal(g.energy, 10);
});
test('固定种子和相同操作产生同一棋盘，恢复后后续序列相同', () => {
  const a = make(0),
    b = make(0);
  for (let i = 0; i < 28; i++) {
    drop(a, i % 8);
    drop(b, i % 8);
    assert.deepEqual(a.snapshot(), b.snapshot());
  }
  const state = JSON.parse(JSON.stringify(a.snapshot()));
  const restored = make(396, 'classic');
  assert.ok(restored.restore(state));
  assert.deepEqual(restored.snapshot(), state);
  for (let i = 0; i < 200; i++) assert.equal(a.roll(), restored.roll());
  assert.notEqual(make(9).seed, make(10).seed);
});
test('存档只接受落稳的合法棋盘，恢复时不共享数组', () => {
  const g = make(17, 'classic');
  drop(g, 4, 2);
  const s = g.snapshot();
  assert.equal(g.restore({ ...s, energy: 8 }), false);
  assert.equal(g.restore({ ...s, board: [0] }), false);
  assert.equal(g.restore({ ...s, seed: -1 }), false);
  assert.equal(g.restore({ ...s, current: 7 }), false);
  assert.equal(g.restore({ ...s, board: Array(56).fill(5) }), false);
  assert.equal(g.restore({ ...s, board: [1, ...empty().slice(1)] }), false);
  assert.ok(g.restore(s));
  g.board[52] = 4;
  assert.equal(s.board[52], 2);
  g.drop(3);
  assert.equal(g.snapshot(), null);
});
// The 56 cells of the FPGA testbench are packed as little-endian 3-bit fields.
const unpack = (h) =>
  Array.from({ length: 56 }, (_, i) => Number((BigInt('0x' + h) >> BigInt(3 * i)) & 7n));
for (const [waves, points, source, result] of [
  [2, 7, '0034ca00265200008b000040000000000000000000', '00204a00004b000000000000000000000000000000'],
  [3, 9, '0d271909a8a40cb4a1098310060600000000000000', '0d269909b2110c8600098000060000000000000000'],
])
  test('FPGA 反转样例 · ' + waves + ' 连击的逐格终局', () => {
    const g = make();
    g.board = unpack(source);
    g.energy = 4;
    g.skill(2);
    settle(g);
    assert.deepEqual([g.energy, g.points, g.highest], [waves, points, waves]);
    assert.deepEqual(g.board, unpack(result));
  });

test('跨门槛的闪烁期间能量也不超过当前上限，预告的两只不被替换', () => {
  const g = make();
  g.points = 98;
  g.energy = 7;
  const pair = [g.current, g.next];
  g.board.fill(3, 48, 51);
  g.check();
  g.tick(281);
  assert.deepEqual([g.energy, g.settings.cap], [7, 7]);
  g.tick(1);
  assert.deepEqual([g.energy, g.settings.cap], [8, 10]);
  assert.deepEqual([g.current, g.next], pair);
});
test('100 分起 2 Combo 及以上每波额外 +1 能量，经典模式不触发', () => {
  const board3 = '0d271909a8a40cb4a1098310060600000000000000';
  const g = make(42, 'growth');
  g.points = 100;
  g.board = unpack(board3);
  g.energy = 4;
  g.skill(2);
  settle(g);
  // Wave 1 (+1) + Wave 2 (+2) + Wave 3 (+2) = 5 energy
  assert.deepEqual([g.energy, g.points, g.highest], [5, 109, 3]);

  // Energy cap at 10 still holds under combo bonus
  g.points = 100;
  g.board = unpack(board3);
  g.energy = 10;
  g.skill(2);
  settle(g);
  assert.equal(g.energy, 10);

  // Classic mode does not receive combo bonus at 100+ points
  const c = make(42, 'classic');
  c.points = 100;
  c.board = unpack(board3);
  c.energy = 4;
  c.skill(2);
  settle(c);
  assert.deepEqual([c.energy, c.points, c.highest], [3, 109, 3]);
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
  for (const seq of [
    [9, 1, 1],
    [1, 9, 1],
    [1, 1, 9],
    [9, 9, 1],
    [9, 1, 9],
    [1, 9, 9],
    [9, 9, 9],
  ]) {
    const b = empty();
    b.splice(48, 3, ...seq);
    assert.deepEqual(runs(b), [[48, 49, 50]]);
  }
  for (const seq of [
    [1, 2, 9],
    [1, 9, 2],
    [9, 1, 2],
  ]) {
    const b = empty();
    b.splice(48, 3, ...seq);
    assert.deepEqual(runs(b), []);
  }
  // 1, 9, 2, 2 -> only [49, 50, 51] clears; index 48 stays
  {
    const b = empty();
    b.splice(48, 4, 1, 9, 2, 2);
    assert.deepEqual(runs(b), [[49, 50, 51]]);
  }
  // 1, 9, 2, 9, 1 -> only [49, 50, 51] clears; outer 1s stay
  {
    const b = empty();
    b.splice(48, 5, 1, 9, 2, 9, 1);
    assert.deepEqual(runs(b), [[49, 50, 51]]);
  }
  // Shared bridge 1, 1, 9, 2, 2 -> merged into one 5-cell run (scored once)
  {
    const g = make(7, 'growth');
    g.points = 200;
    g.board.splice(48, 5, 1, 1, 9, 2, 2);
    assert.deepEqual(runs(g.board), [[48, 49, 50, 51, 52]]);
    assert.deepEqual(matchRows(g.board), [48, 49, 50, 51, 52]);
    g.check();
    settle(g);
    assert.deepEqual([g.points, g.energy], [205, 1]);
  }
  // Double-wild bridge 1, 9, 9, 2 -> merged 4-cell run
  {
    const b = empty();
    b.splice(48, 4, 1, 9, 9, 2);
    assert.deepEqual(runs(b), [[48, 49, 50, 51]]);
  }
  // Disjoint adjacent matches stay separate groups
  {
    const b = empty();
    b.splice(48, 6, 1, 9, 1, 2, 9, 2);
    assert.deepEqual(runs(b), [
      [48, 49, 50],
      [51, 52, 53],
    ]);
  }
  {
    const b = empty();
    b.splice(48, 6, 1, 1, 1, 2, 2, 2);
    assert.deepEqual(runs(b), [
      [48, 49, 50],
      [51, 52, 53],
    ]);
  }
});
test('今日挑战：按北京时间 00:00 切日，同日固定种子、采用挑战模式规则且支持存档恢复', () => {
  // 2026-12-24 23:59:59+08 vs 2026-12-25 00:00:00+08
  assert.equal(dailyKey(Date.UTC(2026, 11, 24, 15, 59, 59)), '2026-12-24');
  assert.equal(dailyKey(Date.UTC(2026, 11, 24, 16, 0, 0)), '2026-12-25');
  assert.equal(dailySeed('2026-12-24'), dailySeed('2026-12-24'));
  assert.notEqual(dailySeed('2026-12-24'), dailySeed('2026-12-25'));

  for (const score of [0, 50, 100, 150, 200]) {
    assert.deepEqual(rules('daily', score), rules('growth', score));
  }

  const a = new OrbiGame();
  const b = new OrbiGame();
  a.reset('aim', 'daily', undefined, '2026-12-24');
  b.reset('aim', 'daily', undefined, '2026-12-24');
  assert.equal(a.daily, '2026-12-24');
  assert.equal(a.seed, b.seed);
  for (let i = 0; i < 12; i++) {
    drop(a, i % 8);
    drop(b, i % 8);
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
