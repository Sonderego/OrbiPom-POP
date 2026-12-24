// 消除！山团团！  Logic independent of the display and the input device.
'use strict';
const ROWS = 8, // Row 0 is the warning zone above the red line; rows 1..7 are the 7 safe rows below it.
  SAFE_ROWS = 7,
  OVERFLOW_MS = 5000,
  BLITZ_MS = 120000,
  BLITZ_SPEED = 1.4,
  WILD = 9,
  WILD_CUTOFF = 343597384, // ~8% of 2^32 (exact 8.0000000%)
  NORMAL_STEP = 493921239; // (2^32 - WILD_CUTOFF) / 8 = exact uniform 11.5% each
const milestones = [50, 100, 150, 200];
const blitzMilestones = [30, 60, 90, 120];
const validMode = (m) => m === 'growth' || m === 'classic' || m === 'daily' || m === 'blitz';
const colsFor = (m) => (m === 'classic' ? 8 : 9);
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
function comboBonusPoints(combo) {
  // Stepped per-group bonus: 2->+2, 3->+5, 4->+9, 5->+14, 6->+20
  return combo >= 2 ? Math.round(((combo - 1) * (combo + 2)) / 2) : 0;
}
function blitzTimeBonusMs(combo) {
  if (combo < 2) return 0;
  if (combo === 2) return 2000;
  if (combo === 3) return 4000;
  return 6000;
}
function rules(mode, score) {
  const classic = mode === 'classic';
  const blitz = mode === 'blitz';
  const msList = classic ? [] : blitz ? blitzMilestones : milestones;
  const level = classic ? 0 : msList.filter((n) => score >= n).length;
  const iceStart = blitz ? 160 : 250;
  const iceHigh = blitz ? 210 : 300;
  const iceRate = classic
    ? 0
    : score >= iceHigh
      ? blitz
        ? 0.16
        : 0.18
      : score >= iceStart
        ? blitz
          ? 0.1
          : 0.12
        : 0;
  return {
    level,
    cols: colsFor(mode),
    types: 5 + level,
    cap: level >= 2 ? 10 : 7,
    costs: level >= 3 ? [3, 3, 6] : [3, 4, 7],
    comboBonus: level >= 2,
    comboScore: !classic,
    hold: !classic,
    wild: level >= 4,
    iceRate,
    iceStart,
    iceHigh,
    milestones: msList,
    timed: blitz,
    speed: blitz ? BLITZ_SPEED : 1,
  };
}

// Scan each row separately. Keep the runs so two groups in one wave
// receive separate popups, but charge the shared meter only once.
// Golden wildcard (WILD = 9) matches any horizontal run of at least 3 tiles;
// overlapping wildcard bridges merge into one group so each cell scores once.
function runs(board, cols = Math.round(board.length / ROWS)) {
  const groups = [];
  for (let base = 0; base < board.length; base += cols) {
    const end = base + cols;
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
function matchRows(board, cols = Math.round(board.length / ROWS)) {
  return runs(board, cols).flat();
}
function compact(board, up, frozen = null, cols = Math.round(board.length / ROWS)) {
  const n = board.length;
  const rows = Math.round(n / cols);
  const result = Array(n).fill(0),
    resultFrozen = frozen ? Array(n).fill(0) : null,
    moves = [];
  const lastRow = (rows - 1) * cols;
  for (let c = 0; c < cols; c++) {
    const step = up ? cols : -cols;
    let target = up ? c : lastRow + c;
    for (let i = target; i >= 0 && i < n; i += step) {
      if (!board[i]) continue;
      result[target] = board[i];
      if (resultFrozen) resultFrozen[target] = frozen[i] ? 1 : 0;
      if (i !== target)
        moves.push({ from: i, to: target, type: board[i], frozen: !!(frozen && frozen[i]) });
      target += step;
    }
  }
  return resultFrozen ? { result, moves, frozen: resultFrozen } : { result, moves };
}
class OrbiGame {
  constructor(emit = () => {}, seed, mode = 'growth') {
    this.emit = emit;
    this.reset('menu', mode, seed);
  }
  get settings() {
    return rules(this.mode, this.points);
  }
  overCols() {
    const cols = [];
    if (this.up) return cols;
    for (let c = 0; c < this.cols; c++) if (this.board[c]) cols.push(c);
    return cols;
  }
  get overflowing() {
    return !this.up && this.overCols().length > 0;
  }
  get overflowRemaining() {
    return Math.max(0, OVERFLOW_MS - this.overflowMs);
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
  rollPiece() {
    const type = this.roll();
    const { iceRate } = this.settings;
    if (!iceRate || type === WILD) return { type, frozen: false };
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return { type, frozen: this.seed / 4294967296 < iceRate };
  }
  reset(phase = 'aim', mode = this.mode, seed, daily) {
    this.mode = validMode(mode) ? mode : 'growth';
    this.cols = colsFor(this.mode);
    this.size = this.cols * ROWS;
    this.daily = this.mode === 'daily' ? (dailyKeyPattern.test(daily) ? daily : dailyKey()) : '';
    const resolvedSeed =
      seed === undefined ? (this.mode === 'daily' ? dailySeed(this.daily) : newSeed()) : seed;
    this.seed = resolvedSeed >>> 0;
    this.points = 0;
    this.groups = [];
    const first = this.rollPiece(),
      second = this.rollPiece();
    const startCol = this.cols === 8 ? 3 : 4;
    const blitz = this.mode === 'blitz';
    Object.assign(this, {
      board: Array(this.size).fill(0),
      frozen: Array(this.size).fill(0),
      phase,
      points: 0,
      energy: blitz ? 3 : 0,
      col: startCol,
      cursor: (ROWS - 1) * this.cols + startCol,
      current: first.type,
      currentFrozen: first.frozen,
      next: second.type,
      nextFrozen: second.frozen,
      hold: 0,
      holdFrozen: false,
      holdUsed: false,
      holdsUsed: 0,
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
      overflowMs: 0,
      overflowActive: false,
      timeLeftMs: blitz ? BLITZ_MS : 0,
      blitzAddedMs: 0,
      endReason: '',
      skillsUsed: 0,
      iceBroken: 0,
      wildCleared: 0,
      clearedCount: 0,
      lastWaveBonus: 0,
      actionSource: '',
      droppedOverLine: false,
    });
    this.emit(phase === 'menu' ? 'menu' : 'start');
  }
  // Preview landing cell and any immediate horizontal matches if dropped into column c.
  previewDrop(c = this.col) {
    if (this.phase !== 'aim' || !Number.isInteger(c) || c < 0 || c >= this.cols || this.board[c])
      return null;
    const lastRow = (ROWS - 1) * this.cols;
    let target = c;
    while (target < lastRow && !this.board[target + this.cols]) target += this.cols;
    const tmp = this.board.slice();
    tmp[target] = this.current;
    const groups = runs(tmp, this.cols);
    return {
      target,
      overLine: target < this.cols,
      groups,
      matches: groups.flat(),
    };
  }
  nearestPickable(preferredCol = this.col) {
    for (let r = ROWS - 1; r >= 0; r--) {
      const idx = r * this.cols + preferredCol;
      if (this.board[idx] && !this.frozen[idx]) return idx;
    }
    let bestIdx = (ROWS - 1) * this.cols + preferredCol,
      bestDist = Infinity;
    for (let i = 0; i < this.size; i++) {
      if (!this.board[i] || this.frozen[i]) continue;
      const r = Math.floor(i / this.cols),
        c = i % this.cols;
      const dist = Math.abs(c - preferredCol) * 2 + (ROWS - 1 - r);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }
  holdPiece() {
    if (!this.settings.hold || this.phase !== 'aim') return false;
    if (this.holdUsed) {
      this.emit('holdLocked');
      return false;
    }
    this.holdUsed = true;
    this.holdsUsed++;
    if (!this.hold) {
      this.hold = this.current;
      this.holdFrozen = this.currentFrozen;
      this.current = this.next;
      this.currentFrozen = this.nextFrozen;
      const rolled = this.rollPiece();
      this.next = rolled.type;
      this.nextFrozen = rolled.frozen;
    } else {
      const t = this.current,
        f = this.currentFrozen;
      this.current = this.hold;
      this.currentFrozen = this.holdFrozen;
      this.hold = t;
      this.holdFrozen = f;
    }
    this.emit('hold');
    this.emit('state');
    return true;
  }
  // Only boards at rest may be saved. During pick no piece has moved yet.
  snapshot() {
    if (!['aim', 'pick'].includes(this.phase)) return null;
    const {
      mode,
      daily,
      board,
      frozen,
      points,
      energy,
      current,
      currentFrozen,
      next,
      nextFrozen,
      hold,
      holdFrozen,
      holdUsed,
      holdsUsed,
      drops,
      highest,
      seed,
      col,
      overflowMs,
      timeLeftMs,
      blitzAddedMs,
      skillsUsed,
      iceBroken,
      wildCleared,
      clearedCount,
    } = this;
    const hasIce = currentFrozen || nextFrozen || holdFrozen || frozen.some(Boolean);
    return {
      version: 3,
      mode,
      ...(daily ? { daily } : {}),
      board: board.slice(),
      ...(hasIce
        ? {
            frozen: frozen.slice(),
            currentFrozen: !!currentFrozen,
            nextFrozen: !!nextFrozen,
            ...(hold ? { holdFrozen: !!holdFrozen } : {}),
          }
        : {}),
      points,
      energy,
      current,
      next,
      ...(hold ? { hold } : {}),
      ...(holdUsed ? { holdUsed: true } : {}),
      ...(holdsUsed > 0 ? { holdsUsed } : {}),
      drops,
      highest,
      seed,
      col,
      ...(overflowMs > 0 ? { overflowMs: Math.round(overflowMs) } : {}),
      ...(mode === 'blitz' ? { timeLeftMs: Math.max(1, Math.round(timeLeftMs)) } : {}),
      ...(blitzAddedMs > 0 ? { blitzAddedMs: Math.round(blitzAddedMs) } : {}),
      ...(skillsUsed > 0 ? { skillsUsed } : {}),
      ...(iceBroken > 0 ? { iceBroken } : {}),
      ...(wildCleared > 0 ? { wildCleared } : {}),
      ...(clearedCount > 0 ? { clearedCount } : {}),
    };
  }
  static valid(s) {
    if (!s || s.version !== 3 || !validMode(s.mode)) return false;
    const cols = colsFor(s.mode),
      size = cols * ROWS;
    if (
      (s.mode === 'daily'
        ? typeof s.daily !== 'string' || !dailyKeyPattern.test(s.daily)
        : s.daily !== undefined) ||
      ![s.points, s.energy, s.drops, s.highest, s.seed, s.col].every(uint) ||
      s.seed > 4294967295 ||
      s.col >= cols ||
      !Array.isArray(s.board) ||
      s.board.length !== size
    )
      return false;
    const r = rules(s.mode, s.points);
    const { types, cap } = r;
    const tile = (v) => uint(v) && v <= types;
    if (!s.current || !s.next || ![s.current, s.next, ...s.board].every(tile) || s.energy > cap)
      return false;
    if (s.hold !== undefined) {
      if (!r.hold || !uint(s.hold) || s.hold < 1 || s.hold > types) return false;
    }
    if (s.holdUsed !== undefined) {
      if (typeof s.holdUsed !== 'boolean' || (s.holdUsed && !r.hold)) return false;
    }
    if (s.frozen !== undefined) {
      if (s.mode === 'classic' || !Array.isArray(s.frozen) || s.frozen.length !== size) return false;
      for (let i = 0; i < size; i++) {
        const f = s.frozen[i];
        if (f !== 0 && f !== 1) return false;
        if (f && (!s.board[i] || s.board[i] === WILD)) return false;
      }
    }
    if (s.currentFrozen !== undefined) {
      if (typeof s.currentFrozen !== 'boolean') return false;
      if (s.currentFrozen && (s.mode === 'classic' || s.current === WILD)) return false;
    }
    if (s.nextFrozen !== undefined) {
      if (typeof s.nextFrozen !== 'boolean') return false;
      if (s.nextFrozen && (s.mode === 'classic' || s.next === WILD)) return false;
    }
    if (s.holdFrozen !== undefined) {
      if (typeof s.holdFrozen !== 'boolean') return false;
      if (s.holdFrozen && (!s.hold || s.mode === 'classic' || s.hold === WILD)) return false;
    }
    if (s.overflowMs !== undefined) {
      if (!uint(s.overflowMs) || s.overflowMs >= OVERFLOW_MS) return false;
      const anyOver = s.board.slice(0, cols).some(Boolean);
      if (s.overflowMs > 0 && !anyOver) return false;
    }
    if (s.mode === 'blitz') {
      if (!uint(s.timeLeftMs) || s.timeLeftMs < 1 || s.timeLeftMs > BLITZ_MS) return false;
    } else if (s.timeLeftMs !== undefined) {
      return false;
    }
    for (const k of ['holdsUsed', 'blitzAddedMs', 'skillsUsed', 'iceBroken', 'wildCleared', 'clearedCount']) {
      if (s[k] !== undefined && !uint(s[k])) return false;
    }
    return !runs(s.board, cols).length && !compact(s.board, false, null, cols).moves.length;
  }
  restore(s) {
    if (!OrbiGame.valid(s)) return false;
    const {
      mode,
      daily,
      board,
      frozen,
      points,
      energy,
      current,
      currentFrozen,
      next,
      nextFrozen,
      hold = 0,
      holdFrozen = false,
      holdUsed = false,
      holdsUsed = 0,
      drops,
      highest,
      seed,
      col,
      overflowMs = 0,
      timeLeftMs = 0,
      blitzAddedMs = 0,
      skillsUsed = 0,
      iceBroken = 0,
      wildCleared = 0,
      clearedCount = 0,
    } = s;
    const cols = colsFor(mode),
      size = cols * ROWS;
    const over = board.slice(0, cols).some(Boolean);
    Object.assign(this, {
      mode,
      cols,
      size,
      daily: mode === 'daily' ? daily : '',
      board: board.slice(),
      frozen: frozen ? frozen.slice() : Array(size).fill(0),
      points,
      energy,
      current,
      currentFrozen: !!currentFrozen,
      next,
      nextFrozen: !!nextFrozen,
      hold,
      holdFrozen: !!holdFrozen,
      holdUsed: !!holdUsed,
      holdsUsed,
      drops,
      highest,
      seed,
      col,
      phase: 'aim',
      cursor: (ROWS - 1) * cols + col,
      picked: -1,
      up: false,
      combo: 0,
      marking: [],
      groups: [],
      moves: [],
      elapsed: 0,
      duration: 0,
      direct: false,
      overflowMs: over ? overflowMs : 0,
      overflowActive: over,
      timeLeftMs: mode === 'blitz' ? timeLeftMs : 0,
      blitzAddedMs,
      endReason: '',
      skillsUsed,
      iceBroken,
      wildCleared,
      clearedCount,
      lastWaveBonus: 0,
      actionSource: '',
      droppedOverLine: false,
    });
    this.emit('resume');
    return true;
  }
  setPhase(phase, duration = 0) {
    this.phase = phase;
    this.elapsed = 0;
    const rate =
      phase === 'drop' || phase === 'settle' || phase === 'bounce'
        ? BLITZ_SPEED
        : this.settings.speed;
    this.duration = duration > 0 ? Math.max(1, Math.round(duration / rate)) : 0;
    this.emit('state');
  }
  // Advance only in-flight animations until reaching a resting phase without burning timers.
  settleAnimations(maxSteps = 500) {
    let guard = 0;
    while (this.duration > 0 && guard++ < maxSteps) {
      this.tick(this.duration - this.elapsed);
    }
  }
  drop(c = this.col) {
    if (this.phase !== 'aim' || !Number.isInteger(c) || c < 0 || c >= this.cols) return;
    this.col = c;
    this.combo = 0;
    if (this.board[c]) {
      this.emit('full', c);
      return;
    }
    const lastRow = (ROWS - 1) * this.cols;
    let target = c;
    while (target < lastRow && !this.board[target + this.cols]) target += this.cols;
    this.drops++;
    this.holdUsed = false;
    this.actionSource = 'drop';
    this.droppedOverLine = target < this.cols;
    this.moves = [{ from: c - this.cols, to: target, type: this.current, frozen: this.currentFrozen }];
    this.newBoard = this.board.slice();
    this.newBoard[target] = this.current;
    this.newFrozen = this.frozen.slice();
    this.newFrozen[target] = this.currentFrozen ? 1 : 0;
    this.current = this.next;
    this.currentFrozen = this.nextFrozen;
    const rolled = this.rollPiece();
    this.next = rolled.type;
    this.nextFrozen = rolled.frozen;
    this.emit('drop');
    this.setPhase('drop', 105 + 40 * Math.floor(target / this.cols));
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
      if (this.board.filter((v, i) => v && !this.frozen[i]).length < 2) {
        this.emit('few');
        return;
      }
      this.cursor = this.nearestPickable(this.col);
      this.col = this.cursor % this.cols;
      this.picked = -1;
      this.setPhase('pick');
    } else if (n === 2) {
      this.combo = 0;
      this.energy -= cost;
      this.skillsUsed++;
      this.actionSource = 'flip';
      this.droppedOverLine = false;
      this.up = true;
      this.emit('flip');
      this.settle();
    } else {
      const last = [];
      for (let i = (ROWS - 1) * this.cols; i < this.size; i++) if (this.board[i]) last.push(i);
      if (!last.length) {
        this.emit('empty');
        return;
      }
      this.combo = 0;
      this.energy -= cost;
      this.skillsUsed++;
      this.actionSource = 'clear';
      this.droppedOverLine = false;
      this.clear(last, true);
    }
  }
  pick(i) {
    if (this.phase !== 'pick' || !Number.isInteger(i) || i < 0 || i >= this.size) return;
    if (!this.board[i]) {
      this.emit('vacant');
      return;
    }
    if (this.frozen[i]) {
      this.cursor = i;
      this.col = i % this.cols;
      this.emit('frozen');
      return;
    }
    this.cursor = i;
    this.col = i % this.cols;
    if (this.picked < 0) {
      this.picked = i;
      this.emit('first');
      return;
    }
    if (this.picked === i) {
      this.picked = -1;
      this.emit('unpick', i);
      return;
    }
    const j = this.picked;
    this.picked = -1;
    this.energy -= this.settings.costs[0];
    this.skillsUsed++;
    this.actionSource = 'swap';
    this.droppedOverLine = false;
    this.combo = 0;
    this.newBoard = this.board.slice();
    this.newBoard[i] = this.board[j];
    this.newBoard[j] = this.board[i];
    this.newFrozen = this.frozen.slice();
    this.moves = [
      { from: i, to: j, type: this.board[i], frozen: false },
      { from: j, to: i, type: this.board[j], frozen: false },
    ];
    this.emit('swap');
    this.setPhase('swap', 245);
  }
  settle() {
    const { result, moves, frozen } = compact(this.board, this.up, this.frozen, this.cols);
    if (!moves.length) {
      this.check();
      return;
    }
    const rows = Math.max(...moves.map((m) => Math.abs(m.to - m.from) / this.cols));
    this.moves = moves;
    this.newBoard = result;
    this.newFrozen = frozen;
    this.setPhase('settle', 95 + rows * (this.up ? 90 : 44));
  }
  check() {
    const hits = matchRows(this.board, this.cols);
    if (hits.length) this.clear(hits, false);
    else if (this.up) this.setPhase('ceiling', 225);
    else {
      this.combo = 0;
      this.droppedOverLine = false;
      const over = this.overCols();
      const wasActive = this.overflowActive;
      if (over.length) {
        this.overflowActive = true;
        this.setPhase('aim');
        if (!wasActive) this.emit('danger', over);
      } else {
        const savedRemain = wasActive ? Math.max(0, OVERFLOW_MS - this.overflowMs) : OVERFLOW_MS;
        this.overflowMs = 0;
        this.overflowActive = false;
        this.setPhase('aim');
        if (wasActive) this.emit('safe', savedRemain);
      }
    }
  }
  clear(hits, direct) {
    this.direct = direct;
    this.marking = hits;
    const removed = direct ? hits : hits.filter((i) => !this.frozen[i]);
    const rawGroups = direct ? [hits] : runs(this.board, this.cols);
    this.groups = rawGroups
      .map((gr) => (direct ? gr : gr.filter((i) => !this.frozen[i])))
      .filter((gr) => gr.length > 0);
    if (!direct && removed.length > 0) {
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
          if (this.newFrozen) this.frozen = this.newFrozen;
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
          const hitSet = new Set(hits);
          const removed = this.direct ? hits : hits.filter((i) => !this.frozen[i]);
          const directFrozen = this.direct ? hits.filter((i) => this.frozen[i]) : [];
          const cracked = this.direct ? [] : hits.filter((i) => this.frozen[i]);
          // Inspect group compositions before clearing tiles (for achievements & combo scoring).
          let wildBridge = false;
          let maxGroupLen = 0;
          const topRowCleared = !this.direct && removed.some((i) => i < this.cols);
          for (const gr of this.groups) {
            if (gr.length > maxGroupLen) maxGroupLen = gr.length;
            if (!this.direct) {
              let hasWild = false;
              const normals = new Set();
              for (const idx of gr) {
                const t = this.board[idx];
                if (t === WILD) hasWild = true;
                else if (t) normals.add(t);
              }
              if (hasWild && normals.size >= 2) wildBridge = true;
            }
          }
          const neighbors = new Set();
          for (const i of hits) {
            const c = i % this.cols,
              r = Math.floor(i / this.cols);
            if (r > 0) neighbors.add(i - this.cols);
            if (r < ROWS - 1) neighbors.add(i + this.cols);
            if (c > 0) neighbors.add(i - 1);
            if (c < this.cols - 1) neighbors.add(i + 1);
          }
          const thawed = cracked.slice();
          for (const nb of neighbors) {
            if (!hitSet.has(nb) && this.board[nb] && this.frozen[nb]) {
              thawed.push(nb);
            }
          }
          for (const i of thawed) this.frozen[i] = 0;
          for (const i of removed) {
            if (this.board[i] === WILD) this.wildCleared++;
            this.board[i] = 0;
            this.frozen[i] = 0;
          }
          const oldLevel = this.settings.level;
          const oldIce = this.settings.iceRate;
          this.lastWaveBonus = 0;
          if (removed.length) {
            this.clearedCount += removed.length;
            const bonusPerGroup =
              !this.direct && this.settings.comboScore ? comboBonusPoints(this.combo) : 0;
            this.lastWaveBonus = bonusPerGroup;
            this.points += removed.length + bonusPerGroup * this.groups.length;
            if (!this.direct) {
              const bonus = this.combo >= 2 && this.settings.comboBonus;
              const gain = bonus ? 2 : 1;
              this.energy = Math.min(this.settings.cap, this.energy + gain);
              if (bonus) this.emit('bonus', gain);
              if (this.settings.timed) {
                const addMs = blitzTimeBonusMs(this.combo);
                if (addMs > 0) {
                  this.timeLeftMs = Math.min(BLITZ_MS, this.timeLeftMs + addMs);
                  this.blitzAddedMs += addMs;
                  this.emit('timeAdd', addMs / 1000);
                }
              }
            }
            if (this.settings.level > oldLevel) this.emit('unlock', this.settings.level);
            if (this.settings.iceRate > oldIce) this.emit('ice', this.settings.iceRate);
          }
          const shattered = directFrozen.length ? thawed.concat(directFrozen) : thawed;
          if (shattered.length) {
            this.iceBroken += shattered.length;
            this.emit('thaw', shattered);
          }
          if (removed.length) {
            this.emit('wave', {
              removedCount: removed.length,
              maxGroupLen,
              groupCount: this.groups.length,
              combo: this.combo,
              direct: this.direct,
              directFullRow: this.direct && removed.length === this.cols,
              source: this.actionSource,
              wildBridge,
              clutchTop: this.actionSource === 'drop' && this.droppedOverLine && topRowCleared,
            });
            this.emit('score', removed);
          }
          this.marking = [];
          this.direct = false;
          this.settle();
          break;
        }
      }
    }
    if (ms > 0 && (this.phase === 'aim' || this.phase === 'pick')) {
      const over = this.overCols().length > 0;
      const timed = this.settings.timed;
      if (over || timed) {
        let step = ms;
        if (over) step = Math.min(step, OVERFLOW_MS - this.overflowMs);
        if (timed) step = Math.min(step, this.timeLeftMs);
        step = Math.max(0, step);

        if (over) {
          const prevSec = Math.ceil((OVERFLOW_MS - this.overflowMs) / 1000);
          this.overflowMs = Math.min(OVERFLOW_MS, this.overflowMs + step);
          const nextSec = Math.ceil((OVERFLOW_MS - this.overflowMs) / 1000);
          if (this.overflowMs < OVERFLOW_MS && nextSec < prevSec && nextSec <= 3 && nextSec >= 1) {
            this.emit('warn', nextSec);
          }
        }
        if (timed) {
          const prevSec = Math.ceil(this.timeLeftMs / 1000);
          this.timeLeftMs = Math.max(0, this.timeLeftMs - step);
          const nextSec = Math.ceil(this.timeLeftMs / 1000);
          if (this.timeLeftMs > 0 && nextSec < prevSec && nextSec <= 10 && nextSec >= 1) {
            this.emit('timeWarn', nextSec);
          }
        }
        if (over && this.overflowMs >= OVERFLOW_MS) {
          this.picked = -1;
          this.endReason = 'overflow';
          this.setPhase('over');
          this.emit('over', 'overflow');
        } else if (timed && this.timeLeftMs <= 0) {
          this.picked = -1;
          this.endReason = 'timeout';
          this.setPhase('over');
          this.emit('over', 'timeout');
        }
      }
    }
  }
}
const OrbiRules = {
  OrbiGame,
  matchRows,
  runs,
  compact,
  rules,
  milestones,
  blitzMilestones,
  comboBonusPoints,
  blitzTimeBonusMs,
  WILD,
  ROWS,
  SAFE_ROWS,
  OVERFLOW_MS,
  BLITZ_MS,
  BLITZ_SPEED,
  colsFor,
  dailyKey,
  dailySeed,
};
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiRules;
if (typeof window !== 'undefined') Object.assign(window, OrbiRules);
