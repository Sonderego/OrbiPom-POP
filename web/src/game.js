// 消除！山团团！  Logic independent of the display and the input device.
'use strict';
const RogueLib =
  typeof module !== 'undefined' && module.exports
    ? require('./roguelike.js')
    : typeof window !== 'undefined'
      ? window.OrbiRogue
      : null;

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
const validMode = (m) =>
  m === 'growth' || m === 'classic' || m === 'daily' || m === 'blitz' || m === 'rogue';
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
  if (mode === 'rogue') {
    return {
      level: 0,
      cols: 9,
      types: 5,
      cap: 7,
      costs: [3, 4, 7],
      disabledSkills: [false, false, false],
      comboBonus: false,
      comboScore: false,
      comboScoreMult: 0,
      hold: false,
      holdLimit: 0,
      wild: false,
      wildRate: 0,
      iceRate: 0,
      iceStart: 0,
      iceHigh: 0,
      milestones: [],
      timed: false,
      speed: 1,
      overflowLimitMs: OVERFLOW_MS,
      rogue: null,
    };
  }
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
    disabledSkills: [false, false, false],
    comboBonus: level >= 2,
    comboScore: !classic,
    comboScoreMult: classic ? 0 : 1,
    hold: !classic,
    holdLimit: classic ? 0 : 1,
    wild: level >= 4,
    wildRate: level >= 4 ? 0.08 : 0,
    iceRate,
    iceStart,
    iceHigh,
    milestones: msList,
    timed: blitz,
    speed: blitz ? BLITZ_SPEED : 1,
    overflowLimitMs: OVERFLOW_MS,
    rogue: null,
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
function cloneRogue(r) {
  if (!r) return null;
  return {
    ...r,
    pool: r.pool.slice(),
    cards: r.cards.slice(),
    offer: r.offer ? r.offer.slice() : null,
  };
}
function validRogueState(r) {
  if (!r || typeof r !== 'object' || !RogueLib) return false;
  if (!Array.isArray(r.pool) || r.pool.length < 4 || r.pool.length > 8) return false;
  const poolSet = new Set(r.pool);
  if (poolSet.size !== r.pool.length) return false;
  for (const p of r.pool) if (!uint(p) || p < 1 || p > 8) return false;
  if (!Array.isArray(r.cards) || r.cards.length > 60) return false;
  for (const id of r.cards) if (!RogueLib.getCard(id)) return false;
  if (!uint(r.draftCount) || !uint(r.nextDraftAt) || !uint(r.rerolls)) return false;
  if (r.offer !== null && r.offer !== undefined) {
    if (!Array.isArray(r.offer) || r.offer.length < 1 || r.offer.length > 4) return false;
    for (const id of r.offer) if (!RogueLib.getCard(id)) return false;
  }
  for (const k of [
    'spotlight',
    'molten',
    'swords',
    'rossiCount',
    'comboChainCount',
    'nextSkillDiscount',
    'shield',
    'thermalCapGain',
    'thermalIceCount',
    'tempoCapGain',
    'lastColor',
    'wildHoldCooldown',
    'extraRedPenaltyMs',
    'tornadoTriggered',
  ]) {
    if (r[k] !== undefined && !uint(r[k])) return false;
  }
  if (r.extraIce !== undefined && (typeof r.extraIce !== 'number' || r.extraIce < 0 || r.extraIce > 0.5))
    return false;
  return true;
}

class OrbiGame {
  constructor(emit = () => {}, seed, mode = 'growth') {
    this.emit = emit;
    this.reset('menu', mode, seed);
  }
  get settings() {
    if (this.mode === 'rogue' && this.rogue && RogueLib) {
      const m = RogueLib.buildModifiers(this.rogue);
      return {
        level: 0,
        cols: 9,
        pool: m.pool,
        types: m.types,
        cap: m.cap,
        costs: m.costs,
        baseCosts: m.baseCosts,
        disabledSkills: m.disabledSkills,
        comboBonus: m.comboBonus,
        comboScore: m.comboScore,
        comboScoreMult: m.comboScoreMult,
        hold: m.hold,
        holdLimit: m.holdLimit,
        wild: m.wild,
        wildRate: m.wildRate,
        iceRate: m.iceRate,
        iceStart: 0,
        iceHigh: 0,
        milestones: [],
        timed: false,
        speed: 1,
        overflowLimitMs: m.overflowLimitMs,
        rogue: m,
      };
    }
    return rules(this.mode, this.points);
  }
  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  overCols() {
    const cols = [];
    if (this.up || this.phase === 'ceiling') return cols;
    const movingOut = new Set();
    for (const m of this.moves) {
      if (m.from >= 0 && m.from < this.cols && m.to >= this.cols) {
        movingOut.add(m.from);
      }
    }
    for (let c = 0; c < this.cols; c++) {
      if (this.board[c] && !movingOut.has(c)) cols.push(c);
    }
    return cols;
  }
  get overflowing() {
    return !this.up && this.overCols().length > 0;
  }
  get overflowLimit() {
    return this.settings.overflowLimitMs || OVERFLOW_MS;
  }
  get overflowFrozen() {
    return this.phase !== 'aim';
  }
  get overflowRemaining() {
    return Math.max(0, this.overflowLimit - this.overflowMs);
  }
  roll() {
    // All gameplay randomness lives here. Cosmetic effects never advance it.
    if (this.mode === 'rogue' && this.rogue && RogueLib) {
      const m = this.settings.rogue;
      const r = this.rand();
      if (m.wild && r < m.wildRate) return WILD;
      const pool = m.pool;
      const spot = m.spotlightPet && pool.includes(m.spotlightPet) ? m.spotlightPet : 0;
      const r2 = m.wild ? (r - m.wildRate) / Math.max(0.0001, 1 - m.wildRate) : r;
      if (spot && pool.length > 1) {
        const spotShare = Math.min(0.6, 1 / pool.length + 0.10);
        if (r2 < spotShare) return spot;
        const others = pool.filter((p) => p !== spot);
        const idx = Math.min(
          others.length - 1,
          Math.floor(((r2 - spotShare) / Math.max(0.0001, 1 - spotShare)) * others.length),
        );
        return others[idx];
      }
      return pool[Math.min(pool.length - 1, Math.floor(r2 * pool.length))];
    }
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
  initRogueState() {
    const bag = [1, 2, 3, 4, 5, 6, 7, 8];
    const pool = [];
    for (let i = 0; i < 5; i++) {
      const idx = Math.floor(this.rand() * bag.length);
      pool.push(bag.splice(idx, 1)[0]);
    }
    pool.sort((a, b) => a - b);
    return {
      pool,
      cards: [],
      draftCount: 0,
      nextDraftAt: RogueLib ? RogueLib.nextDraftThreshold(0, 1) : 20,
      rerolls: 2,
      offer: null,
      offerIsContract: false,
      won: false,
      victoryPending: false,
      endless: false,
      spotlight: 0,
      molten: 0,
      swords: 0,
      rossiCount: 0,
      freeSkill: false,
      comboChainCount: 0,
      nextSkillDiscount: 0,
      shield: 0,
      shieldUsedAtDraft: -1,
      thermalCapGain: 0,
      thermalIceCount: 0,
      tempoCapGain: 0,
      lastColor: 0,
      wildHoldCooldown: 0,
      fromHoldWild: false,
      gravityEchoPending: false,
      extraIce: 0,
      extraRedPenaltyMs: 0,
      tornadoTriggered: 0,
    };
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
    this.groupScores = [];
    this.rogue = this.mode === 'rogue' ? this.initRogueState() : null;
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
      holdUsesThisTurn: 0,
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
      activeHoldWild: false,
    });
    this.emit(phase === 'menu' ? 'menu' : 'start');
  }
  addEnergy(delta) {
    if (delta <= 0) return;
    const cap = this.settings.cap;
    const overflow = Math.max(0, this.energy + delta - cap);
    this.energy = Math.min(cap, this.energy + delta);
    const overPts = this.settings.rogue?.overflowEnergyToScore || 0;
    if (overflow > 0 && overPts > 0) {
      const pts = overflow * overPts;
      this.points += pts;
      this.emit('rogueProc', { id: 'super_cap', text: '💠 溢出转分 +' + pts });
    }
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
    const allowFrozen = !!this.settings.rogue?.swapFrozenAllowed;
    const ok = (idx) => this.board[idx] && (allowFrozen || !this.frozen[idx]);
    for (let r = ROWS - 1; r >= 0; r--) {
      const idx = r * this.cols + preferredCol;
      if (ok(idx)) return idx;
    }
    let bestIdx = (ROWS - 1) * this.cols + preferredCol,
      bestDist = Infinity;
    for (let i = 0; i < this.size; i++) {
      if (!ok(i)) continue;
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
    const limit = this.settings.holdLimit || 0;
    if (!limit || this.phase !== 'aim') return false;
    if (this.holdUsesThisTurn >= limit) {
      this.emit('holdLocked');
      return false;
    }
    const m = this.settings.rogue;
    this.holdUsesThisTurn++;
    this.holdUsed = this.holdUsesThisTurn >= limit;
    this.holdsUsed++;

    let incomingFrozen = this.currentFrozen;
    if (m?.holdMeltsIce && incomingFrozen) {
      incomingFrozen = false;
      this.iceBroken++;
      this.applyIceBreakRewards(1);
      this.emit('rogueProc', { id: 'hold_warm', text: '🧤 暖手融冰' });
    }
    const stashingWild = this.current === WILD;
    let pulledWild = false;

    if (!this.hold) {
      this.hold = this.current;
      this.holdFrozen = incomingFrozen;
      this.current = this.next;
      this.currentFrozen = this.nextFrozen;
      const rolled = this.rollPiece();
      this.next = rolled.type;
      this.nextFrozen = rolled.frozen;
    } else {
      const t = this.current;
      pulledWild = this.hold === WILD;
      this.current = this.hold;
      this.currentFrozen = this.holdFrozen;
      this.hold = t;
      this.holdFrozen = incomingFrozen;
    }
    if (this.rogue && m?.wildVault) {
      if (stashingWild && this.rogue.wildHoldCooldown <= 0) {
        this.rogue.wildHoldCooldown = 3;
        this.addEnergy(2);
        this.emit('rogueProc', { id: 'wild_vault', text: '🏦 黄金储备 +2⚡' });
      }
      this.rogue.fromHoldWild = pulledWild;
    }
    this.emit('hold');
    this.emit('state');
    return true;
  }
  // Only boards at rest may be saved. During pick/draft/victory no animation is running.
  snapshot() {
    if (!['aim', 'pick', 'draft', 'victory'].includes(this.phase)) return null;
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
      holdUsesThisTurn,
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
      rogue,
    } = this;
    const hasIce = currentFrozen || nextFrozen || holdFrozen || frozen.some(Boolean);
    return {
      version: 4,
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
      ...(holdUsesThisTurn > 0 ? { holdUsesThisTurn } : {}),
      ...(holdsUsed > 0 ? { holdsUsed } : {}),
      drops,
      highest,
      seed,
      col,
      ...(overflowMs > 0 ? { overflowMs: Math.floor(overflowMs) } : {}),
      ...(mode === 'blitz' ? { timeLeftMs: Math.max(1, Math.round(timeLeftMs)) } : {}),
      ...(blitzAddedMs > 0 ? { blitzAddedMs: Math.round(blitzAddedMs) } : {}),
      ...(skillsUsed > 0 ? { skillsUsed } : {}),
      ...(iceBroken > 0 ? { iceBroken } : {}),
      ...(wildCleared > 0 ? { wildCleared } : {}),
      ...(clearedCount > 0 ? { clearedCount } : {}),
      ...(mode === 'rogue' && rogue ? { rogue: cloneRogue(rogue) } : {}),
    };
  }
  static valid(s) {
    if (!s || (s.version !== 3 && s.version !== 4) || !validMode(s.mode)) return false;
    if (s.mode === 'rogue' && s.version !== 4) return false;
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

    let cap, holdAllowed, maxOverflow, tileValid;
    if (s.mode === 'rogue') {
      if (!validRogueState(s.rogue)) return false;
      const m = RogueLib.buildModifiers(s.rogue);
      cap = m.cap;
      holdAllowed = m.hold;
      maxOverflow = m.overflowLimitMs;
      tileValid = (v) => uint(v) && v <= 9 && (v !== WILD || m.wild);
    } else {
      if (s.rogue !== undefined) return false;
      const r = rules(s.mode, s.points);
      cap = r.cap;
      holdAllowed = r.hold;
      maxOverflow = OVERFLOW_MS;
      tileValid = (v) => uint(v) && v <= r.types;
    }

    if (!s.current || !s.next || ![s.current, s.next, ...s.board].every(tileValid) || s.energy > cap)
      return false;
    if (s.hold !== undefined) {
      if (!holdAllowed || !uint(s.hold) || s.hold < 1 || !tileValid(s.hold)) return false;
    }
    if (s.holdUsed !== undefined) {
      if (typeof s.holdUsed !== 'boolean' || (s.holdUsed && !holdAllowed)) return false;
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
      if (!uint(s.overflowMs) || s.overflowMs >= maxOverflow) return false;
      const anyOver = s.board.slice(0, cols).some(Boolean);
      if (s.overflowMs > 0 && !anyOver) return false;
    }
    if (s.mode === 'blitz') {
      if (!uint(s.timeLeftMs) || s.timeLeftMs < 1 || s.timeLeftMs > BLITZ_MS) return false;
    } else if (s.timeLeftMs !== undefined) {
      return false;
    }
    for (const k of [
      'holdUsesThisTurn',
      'holdsUsed',
      'blitzAddedMs',
      'skillsUsed',
      'iceBroken',
      'wildCleared',
      'clearedCount',
    ]) {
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
      holdUsesThisTurn,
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
      rogue = null,
    } = s;
    const cols = colsFor(mode),
      size = cols * ROWS;
    const over = board.slice(0, cols).some(Boolean);
    const rCopy = mode === 'rogue' ? cloneRogue(rogue) : null;
    const phase =
      rCopy && rCopy.victoryPending
        ? 'victory'
        : rCopy && rCopy.offer && rCopy.offer.length
          ? 'draft'
          : 'aim';
    const uses = holdUsesThisTurn !== undefined ? holdUsesThisTurn : holdUsed ? 1 : 0;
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
      holdUsesThisTurn: uses,
      holdsUsed,
      drops,
      highest,
      seed,
      col,
      phase,
      cursor: (ROWS - 1) * cols + col,
      picked: -1,
      up: false,
      combo: 0,
      marking: [],
      groups: [],
      groupScores: [],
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
      activeHoldWild: false,
      rogue: rCopy,
    });
    this.emit('resume');
    if (phase === 'victory') this.emit('victory');
    else if (phase === 'draft') {
      this.emit('draft', {
        offer: rCopy.offer,
        isContract: !!rCopy.offerIsContract,
        round: rCopy.draftCount + 1,
      });
    }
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
    this.holdUsesThisTurn = 0;
    this.holdUsed = false;
    this.actionSource = 'drop';
    this.droppedOverLine = target < this.cols;
    if (this.rogue) {
      this.activeHoldWild = !!(this.rogue.fromHoldWild && this.current === WILD);
      this.rogue.fromHoldWild = false;
      if (this.rogue.wildHoldCooldown > 0) this.rogue.wildHoldCooldown--;
    } else {
      this.activeHoldWild = false;
    }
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
  consumeSkillEnergy(skillIdx) {
    const cost = this.settings.costs[skillIdx];
    this.energy -= cost;
    if (this.rogue) {
      if (this.rogue.freeSkill) this.rogue.freeSkill = false;
      else if (this.rogue.nextSkillDiscount > 0) this.rogue.nextSkillDiscount = 0;
    }
  }
  applyIceBreakRewards(count) {
    if (!count || !this.rogue) return;
    const m = this.settings.rogue;
    if (m.iceBreakScore > 0) {
      this.points += count * m.iceBreakScore;
    }
    if (m.iceBreakEnergy && count >= 2) {
      this.addEnergy(1);
    }
    if (m.thermalRec) {
      this.rogue.thermalIceCount += count;
      while (this.rogue.thermalIceCount >= 5) {
        this.rogue.thermalIceCount -= 5;
        if (this.rogue.thermalCapGain < 4) {
          this.rogue.thermalCapGain++;
          this.emit('rogueProc', { id: 'thermal_rec', text: '♨️ 热能回收 上限+1' });
        }
        this.addEnergy(2);
      }
    }
  }
  meltRandomIce(maxCount) {
    const frozenCells = [];
    for (let i = 0; i < this.size; i++) if (this.board[i] && this.frozen[i]) frozenCells.push(i);
    if (!frozenCells.length) return [];
    const melted = [];
    for (let k = 0; k < maxCount && frozenCells.length; k++) {
      const idx = Math.floor(this.rand() * frozenCells.length);
      const cell = frozenCells.splice(idx, 1)[0];
      this.frozen[cell] = 0;
      melted.push(cell);
    }
    if (melted.length) {
      this.iceBroken += melted.length;
      this.applyIceBreakRewards(melted.length);
      this.emit('thaw', melted);
    }
    return melted;
  }
  onSkillFired() {
    if (!this.rogue) return;
    const m = this.settings.rogue;
    if (m.skillTempo) {
      if (this.rogue.tempoCapGain < 3) this.rogue.tempoCapGain++;
      this.points += 5;
      this.emit('rogueProc', { id: 'skill_tempo', text: '🎵 节拍器 +5分' });
    }
    if (m.pet7 && this.rogue.swords > 0) {
      const n = this.rogue.swords;
      const pts = n * 3;
      this.rogue.swords = 0;
      this.points += pts;
      this.emit('rogueProc', { id: 'pet_7', text: '⚡ 青霆剑×' + n + ' +' + pts });
    }
    if (m.polarStorm) {
      const melted = this.meltRandomIce(2);
      if (melted.length) {
        this.emit('rogueProc', { id: 'polar_storm', text: '🌨️ 极地风暴 碎冰×' + melted.length });
      }
    }
  }
  skill(n) {
    if (n === 1 && this.phase === 'pick') {
      this.picked = -1;
      this.setPhase('aim');
      return;
    }
    if (this.phase !== 'aim' || ![1, 2, 3].includes(n)) return;
    if (this.settings.disabledSkills?.[n - 1]) {
      this.emit('disabled');
      return;
    }
    const cost = this.settings.costs[n - 1];
    if (this.energy < cost) {
      this.emit('short', cost - this.energy);
      return;
    }
    if (n === 1) {
      const allowFrozen = !!this.settings.rogue?.swapFrozenAllowed;
      if (this.board.filter((v, i) => v && (allowFrozen || !this.frozen[i])).length < 2) {
        this.emit('few');
        return;
      }
      this.cursor = this.nearestPickable(this.col);
      this.col = this.cursor % this.cols;
      this.picked = -1;
      this.setPhase('pick');
    } else if (n === 2) {
      this.combo = 0;
      this.consumeSkillEnergy(1);
      this.skillsUsed++;
      this.actionSource = 'flip';
      this.droppedOverLine = false;
      this.activeHoldWild = false;
      if (this.rogue) this.rogue.gravityEchoPending = false;
      this.onSkillFired();
      this.up = true;
      this.emit('flip');
      this.settle();
    } else {
      const clearRows = this.settings.rogue?.clearRowsCount || 1;
      const startRow = Math.max(0, ROWS - clearRows);
      const targets = [];
      for (let i = startRow * this.cols; i < this.size; i++) if (this.board[i]) targets.push(i);
      if (!targets.length) {
        this.emit('empty');
        return;
      }
      this.combo = 0;
      this.consumeSkillEnergy(2);
      this.skillsUsed++;
      this.actionSource = 'clear';
      this.droppedOverLine = false;
      this.activeHoldWild = false;
      this.onSkillFired();
      this.clear(targets, true);
    }
  }
  pick(i) {
    if (this.phase !== 'pick' || !Number.isInteger(i) || i < 0 || i >= this.size) return;
    if (!this.board[i]) {
      this.emit('vacant');
      return;
    }
    const allowFrozen = !!this.settings.rogue?.swapFrozenAllowed;
    if (this.frozen[i] && !allowFrozen) {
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
    this.consumeSkillEnergy(0);
    this.skillsUsed++;
    this.actionSource = 'swap';
    this.droppedOverLine = false;
    this.activeHoldWild = false;
    this.combo = 0;
    this.onSkillFired();
    this.newBoard = this.board.slice();
    this.newBoard[i] = this.board[j];
    this.newBoard[j] = this.board[i];
    this.newFrozen = this.frozen.slice();
    this.newFrozen[i] = this.frozen[j];
    this.newFrozen[j] = this.frozen[i];
    this.moves = [
      { from: i, to: j, type: this.board[i], frozen: !!this.frozen[i] },
      { from: j, to: i, type: this.board[j], frozen: !!this.frozen[j] },
    ];
    this.emit('swap');
    this.setPhase('swap', 245);
  }
  triggerTornado() {
    // Tangtang's water tornado: removes the topmost tile of the tallest column (prioritizing overflowing columns).
    let bestRow = ROWS;
    const candidates = [];
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < ROWS; r++) {
        const idx = r * this.cols + c;
        if (this.board[idx]) {
          if (r < bestRow) {
            bestRow = r;
            candidates.length = 0;
            candidates.push(idx);
          } else if (r === bestRow) {
            candidates.push(idx);
          }
          break;
        }
      }
    }
    if (!candidates.length) return false;
    const target = candidates[Math.floor(this.rand() * candidates.length)];
    const wasFrozen = !!this.frozen[target];
    if (this.board[target] === WILD) this.wildCleared++;
    this.board[target] = 0;
    this.frozen[target] = 0;
    this.clearedCount++;
    this.points += 1;
    if (this.rogue) this.rogue.tornadoTriggered++;
    if (wasFrozen) {
      this.iceBroken++;
      this.applyIceBreakRewards(1);
      this.emit('thaw', [target]);
    }
    this.emit('tornado', target);
    return true;
  }
  addRandomStandbyPet() {
    if (!this.rogue || !RogueLib) return 0;
    const standby = RogueLib.ALL_NORMAL_PETS.filter((p) => !this.rogue.pool.includes(p));
    if (!standby.length) return 0;
    const picked = standby[Math.floor(this.rand() * standby.length)];
    this.rogue.pool.push(picked);
    this.rogue.pool.sort((a, b) => a - b);
    return picked;
  }
  chooseCard(cardId) {
    if (this.phase !== 'draft' || !this.rogue || !RogueLib) return false;
    if (!this.rogue.offer || !this.rogue.offer.includes(cardId)) return false;
    const card = RogueLib.getCard(cardId);
    if (!card) return false;

    const previousLimit = this.overflowLimit;
    this.rogue.cards.push(cardId);
    // One-time immediate card effects:
    if (card.invitePet) {
      if (!this.rogue.pool.includes(card.invitePet)) {
        this.rogue.pool.push(card.invitePet);
        this.rogue.pool.sort((a, b) => a - b);
      }
      this.addEnergy(4);
    } else if (cardId === 'energy_tank') {
      this.addEnergy(5);
    } else if (cardId === 'fate_four') {
      this.rogue.rerolls += 2;
    } else if (cardId === 'gambler_glass') {
      this.rogue.rerolls += 2;
      if (!this.addRandomStandbyPet()) this.rogue.extraIce += 0.08;
    } else if (cardId === 'wild_contract') {
      this.next = WILD;
      this.nextFrozen = false;
      if (!this.addRandomStandbyPet()) this.rogue.extraIce += 0.08;
    } else if (cardId === 'pet_9') {
      if (!this.addRandomStandbyPet()) this.rogue.extraRedPenaltyMs += 500;
    } else if (cardId === 'slim_squad') {
      if (this.rogue.pool.length > 4) {
        const idx = Math.floor(this.rand() * this.rogue.pool.length);
        const removedPet = this.rogue.pool.splice(idx, 1)[0];
        if (this.rogue.spotlight === removedPet) this.rogue.spotlight = 0;
      }
    } else if (cardId === 'spotlight') {
      this.rogue.spotlight = this.rogue.pool[Math.floor(this.rand() * this.rogue.pool.length)];
    } else if (cardId === 'aegis_shield') {
      this.rogue.shield = 1;
      this.rogue.shieldUsedAtDraft = -1;
    }

    this.rogue.draftCount++;
    // Recharge Aegis Shield every 3 drafts after being consumed.
    if (
      this.settings.rogue.aegisShield &&
      this.rogue.shield === 0 &&
      this.rogue.shieldUsedAtDraft >= 0 &&
      this.rogue.draftCount - this.rogue.shieldUsedAtDraft >= 3
    ) {
      this.rogue.shield = 1;
      this.rogue.shieldUsedAtDraft = -1;
      this.emit('rogueProc', { id: 'aegis_shield', text: '🛡️ 应急护盾已重充' });
    }

    this.rogue.blessing = false;
    this.rogue.offer = null;
    this.rogue.offerIsContract = false;
    this.rogue.nextDraftAt = RogueLib.nextDraftThreshold(
      this.rogue.draftCount,
      this.settings.rogue.thresholdScale,
    );
    this.energy = Math.min(this.energy, this.settings.cap);
    // A shorter limit must not retroactively expire a paused rescue or invalidate the save.
    if (this.overflowMs && previousLimit !== this.overflowLimit) {
      this.overflowMs *= this.overflowLimit / previousLimit;
    }
    this.resolveMilestone();
    // Observers can now distinguish a completed pick from another earned draft.
    this.emit('cardPicked', cardId);
    return true;
  }
  resolveMilestone() {
    const r = this.rogue;
    if (r && !r.won && this.points >= RogueLib.ROGUE_WIN_SCORE) {
      r.won = true;
      r.victoryPending = true;
      this.setPhase('victory');
      this.emit('victory');
      return;
    }
    if (r && this.points >= r.nextDraftAt) {
      if (!r.offer) {
        const rolled = RogueLib.rollOffer(r, () => this.rand());
        r.offer = rolled.offer;
        r.offerIsContract = rolled.isContract;
      }
      if (r.offer.length) {
        this.setPhase('draft');
        this.emit('draft', {
          offer: r.offer,
          isContract: r.offerIsContract,
          round: r.draftCount + 1,
        });
        return;
      }
      // Endless play can exhaust the pool. Never open a mandatory, empty draft.
      r.offer = null;
      r.nextDraftAt = Number.MAX_SAFE_INTEGER;
    }
    this.setPhase('aim');
  }
  rerollDraft() {
    if (this.phase !== 'draft' || !this.rogue || !RogueLib) return false;
    if (this.rogue.rerolls <= 0) {
      this.emit('noReroll');
      return false;
    }
    this.rogue.rerolls--;
    const prev = this.rogue.offer || [];
    const rolled = RogueLib.rollOffer(this.rogue, () => this.rand(), prev);
    this.rogue.offer = rolled.offer;
    this.rogue.offerIsContract = rolled.isContract;
    this.emit('reroll');
    this.emit('draft', {
      offer: this.rogue.offer,
      isContract: this.rogue.offerIsContract,
      round: this.rogue.draftCount + 1,
    });
    return true;
  }
  finishRogueVictory() {
    if (this.phase !== 'victory' || !this.rogue) return false;
    this.rogue.victoryPending = false;
    this.endReason = 'victory';
    this.setPhase('over');
    this.emit('over', 'victory');
    return true;
  }
  continueEndless() {
    if (this.phase !== 'victory' || !this.rogue || !RogueLib) return false;
    this.rogue.victoryPending = false;
    this.rogue.endless = true;
    this.rogue.blessing = true;
    // Grant a victory blessing draft right away before climbing to endless thresholds (1300+).
    const rolled = RogueLib.rollOffer(this.rogue, () => this.rand());
    this.rogue.offer = rolled.offer;
    this.rogue.offerIsContract = false;
    this.setPhase('draft');
    this.emit('endless');
    this.emit('draft', {
      offer: this.rogue.offer,
      isContract: false,
      round: this.rogue.draftCount + 1,
      blessing: true,
    });
    return true;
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
      this.activeHoldWild = false;
      if (this.rogue && this.rogue.gravityEchoPending) {
        this.rogue.gravityEchoPending = false;
        this.points += 15;
        this.addEnergy(3);
        this.emit('rogueProc', { id: 'gravity_echo', text: '🌌 天降回响 +15分 +3⚡' });
      }
      const over = this.overCols();
      const wasActive = this.overflowActive;
      if (over.length) {
        this.overflowActive = true;
        if (!wasActive) this.emit('danger', over);
      } else {
        const savedRemain = wasActive ? Math.max(0, this.overflowLimit - this.overflowMs) : this.overflowLimit;
        this.overflowMs = 0;
        this.overflowActive = false;
        if (wasActive) {
          if (this.settings.rogue?.bladeDance) {
            this.points += 12;
            this.addEnergy(2);
            this.emit('rogueProc', { id: 'blade_dance', text: '⚔️ 刀尖脱险 +12分 +2⚡' });
          }
          this.emit('safe', savedRemain);
        }
      }
      this.resolveMilestone();
    }
  }
  clear(hits, direct) {
    this.direct = direct;
    this.marking = hits;
    const instantIce = !direct && !!this.settings.rogue?.iceInstantClear;
    const removed = direct || instantIce ? hits : hits.filter((i) => !this.frozen[i]);
    const rawGroups = direct ? [hits] : runs(this.board, this.cols);
    this.groups = rawGroups
      .map((gr) => (direct || instantIce ? gr : gr.filter((i) => !this.frozen[i])))
      .filter((gr) => gr.length > 0);
    if (!direct && removed.length > 0) {
      this.combo++;
      this.highest = Math.max(this.highest, this.combo);
    }
    this.setPhase('flash', direct ? 305 : 282);
    this.emit('flash', hits);
  }
  countTallCols(minHeight = 6) {
    let tall = 0;
    const cutoffRow = ROWS - minHeight;
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r <= cutoffRow; r++) {
        if (this.board[r * this.cols + c]) {
          tall++;
          break;
        }
      }
    }
    return tall;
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
          const pointsBefore = this.points;
          const energyBefore = this.energy;
          const hits = this.marking;
          const hitSet = new Set(hits);
          const m = this.settings.rogue;
          const instantIce = !this.direct && !!m?.iceInstantClear;
          const removed = this.direct || instantIce ? hits : hits.filter((i) => !this.frozen[i]);
          const directFrozen = this.direct || instantIce ? hits.filter((i) => this.frozen[i]) : [];
          const cracked = this.direct || instantIce ? [] : hits.filter((i) => this.frozen[i]);

          // Snapshot tile types & board metrics before clearing.
          const tallColsBefore = m?.bladeDance ? this.countTallCols(6) : 0;
          const groupMeta = [];
          let wildBridge = false;
          let maxGroupLen = 0;
          const topRowCleared = !this.direct && removed.some((i) => i < this.cols);
          for (const gr of this.groups) {
            if (gr.length > maxGroupLen) maxGroupLen = gr.length;
            let hasWild = false;
            const counts = {};
            const normals = new Set();
            let highRow = false;
            for (const idx of gr) {
              const t = this.board[idx];
              if (Math.floor(idx / this.cols) <= 3) highRow = true;
              if (t === WILD) hasWild = true;
              else if (t) {
                normals.add(t);
                counts[t] = (counts[t] || 0) + 1;
              }
            }
            if (!this.direct && hasWild && normals.size >= 2) wildBridge = true;
            let mainColor = 0,
              bestC = 0;
            for (const [k, v] of Object.entries(counts)) {
              if (v > bestC) {
                bestC = v;
                mainColor = Number(k);
              }
            }
            if (!mainColor && hasWild) mainColor = WILD;
            groupMeta.push({ gr, len: gr.length, hasWild, counts, normals, mainColor, highRow });
          }

          const neighbors = new Set();
          const nineGrid = !!m?.iceNineGrid;
          for (const i of hits) {
            const c = i % this.cols,
              r = Math.floor(i / this.cols);
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                if (!nineGrid && Math.abs(dr) + Math.abs(dc) > 1) continue;
                const nr = r + dr,
                  nc = c + dc;
                if (nr >= 0 && nr < ROWS && nc >= 0 && nc < this.cols) {
                  neighbors.add(nr * this.cols + nc);
                }
              }
            }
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

          const shattered = directFrozen.length ? thawed.concat(directFrozen) : thawed;
          const remainingFrozen = m?.iceMuseum
            ? this.frozen.reduce((acc, f, idx) => acc + (f && this.board[idx] ? 1 : 0), 0)
            : 0;

          const oldLevel = this.settings.level;
          const oldIce = this.settings.iceRate;
          this.lastWaveBonus = 0;
          this.groupScores = [];

          if (removed.length) {
            this.clearedCount += removed.length;
            if (!m) {
              // Standard modes (classic / growth / daily / blitz): exact original scoring.
              const bonusPerGroup =
                !this.direct && this.settings.comboScore ? comboBonusPoints(this.combo) : 0;
              this.lastWaveBonus = bonusPerGroup;
              for (const gm of groupMeta) this.groupScores.push(gm.len + bonusPerGroup);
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
            } else {
              // Roguelike scoring & card procs!
              const bonusPerGroup =
                !this.direct && m.comboScore
                  ? comboBonusPoints(this.combo) * m.comboScoreMult
                  : 0;
              this.lastWaveBonus = bonusPerGroup;
              const energyBeforeWave = this.energy;
              const waveMainColor = groupMeta[0]?.mainColor || 0;
              const diffColor =
                !this.direct &&
                m.colorWeave &&
                this.rogue.lastColor > 0 &&
                waveMainColor > 0 &&
                waveMainColor !== this.rogue.lastColor;
              const sameColor =
                !this.direct &&
                m.colorWeave &&
                this.rogue.lastColor > 0 &&
                waveMainColor === this.rogue.lastColor;

              let waveMult = m.scoreMult;
              if (!this.direct && m.swapMaster && this.actionSource === 'swap') waveMult *= 2;
              if (!this.direct && m.zeroGParty && this.actionSource === 'flip') waveMult *= 1.8;
              if (!this.direct && m.pet8 && this.up) waveMult *= 1.8;
              if (diffColor) waveMult *= 1.6;
              if (m.bladeDance && tallColsBefore > 0) waveMult *= 1 + 0.25 * tallColsBefore;

              let totalWavePts = 0;
              let triggeredHighAlt = false;
              let triggeredTornado = false;
              let triggeredPet1 = false;
              let triggeredPet5 = false;
              let triggeredPet6 = false;
              let triggeredPet7 = false;
              let wildCountWave = 0;
              let rossiClearedWave = 0;
              let laevClearedWave = 0;
              let bridgeQualified = false;

              for (const gm of groupMeta) {
                let base = gm.len;
                if (!this.direct && this.combo === 1 && gm.len === 3) {
                  if (m.comboScoreMult >= 2) base -= 1;
                  if (m.polarStorm && shattered.length === 0) base -= 1;
                  if (sameColor) base -= 1;
                  base = Math.max(1, base);
                }
                let flat = bonusPerGroup + (this.direct ? 0 : m.matchBonus);
                if (!this.direct) {
                  if (m.longRunLayers > 0 && gm.len >= 4) flat += (gm.len - 3) * 5 * m.longRunLayers;
                  if (m.fullBloomBonus > 0) flat += m.fullBloomBonus;
                  if (m.iceMuseum && remainingFrozen > 0) flat += Math.min(8, remainingFrozen);
                  if (m.spotlightPet && gm.counts[m.spotlightPet])
                    flat += gm.counts[m.spotlightPet] * 3;
                  if (m.pet1 && gm.counts[1]) {
                    flat += 4;
                    triggeredPet1 = true;
                  }
                  if (m.pet2 && gm.counts[2]) {
                    rossiClearedWave += gm.counts[2];
                    if (this.combo >= 2 || this.actionSource === 'swap') flat += gm.counts[2] * 3;
                  }
                  if (m.pet3 && gm.counts[3]) laevClearedWave += gm.counts[3];
                  if (m.pet4 && gm.counts[4]) {
                    flat += 3;
                    triggeredTornado = true;
                  }
                  if (m.pet5 && gm.counts[5]) {
                    triggeredPet5 = true;
                    if (m.iceRate === 0) flat += gm.counts[5] * 2;
                  }
                  if (m.pet6 && gm.counts[6]) triggeredPet6 = true;
                  if (m.pet7 && gm.counts[7]) triggeredPet7 = true;
                  if (gm.hasWild) {
                    if (gm.len >= 5 || gm.normals.size >= 2) bridgeQualified = true;
                  }
                }
                let gMult = 1;
                if (m.pet9 && gm.hasWild) gMult *= 2;
                if (!this.direct && m.pet6 && gm.counts[6] && energyBeforeWave >= m.cap / 2)
                  gMult *= 1.8;
                if (!this.direct && m.highAltitude && gm.highRow) {
                  gMult *= 2;
                  triggeredHighAlt = true;
                }
                if (!this.direct && m.wildVault && this.activeHoldWild && gm.hasWild) gMult *= 1.5;

                const gPts = Math.max(1, Math.round((base + flat) * gMult * waveMult));
                this.groupScores.push(gPts);
                totalWavePts += gPts;
              }

              // Count wilds removed in this wave accurately using delta
              for (const gm of groupMeta) {
                if (gm.hasWild) {
                  const normalSum = Object.values(gm.counts).reduce((a, b) => a + b, 0);
                  wildCountWave += gm.len - normalSum;
                }
              }

              this.points += totalWavePts;
              if (!this.direct && waveMainColor > 0) this.rogue.lastColor = waveMainColor;

              // Energy & wave-level procs
              if (!this.direct) {
                const comboExtra = this.combo >= 2 && m.comboBonus;
                const baseGain = comboExtra ? 2 : 1;
                this.addEnergy(baseGain);
                if (comboExtra) this.emit('bonus', baseGain);

                if (m.longRunLayers > 0 && maxGroupLen >= 4) this.addEnergy(1);
                if (m.doubleSalute && this.groups.length >= 2) {
                  this.points += 12;
                  this.addEnergy(2);
                  this.emit('rogueProc', { id: 'double_salute', text: '🎆 双响礼炮 +12分 +2⚡' });
                }
                if (m.pet8 && this.groups.length >= 2) {
                  this.points += 8;
                  this.emit('rogueProc', { id: 'pet_8', text: '🏹 猎矢对双 +8分' });
                }
                if (m.wildBridge && bridgeQualified) {
                  this.points += 15;
                  this.addEnergy(2);
                  this.emit('rogueProc', { id: 'wild_bridge', text: '🌈 双桥工程 +15分 +2⚡' });
                }
                if (m.pet9 && wildCountWave > 0) this.addEnergy(wildCountWave);
                if (triggeredPet1) this.rogue.nextSkillDiscount = 1;
                if (m.pet2 && rossiClearedWave > 0) {
                  this.rogue.rossiCount += rossiClearedWave;
                  while (this.rogue.rossiCount >= 3) {
                    this.rogue.rossiCount -= 3;
                    this.addEnergy(1);
                    this.emit('rogueProc', { id: 'pet_2', text: '🐺 狼群连斩 +1⚡' });
                  }
                }
                if (m.pet3 && laevClearedWave > 0) {
                  this.rogue.molten += laevClearedWave;
                  while (this.rogue.molten >= 4) {
                    this.rogue.molten -= 4;
                    this.points += 10;
                    this.addEnergy(2);
                    const melted = this.meltRandomIce(2);
                    this.emit('rogueProc', {
                      id: 'pet_3',
                      text: '🔥 熔火焚灭 +10分 +2⚡' + (melted.length ? ' 融冰×' + melted.length : ''),
                    });
                  }
                }
                if (triggeredPet5 && shattered.length > 0) {
                  this.points += 5;
                  this.addEnergy(2);
                  this.emit('rogueProc', { id: 'pet_5', text: '❄️ 冰冰弹 +5分 +2⚡' });
                }
                if (triggeredPet6 && energyBeforeWave < m.cap / 2) {
                  this.addEnergy(1);
                  this.emit('rogueProc', { id: 'pet_6', text: '☯ 意志形态 +1⚡' });
                }
                if (m.pet7 && (triggeredPet7 || this.combo >= 2)) {
                  this.rogue.swords = Math.min(9, this.rogue.swords + 1);
                }
                if (triggeredHighAlt) this.addEnergy(1);
                if (m.swapMaster && this.actionSource === 'swap' && this.combo === 1) {
                  this.addEnergy(2);
                }
                if (m.gravityEcho && this.actionSource === 'flip' && this.combo >= 2) {
                  this.rogue.gravityEchoPending = true;
                }
                if (m.freeChain && this.combo >= 2) {
                  this.rogue.comboChainCount++;
                  if (this.rogue.comboChainCount >= 3) {
                    this.rogue.comboChainCount = 0;
                    this.rogue.freeSkill = true;
                    this.emit('rogueProc', { id: 'free_chain', text: '🔗 下次技能免费！' });
                  }
                }
                if (triggeredTornado) {
                  this.triggerTornado();
                }
              } else if (m.heatSweep) {
                const refund = Math.floor(removed.length / 3);
                if (refund > 0) {
                  this.addEnergy(refund);
                  this.emit('rogueProc', { id: 'heat_sweep', text: '🧹 清道夫返能 +' + refund + '⚡' });
                }
              }
            }
          }

          if (shattered.length) {
            this.iceBroken += shattered.length;
            this.applyIceBreakRewards(shattered.length);
            this.emit('thaw', shattered);
          }
          if (m && this.rogue.cards.length) {
            const extra = this.points - pointsBefore - removed.length;
            const energy = this.energy - energyBefore;
            if (extra || energy > (this.direct ? 0 : 1)) {
              this.emit('cardBonus', { extra, energy });
            }
          }
          if (removed.length) {
            this.emit('wave', {
              removedCount: removed.length,
              maxGroupLen,
              groupCount: this.groups.length,
              combo: this.combo,
              direct: this.direct,
              directFullRow: this.direct && removed.length >= this.cols,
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
      // Only charge rescue time while the player can drop. Blitz keeps its own clock in pick.
      const over = !this.overflowFrozen && this.overCols().length > 0;
      const timed = this.settings.timed;
      const limit = this.overflowLimit;
      if (over || timed) {
        let step = ms;
        if (over) step = Math.min(step, Math.max(0, limit - this.overflowMs));
        if (timed) step = Math.min(step, this.timeLeftMs);
        step = Math.max(0, step);

        if (over) {
          const prevSec = Math.ceil((limit - this.overflowMs) / 1000);
          this.overflowMs = Math.min(limit, this.overflowMs + step);
          const nextSec = Math.ceil((limit - this.overflowMs) / 1000);
          if (this.overflowMs < limit && nextSec < prevSec && nextSec <= 3 && nextSec >= 1) {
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
        if (over && this.overflowMs >= limit) {
          // Aegis Shield ("名刀"): auto-clears bottom row to save the run!
          if (this.rogue && this.rogue.shield > 0) {
            this.rogue.shield--;
            this.rogue.shieldUsedAtDraft = this.rogue.draftCount;
            this.overflowMs = 0;
            this.overflowActive = false;
            this.picked = -1;
            const last = [];
            for (let i = (ROWS - 1) * this.cols; i < this.size; i++) if (this.board[i]) last.push(i);
            this.emit('shieldSave');
            if (last.length) this.clear(last, true);
            else this.setPhase('aim');
            return;
          }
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
