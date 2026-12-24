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
  ROWS,
  OVERFLOW_MS,
  dailyKey,
  dailySeed,
} = require('../src/game.js');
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
  // 7 tiles fill rows 1..7 (right up to the red line): still safe.
  for (let i = 0; i < 7; i++) drop(g, 8, (i % 2) + 1);
  assert.equal(g.overflowing, false);
  assert.deepEqual(g.overCols(), []);
  g.tick(10000);
  assert.equal(g.phase, 'aim');

  // 8th tile enters row 0 (crossing the red line): triggers danger & starts 5s countdown.
  events.length = 0;
  drop(g, 8, 3);
  assert.equal(g.overflowing, true);
  assert.deepEqual(g.overCols(), [8]);
  assert.ok(events.some(([n]) => n === 'danger'));

  // Attempting to drop a 9th tile into the already-full 8-tile column is blocked (no instant death).
  const dropsBefore = g.drops;
  events.length = 0;
  g.drop(8);
  assert.equal(g.phase, 'aim');
  assert.equal(g.drops, dropsBefore);
  assert.ok(events.some(([n, v]) => n === 'full' && v === 8));

  // Countdown advances and emits warn ticks in the final 3 seconds.
  events.length = 0;
  g.tick(3200);
  assert.equal(g.phase, 'aim');
  assert.equal(g.overflowMs, 3200);
  assert.ok(events.some(([n, v]) => n === 'warn' && v === 2));

  // Snapshot preserves overflowMs so reload cannot reset the 5s timer.
  const snap = g.snapshot();
  assert.equal(snap.overflowMs, 3200);
  const restored = make(1, 'classic');
  assert.ok(restored.restore(snap));
  assert.equal(restored.overflowMs, 3200);
  assert.equal(restored.overflowing, true);

  // Rescue before timeout using bottom-row clear (skill 3): column drops below red line & resets timer!
  g.energy = 7;
  events.length = 0;
  g.skill(3);
  settle(g);
  assert.equal(g.overflowing, false);
  assert.equal(g.overflowMs, 0);
  assert.ok(events.some(([n]) => n === 'safe'));
  g.tick(10000);
  assert.equal(g.phase, 'aim');

  // On the restored board (already at 3200ms), remaining 1800ms expires into OVERFLOW!
  restored.tick(1799);
  assert.equal(restored.phase, 'aim');
  restored.tick(1);
  assert.equal(restored.phase, 'over');
  assert.equal(restored.snapshot(), null);
});
test('第 8 只落入红线以上若直接凑成三连，消除后不触发超线倒计时', () => {
  const g = make();
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < 7; i++) drop(g, c, ((i + c) % 2) + 1);
  }
  drop(g, 0, 4);
  drop(g, 1, 4);
  assert.equal(g.overflowing, true);
  g.tick(2000);
  // Completing a horizontal 3-match across row 0 clears all three and cancels the alarm!
  drop(g, 2, 4);
  assert.equal(g.overflowing, false);
  assert.equal(g.overflowMs, 0);
  assert.equal(g.points, 3);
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
  // Column 4 is empty; entering pick auto-snaps cursor to nearest pickable tile!
  g.col = 4;
  g.skill(1);
  assert.equal(g.phase, 'pick');
  assert.ok(g.board[g.cursor] && !g.frozen[g.cursor]);
  g.pick(10);
  assert.equal(g.picked, -1);
  // Picking a tile and clicking it again deselects it while remaining in pick phase.
  events.length = 0;
  g.pick(bot + 8);
  assert.equal(g.picked, bot + 8);
  g.pick(bot + 8);
  assert.equal(g.picked, -1);
  assert.equal(g.phase, 'pick');
  assert.ok(events.some(([n]) => n === 'unpick'));
  // Cancel pick with skill(1)
  g.skill(1);
  assert.equal(g.phase, 'aim');
  assert.equal(g.energy, 3);
  // Valid swap
  g.skill(1);
  g.pick(bot);
  g.pick(bot + 8);
  settle(g);
  assert.deepEqual([g.points, g.energy, g.board[bot + 8], g.skillsUsed], [3, 1, 2, 1]);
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
  assert.equal(g.skillsUsed, 1);
  assert.deepEqual(g.newBoard, compact(before, true, null, 9).result);
  assert.deepEqual([g.newBoard[4], g.newBoard[13]], [2, 1]);
  settle(g);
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
test('挑战模式 9×8 四次解锁与冰封阶段，经典保留 8×8 五种，150 分起技能为 3/3/6', () => {
  assert.equal(colsFor('classic'), 8);
  assert.equal(colsFor('growth'), 9);
  assert.equal(colsFor('daily'), 9);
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
    assert.equal(r.wild, score >= 200);
    assert.equal(r.iceRate, iceRate);

    const c = rules('classic', score);
    assert.deepEqual(c, {
      level: 0,
      cols: 8,
      types: 5,
      cap: 7,
      costs: [3, 4, 7],
      comboBonus: false,
      wild: false,
      iceRate: 0,
    });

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
test('v2 存档只接受对应 8 行尺寸且落稳的合法棋盘，拒绝旧版 v1 存档，恢复时不共享数组', () => {
  const g = make(17, 'classic');
  assert.equal(g.cols, 8);
  drop(g, 4, 2);
  const s = g.snapshot();
  assert.equal(s.version, 2);
  assert.equal(s.board.length, 64);
  assert.equal(g.restore({ ...s, version: 1 }), false);
  assert.equal(g.restore({ ...s, energy: 8 }), false);
  assert.equal(g.restore({ ...s, board: [0] }), false);
  assert.equal(g.restore({ ...s, board: empty(9) }), false);
  assert.equal(g.restore({ ...s, mode: 'growth' }), false); // 64-cell board invalid for 9x8 growth
  assert.equal(g.restore({ ...s, seed: -1 }), false);
  assert.equal(g.restore({ ...s, current: 7 }), false);
  assert.equal(g.restore({ ...s, overflowMs: 1000 }), false); // no row-0 tile present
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
// The 56 cells of the FPGA testbench sit in rows 1..7 (safe zone below red line) of classic 8x8 mode.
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
test('100 分起挑战模式 2 Combo 及以上每波额外 +1 能量，经典模式不触发', () => {
  const b8 = unpack8x8('0d271909a8a40cb4a1098310060600000000000000');
  const b9 = empty(9);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < 8; c++) b9[r * 9 + c] = b8[r * 8 + c];

  const g = make(42, 'growth');
  g.points = 100;
  g.board = b9.slice();
  g.energy = 4;
  g.skill(2);
  settle(g);
  // Wave 1 (+1) + Wave 2 (+2) + Wave 3 (+2) = 5 energy
  assert.deepEqual([g.energy, g.points, g.highest], [5, 109, 3]);

  // Energy cap at 10 still holds under combo bonus
  g.points = 100;
  g.board = b9.slice();
  g.energy = 10;
  g.skill(2);
  settle(g);
  assert.equal(g.energy, 10);

  // Classic mode does not receive combo bonus at 100+ points
  const c = make(42, 'classic');
  c.points = 100;
  c.board = b8.slice();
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
    const b = empty(9);
    b.splice(bot, 4, 1, 9, 2, 2);
    assert.deepEqual(runs(b, 9), [[bot + 1, bot + 2, bot + 3]]);
  }
  {
    const b = empty(9);
    b.splice(bot, 5, 1, 9, 2, 9, 1);
    assert.deepEqual(runs(b, 9), [[bot + 1, bot + 2, bot + 3]]);
  }
  {
    const g = make(7, 'growth');
    g.points = 200;
    g.board.splice(bot, 5, 1, 1, 9, 2, 2);
    assert.deepEqual(runs(g.board, 9), [[bot, bot + 1, bot + 2, bot + 3, bot + 4]]);
    assert.deepEqual(matchRows(g.board, 9), [bot, bot + 1, bot + 2, bot + 3, bot + 4]);
    g.check();
    settle(g);
    assert.deepEqual([g.points, g.energy, g.wildCleared], [205, 1, 1]);
  }
  {
    const b = empty(9);
    b.splice(bot, 4, 1, 9, 9, 2);
    assert.deepEqual(runs(b, 9), [[bot, bot + 1, bot + 2, bot + 3]]);
  }
  {
    const b = empty(9);
    b.splice(bot, 6, 1, 9, 1, 2, 9, 2);
    assert.deepEqual(runs(b, 9), [
      [bot, bot + 1, bot + 2],
      [bot + 3, bot + 4, bot + 5],
    ]);
  }
  {
    const b = empty(9);
    b.splice(bot, 6, 1, 1, 1, 2, 2, 2);
    assert.deepEqual(runs(b, 9), [
      [bot, bot + 1, bot + 2],
      [bot + 3, bot + 4, bot + 5],
    ]);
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

  // Swap rejects frozen tile without spending energy
  g.skill(1);
  assert.equal(g.phase, 'pick');
  g.pick(bot);
  assert.equal(g.picked, -1);
  assert.equal(g.energy, 6);
  assert.ok(events.some(([n]) => n === 'frozen'));
  g.skill(1);
  assert.equal(g.phase, 'aim');

  // Trigger horizontal 3-match on [bot+1(normal 2), bot+2(normal 2), bot+3(hard-ice 2)]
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
  assert.equal(g.frozen[bot], 0);
  assert.equal(g.frozen[bot + 4], 0);
  assert.equal(g.board[bot + 1], 7);
  assert.equal(g.frozen[bot + 1], 0);
  assert.equal(g.board[prev], 6);
  assert.equal(g.frozen[prev], 1); // diagonal remained frozen!

  // Matching the thawed tile a second time removes it cleanly
  g.board[bot + 2] = 2;
  g.board[bot + 4] = 2;
  g.check();
  settle(g);
  assert.equal(g.points, 255);
  assert.equal(g.board[bot + 3], 0);

  // Edge case: 3 hard-ice tiles crack first (0 pts, no fake combo) then clear (+3 pts, 1 combo, +1 energy)
  const g3 = make(42, 'growth');
  const e3 = [];
  g3.emit = (n, v) => e3.push([n, v]);
  g3.points = 250;
  g3.energy = 0;
  g3.board.splice(bot, 3, 5, 5, 5);
  g3.frozen.splice(bot, 3, 1, 1, 1);
  g3.check();
  settle(g3);
  assert.deepEqual([g3.points, g3.energy, g3.highest, g3.iceBroken], [253, 1, 1, 3]);
  assert.deepEqual(g3.board.slice(bot, bot + 3), [0, 0, 0]);
  assert.ok(e3.some(([n]) => n === 'thaw'));

  // Gravity flip moves frozen flag cleanly to ceiling and back
  g.energy = 3;
  g.skill(2);
  assert.equal(g.newBoard[0], 6);
  assert.equal(g.newFrozen[0], 1);
  assert.equal(g.newBoard[9], 1);
  assert.equal(g.newFrozen[9], 0);
  settle(g);
  assert.equal(g.board[prev], 6);
  assert.equal(g.frozen[prev], 1);

  // Bottom row clear (skill 3) removes bottom row (including frozen bottom tiles) and thaws prev above it
  g.frozen[bot] = 1;
  events.length = 0;
  g.energy = 6;
  g.skill(3);
  settle(g);
  assert.equal(g.board[bot], 6);
  assert.equal(g.frozen[bot], 0);
  const directThaw = events.find(([n]) => n === 'thaw');
  assert.ok(directThaw);
  assert.deepEqual(
    directThaw[1].slice().sort((a, b) => a - b),
    [prev, bot],
  );

  // Snapshot and restore preserve ice state and stats and reject invalid ice
  g.board[bot + 1] = 4;
  g.frozen[bot + 1] = 1;
  g.current = 3;
  g.currentFrozen = true;
  const snap = g.snapshot();
  assert.equal(snap.frozen[bot + 1], 1);
  assert.equal(snap.currentFrozen, true);
  assert.equal(snap.iceBroken, g.iceBroken);
  assert.equal(
    OrbiGame.valid({ ...snap, frozen: snap.frozen.map((v, idx) => (idx === 0 ? 1 : v)) }),
    false,
  );
  assert.equal(OrbiGame.valid({ ...snap, current: 9, currentFrozen: true }), false);
  const r = make(99, 'classic');
  assert.ok(r.restore(snap));
  assert.equal(r.frozen[bot + 1], 1);
  assert.equal(r.currentFrozen, true);
  assert.equal(r.iceBroken, g.iceBroken);
  r.frozen[bot + 1] = 0;
  assert.equal(snap.frozen[bot + 1], 1);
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
