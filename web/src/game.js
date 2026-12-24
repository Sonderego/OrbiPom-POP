// 消除！山团团！  Logic independent of the display and the input device.
'use strict';
const COLS = 8,
  ROWS = 7,
  N = COLS * ROWS,
  WILD = 9,
  WILD_CUTOFF = 343597384, // ~8% of 2^32 (exact 8.0000000%)
  NORMAL_STEP = 493921239; // (2^32 - WILD_CUTOFF) / 8 = exact uniform 11.5% each
const milestones = [50, 100, 150, 200];
const validMode = (m) => m === 'growth' || m === 'classic' || m === 'daily';
const dailyKeyPattern = /^\d{4}-\d{2}-\d{2}$/;
const uint = (n) => Number.isSafeInteger(n) && n >= 0;
const newSeed = () => Math.floor(Math.random() * 4294967296);
function dailyKey(now = Date.now()) {
  // Roll over at UTC+8 00:00 so friends share the exact same daily board.
  const d = new Date(now + 8 * 3600000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function dailySeed(key = dailyKey()) {
  let h = 2166136261;
  const str = 'orbipom-daily:' + key;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rules(mode, score) {
  const level = mode === 'classic' ? 0 : milestones.filter((n) => score >= n).length;
  return {
    level,
    types: 5 + level,
    cap: level >= 2 ? 10 : 7,
    costs: level >= 3 ? [2, 3, 6] : [3, 4, 7],
    comboBonus: level >= 2,
    wild: level >= 4,
  };
}

// Scan each row separately. Keep the runs so two groups in one wave
// receive separate popups, but charge the shared meter only once.
// Golden wildcard (WILD = 9) matches any horizontal run of at least 3 tiles;
// overlapping wildcard bridges merge into one group so each cell scores once.
function runs(board) {
  const groups = [];
  for (let base = 0; base < N; base += COLS) {
    const end = base + COLS;
    const seen = new Set();
    for (let i = base; i < end; i++) if (board[i]) seen.add(board[i]);
    const spans = [];
    for (const color of seen) {
      for (let i = base; i < end; ) {
        if (board[i] !== color && board[i] !== WILD) {
          i++;
          continue;
        }
        let j = i + 1;
        while (j < end && (board[j] === color || board[j] === WILD)) j++;
        if (j - i >= 3) spans.push([i, j - 1]);
        i = j;
      }
    }
    spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const rowGroups = [];
    for (const [start, stop] of spans) {
      const prev = rowGroups[rowGroups.length - 1];
      if (prev && start <= prev[prev.length - 1]) {
        for (let k = prev[prev.length - 1] + 1; k <= stop; k++) prev.push(k);
      } else {
        rowGroups.push(Array.from({ length: stop - start + 1 }, (_, k) => start + k));
      }
    }
    groups.push(...rowGroups);
  }
  return groups;
}
function matchRows(board) {
  return runs(board).flat();
}
function compact(board, up) {
  const result = Array(N).fill(0),
    moves = [];
  for (let c = 0; c < COLS; c++) {
    const step = up ? 8 : -8;
    let target = up ? c : 48 + c;
    for (let i = target; i >= 0 && i < N; i += step) {
      if (!board[i]) continue;
      result[target] = board[i];
      if (i !== target) moves.push({ from: i, to: target, type: board[i] });
      target += step;
    }
  }
  return { result, moves };
}
class OrbiGame {
  constructor(emit = () => {}, seed, mode = 'growth') {
    this.emit = emit;
    this.reset('menu', mode, seed);
  }
  get settings() {
    return rules(this.mode, this.points);
  }
  roll() {
    // All gameplay randomness lives here. Cosmetic effects never advance it.
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    const { types, wild } = this.settings;
    if (wild) {
      if (this.seed < WILD_CUTOFF) return WILD;
      return 1 + Math.floor((this.seed - WILD_CUTOFF) / NORMAL_STEP);
    }
    if (types === 5) return Math.min(5, 1 + Math.floor((this.seed >>> 24) / 51));
    return 1 + Math.floor((this.seed * types) / 4294967296);
  }
  reset(phase = 'aim', mode = this.mode, seed, daily) {
    this.mode = validMode(mode) ? mode : 'growth';
    this.daily = this.mode === 'daily' ? (dailyKeyPattern.test(daily) ? daily : dailyKey()) : '';
    const resolvedSeed =
      seed === undefined ? (this.mode === 'daily' ? dailySeed(this.daily) : newSeed()) : seed;
    this.seed = resolvedSeed >>> 0;
    this.points = 0;
    this.groups = [];
    Object.assign(this, {
      board: Array(N).fill(0),
      phase,
      points: 0,
      energy: 0,
      col: 3,
      cursor: 51,
      current: this.roll(),
      next: this.roll(),
      picked: -1,
      up: false,
      combo: 0,
      highest: 0,
      marking: [],
      moves: [],
      elapsed: 0,
      duration: 0,
      drops: 0,
      direct: false,
    });
    this.emit(phase === 'menu' ? 'menu' : 'start');
  }
  // Only boards at rest may be saved. During pick no piece has moved yet.
  snapshot() {
    if (!['aim', 'pick'].includes(this.phase)) return null;
    const { mode, daily, board, points, energy, current, next, drops, highest, seed, col } = this;
    return {
      version: 1,
      mode,
      ...(daily ? { daily } : {}),
      board: board.slice(),
      points,
      energy,
      current,
      next,
      drops,
      highest,
      seed,
      col,
    };
  }
  static valid(s) {
    if (
      !s ||
      s.version !== 1 ||
      !validMode(s.mode) ||
      (s.mode === 'daily'
        ? typeof s.daily !== 'string' || !dailyKeyPattern.test(s.daily)
        : s.daily !== undefined) ||
      ![s.points, s.energy, s.drops, s.highest, s.seed, s.col].every(uint) ||
      s.seed > 4294967295 ||
      s.col >= COLS ||
      !Array.isArray(s.board) ||
      s.board.length !== N
    )
      return false;
    const { types, cap } = rules(s.mode, s.points);
    const tile = (v) => uint(v) && v <= types;
    if (!s.current || !s.next || ![s.current, s.next, ...s.board].every(tile) || s.energy > cap)
      return false;
    return !runs(s.board).length && !compact(s.board, false).moves.length;
  }
  restore(s) {
    if (!OrbiGame.valid(s)) return false;
    const { mode, daily, board, points, energy, current, next, drops, highest, seed, col } = s;
    Object.assign(this, {
      mode,
      daily: mode === 'daily' ? daily : '',
      board: board.slice(),
      points,
      energy,
      current,
      next,
      drops,
      highest,
      seed,
      col,
      phase: 'aim',
      cursor: 48 + col,
      picked: -1,
      up: false,
      combo: 0,
      marking: [],
      groups: [],
      moves: [],
      elapsed: 0,
      duration: 0,
      direct: false,
    });
    this.emit('resume');
    return true;
  }
  setPhase(phase, duration = 0) {
    this.phase = phase;
    this.elapsed = 0;
    this.duration = duration;
    this.emit('state');
  }
  drop(c = this.col) {
    if (this.phase !== 'aim' || !Number.isInteger(c) || c < 0 || c > 7) return;
    this.col = c;
    this.combo = 0;
    if (this.board[c]) {
      this.setPhase('over');
      this.emit('over');
      return;
    }
    let target = c;
    while (target < 48 && !this.board[target + 8]) target += 8;
    this.drops++;
    this.moves = [{ from: c - 8, to: target, type: this.current }];
    this.newBoard = this.board.slice();
    this.newBoard[target] = this.current;
    this.current = this.next;
    this.next = this.roll();
    this.emit('drop');
    this.setPhase('drop', 105 + 43 * (target >> 3));
  }
  skill(n) {
    if (n === 1 && this.phase === 'pick') {
      this.picked = -1;
      this.setPhase('aim');
      return;
    }
    if (this.phase !== 'aim' || ![1, 2, 3].includes(n)) return;
    const cost = this.settings.costs[n - 1];
    if (this.energy < cost) {
      this.emit('short', cost - this.energy);
      return;
    }
    if (n === 1) {
      if (this.board.filter(Boolean).length < 2) {
        this.emit('few');
        return;
      }
      this.cursor = 48 + this.col;
      this.picked = -1;
      this.setPhase('pick');
    } else if (n === 2) {
      this.combo = 0;
      this.energy -= cost;
      this.up = true;
      this.emit('flip');
      this.settle();
    } else {
      const last = [];
      for (let i = 48; i < 56; i++) if (this.board[i]) last.push(i);
      if (!last.length) {
        this.emit('empty');
        return;
      }
      this.combo = 0;
      this.energy -= cost;
      this.clear(last, true);
    }
  }
  pick(i) {
    if (this.phase !== 'pick' || !Number.isInteger(i)) return;
    if (!this.board[i]) {
      this.emit('vacant');
      return;
    }
    this.cursor = i;
    this.col = i % 8;
    if (this.picked < 0) {
      this.picked = i;
      this.emit('first');
      return;
    }
    if (this.picked === i) {
      this.emit('same');
      return;
    }
    const j = this.picked;
    this.picked = -1;
    this.energy -= this.settings.costs[0];
    this.combo = 0;
    this.newBoard = this.board.slice();
    this.newBoard[i] = this.board[j];
    this.newBoard[j] = this.board[i];
    this.moves = [
      { from: i, to: j, type: this.board[i] },
      { from: j, to: i, type: this.board[j] },
    ];
    this.emit('swap');
    this.setPhase('swap', 245);
  }
  settle() {
    const { result, moves } = compact(this.board, this.up);
    if (!moves.length) {
      this.check();
      return;
    }
    const rows = Math.max(...moves.map((m) => Math.abs(m.to - m.from) / 8));
    this.moves = moves;
    this.newBoard = result;
    this.setPhase('settle', 95 + rows * (this.up ? 93 : 47));
  }
  check() {
    const hits = matchRows(this.board);
    if (hits.length) this.clear(hits, false);
    else if (this.up) this.setPhase('ceiling', 225);
    else {
      this.combo = 0;
      this.setPhase('aim');
    }
  }
  clear(hits, direct) {
    this.direct = direct;
    this.marking = hits;
    this.groups = direct ? [hits] : runs(this.board);
    if (!direct) {
      this.combo++;
      this.highest = Math.max(this.highest, this.combo);
    }
    this.setPhase('flash', direct ? 305 : 282);
    this.emit('flash', hits);
  }
  tick(ms) {
    while (this.duration > 0 && ms > 0) {
      const dt = Math.min(this.duration - this.elapsed, ms);
      this.elapsed += dt;
      ms -= dt;
      if (this.elapsed < this.duration) break;
      switch (this.phase) {
        case 'drop':
        case 'swap':
        case 'settle':
          this.board = this.newBoard;
          this.emit('land', this.moves);
          this.moves = [];
          this.setPhase('bounce', 94);
          break;
        case 'bounce':
          this.check();
          break;
        case 'ceiling':
          this.up = false;
          this.settle();
          break;
        case 'flash': {
          const hits = this.marking;
          for (const i of hits) this.board[i] = 0;
          const oldLevel = this.settings.level;
          this.points += hits.length;
          // Commit the new cap, combo bonus, and the wave's charge together.
          if (!this.direct) {
            const gain = this.combo >= 2 && this.settings.comboBonus ? 2 : 1;
            this.energy = Math.min(this.settings.cap, this.energy + gain);
          }
          if (this.settings.level > oldLevel) this.emit('unlock', this.settings.level);
          this.emit('score', hits);
          this.marking = [];
          this.direct = false;
          this.settle();
          break;
        }
      }
    }
  }
}
const OrbiRules = { OrbiGame, matchRows, runs, compact, rules, milestones, WILD, dailyKey, dailySeed };
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiRules;
if (typeof window !== 'undefined') Object.assign(window, OrbiRules);
