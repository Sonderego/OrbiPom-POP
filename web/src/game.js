// 消除！山团团！  Logic independent of the display and the input device.
'use strict';
const RogueLib =
  typeof module !== 'undefined' && module.exports
    ? require('./roguelike.js')
    : typeof window !== 'undefined'
      ? window.OrbiRogue
      : null;

const CardEffects = typeof module !== 'undefined' && module.exports ? require('./card-effects.js') : OrbiCardEffects;
const BoardOps = typeof module !== 'undefined' && module.exports ? require('./board.js') : OrbiBoard;
const PetRegistry = typeof module !== 'undefined' && module.exports ? require('./pets.js') : OrbiPets;
const ROWS = 8, // Row 0 is the warning zone above the red line; rows 1..7 are the 7 safe rows below it.
  SAFE_ROWS = 7,
  OVERFLOW_MS = 5000,
  BLITZ_MS = 120000,
  BLITZ_SPEED = 1.4,
  WILD = PetRegistry.wild,
  ROCK = BoardOps.ROCK,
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

// Keep the original horizontal-only API for classic, challenge and FPGA fixtures.
function runs(board, cols = Math.round(board.length / ROWS)) {
  return BoardOps.scan(board, cols).horizontal;
}
function matchRows(board, cols = Math.round(board.length / ROWS)) {
  return BoardOps.scan(board, cols).hits;
}
function compact(board, up, frozen = null, cols = Math.round(board.length / ROWS), layer = null, extras = null) {
  return BoardOps.compact(board, up, frozen, cols, layer, extras);
}
function matchPolicy(rogue) {
  if (!rogue) return {};
  const set = new Set(rogue.verticalPets || []);
  if (rogue.pool?.includes(12)) set.add(12);
  if (rogue.trainedVerticalPets) for (const p of rogue.trainedVerticalPets) set.add(p);
  const allVertical = !!(rogue.allVertical || rogue.cards?.includes('global_vertical'));
  return { verticalPets: [...set], allVertical: allVertical && (rogue.verticalCharges ?? 2) > 0 };
}
function cloneRogue(r) {
  if (!r) return null;
  return {
    ...r,
    pool: r.pool.slice(),
    ...(r.reserve ? { reserve: {...r.reserve} } : {}),
    ...(r.contributions ? { contributions: {...r.contributions} } : {}),
    ...(r.gifts ? { gifts: r.gifts.slice() } : {}),
    ...(r.recruits ? { recruits: r.recruits.slice() } : {}),
    ...(r.bloom ? { bloom: r.bloom.slice() } : {}),
    ...(r.verticalPets ? { verticalPets: r.verticalPets.slice() } : {}),
    ...(r.trainedVerticalPets ? { trainedVerticalPets: r.trainedVerticalPets.slice() } : {}),
    cards: r.cards.slice(),
    offer: r.offer ? r.offer.slice() : null,
    ...(r.telegraph !== undefined ? { telegraph: r.telegraph ? {
      ...r.telegraph,
      ...(r.telegraph.columns ? { columns: r.telegraph.columns.slice() } : {}),
    } : null } : {}),
    ...(r.activeEvent !== undefined ? { activeEvent: r.activeEvent ? { ...r.activeEvent } : null } : {}),
  };
}
function validEnvEvent(ev, active = false) {
  if (!ev || typeof ev !== 'object' || !RogueLib?.ENV_EVENTS?.[ev.type]) return false;
  const meta = RogueLib.ENV_EVENTS[ev.type];
  const limit = active ? meta.duration : meta.telegraph;
  if (!limit || !uint(ev.dropsLeft) || !ev.dropsLeft || ev.dropsLeft > limit) return false;
  if (ev.type === 'uplift') {
    if (!Array.isArray(ev.columns) || !ev.columns.length || ev.columns.length > 5 ||
        !ev.columns.every(c => uint(c) && c < 9) || new Set(ev.columns).size !== ev.columns.length) return false;
  } else if (ev.columns !== undefined) return false;
  if (ev.targetCol !== undefined && (!uint(ev.targetCol) || ev.targetCol >= 9)) return false;
  return true;
}
function validRogueState(r, version) {
  if (!r || typeof r !== 'object' || !RogueLib) return false;
  if (!Array.isArray(r.pool) || r.pool.length < 4 || r.pool.length > PetRegistry.squadLimit) return false;
  const poolSet = new Set(r.pool);
  if (poolSet.size !== r.pool.length) return false;
  const validPet = p => PetRegistry.normal.includes(p) &&
    (version === 5 || PetRegistry.byId[p].kind === 'standard');
  if (!r.pool.every(validPet)) return false;
  if (r.verticalPets !== undefined && (version !== 5 || !Array.isArray(r.verticalPets) ||
      r.verticalPets.length > 4 || !r.verticalPets.every(validPet) ||
      new Set(r.verticalPets).size !== r.verticalPets.length)) return false;
  if (r.trainedVerticalPets !== undefined && (version !== 5 || !Array.isArray(r.trainedVerticalPets) ||
      r.trainedVerticalPets.length > 2 || !r.trainedVerticalPets.every(validPet) ||
      new Set(r.trainedVerticalPets).size !== r.trainedVerticalPets.length)) return false;
  if (r.allVertical !== undefined && (version !== 5 || typeof r.allVertical !== 'boolean')) return false;
  if (r.verticalCharges !== undefined && (!uint(r.verticalCharges) || r.verticalCharges > 2)) return false;
  if (r.telegraph && r.activeEvent) return false;
  if (r.telegraph !== undefined && r.telegraph !== null && (version !== 5 || !validEnvEvent(r.telegraph)))
    return false;
  if (r.activeEvent !== undefined && r.activeEvent !== null && (version !== 5 || !validEnvEvent(r.activeEvent, true)))
    return false;
  const validCard = id => {
    const card = RogueLib.getCard(id);
    return card && (!card.invitePet || validPet(card.invitePet));
  };
  if (!Array.isArray(r.cards) || r.cards.length > RogueLib.STATIC_CARDS.length * 2 + PetRegistry.normal.length) return false;
  if (!r.cards.every(validCard)) return false;
  if (r.reserve !== undefined && (!r.reserve || !r.cards.includes('hold_warm') ||
      !(validPet(r.reserve.type) || r.reserve.type === WILD) ||
      (r.reserve.attachment != null && (r.reserve.type === WILD || !BoardOps.attachments.includes(r.reserve.attachment))))) return false;
  if (r.contributions !== undefined && (!r.contributions || typeof r.contributions !== 'object' ||
      Object.entries(r.contributions).some(([p,v]) => !PetRegistry.byId[p] || !uint(v)))) return false;
  for (const [key, limit, allowed] of [['recruits', 12, PetRegistry.normal], ['bloom', 2, PetRegistry.catalog.map(p=>p.id)], ['gifts', 4, BoardOps.attachments]]) {
    if (r[key] !== undefined && (!Array.isArray(r[key]) || r[key].length > limit || !r[key].every(x => allowed.includes(x)))) return false;
  }
  if (!uint(r.draftCount) || !uint(r.nextDraftAt) || !uint(r.rerolls)) return false;
  if (r.offer !== null && r.offer !== undefined) {
    if (!Array.isArray(r.offer) || r.offer.length < 1 || r.offer.length > 4) return false;
    for (const id of r.offer) {
      if (!validCard(id)) return false;
      const card = RogueLib.getCard(id);
      if (card.invitePet && !card.eligible(r)) return false;
    }
  }
  for (const k of [
    'spotlight', 'removedPet',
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
    'stage',
    'laevCount',
    'bieliChill',
    'bieliNoIce',
    'linuoNotes',
    'linuoSingDrops',
    'linuoSingWaves',
    'linuoRescueBonusMs',
    'freeSwap',
    'swapDiscount',
    'freeFlip',
    'flipDiscount',
    'globalVertTick',
    'exclVertEnergyTick',
    'rockCooldown',
    'eventCooldown',
    'eventsSinceUplift',
    'tempoUses', 'draftReadyDrop', 'bank', 'voltage', 'shieldProgress', 'tempoReady',
    'lastLiftDrop', 'endlessPicks', 'glassIce', 'glassTurns', 'resonance', 'weave', 'rewriteWait', 'dispatchWait',
    'repairDrops',
    'evo4Cooldown',
    'evo5Ice',
    'jueLastStance',
    'jueSwitchCount',
    'evo10Phantom',
    'evo12VertCount',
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
  get up() {
    return this.skillFlipping;
  }
  set up(v) {
    this.skillFlipping = !!v;
  }
  get gravityUp() {
    return this.baseGravityUp !== this.skillFlipping;
  }
  get signalJammed() {
    return this.mode === 'rogue' && this.rogue?.activeEvent?.type === 'signal_jam';
  }
  dangerRow() {
    return this.baseGravityUp ? ROWS - 1 : 0;
  }
  colHeight(c) {
    let h = 0;
    for (let r = 0; r < ROWS; r++) if (this.board[r * this.cols + c]) h++;
    return h;
  }
  tipCell(c) {
    if (this.baseGravityUp) {
      for (let r = ROWS - 1; r >= 0; r--) if (this.board[r * this.cols + c]) return r * this.cols + c;
    } else {
      for (let r = 0; r < ROWS; r++) if (this.board[r * this.cols + c]) return r * this.cols + c;
    }
    return -1;
  }
  countRocks() {
    let n = 0;
    for (let i = 0; i < this.size; i++) if (this.board[i] === ROCK) n++;
    return n;
  }
  overCols() {
    const cols = [];
    if (this.skillFlipping || this.phase === 'ceiling' || this.gravityTransition) return cols;
    const dRow = this.dangerRow();
    const rowStart = dRow * this.cols;
    const movingOut = new Set();
    for (const m of this.moves) {
      if (m.from >= rowStart && m.from < rowStart + this.cols &&
          (m.to < rowStart || m.to >= rowStart + this.cols)) {
        movingOut.add(m.from);
      }
    }
    for (let c = 0; c < this.cols; c++) {
      const idx = rowStart + c;
      if (this.board[idx] && !movingOut.has(idx)) cols.push(c);
    }
    return cols;
  }
  get overflowing() {
    return !this.skillFlipping && !this.gravityTransition && this.overCols().length > 0;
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
      const trained = m.trainedVerticalPets || [];
      if (!trained.length) {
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
      const weights = pool.map((p) => {
        let w = trained.includes(p) ? 0.82 : 1;
        if (spot && p === spot) w += 0.1 * pool.length;
        return w;
      });
      const total = weights.reduce((a, b) => a + b, 0);
      let acc = r2 * total;
      for (let i = 0; i < pool.length; i++) {
        acc -= weights[i];
        if (acc <= 0) return pool[i];
      }
      return pool[pool.length - 1];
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
    if (this.mode === 'rogue' && this.rogue && type !== WILD) {
      if (this.rogue.glassIce) {
        this.rogue.glassIce = 0;
        return { type, frozen: true };
      }
      if (this.rogue.gifts?.length) return { type, frozen: false, attachment: this.rogue.gifts.shift() };
      if (this.rogue.pendingFrostAttach) {
        this.rogue.pendingFrostAttach = false;
        return { type, frozen: false, attachment: 'frost' };
      }
      if (this.rogue.pendingBlastAttach) {
        this.rogue.pendingBlastAttach = false;
        return { type, frozen: false, attachment: 'blast' };
      }
    }
    const { iceRate, rogue: m } = this.settings;
    let frozen = false;
    if (iceRate && type !== WILD) {
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      frozen = this.seed / 4294967296 < iceRate;
    }
    if (!frozen && type !== WILD && m && m.totalAttachRate > 0) {
      const r = this.rand();
      if (r < m.totalAttachRate) {
        let acc = r;
        for (const kind of BoardOps.attachments) {
          const rate = m.attachRates[kind] || 0;
          if (rate <= 0) continue;
          acc -= rate;
          if (acc <= 0) return { type, frozen: false, attachment: kind };
        }
      }
    }
    return { type, frozen };
  }
  initRogueState() {
    const bag = PetRegistry.normal.slice();
    const pool = [];
    for (let i = 0; i < 5; i++) {
      const idx = Math.floor(this.rand() * bag.length);
      pool.push(bag.splice(idx, 1)[0]);
    }
    // Starter squad guard: <=2 pure support pets and >=1 direct-clear pet.
    if (RogueLib) {
      const pure = new Set(RogueLib.PURE_SUPPORT_PETS);
      const direct = new Set(RogueLib.DIRECT_CLEAR_PETS);
      while (pool.filter((p) => pure.has(p)).length > 2) {
        const repIdx = pool.findIndex((p) => pure.has(p));
        const avail = bag.filter((p) => direct.has(p));
        if (!avail.length || repIdx < 0) break;
        const pick = avail[Math.floor(this.rand() * avail.length)];
        bag.splice(bag.indexOf(pick), 1);
        bag.push(pool[repIdx]);
        pool[repIdx] = pick;
      }
      if (!pool.some((p) => direct.has(p))) {
        const avail = bag.filter((p) => direct.has(p));
        if (avail.length) {
          const pick = avail[Math.floor(this.rand() * avail.length)];
          pool[0] = pick;
        }
      }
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
      // Phase 2 state
      stage: 0,
      laevCount: 0,
      yvonneReady: false,
      bieliChill: 0,
      bieliNoIce: 0,
      linuoNotes: 0,
      linuoSingDrops: 0,
      linuoSingWaves: 0,
      linuoRescueReady: false,
      linuoRescueBonusMs: 0,
      freeSwap: 0,
      swapDiscount: 0,
      freeFlip: 0,
      flipDiscount: 0,
      pendingBlastAttach: false,
      globalVertTick: 0,
      exclVertEnergyTick: 0,
      rockCooldown: 0,
      eventCooldown: 0,
      telegraph: null,
      activeEvent: null,
      lastEventStrong: false,
      lastEventType: '',
      trainedVerticalPets: [],
      // Phase 3 state
      repairDrops: 0,
      evo4Cooldown: 0,
      evo5Ice: 0,
      jueLastStance: 0,
      jueSwitchCount: 0,
      evo10Phantom: 0,
      evo12VertCount: 0,
      pendingFrostAttach: false,
      linuoExtended: false,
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
      attachments: Array(this.size).fill(null),
      rocks: Array(this.size).fill(0),
      marks: Array(this.size).fill(null),
      currentAttachment: first.attachment ?? null,
      nextAttachment: second.attachment ?? null,
      holdAttachment: null,
      pendingLanding: null,
      wave: null,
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
      baseGravityUp: false,
      skillFlipping: false,
      gravityTransition: false,
      roleQueue: [],
      roleProcsThisDrop: {},
      autoWavesThisDrop: 0,
      actionFreeTag: '',
      dropTurnPending: false,
      linuoJustStarted: false,
      overloadActiveThisAction: false,
      lastAttachmentKind: null,
      lastRolePet: null,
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
      freeFlipsUsed: 0,
      blastsThisDrop: 0,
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
    const m = this.settings.rogue;
    if (overflow && m?.tankSize) this.rogue.bank = Math.min(m.tankSize, (this.rogue.bank || 0) + overflow);
    const overPts = m?.overflowEnergyToScore ?? 0;
    if (overflow > 0 && overPts > 0) {
      this.rogue.voltage = Math.min(8, (this.rogue.voltage || 0) + overflow);
      const pts = overflow * overPts;
      this.points += pts;
      this.emit('rogueProc', { id: 'super_cap', text: '💠 溢出转分 +' + pts });
    }
  }
  landingCell(c, ignorePhase = false) {
    if ((!ignorePhase && this.phase !== 'aim') || !Number.isInteger(c) || c < 0 || c >= this.cols) return -1;
    if (this.baseGravityUp) {
      const start = (ROWS - 1) * this.cols + c;
      if (this.board[start]) return -1;
      let target = start;
      while (target - this.cols >= 0 && !this.board[target - this.cols]) target -= this.cols;
      return target;
    }
    if (this.board[c]) return -1;
    let target = c;
    while (target + this.cols < this.size && !this.board[target + this.cols]) target += this.cols;
    return target;
  }
  // Preview and actual landing share the same match and attachment rules.
  previewDrop(c = this.col) {
    const target = this.landingCell(c);
    if (target < 0) return null;
    let tmp = this.board.slice();
    tmp[target] = this.current;
    const policy = matchPolicy(this.rogue);
    const m = this.settings.rogue;
    const effect = BoardOps.landing(tmp, this.cols, target, this.currentAttachment, this.gravityUp, policy, {
      blastExpanded: m?.blastExpanded,
      lightningRange: m?.lightningRange,
    });
    tmp[target] = effect.type;
    for (const { from, to } of effect.shifts) {
      tmp[to] = tmp[from];
      tmp[from] = 0;
    }
    if (effect.shifts.length) tmp = compact(tmp, this.gravityUp, null, this.cols).result;
    const scanRes = BoardOps.scan(tmp, this.cols, policy);
    const { groups, hits, vertical, horizontal } = scanRes;
    return {
      target,
      overLine: Math.floor(target / this.cols) === this.dangerRow(),
      groups: effect.hits.length ? [effect.hits] : groups,
      matches: effect.hits.length ? effect.hits : hits,
      verticalLines: effect.hits.length ? [] : vertical,
      horizontalLines: effect.hits.length ? [] : horizontal,
    };
  }
  advanceQueue() {
    this.current = this.next;
    this.currentFrozen = this.nextFrozen;
    this.currentAttachment = this.nextAttachment;
    const rolled = this.rollPiece();
    this.next = rolled.type;
    this.nextFrozen = rolled.frozen;
    this.nextAttachment = rolled.attachment ?? null;
  }
  nearestPickable(preferredCol = this.col) {
    const allowFrozen = !!this.settings.rogue?.swapFrozenAllowed;
    const ok = (idx) => this.board[idx] > 0 && (allowFrozen || !this.frozen[idx]);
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
  useCard(id, target) {
    return CardEffects.useActive(this, id, target);
  }
  holdPiece(slot = 0) {
    const limit = this.settings.holdLimit || 0;
    if (!limit || this.phase !== 'aim' || (slot !== 0 && (slot !== 1 || !this.settings.rogue?.holdMeltsIce))) return false;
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

    if (slot === 1) {
      const other = this.rogue.reserve;
      this.rogue.reserve = { type: this.current, attachment: this.currentAttachment };
      if (!other) this.advanceQueue();
      else {
        this.current = other.type;
        this.currentFrozen = false;
        this.currentAttachment = other.attachment ?? null;
        pulledWild = this.current === WILD;
      }
    } else if (!this.hold) {
      this.hold = this.current;
      this.holdFrozen = incomingFrozen;
      this.holdAttachment = this.currentAttachment;
      this.advanceQueue();
    } else {
      const t = this.current;
      pulledWild = this.hold === WILD;
      [this.holdAttachment, this.currentAttachment] = [this.currentAttachment, this.holdAttachment];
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
    const hasRocks = mode === 'rogue' && this.rocks.some(Boolean);
    const hasMarks = mode === 'rogue' && this.marks.some(Boolean);
    return {
      version: mode === 'rogue' ? 5 : 4,
      ...(mode === 'rogue' ? { attachments: {
        board: this.attachments.slice(),
        current: this.currentAttachment,
        next: this.nextAttachment,
        hold: this.holdAttachment,
      } } : {}),
      ...(hasRocks ? { rocks: this.rocks.slice() } : {}),
      ...(hasMarks ? { marks: this.marks.slice() } : {}),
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
    if (!s || !validMode(s.mode)) return false;
    if (s.mode === 'rogue' ? ![4, 5].includes(s.version) : ![3, 4].includes(s.version)) return false;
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
      if (!validRogueState(s.rogue, s.version)) return false;
      const m = RogueLib.buildModifiers(s.rogue);
      cap = m.cap;
      holdAllowed = m.hold;
      maxOverflow = m.overflowLimitMs;
      // Retired partners can remain in the queue and on the board after slim_squad.
      tileValid = v => v === 0 || (s.version === 5 && v === ROCK) || (v === WILD ? m.wild : PetRegistry.normal.includes(v) &&
        (s.version === 5 || PetRegistry.byId[v].kind === 'standard'));
    } else {
      if (s.rogue !== undefined) return false;
      const r = rules(s.mode, s.points);
      cap = r.cap;
      holdAllowed = r.hold;
      maxOverflow = OVERFLOW_MS;
      tileValid = (v) => uint(v) && v <= r.types;
    }

    if (!s.current || !s.next || s.current === ROCK || s.next === ROCK ||
        ![s.current, s.next, ...s.board].every(tileValid) || s.energy > cap)
      return false;
    if (s.hold !== undefined) {
      if (!holdAllowed || !uint(s.hold) || s.hold < 1 || !tileValid(s.hold)) return false;
    }
    if (s.holdUsed !== undefined) {
      // Older prism picks marked the nonexistent hold slot as used (0 >= 0).
      const oldPrism = s.mode === 'rogue' && !s.hold && !s.holdUsesThisTurn && s.rogue.cards.includes('attach_prism');
      if (typeof s.holdUsed !== 'boolean' || (s.holdUsed && !holdAllowed && !oldPrism)) return false;
    }
    if (s.frozen !== undefined) {
      if (s.mode === 'classic' || !Array.isArray(s.frozen) || s.frozen.length !== size) return false;
      for (let i = 0; i < size; i++) {
        const f = s.frozen[i];
        if (f !== 0 && f !== 1) return false;
        if (f && (!s.board[i] || s.board[i] === WILD || s.board[i] === ROCK)) return false;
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
    const gravityUp = s.mode === 'rogue' && s.rogue?.activeEvent?.type === 'gravity_anomaly';
    const dRow = gravityUp ? ROWS - 1 : 0;
    const dStart = dRow * cols;
    if (s.overflowMs !== undefined) {
      if (!uint(s.overflowMs) || s.overflowMs >= maxOverflow) return false;
      const anyOver = s.board.slice(dStart, dStart + cols).some(Boolean);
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
    return BoardOps.validLayers(s) &&
      !BoardOps.scan(s.board, cols, matchPolicy(s.rogue)).hits.length &&
      !compact(s.board, gravityUp, null, cols).moves.length;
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
    const rCopy = mode === 'rogue' ? cloneRogue(rogue) : null;
    if (rCopy?.stage === 6 && points < RogueLib.ROGUE_WIN_SCORE && !rCopy.endless) rCopy.stage = 5;
    const baseGravityUp = mode === 'rogue' && rCopy?.activeEvent?.type === 'gravity_anomaly';
    const dStart = (baseGravityUp ? ROWS - 1 : 0) * cols;
    const over = board.slice(dStart, dStart + cols).some(Boolean);
    const phase =
      rCopy && rCopy.victoryPending
        ? 'victory'
        : rCopy && rCopy.offer && rCopy.offer.length
          ? 'draft'
          : 'aim';
    const used = holdUsed && (!rCopy || RogueLib.buildModifiers(rCopy).hold);
    const uses = holdUsesThisTurn !== undefined ? holdUsesThisTurn : used ? 1 : 0;
    Object.assign(this, {
      mode,
      cols,
      size,
      daily: mode === 'daily' ? daily : '',
      board: board.slice(),
      frozen: frozen ? frozen.slice() : Array(size).fill(0),
      attachments: s.attachments?.board.slice() ?? Array(size).fill(null),
      rocks: s.rocks ? s.rocks.slice() : Array(size).fill(0),
      marks: s.marks ? s.marks.slice() : Array(size).fill(null),
      currentAttachment: s.attachments?.current ?? null,
      nextAttachment: s.attachments?.next ?? null,
      holdAttachment: s.attachments?.hold ?? null,
      pendingLanding: null,
      wave: null,
      points,
      energy,
      current,
      currentFrozen: !!currentFrozen,
      next,
      nextFrozen: !!nextFrozen,
      hold,
      holdFrozen: !!holdFrozen,
      holdUsed: !!used,
      holdUsesThisTurn: uses,
      holdsUsed,
      drops,
      highest,
      seed,
      col,
      phase,
      cursor: (ROWS - 1) * cols + col,
      picked: -1,
      baseGravityUp,
      skillFlipping: false,
      gravityTransition: false,
      roleQueue: [],
      roleProcsThisDrop: {},
      autoWavesThisDrop: 0,
      actionFreeTag: '',
      dropTurnPending: false,
      linuoJustStarted: false,
      overloadActiveThisAction: false,
      lastAttachmentKind: null,
      lastRolePet: null,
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
      freeFlipsUsed: 0,
      blastsThisDrop: 0,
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
    if (phase === 'victory') this.emit('victory', { restored: true });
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
    const target = this.landingCell(c);
    if (target < 0) {
      this.emit('full', c);
      return;
    }
    this.drops++;
    this.holdUsesThisTurn = 0;
    this.holdUsed = false;
    this.dropTurnPending = true;
    this.roleQueue = [];
    this.roleProcsThisDrop = {};
    this.autoWavesThisDrop = 0;
    this.actionFreeTag = '';
    this.linuoJustStarted = false;
    this.overloadActiveThisAction = false;
    this.blastsThisDrop = 0;
    this.lastAttachmentKind = null;
    this.lastRolePet = null;
    this.actionSource = 'drop';
    this.droppedOverLine = Math.floor(target / this.cols) === this.dangerRow();
    if (this.rogue) {
      this.activeHoldWild = !!(this.rogue.fromHoldWild && this.current === WILD);
      this.rogue.fromHoldWild = false;
      if (this.rogue.wildHoldCooldown > 0) this.rogue.wildHoldCooldown--;
    } else {
      this.activeHoldWild = false;
    }
    const fromCell = this.baseGravityUp ? this.size + c : c - this.cols;
    const travelRows = this.baseGravityUp
      ? ROWS - 1 - Math.floor(target / this.cols)
      : Math.floor(target / this.cols);
    this.moves = [{
      from: fromCell,
      to: target,
      type: this.current,
      frozen: this.currentFrozen,
      ...(this.currentAttachment ? { attachment: this.currentAttachment } : {}),
    }];
    this.newBoard = this.board.slice();
    this.newBoard[target] = this.current;
    this.newFrozen = this.frozen.slice();
    this.newFrozen[target] = this.currentFrozen ? 1 : 0;
    this.newAttachments = this.attachments.slice();
    this.newAttachments[target] = this.currentAttachment;
    this.newRocks = this.rocks.slice();
    this.newRocks[target] = 0;
    this.newMarks = this.marks.slice();
    this.newMarks[target] = null;
    if (this.currentAttachment) {
      this.pendingLanding = target;
    }
    this.advanceQueue();
    this.emit('drop');
    this.setPhase('drop', 105 + 40 * travelRows);
  }
  consumeSkillEnergy(skillIdx) {
    const cost = this.settings.costs[skillIdx];
    const m = this.settings.rogue;
    const wasFull = !!this.rogue && this.energy >= this.settings.cap;
    this.energy = Math.max(0, this.energy - cost);
    this.actionFreeTag = '';
    this.overloadActiveThisAction = false;
    if (this.rogue) {
      if (skillIdx === 0 && this.rogue.freeSwap) {
        this.rogue.freeSwap = 0;
        this.actionFreeTag = 'freeSwap';
      } else if (skillIdx === 1 && this.rogue.freeFlip) {
        this.rogue.freeFlip = 0;
        this.actionFreeTag = 'freeFlip';
      } else if (this.rogue.freeSkill) {
        this.rogue.freeSkill = false;
        this.actionFreeTag = 'freeSkill';
      } else if (skillIdx === 0 && this.rogue.swapDiscount > 0) {
        this.rogue.swapDiscount = 0;
      } else if (skillIdx === 1 && this.rogue.flipDiscount > 0) {
        this.rogue.flipDiscount = 0;
      } else if (this.rogue.nextSkillDiscount > 0) {
        this.rogue.nextSkillDiscount = 0;
      }
      if (skillIdx === 1 && (this.actionFreeTag === 'freeFlip' || this.actionFreeTag === 'freeSkill')) {
        this.freeFlipsUsed = (this.freeFlipsUsed || 0) + 1;
      }
      if (cost && this.rogue.bank && !(m?.overloadCore && wasFull)) {
        const refill = Math.min(cost, this.rogue.bank);
        this.energy += refill;
        this.rogue.bank -= refill;
        this.emit('rogueProc', { id:'energy_tank', text:'储能回补 +' + refill });
      }
      if (m?.overloadCore && wasFull) {
        this.overloadActiveThisAction = true;
        this.energy = 0;
        this.points += 12;
        this.triggerOverloadBreak(3);
        this.emit('rogueProc', { id: 'overload_core', text: '☢️ 超载核心 满能爆发 +12分' });
      }
    }
  }
  triggerOverloadBreak(maxHits = 3) {
    const targets = [];
    for (let i = 0; i < this.size; i++) {
      if (this.board[i] === ROCK || (this.board[i] > 0 && this.frozen[i])) targets.push(i);
    }
    const broken = [];
    const thawed = [];
    for (let k = 0; k < maxHits && targets.length; k++) {
      const idx = targets.splice(Math.floor(this.rand() * targets.length), 1)[0];
      if (this.board[idx] === ROCK) {
        this.board[idx] = 0;
        this.rocks[idx] = 0;
        broken.push(idx);
      } else if (this.frozen[idx]) {
        this.frozen[idx] = 0;
        thawed.push(idx);
      }
    }
    if (thawed.length) {
      this.iceBroken += thawed.length;
      this.applyIceBreakRewards(thawed.length);
      this.emit('thaw', thawed);
    }
    if (broken.length) {
      this.points += broken.length;
      this.emit('rockDamage', { cracked: [], broken });
    }
  }
  applyIceBreakRewards(count) {
    if (!count || !this.rogue) return;
    const m = this.settings.rogue;
    if (this.rogue.yvonneReady) {
      this.rogue.yvonneReady = false;
      this.addEnergy(1);
      this.emit('rogueProc', { id: 'yvonne_base', text: '❄️ 速冻充能 +1⚡' });
    }
    if (m.iceBreakScore > 0) {
      this.points += count * m.iceBreakScore;
    }
    if (m.iceBreakEnergy && count >= 2) {
      this.addEnergy(1);
      if (!this.roleProcsThisDrop.coldCharge) {
        CardEffects.grant(this, 'frost');
        this.roleProcsThisDrop.coldCharge = true;
        this.emit('rogueProc', { id: 'ice_contract', text: '寒潮契约 · 冰霜附着' });
      }
    }
    if (m.permafrostDomain && count >= 2 && !this.roleProcsThisDrop.permaShock) {
      this.roleQueue.push({ pet: 'permaShock', kind: 'perma_shock' });
    }
    if (m.evo5) {
      this.rogue.evo5Ice = (this.rogue.evo5Ice || 0) + count;
      if (this.rogue.evo5Ice >= 6) {
        this.rogue.evo5Ice -= 6;
        if (this.next !== WILD && !this.nextFrozen && !this.nextAttachment) {
          this.nextAttachment = 'frost';
        } else {
          this.rogue.pendingFrostAttach = true;
        }
        this.emit('rogueProc', { id: 'evo_5', text: '❄️ 速冻仔 · 冰霜附着' });
      }
    }
    if (m.thermalRec) {
      this.rogue.thermalIceCount += count;
      while (this.rogue.thermalIceCount >= 5) {
        this.rogue.thermalIceCount -= 5;
        if (this.rogue.thermalCapGain < 4) {
          this.rogue.thermalCapGain++;
          CardEffects.grant(this, 'frost');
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
      const beat = this.rogue.tempoUses = ((this.rogue.tempoUses || 0) + 1) % 3;
      if (this.rogue.tempoReady) {
        this.rogue.tempoReady = 0;
        CardEffects.attack(this, 'skill_tempo', 'card_missile', { limit: 2 });
      }
      if (!beat) {
        this.rogue.tempoReady = 1;
        this.addEnergy(2);
      }
      if (this.rogue.tempoCapGain < 3) this.rogue.tempoCapGain++;
      this.points += 5;
      this.emit('rogueProc', { id: 'skill_tempo', text: '🎵 节拍器 +5分 ' + (beat ? beat + '/3' : '+2⚡') });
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
      if (this.board.filter((v, i) => v > 0 && (allowFrozen || !this.frozen[i])).length < 2) {
        this.emit('few');
        return;
      }
      this.cursor = this.nearestPickable(this.col);
      this.col = this.cursor % this.cols;
      this.picked = -1;
      this.setPhase('pick');
    } else if (n === 2) {
      this.combo = 0;
      this.roleQueue = [];
      this.roleProcsThisDrop = {};
      this.autoWavesThisDrop = 0;
      this.linuoJustStarted = false;
      const domain = this.settings.rogue?.zeroGDomain;
      const rescueLift = domain && this.rogue.lastLiftDrop !== this.drops && this.countTallCols(6);
      this.consumeSkillEnergy(1);
      this.skillsUsed++;
      this.actionSource = 'flip';
      this.droppedOverLine = false;
      this.activeHoldWild = false;
      if (this.rogue) this.rogue.gravityEchoPending = false;
      this.onSkillFired();
      if (domain && cost >= 2) {
        this.addEnergy(1);
        this.emit('rogueProc', { id: 'zero_g_domain', text: '🪐 失重领域 +1⚡' });
      }
      if (rescueLift) {
        this.rogue.lastLiftDrop = this.drops;
        CardEffects.attack(this, 'zero_g_domain', 'card_arrow', { limit: 2 });
      }
      this.skillFlipping = true;
      this.emit('flip');
      if (this.actionFreeTag === 'freeFlip') {
        this.emit('roleEffect', { pet: 8, kind: 'pet8_flip', targets: [] });
      }
      this.settle();
    } else {
      const clearRows = this.settings.rogue?.clearRowsCount || 1;
      const startRow = this.baseGravityUp ? 0 : Math.max(0, ROWS - clearRows);
      const endRow = this.baseGravityUp ? Math.min(ROWS, clearRows) : ROWS;
      const targets = [];
      for (let r = startRow; r < endRow; r++) {
        for (let c = 0; c < this.cols; c++) {
          const i = r * this.cols + c;
          if (this.board[i]) targets.push(i);
        }
      }
      if (!targets.length) {
        this.emit('empty');
        return;
      }
      this.combo = 0;
      this.roleQueue = [];
      this.roleProcsThisDrop = {};
      this.autoWavesThisDrop = 0;
      this.linuoJustStarted = false;
      this.consumeSkillEnergy(2);
      this.skillsUsed++;
      this.actionSource = 'clear';
      this.droppedOverLine = false;
      this.activeHoldWild = false;
      this.onSkillFired();
      this.beginWave({ hits: targets, rockDamage: 2 }, 'clear');
    }
  }
  pick(i) {
    if (this.phase !== 'pick' || !Number.isInteger(i) || i < 0 || i >= this.size) return;
    if (!this.board[i]) {
      this.emit('vacant');
      return;
    }
    if (this.board[i] === ROCK) {
      this.cursor = i;
      this.col = i % this.cols;
      this.emit('rockBlocked');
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
    this.roleQueue = [];
    this.roleProcsThisDrop = {};
    this.autoWavesThisDrop = 0;
    this.linuoJustStarted = false;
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
    this.newAttachments = this.attachments.slice();
    this.newAttachments[i] = this.attachments[j];
    this.newAttachments[j] = this.attachments[i];
    this.newRocks = this.rocks.slice();
    this.newRocks[i] = this.rocks[j];
    this.newRocks[j] = this.rocks[i];
    this.newMarks = this.marks.slice();
    this.newMarks[i] = this.marks[j];
    this.newMarks[j] = this.marks[i];
    this.moves = [
      { from: i, to: j, type: this.board[i], frozen: !!this.frozen[i], ...(this.attachments[i] ? { attachment: this.attachments[i] } : {}), ...(this.marks[i] ? { mark: this.marks[i] } : {}) },
      { from: j, to: i, type: this.board[j], frozen: !!this.frozen[j], ...(this.attachments[j] ? { attachment: this.attachments[j] } : {}), ...(this.marks[j] ? { mark: this.marks[j] } : {}) },
    ];
    this.emit('swap');
    if (this.actionFreeTag === 'freeSwap') {
      this.emit('roleEffect', { pet: 1, kind: 'pet1_ink', from: i, to: j, targets: [i, j] });
    }
    this.setPhase('swap', 245);
  }
  triggerTornado() {
    // Kept for legacy direct calls; picks exposed tip of tallest/overflowing column.
    const over = new Set(this.overCols());
    let bestScore = -1;
    const candidates = [];
    for (let c = 0; c < this.cols; c++) {
      const tip = this.tipCell(c);
      if (tip < 0) continue;
      const sc = (over.has(c) ? 100 : 0) + this.colHeight(c);
      if (sc > bestScore) {
        bestScore = sc;
        candidates.length = 0;
        candidates.push(tip);
      } else if (sc === bestScore) {
        candidates.push(tip);
      }
    }
    if (!candidates.length) return false;
    const target = candidates[Math.floor(this.rand() * candidates.length)];
    const wasFrozen = !!this.frozen[target];
    BoardOps.removeTiles(this, [target]);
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
    const standby = RogueLib.standbyPets(this.rogue.pool);
    if (!standby.length) return 0;
    const picked = standby[Math.floor(this.rand() * standby.length)];
    this.rogue.pool.push(picked);
    this.rogue.pool.sort((a, b) => a - b);
    return picked;
  }
  chooseCard(cardId, target) {
    if (this.phase !== 'draft' || !this.rogue || !RogueLib) return false;
    if (!this.rogue.offer || !this.rogue.offer.includes(cardId)) return false;
    const card = RogueLib.getCard(cardId);
    if (!card || (card.invitePet && !card.eligible(this.rogue))) return false;

    const choices = RogueLib.pickTargets(this.rogue, cardId);
    if (['slim_squad','focused_vertical','spotlight'].includes(cardId) && !choices.includes(target)) return false;
    const previousLimit = this.overflowLimit;
    this.rogue.cards.push(cardId);
    // One-time immediate card effects:
    if (card.invitePet) {
      if (!this.rogue.pool.includes(card.invitePet)) {
        this.rogue.pool.push(card.invitePet);
        this.rogue.pool.sort((a, b) => a - b);
      }
      (this.rogue.recruits ||= []).push(card.invitePet);
      this.addEnergy(4);
    } else if (cardId === 'rewrite') {
      this.addRandomStandbyPet();
    } else if (cardId === 'attach_blast') {
      CardEffects.grant(this, 'blast');
    } else if (cardId === 'energy_tank') {
      this.addEnergy(5);
    } else if (cardId === 'fate_four') {
      this.rogue.rerolls += 2;
    } else if (cardId === 'gambler_glass') {
      this.rogue.rerolls += 2;
      if (!this.addRandomStandbyPet()) this.rogue.extraIce += 0.08;
    } else if (cardId === 'wild_contract') {
      this.next = WILD;
      this.nextAttachment = null;
      this.nextFrozen = false;
      if (!this.addRandomStandbyPet()) this.rogue.extraIce += 0.08;
    } else if (cardId === 'pet_9') {
      if (!this.addRandomStandbyPet()) this.rogue.extraRedPenaltyMs += 500;
    } else if (cardId === 'slim_squad') {
      if (this.rogue.pool.length > 4) {
        const idx = this.rogue.pool.indexOf(target);
        const removedPet = this.rogue.pool.splice(idx, 1)[0];
        this.rogue.removedPet = removedPet;
        if (this.rogue.spotlight === removedPet) this.rogue.spotlight = 0;
      }
    } else if (cardId === 'spotlight') {
      this.rogue.spotlight = target;
    } else if (cardId === 'aegis_shield') {
      this.rogue.shield = 1;
      this.rogue.shieldUsedAtDraft = -1;
    } else if (cardId === 'global_vertical') {
      this.rogue.allVertical = true;
      this.rogue.verticalCharges = 2;
      if (!this.addRandomStandbyPet()) this.rogue.extraIce += 0.08;
    } else if (cardId === 'focused_vertical') {
      (this.rogue.trainedVerticalPets ||= []).push(target);
      this.emit('rogueProc', { id: 'focused_vertical', text: '定向纵消 · ' + PetRegistry.names[target] });
    } else if (cardId === 'extreme_compress') {
      for (let k = 0; k < 2 && this.rogue.pool.length > 4; k++) {
        const idx = Math.floor(this.rand() * this.rogue.pool.length);
        const removedPet = this.rogue.pool.splice(idx, 1)[0];
        if (this.rogue.spotlight === removedPet) this.rogue.spotlight = 0;
      }
      delete this.rogue.reserve;
      this.hold = 0;
      this.holdFrozen = false;
      this.holdAttachment = null;
      this.holdUsed = false;
      this.holdUsesThisTurn = 0;
    } else if (cardId === 'attach_prism') {
      this.holdUsed = this.settings.hold && this.holdUsesThisTurn >= this.settings.holdLimit;
    }
    if (card.isEvolution) {
      this.emit('evolution', { id: cardId, card });
    }

    this.rogue.draftCount++;
    const r = this.rogue;
    if (r.endless) r.endlessPicks = r.blessing ? 0 : (r.endlessPicks ?? Math.max(0, r.draftCount - 14)) + 1;
    const gap = r.endless ? 20 : RogueLib.draftGap(r.draftCount);
    if (gap) this.rogue.draftReadyDrop = this.drops + gap;
    this.rogue.blessing = false;
    this.rogue.offer = null;
    this.rogue.offerIsContract = false;
    this.rogue.nextDraftAt = RogueLib.nextDraftThreshold(
      r.endless ? RogueLib.DRAFT_THRESHOLDS.length + r.endlessPicks : r.draftCount,
      this.settings.rogue.thresholdScale,
    );
    this.energy = Math.min(this.energy, this.settings.cap);
    // A shorter limit must not retroactively expire a paused rescue or invalidate the save.
    if (this.overflowMs && previousLimit !== this.overflowLimit) {
      this.overflowMs *= this.overflowLimit / previousLimit;
    }
    // A new vertical rule can immediately match stacks that were legal during the draft.
    if (BoardOps.scan(this.board, this.cols, matchPolicy(this.rogue)).hits.length) {
      this.combo = 0;
      this.roleQueue = [];
      this.actionFreeTag = '';
      this.overloadActiveThisAction = false;
      this.actionSource = 'draft';
      this.check();
    } else this.resolveMilestone();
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
    if (r && this.points >= r.nextDraftAt && this.drops >= (r.draftReadyDrop || 0)) {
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
    // Victory grants an immediate blessing, even inside the late draft cooldown.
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
    const { result, moves, frozen, attachments, rocks, marks } =
      compact(this.board, this.gravityUp, this.frozen, this.cols, this.attachments, {
        rocks: this.rocks,
        marks: this.marks,
      });
    if (!moves.length) {
      this.check();
      return;
    }
    const rows = Math.max(...moves.map((m) => Math.abs(m.to - m.from) / this.cols));
    this.moves = moves;
    this.newBoard = result;
    this.newFrozen = frozen;
    this.newAttachments = attachments;
    this.newRocks = rocks;
    this.newMarks = marks;
    this.setPhase('settle', 95 + rows * (this.skillFlipping ? 90 : 44));
  }
  syncRogueStage() {
    if (!this.rogue || !RogueLib) return;
    const target = RogueLib.stageFor(this.points, this.drops);
    // Migrate pre-2.1 runs that had reached endless on drop count alone.
    if (this.rogue.stage === 6 && target < 6 && !this.rogue.endless) this.rogue.stage = 5;
    const prev = this.rogue.stage || 0;
    if (target <= prev) return;
    const addedPets = [];
    for (let s = prev + 1; s <= target; s++) {
      const def = RogueLib.STAGES[s];
      if ((s === 1 || s === 3 || s === 5) && this.rogue.pool.length < def.targetSquad) {
        const p = this.addRandomStandbyPet();
        if (p) addedPets.push(p);
      }
      if (s === 4 && !this.rogue.telegraph && !this.rogue.activeEvent && !(this.rogue.eventCooldown > 0)) {
        this.rogue.eventCooldown = 3;
      }
    }
    this.rogue.stage = target;
    this.emit('stageUp', { stage: target, def: RogueLib.STAGES[target], addedPets });
  }
  spawnNaturalRock(preferredCol = -1) {
    const colOrder = [];
    if (preferredCol >= 0 && preferredCol < this.cols) {
      colOrder.push(preferredCol);
    } else {
      for (let c = 0; c < this.cols; c++) {
        if (this.colHeight(c) <= 5 && this.landingCell(c, true) >= 0) colOrder.push(c);
      }
    }
    if (!colOrder.length) return -1;
    const col = preferredCol >= 0 ? preferredCol : colOrder[Math.floor(this.rand() * colOrder.length)];
    const target = this.landingCell(col, true);
    if (target < 0) return -1;
    this.board[target] = ROCK;
    this.frozen[target] = 0;
    this.attachments[target] = null;
    this.marks[target] = null;
    this.rocks[target] = 2;
    this.emit('rockSpawn', { target, col });
    return target;
  }
  // Warn the exact columns in advance. One extra rock slot keeps a nearly
  // full field from suppressing every uplift, without stacking rock floors.
  upliftColumns(def, mods) {
    const candidates = [];
    const base = (ROWS - 1) * this.cols;
    for (let c = 0; c < this.cols; c++) {
      if (!this.board[c] && this.board[base + c] !== ROCK) candidates.push(c);
    }
    const limit = Math.min(def.id - 1, def.rockCap + mods.rockCapBonus + 1 - this.countRocks());
    const columns = [];
    while (columns.length < limit && candidates.length) {
      const i = Math.floor(this.rand() * candidates.length);
      columns.push(candidates.splice(i, 1)[0]);
    }
    return columns.sort((a, b) => a - b);
  }
  startUplift(columns) {
    // Skip newly full columns. Never overwrite the warning row or redirect to an unwarned column.
    const targets = columns.filter(c => !this.board[c]).map(c => this.size - this.cols + c);
    this.emit('eventTrigger', { type: 'uplift', targets });
    if (!targets.length) return false;
    this.moves = [];
    this.newBoard = this.board.slice();
    this.newFrozen = this.frozen.slice();
    this.newAttachments = this.attachments.slice();
    this.newMarks = this.marks.slice();
    this.newRocks = this.rocks.slice();
    for (const base of targets) {
      for (let from = base % this.cols + this.cols; from <= base; from += this.cols) {
        if (!this.board[from]) continue;
        const to = from - this.cols;
        this.newBoard[to] = this.board[from];
        this.newFrozen[to] = this.frozen[from];
        this.newAttachments[to] = this.attachments[from];
        this.newMarks[to] = this.marks[from];
        this.newRocks[to] = this.rocks[from];
        this.moves.push({ from, to, type: this.board[from], frozen: !!this.frozen[from],
          attachment: this.attachments[from], mark: this.marks[from], rockHp: this.rocks[from] });
      }
      this.newBoard[base] = ROCK;
      this.newFrozen[base] = 0;
      this.newMarks[base] = this.newAttachments[base] = null;
      this.newRocks[base] = 2;
      this.moves.push({ from: base + this.cols, to: base, type: ROCK, rockHp: 2 });
    }
    this.setPhase('settle', 410);
    return true;
  }
  processPostDropEnvironment() {
    if (!this.rogue || !RogueLib) return false;
    const r = this.rogue;
    const hadChen = r.pool.includes(12);
    this.syncRogueStage();
    if (!hadChen && r.pool.includes(12) &&
        BoardOps.scan(this.board, this.cols, matchPolicy(r)).hits.length) {
      this.check();
      return true;
    }
    if (!this.dropTurnPending) return false;
    this.dropTurnPending = false;
    CardEffects.afterDrop(this);

    // Liruo singing countdown per valid drop (skip the drop that initiated singing).
    if (this.linuoJustStarted) {
      this.linuoJustStarted = false;
    } else if ((r.linuoSingDrops || 0) > 0) {
      r.linuoSingDrops--;
      if (r.linuoSingDrops <= 0) {
        r.linuoSingWaves = 0;
        r.linuoRescueReady = false;
        r.linuoExtended = false;
      }
    }
    if ((r.evo4Cooldown || 0) > 0) r.evo4Cooldown--;

    const stageDef = RogueLib.STAGES[Math.min(RogueLib.STAGES.length - 1, r.stage || 0)];
    const mEnv = this.settings.rogue;

    let needsSettle = false;
    // Emergency repair: every 6 drops break 1 rock (+3 pts) or melt 1 ice.
    if (mEnv.emergencyRepair) {
      r.repairDrops = (r.repairDrops || 0) + 1;
      if (r.repairDrops >= 6) {
        r.repairDrops = 0;
        const rocks = [];
        for (let i = 0; i < this.size; i++) if (this.board[i] === ROCK) rocks.push(i);
        if (rocks.length) {
          const target = rocks[Math.floor(this.rand() * rocks.length)];
          this.board[target] = 0;
          this.rocks[target] = 0;
          needsSettle = true;
          this.points += 3;
          this.emit('rockDamage', { cracked: [], broken: [target] });
          this.emit('rogueProc', { id: 'emergency_repair', text: '🛠️ 应急维修 碎岩 +3分' });
        } else {
          const melted = this.meltRandomIce(1);
          if (melted.length) this.emit('rogueProc', { id: 'emergency_repair', text: '🛠️ 应急维修 融冰×1' });
        }
      }
    }

    // Natural rock spawn from Stage IV onward (or earlier under rockRisk contracts like storm_protocol).
    const rockCap = (stageDef.rockCap || (mEnv.rockRisk > 0 ? 2 : 0)) + (mEnv.rockCapBonus || 0);
    const rockRate = stageDef.rockRate + mEnv.rockRisk * 0.05;
    if (r.stage >= 3 || mEnv.rockRisk > 0) {
      if ((r.rockCooldown || 0) > 0) {
        r.rockCooldown--;
      } else if (!needsSettle && r.telegraph?.type !== 'uplift' &&
          this.countRocks() < rockCap && this.rand() < rockRate) {
        if (this.spawnNaturalRock() >= 0) r.rockCooldown = 5;
      }
    }

    // Environmental events from Stage V onward.
    if (r.stage >= 4) {
      if (r.activeEvent) {
        r.activeEvent.dropsLeft--;
        if (r.activeEvent.dropsLeft <= 0) {
          const ended = r.activeEvent;
          r.activeEvent = null;
          r.eventCooldown = stageDef.eventGap;
          this.emit('eventEnd', ended);
          if (ended.type === 'gravity_anomaly') {
            this.baseGravityUp = false;
            this.gravityTransition = true;
            this.settle();
            return true;
          }
        }
      } else if (r.telegraph) {
        r.telegraph.dropsLeft--;
        if (r.telegraph.dropsLeft <= 0) {
          const tg = r.telegraph;
          r.telegraph = null;
          const meta = RogueLib.ENV_EVENTS[tg.type];
          r.lastEventType = tg.type;
          r.lastEventStrong = !!meta?.strong;
          r.eventsSinceUplift = tg.type === 'uplift' ? 0 : (r.eventsSinceUplift || 0) + 1;
          if (tg.type === 'uplift') {
            r.eventCooldown = stageDef.eventGap;
            // Repair may have opened a hole. Compact all layers before the upward push.
            if (needsSettle) {
              const packed = compact(this.board, false, this.frozen, this.cols, this.attachments, this);
              this.board = packed.result;
              this.frozen = packed.frozen;
              this.rocks = packed.rocks;
              this.marks = packed.marks;
              this.attachments = packed.attachments;
            }
            if (this.startUplift(tg.columns)) return true;
          } else if (tg.type === 'frost_front') {
            const hit = Array.from({ length: this.cols }, (_, c) => this.tipCell(c))
              .filter(i => i >= 0 && this.board[i] > 0 && this.board[i] !== WILD &&
                !this.frozen[i] && !this.attachments[i])
              .sort((a, b) => a - b).slice(0, 3);
            for (const i of hit) this.frozen[i] = 1;
            r.eventCooldown = stageDef.eventGap;
            this.emit('eventTrigger', { type: tg.type, targets: hit });
          } else if (tg.type === 'cold_snap') {
            const cands = [];
            for (let i = 0; i < this.size; i++) {
              if (this.board[i] > 0 && this.board[i] !== WILD && !this.frozen[i] && !this.attachments[i]) cands.push(i);
            }
            const hit = [];
            for (let k = 0; k < 2 && cands.length; k++) {
              const idx = cands.splice(Math.floor(this.rand() * cands.length), 1)[0];
              this.frozen[idx] = 1;
              hit.push(idx);
            }
            r.eventCooldown = stageDef.eventGap;
            this.emit('eventTrigger', { type: tg.type, targets: hit });
          } else if (tg.type === 'permafrost') {
            const spread = [];
            for (let i = 0; i < this.size; i++) {
              if (!this.frozen[i]) continue;
              for (const n of [-1, 1, -this.cols, this.cols]) {
                const j = i + n;
                if (j < 0 || j >= this.size) continue;
                if (Math.abs(n) === 1 && Math.floor(j / this.cols) !== Math.floor(i / this.cols)) continue;
                if (this.board[j] > 0 && this.board[j] !== WILD && !this.frozen[j] && !this.attachments[j]) {
                  spread.push(j);
                }
              }
            }
            const hit = [];
            if (spread.length) {
              const target = spread[Math.floor(this.rand() * spread.length)];
              this.frozen[target] = 1;
              hit.push(target);
            }
            r.eventCooldown = stageDef.eventGap;
            this.emit('eventTrigger', { type: tg.type, targets: hit });
          } else if (tg.type === 'falling_rock') {
            const pos = this.countRocks() < stageDef.rockCap ? this.spawnNaturalRock(tg.targetCol) : -1;
            r.eventCooldown = stageDef.eventGap;
            this.emit('eventTrigger', { type: tg.type, targets: pos >= 0 ? [pos] : [], targetCol: tg.targetCol });
          } else if (tg.type !== 'gravity_anomaly' && meta.duration) {
            r.activeEvent = { type: tg.type, dropsLeft: meta.duration };
            this.emit('eventTrigger', { type: tg.type, dropsLeft: meta.duration });
          } else if (tg.type === 'gravity_anomaly') {
            r.activeEvent = { type: 'gravity_anomaly', dropsLeft: meta.duration };
            this.baseGravityUp = true;
            this.gravityTransition = true;
            this.emit('eventTrigger', { type: tg.type, dropsLeft: meta.duration });
            this.settle();
            return true;
          }
        }
      } else {
        if ((r.eventCooldown || 0) > 0) {
          r.eventCooldown--;
        } else {
          const allIds = Object.keys(RogueLib.ENV_EVENTS);
          const hasIce = this.frozen.some((f, i) => f && this.board[i] > 0);
          const m = this.settings.rogue;
          // Open stage V with uplift. Repeat after at least two other events.
          const uplift = !r.lastEventStrong && (r.eventsSinceUplift ?? 2) >= 2
            ? this.upliftColumns(stageDef, m) : [];
          const eligible = allIds.filter((id) => {
            if (id === 'uplift' || id === r.lastEventType) return false;
            const meta = RogueLib.ENV_EVENTS[id];
            if (r.lastEventStrong && meta.strong) return false;
            if (id === 'permafrost' && !hasIce) return false;
            if (id === 'falling_rock' && this.countRocks() >= stageDef.rockCap) return false;
            if ((id === 'power_cut' || id === 'energy_overload') && m.allSkillsDisabled) return false;
            return true;
          });
          if (eligible.length || uplift.length) {
            const chosen = uplift.length ? 'uplift' : eligible[Math.floor(this.rand() * eligible.length)];
            const tg = { type: chosen, dropsLeft: RogueLib.ENV_EVENTS[chosen].telegraph };
            if (chosen === 'uplift') tg.columns = uplift;
            if (chosen === 'falling_rock') {
              const rockCols = [];
              for (let c = 0; c < this.cols; c++) if (this.landingCell(c, true) >= 0) rockCols.push(c);
              tg.targetCol = rockCols.length ? rockCols[Math.floor(this.rand() * rockCols.length)] : Math.floor(this.cols / 2);
            }
            r.telegraph = tg;
            this.emit('eventTelegraph', { ...tg });
          }
        }
      }
    }
    if (needsSettle) {
      this.settle();
      return true;
    }
    return false;
  }
  check() {
    const match = BoardOps.scan(this.board, this.cols, matchPolicy(this.rogue));
    if (match.hits.length) this.beginWave(match, 'match');
    else if (this.rogue && this.roleQueue.length && this.runNextRoleAction()) return;
    else if (this.skillFlipping) this.setPhase('ceiling', 225);
    else {
      this.gravityTransition = false;
      this.combo = 0;
      this.droppedOverLine = false;
      this.activeHoldWild = false;
      if (this.rogue && this.rogue.gravityEchoPending) {
        this.rogue.gravityEchoPending = false;
        this.points += 15;
        this.addEnergy(3);
        this.emit('rogueProc', { id: 'gravity_echo', text: '🌌 天降回响 +15分 +3⚡' });
      }
      if (this.mode === 'rogue' && this.processPostDropEnvironment()) return;
      const over = this.overCols();
      if (over.length && this.rogue && this.settings.rogue?.evo4 && !(this.rogue.evo4Cooldown > 0) && !this.roleProcsThisDrop.evo4) {
        this.rogue.evo4Cooldown = 15;
        this.roleProcsThisDrop.evo4 = true;
        const tip = this.tipCell(over[0]);
        if (tip >= 0) {
          this.roleQueue.push({ pet: 4, kind: 'pet4_tornado', count: 1, rescue: true, forcedTargets: [tip] });
          this.emit('rogueProc', { id: 'evo_4', text: '🌀 大当家盯着呢！紧急龙卷' });
          if (this.runNextRoleAction()) return;
        }
      }
      const overAfter = this.overCols();
      const wasActive = this.overflowActive;
      if (overAfter.length) {
        this.overflowActive = true;
        if (!wasActive) {
          if (this.rogue?.linuoSingDrops > 0 && this.rogue.linuoRescueReady) {
            this.rogue.linuoRescueReady = false;
            this.rogue.linuoRescueBonusMs = 2000;
            this.emit('rogueProc', { id: 'pet_11_rescue', text: '🎵 演唱护航 红线+2s' });
          }
          this.emit('danger', overAfter);
        }
      } else {
        const savedRemain = wasActive ? Math.max(0, this.overflowLimit - this.overflowMs) : this.overflowLimit;
        this.overflowMs = 0;
        this.overflowActive = false;
        if (this.rogue) this.rogue.linuoRescueBonusMs = 0;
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
  resolveLanding() {
    const target = this.pendingLanding;
    this.pendingLanding = null;
    const kind = this.attachments[target];
    this.attachments[target] = null;
    const m = this.settings.rogue;
    const effect = BoardOps.landing(this.board, this.cols, target, kind, this.gravityUp, matchPolicy(this.rogue), {
      blastExpanded: m?.blastExpanded,
      lightningRange: m?.lightningRange,
    });
    this.lastAttachmentKind = kind;
    this.board[target] = effect.type;
    this.emit('attachment', { kind, target, ...effect });
    if (kind === 'blast') {
      this.blastsThisDrop = (this.blastsThisDrop || 0) + 1;
      this.emit('blastProc', this.blastsThisDrop);
    }
    if (kind === 'blast' && m?.meltdownProtocol) {
      this.points += 8;
      this.emit('rogueProc', { id: 'meltdown_protocol', text: '🌋 熔毁协议 +8分' });
    }
    if (kind === 'blast' && m?.secondaryIgnition && !this.roleProcsThisDrop.secIgnite) {
      this.roleQueue.push({ pet: 'secIgnite', kind: 'sec_ignite', center: target });
    }
    if (effect.hits.length) {
      this.beginWave({ ...effect, rockDamage: 2 }, 'attachment');
    } else if (effect.shifts.length) {
      for (const { from, to } of effect.shifts) {
        for (const layer of [this.board, this.frozen, this.attachments, this.rocks, this.marks])
          [layer[from], layer[to]] = [layer[to], layer[from]];
      }
      this.settle();
    } else this.check();
  }
  beginWave(match, source) {
    const plan = BoardOps.planWave(
      this.board,
      this.frozen,
      this.cols,
      match,
      source,
      this.settings.rogue,
      this.rocks,
    );
    if (!plan.hits.length) return false;
    this.wave = plan;
    this.direct = plan.direct;
    this.marking = plan.hits;
    this.groups = plan.groups;
    if (!plan.direct && plan.removed.length) {
      this.combo++;
      this.highest = Math.max(this.highest, this.combo);
    }
    this.setPhase('flash', plan.direct ? 305 : 282);
    this.emit('flash', plan.hits);
    return true;
  }
  countTallCols(minHeight = 6) {
    let tall = 0;
    for (let c = 0; c < this.cols; c++) {
      if (this.colHeight(c) >= minHeight) tall++;
    }
    return tall;
  }
  scoreRogueWave(m, groupMeta, tallColsBefore, remainingFrozen) {
    const { removed, shattered } = this.wave;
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
    if (!this.direct && m.zeroGDomain && this.actionSource === 'flip') waveMult *= 2.2;
    else if (!this.direct && m.zeroGParty && this.actionSource === 'flip') waveMult *= 1.8;
    if (!this.direct && this.overloadActiveThisAction) waveMult *= 1.8;
    if (diffColor) waveMult *= 1.6;
    if (m.bladeDance && tallColsBefore > 0) waveMult *= 1 + 0.25 * tallColsBefore;

    let totalWavePts = 0;
    let triggeredHighAlt = false;
    let wildCountWave = 0;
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
        if (m.longRunLayers > 0 && !gm.vertical && gm.len >= 4) flat += (gm.len - 3) * 5 * m.longRunLayers;
        if (m.fullBloomBonus > 0) flat += m.fullBloomBonus;
        if (m.iceMuseum && remainingFrozen > 0) flat += Math.min(8, remainingFrozen);
        if (m.spotlightPet && gm.counts[m.spotlightPet])
          flat += gm.counts[m.spotlightPet] * 3;
        if (gm.wolfMarked > 0) flat += gm.wolfMarked * 3;
        if (gm.hasWild) {
          if (gm.len >= 5 || gm.normals.size >= 2) bridgeQualified = true;
        }
      }
      let gMult = gm.globalOnly ? 0.7 : gm.exclusiveVert ? 0.8 : 1;
      if (m.pet9 && gm.hasWild) gMult *= 2;
      if (!this.direct && gm.counts[6] && this.rogue.pool.includes(6) && energyBeforeWave >= m.cap / 2)
        gMult *= 1.4;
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

    // Energy & wave-level card procs
    if (!this.direct) {
      const comboExtra = this.combo >= 2 && m.comboBonus;
      const pureGlobal = groupMeta.every(group => group.globalOnly);
      const pureVertical = groupMeta.every(group => group.vertical);
      const pureExclusiveVert = !pureGlobal && pureVertical;
      let baseGain = 0;
      if (pureGlobal) {
        baseGain = 0;
      } else if (pureExclusiveVert) {
        this.rogue.exclVertEnergyTick = (this.rogue.exclVertEnergyTick || 0) + 1;
        baseGain = this.rogue.exclVertEnergyTick % 2 === 0 ? (comboExtra ? 2 : 1) : 0;
      } else {
        baseGain = comboExtra ? 2 : 1;
      }
      if (this.rogue.activeEvent?.type === 'power_cut') baseGain = 0;
      this.addEnergy(baseGain);
      if (m.spotlightPet && groupMeta.some(group => group.counts[m.spotlightPet])) {
        this.addEnergy(1);
        this.emit('rogueProc', { id: 'spotlight', text: '🌟 焦点回能 +1⚡' });
      }
      if (comboExtra && baseGain) this.emit('bonus', baseGain);

      if (m.longRunLayers > 0 && groupMeta.some(g => !g.vertical && g.len >= 4)) this.addEnergy(1);
      if (m.doubleSalute && this.groups.length >= 2) {
        this.points += 12;
        this.addEnergy(2);
        this.emit('rogueProc', { id: 'double_salute', text: '🎆 双响礼炮 +12分 +2⚡' });
      } else if (m.doubleSalute && this.combo === 2) {
        this.points += 6;
        this.addEnergy(1);
        this.emit('rogueProc', { id: 'double_salute', text: '🎆 连击礼炮 +6分 +1⚡' });
      }
      if (m.wildBridge && bridgeQualified) {
        this.points += 15;
        this.addEnergy(2);
        this.emit('rogueProc', { id: 'wild_bridge', text: '🌈 双桥工程 +15分 +2⚡' });
      }
      if (m.pet9 && wildCountWave > 0) this.addEnergy(wildCountWave);
      if (triggeredHighAlt) this.addEnergy(1);
      if (m.swapMaster && this.actionSource === 'swap' && this.combo === 1) {
        this.addEnergy(2);
      }
      if (m.gravityEcho && this.actionSource === 'flip' && this.combo === 2) {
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
    } else if (m.heatSweep && this.wave.source === 'clear') {
      CardEffects.attack(this, 'heat_sweep', 'card_heat', { layer: m.clearRowsCount, limit: 2 });
      const refund = Math.min(3, Math.floor(removed.length / 3));
      if (refund > 0) {
        this.addEnergy(refund);
        this.emit('rogueProc', { id: 'heat_sweep', text: '🧹 清道夫返能 +' + refund + '⚡' });
      }
    }
  }
  applyRogueAbilities(m, groupMeta, removed, preCtx, energyBeforeWave) {
    const r = this.rogue;
    const inPool = (id) => r.pool.includes(id);
    const hasPet = (id) => groupMeta.some((gm) => gm.counts[id] > 0);
    const countPet = (id) => groupMeta.reduce((acc, gm) => acc + (gm.counts[id] || 0), 0);

    // Pure global vertical earns role procs at half efficiency (every other pure global wave).
    const pureGlobal = groupMeta.length > 0 && groupMeta.every((gm) => gm.globalOnly);
    if (pureGlobal) {
      r.globalVertTick = (r.globalVertTick || 0) + 1;
      if (r.globalVertTick % 2 === 1) return;
    }

    // Cross resonance: intersection triggers a 3x3 blast
    if (m.crossResonance && preCtx.intersections?.length && !this.roleProcsThisDrop.crossRes) {
      this.roleQueue.push({ pet: 'crossRes', kind: 'cross_blast', center: preCtx.intersections[0] });
    }
    // Chain reaction: 3+ Combo grants blast attachment (25% chance to drop a rock)
    if (m.chainReaction && this.combo >= 3 && !this.roleProcsThisDrop.chainReact) {
      this.roleProcsThisDrop.chainReact = true;
      CardEffects.grant(this, 'blast');
      this.emit('rogueProc', { id: 'chain_reaction', text: '🧨 连锁反应 · 爆破附着' });
      const stCap = (RogueLib?.STAGES?.[r.stage || 0]?.rockCap || 2) + (m.rockCapBonus || 0);
      if (this.countRocks() < stCap && this.rand() < 0.25) {
        this.spawnNaturalRock();
      }
    }
    // Evo 10 phantom follow-up on next natural wave
    if (m.evo10 && (r.evo10Phantom || 0) > 0 && !this.roleProcsThisDrop.evo10p) {
      r.evo10Phantom = 0;
      this.roleQueue.push({ pet: 'evo10p', kind: 'evo10_phantom' });
    }

    // 11 梨诺 (check active singing bonus first; never triggers on the same wave singing starts)
    if ((r.linuoSingDrops || 0) > 0 && (r.linuoSingWaves || 0) > 0 && !this.linuoJustStarted) {
      r.linuoSingWaves--;
      this.addEnergy(1);
      this.emit('rogueProc', { id: 'pet_11_sing', text: '🎵 演唱回能 +1⚡' });
    }
    if (m.evo11 && (r.linuoSingDrops || 0) > 0 && !r.linuoExtended && this.combo >= 3) {
      r.linuoExtended = true;
      r.linuoSingDrops += 2;
      r.linuoSingWaves += 2;
      this.emit('rogueProc', { id: 'evo_11', text: '🎵 安可演出！演唱 +2投' });
    }
    if (inPool(11) && hasPet(11) && !(r.linuoSingDrops > 0)) {
      r.linuoNotes = (r.linuoNotes || 0) + 1 + Number(preCtx.boost);
      if (r.linuoNotes >= 2) {
        r.linuoNotes = 0;
        this.addEnergy(2);
        this.emit('rogueProc', { id: 'pet_11', text: '🎵 悦心音调 +2⚡' });
        if (m.pet11) {
          r.linuoSingDrops = 4;
          r.linuoSingWaves = 3;
          r.linuoRescueReady = true;
          r.linuoExtended = false;
          this.linuoJustStarted = true;
          this.emit('roleEffect', { pet: 11, kind: 'pet11_sing', targets: [] });
        }
      }
    }

    // 13 佩丽卡 conductive trigger (fires on ANY natural match hitting/adjacent to a conduct mark)
    if (preCtx.conductOrigins.length && !this.roleProcsThisDrop[13]) {
      const origin = preCtx.conductOrigins[0];
      this.marks[origin] = null;
      this.roleQueue.push({ pet: 13, kind: m.evo13 ? 'pet13_loop' : m.pet13 ? 'pet13_chain' : 'pet13_spark', origin });
      if (m.evo13 && inPool(7)) {
        // A sword from the chain can complete the set without a simultaneous Zhuang match.
        r.swords = (r.swords || 0) + 1;
        this.emit('rogueProc', { id: 'evo_13', text: '⚡ 循环协议 · 青霆剑+1' });
      }
    }
    if (inPool(13) && hasPet(13)) {
      const cands = [];
      for (let i = 0; i < this.size; i++) {
        if (this.board[i] > 0 && !this.marks[i]) cands.push(i);
      }
      if (cands.length) {
        const pick = cands[Math.floor(this.rand() * cands.length)];
        this.marks[pick] = 'conduct';
        this.emit('rogueProc', { id: 'pet_13_mark', text: '⚡ 导电标记' });
      }
    }

    // 2 洛茜 pursuit & evo_2 double claw on 3 combo
    if (m.evo2 && this.combo >= 3 && !this.roleProcsThisDrop.evo2) {
      this.roleQueue.push({ pet: 'evo2', kind: 'evo2_double_claw' });
    } else if (m.pet2 && !this.roleProcsThisDrop[2] && this.marks.some((mk, i) => mk === 'wolf' && this.board[i] > 0)) {
      this.roleQueue.push({ pet: 2, kind: 'pet2_claw' });
    }
    if (inPool(2) && hasPet(2)) {
      const cands = [];
      for (let i = 0; i < this.size; i++) {
        if (this.board[i] === 2 && !this.marks[i]) cands.push(i);
      }
      if (cands.length) {
        const pick = cands[Math.floor(this.rand() * cands.length)];
        this.marks[pick] = 'wolf';
        this.emit('rogueProc', { id: 'pet_2_mark', text: '🐺 血影标记' });
      }
    }

    // 1 祀 (base -1 swap; upgrade free swap, cannot self-refresh; evo_1墨魂映照 converts 1 nearby tile)
    if (m.evo1 && this.actionFreeTag === 'freeSwap') {
      const mainPet = groupMeta[0]?.mainColor;
      if (mainPet && PetRegistry.normal.includes(mainPet)) {
        const cands = [];
        for (let i = 0; i < this.size; i++) {
          if (this.board[i] > 0 && this.board[i] !== WILD && this.board[i] !== mainPet && !this.frozen[i]) {
            cands.push(i);
          }
        }
        if (cands.length) {
          const pick = cands[Math.floor(this.rand() * cands.length)];
          this.board[pick] = mainPet;
          this.emit('rogueProc', { id: 'evo_1', target: pick, text: '🖌 墨魂映照 · 转化为' + PetRegistry.names[mainPet] });
        }
      }
    }
    if (inPool(1) && hasPet(1)) {
      if (m.pet1 && this.actionFreeTag !== 'freeSwap') {
        r.freeSwap = 1;
        this.emit('rogueProc', { id: 'pet_1', text: '🖌 起墨 · 换位免费' });
      } else {
        r.swapDiscount = 1;
        this.emit('rogueProc', { id: 'pet_1_base', text: '🖌 笔意 · 换位-1⚡' });
      }
    }

    // 3 莱万汀 (base melts 2 random ice; upgrade every 6 cleared -> full-board melt or blast attach; evo_3 黄昏余烬)
    if (inPool(3) && hasPet(3)) {
      const cnt3 = countPet(3) + Number(preCtx.boost);
      if (m.pet3) {
        r.laevCount = (r.laevCount || 0) + cnt3;
        if (r.laevCount >= 6) {
          r.laevCount -= 6;
          if (m.meltdownProtocol) {
            this.points += 8;
            this.emit('rogueProc', { id: 'meltdown_dusk', text: '🌋 熔毁黄昏 +8分' });
          }
          const allIce = [];
          for (let i = 0; i < this.size; i++) if (this.board[i] > 0 && this.frozen[i]) allIce.push(i);
          if (allIce.length) {
            for (const i of allIce) this.frozen[i] = 0;
            this.iceBroken += allIce.length;
            this.applyIceBreakRewards(allIce.length);
            this.emit('thaw', allIce);
            this.emit('roleEffect', { pet: 3, kind: 'pet3_dusk', targets: allIce });
            this.emit('rogueProc', { id: 'pet_3', text: '🔥 黄昏 · 全盘融冰×' + allIce.length });
          } else {
            if (this.next !== WILD && !this.nextFrozen && !this.nextAttachment) {
              this.nextAttachment = 'blast';
            } else {
              r.pendingBlastAttach = true;
            }
            this.emit('roleEffect', { pet: 3, kind: 'pet3_dusk', targets: [] });
            this.emit('rogueProc', { id: 'pet_3', text: '🔥 黄昏 · 爆破附着' });
          }
          if (m.evo3 && !this.roleProcsThisDrop.evo3) {
            this.roleQueue.push({ pet: 'evo3', kind: 'evo3_ember_blast' });
          }
        } else {
          this.meltRandomIce(2);
        }
      } else {
        this.meltRandomIce(2);
      }
    }

    // 4 汤汤 (base sweeps 1 tallest col tip; upgrade sweeps 2 tallest col tips)
    if (inPool(4) && hasPet(4) && !this.roleProcsThisDrop[4]) {
      this.roleQueue.push({ pet: 4, kind: 'pet4_tornado', count: m.pet4 ? 2 : 1 });
    }

    // 5 伊冯 (base next ice break +1 energy; upgrade fires 2 ice shots)
    if (inPool(5) && hasPet(5)) {
      r.yvonneReady = true;
      if (m.pet5 && !this.roleProcsThisDrop[5]) {
        this.roleQueue.push({ pet: 5, kind: 'pet5_shot' });
      }
    }

    // 6 诀 (low energy +1/+2 energy; high energy x1.4 in scoreRogueWave + upgrade clears 2 adjacent; evo_6 破晦)
    if (inPool(6) && hasPet(6)) {
      const stance = energyBeforeWave < m.cap / 2 ? 1 : 2;
      if (m.evo6) {
        if (r.jueLastStance && r.jueLastStance !== stance) {
          r.jueSwitchCount = (r.jueSwitchCount || 0) + 1;
          if (r.jueSwitchCount >= 3 && !this.roleProcsThisDrop.evo6) {
            r.jueSwitchCount -= 3;
            this.roleQueue.push({ pet: 'evo6', kind: 'evo6_pohui' });
          }
        }
        r.jueLastStance = stance;
      }
      if (stance === 1) {
        const gain = m.pet6 ? 2 : 1;
        this.addEnergy(gain);
        this.emit('rogueProc', { id: 'pet_6', text: '☯ 阵诀·意 +' + gain + '⚡' });
      } else if (m.pet6 && !this.roleProcsThisDrop[6] && preCtx.jueCells.length) {
        this.roleQueue.push({ pet: 6, kind: 'pet6_clear', anchors: preCtx.jueCells });
      }
    }

    // 7 庄方宜 (max 1 sword per wave; at 3 swords triggers golden lightning: 3 targets base / whole col upgrade)
    if (inPool(7)) {
      if (hasPet(7)) r.swords = (r.swords || 0) + 1 + Number(preCtx.boost);
      if (r.swords >= 3 && !this.roleProcsThisDrop[7]) {
        r.swords -= 3;
        this.roleQueue.push({ pet: 7, kind: m.pet7 ? 'pet7_col' : 'pet7_3' });
      }
    }

    // 8 提弗洛斯 (base -2 flip; upgrade free flip, cannot self-refresh; evo_8 浮空猎矢)
    if (m.evo8 && this.actionSource === 'flip' && this.actionFreeTag === 'freeFlip' && !this.roleProcsThisDrop.evo8) {
      this.roleQueue.push({ pet: 'evo8', kind: 'evo8_arrows' });
    }
    if (inPool(8) && hasPet(8)) {
      if (m.pet8 && this.actionFreeTag !== 'freeFlip') {
        r.freeFlip = 1;
        this.emit('rogueProc', { id: 'pet_8', text: '🌪 冰山呼告 · 反转免费' });
      } else {
        r.flipDiscount = 2;
        this.emit('rogueProc', { id: 'pet_8_base', text: '🌪 逆风借力 · 反转-2⚡' });
      }
    }

    // 9 管理员 upgrade: copy main regular matched pet to next; evo_9 源石共鸣 cross
    if (m.pet9 && preCtx.wildMatched) {
      const regularMain = groupMeta.find((gm) => gm.hasWild && gm.mainColor > 0 && gm.mainColor !== WILD)?.mainColor;
      if (regularMain && PetRegistry.normal.includes(regularMain)) {
        this.next = regularMain;
        this.nextFrozen = false;
        this.nextAttachment = null;
        this.emit('rogueProc', { id: 'pet_9', text: '✨ 构成序列 · ' + PetRegistry.names[regularMain] });
      }
    }
    if (m.evo9 && preCtx.wildCells?.length && groupMeta.some((gm) => gm.hasWild && gm.normals.size >= 2) && !this.roleProcsThisDrop.evo9) {
      this.roleQueue.push({ pet: 'evo9', kind: 'evo9_cross', center: preCtx.wildCells[0] });
    }

    // 10 别礼 (base absorbs 1 ice -> 1 chill, or 2 groups without ice -> 1 chill; at 3 chill bursts or slashes row)
    if (inPool(10) && hasPet(10)) {
      if (preCtx.boost) r.bieliChill = (r.bieliChill || 0) + 1;
      const bieliGroups = groupMeta.filter((gm) => gm.counts[10] > 0).length;
      for (let g = 0; g < bieliGroups; g++) {
        const melted = this.meltRandomIce(1);
        if (!melted.length) {
          r.bieliNoIce = ((r.bieliNoIce || 0) + 1) % 2;
          if (r.bieliNoIce) continue;
        }
        r.bieliChill = (r.bieliChill || 0) + 1;
      }
      if (r.bieliChill >= 3 && !this.roleProcsThisDrop[10]) {
        r.bieliChill -= 3;
        if (m.pet10) {
          if (m.evo10) r.evo10Phantom = 1;
          this.roleQueue.push({ pet: 10, kind: 'pet10_slash' });
        } else {
          this.points += 6;
          this.meltRandomIce(2);
          this.emit('rogueProc', { id: 'pet_10_base', text: '❄️ 噬冬爆发 +6分' });
        }
      }
    }

    // 12 陈千语 upgrade「见天河」 & evo_12「冽风霜」
    if (preCtx.chenLine && hasPet(12)) {
      const line = preCtx.chenLine;
      const col = line[0] % this.cols;
      const minR = Math.min(...line.map((i) => Math.floor(i / this.cols)));
      const maxR = Math.max(...line.map((i) => Math.floor(i / this.cols)));
      if (m.evo12) r.evo12VertCount = (r.evo12VertCount || 0) + (line.length >= 4 ? 2 : 1);
      if (m.evo12 && r.evo12VertCount >= 3 && !this.roleProcsThisDrop.evo12) {
        r.evo12VertCount -= 3;
        const midR = Math.floor((minR + maxR) / 2);
        this.roleQueue.push({ pet: 'evo12', kind: 'evo12_cross_slash', center: midR * this.cols + col, col });
      }
      if (m.pet12 && !this.roleProcsThisDrop[12]) {
        const ext = line.length >= 4 ? 2 : 1;
        const targets = [];
        for (let k = 1; k <= ext; k++) {
          if (minR - k >= 0) targets.push((minR - k) * this.cols + col);
          if (maxR + k < ROWS) targets.push((maxR + k) * this.cols + col);
        }
        if (targets.length) {
          this.roleQueue.push({ pet: 12, kind: 'pet12_qi', targets, col, line });
        }
      }
    }
  }
  runNextRoleAction() {
    while (this.roleQueue && this.roleQueue.length > 0 && this.autoWavesThisDrop < 3) {
      const act = this.roleQueue.shift();
      if (this.roleProcsThisDrop[act.pet]) continue;
      let targets = [];
      const meta = { pet: act.pet, kind: act.kind, rescue: !!act.rescue };
      const overSet = new Set(this.overCols());

      if (act.card) {
        targets = CardEffects.targets(this, act);
        meta.card = act.card;
        meta.center = act.center;
      } else if (act.kind === 'pet7_col') {
        const overCols = [...overSet].filter((c) => this.colHeight(c) > 0);
        let chosenCol = -1;
        if (overCols.length) {
          chosenCol = overCols[Math.floor(this.rand() * overCols.length)];
        } else {
          const ranked = [];
          for (let c = 0; c < this.cols; c++) {
            const h = this.colHeight(c);
            if (h > 0) ranked.push({ c, h });
          }
          ranked.sort((a, b) => b.h - a.h);
          const top3 = ranked.slice(0, 3);
          if (top3.length) chosenCol = top3[Math.floor(this.rand() * top3.length)].c;
        }
        if (chosenCol >= 0) {
          meta.col = chosenCol;
          for (let r = 0; r < ROWS; r++) {
            const idx = r * this.cols + chosenCol;
            if (this.board[idx]) targets.push(idx);
          }
          meta.clearedInMainCol = targets.length;
          // Evo 7 天理合真: strike up to 2 tiles in each adjacent column
          if (this.settings.rogue?.evo7) {
            const sideCols = [];
            for (const sc of [chosenCol - 1, chosenCol + 1]) {
              if (sc < 0 || sc >= this.cols) continue;
              let added = 0;
              for (let r = 0; r < ROWS && added < 2; r++) {
                const idx = r * this.cols + sc;
                if (this.board[idx]) {
                  targets.push(idx);
                  added++;
                }
              }
              if (added > 0) sideCols.push(sc);
            }
            if (sideCols.length) meta.sideCols = sideCols;
          }
        }
      } else if (act.kind === 'pet7_3') {
        const cands = [];
        for (let i = 0; i < this.size; i++) if (this.board[i]) cands.push(i);
        cands.sort((a, b) => {
          const ao = overSet.has(a % this.cols) ? 1 : 0;
          const bo = overSet.has(b % this.cols) ? 1 : 0;
          return bo - ao;
        });
        while (targets.length < 3 && cands.length) {
          const topSlice = cands[0] !== undefined && overSet.has(cands[0] % this.cols) ? cands.filter((i) => overSet.has(i % this.cols)) : cands;
          const pick = topSlice[Math.floor(this.rand() * topSlice.length)];
          targets.push(pick);
          cands.splice(cands.indexOf(pick), 1);
        }
      } else if (act.kind === 'pet4_tornado') {
        if (act.forcedTargets?.length) {
          targets = act.forcedTargets.filter((i) => this.board[i]);
        } else {
          const ranked = [];
          for (let c = 0; c < this.cols; c++) {
            const tip = this.tipCell(c);
            if (tip < 0) continue;
            ranked.push({ c, tip, prio: (overSet.has(c) ? 100 : 0) + this.colHeight(c) });
          }
          ranked.sort((a, b) => b.prio - a.prio);
          targets = ranked.slice(0, act.count || 1).map((x) => x.tip);
        }
      } else if (act.kind === 'pet5_shot') {
        const iced = [];
        for (let i = 0; i < this.size; i++) if (this.board[i] > 0 && this.frozen[i]) iced.push(i);
        while (targets.length < 2 && iced.length) {
          targets.push(iced.splice(Math.floor(this.rand() * iced.length), 1)[0]);
        }
        if (targets.length < 2) {
          const ranked = [];
          for (let c = 0; c < this.cols; c++) {
            const tip = this.tipCell(c);
            if (tip >= 0 && !targets.includes(tip)) ranked.push({ tip, h: this.colHeight(c) });
          }
          ranked.sort((a, b) => b.h - a.h);
          for (const x of ranked) {
            if (targets.length >= 2) break;
            targets.push(x.tip);
          }
        }
      } else if (act.kind === 'pet2_claw') {
        const marked = [];
        for (let i = 0; i < this.size; i++) if (this.board[i] > 0 && this.marks[i] === 'wolf') marked.push(i);
        if (marked.length) {
          const mIdx = marked[0];
          targets.push(mIdx);
          const nbrs = [];
          for (const d of [-1, 1, -this.cols, this.cols]) {
            const j = mIdx + d;
            if (j < 0 || j >= this.size) continue;
            if (Math.abs(d) === 1 && Math.floor(j / this.cols) !== Math.floor(mIdx / this.cols)) continue;
            if (this.board[j]) nbrs.push(j);
          }
          if (nbrs.length) targets.push(nbrs[Math.floor(this.rand() * nbrs.length)]);
        }
      } else if (act.kind === 'pet6_clear') {
        const pool = [];
        for (const a of act.anchors || []) {
          for (const d of [-1, 1, -this.cols, this.cols]) {
            const j = a + d;
            if (j < 0 || j >= this.size) continue;
            if (Math.abs(d) === 1 && Math.floor(j / this.cols) !== Math.floor(a / this.cols)) continue;
            if (this.board[j] && !pool.includes(j)) pool.push(j);
          }
        }
        targets = pool.slice(0, 2);
      } else if (act.kind === 'pet10_slash') {
        let bestRow = -1, bestIce = -1, bestCount = -1;
        for (let r = 0; r < ROWS; r++) {
          let ice = 0, cnt = 0;
          for (let c = 0; c < this.cols; c++) {
            const i = r * this.cols + c;
            if (this.board[i]) {
              cnt++;
              if (this.frozen[i]) ice++;
            }
          }
          if (cnt === 0) continue;
          if (ice > bestIce || (ice === bestIce && cnt > bestCount)) {
            bestIce = ice;
            bestCount = cnt;
            bestRow = r;
          }
        }
        if (bestRow >= 0) {
          meta.row = bestRow;
          for (let c = 0; c < this.cols; c++) {
            const i = bestRow * this.cols + c;
            if (this.board[i]) targets.push(i);
          }
        }
      } else if (act.kind === 'pet12_qi') {
        meta.col = act.col;
        meta.line = act.line;
        targets = (act.targets || []).filter((i) => this.board[i]);
      } else if (act.kind === 'pet13_chain' || act.kind === 'pet13_spark' || act.kind === 'pet13_loop') {
        const origin = act.origin;
        meta.origin = origin;
        const ox = origin % this.cols, oy = Math.floor(origin / this.cols);
        const others = [];
        for (let i = 0; i < this.size; i++) {
          if (i === origin || !this.board[i]) continue;
          const dist = Math.abs((i % this.cols) - ox) + Math.abs(Math.floor(i / this.cols) - oy);
          others.push({ i, dist });
        }
        others.sort((a, b) => a.dist - b.dist);
        const maxExtra = act.kind === 'pet13_loop' ? 3 : act.kind === 'pet13_chain' ? 2 : 0;
        if (this.board[origin]) targets.push(origin);
        for (const o of others.slice(0, maxExtra)) targets.push(o.i);
        if (!targets.length && others.length) targets.push(others[0].i);
      } else if (act.kind === 'sec_ignite') {
        // The inner cross is empty after the landing blast. Trace each ray
        // past the crater to the first surviving target, never into another row.
        meta.center = act.center;
        const y = Math.floor(act.center / this.cols), x = act.center % this.cols;
        for (const [dy, dx] of [[-1,0],[1,0],[0,-1],[0,1]]) {
          for (let step = 2; step <= 4; step++) {
            const row = y + step * dy, col = x + step * dx;
            if (row < 0 || row >= ROWS || col < 0 || col >= this.cols) break;
            const i = row * this.cols + col;
            if (this.board[i]) { targets.push(i); break; }
          }
        }
      } else if (act.kind === 'evo9_cross') {
        const ctr = act.center;
        meta.center = ctr;
        const cr = Math.floor(ctr / this.cols), cc = ctr % this.cols;
        for (const [dr, dc] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const r = cr + dr, c = cc + dc;
          if (r >= 0 && r < ROWS && c >= 0 && c < this.cols) {
            const idx = r * this.cols + c;
            if (this.board[idx]) targets.push(idx);
          }
        }
      } else if (act.kind === 'cross_blast' || act.kind === 'evo3_ember_blast' || act.kind === 'evo6_pohui') {
        let ctr = act.center;
        if (ctr === undefined) {
          let bestCnt = -1;
          ctr = Math.floor(this.size / 2);
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < this.cols; c++) {
              let cnt = 0;
              for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                  const nr = r + dr, nc = c + dc;
                  if (nr >= 0 && nr < ROWS && nc >= 0 && nc < this.cols && this.board[nr * this.cols + nc]) cnt++;
                }
              }
              if (cnt > bestCnt) { bestCnt = cnt; ctr = r * this.cols + c; }
            }
          }
        }
        meta.center = ctr;
        const cr = Math.floor(ctr / this.cols), cc = ctr % this.cols;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = cr + dr, nc = cc + dc;
            if (nr >= 0 && nr < ROWS && nc >= 0 && nc < this.cols) {
              const idx = nr * this.cols + nc;
              if (this.board[idx]) targets.push(idx);
            }
          }
        }
      } else if (act.kind === 'evo12_cross_slash') {
        const ctr = act.center;
        meta.center = ctr;
        meta.col = act.col;
        const cr = Math.floor(ctr / this.cols), cc = ctr % this.cols;
        for (let k = -2; k <= 2; k++) {
          if (cc + k >= 0 && cc + k < this.cols && this.board[cr * this.cols + cc + k]) targets.push(cr * this.cols + cc + k);
          if (cr + k >= 0 && cr + k < ROWS && this.board[(cr + k) * this.cols + cc]) targets.push((cr + k) * this.cols + cc);
        }
      } else if (act.kind === 'evo2_double_claw') {
        const cands = [];
        for (let i = 0; i < this.size; i++) if (this.board[i] > 0) cands.push(i);
        while (targets.length < 2 && cands.length) {
          targets.push(cands.splice(Math.floor(this.rand() * cands.length), 1)[0]);
        }
      } else if (act.kind === 'evo8_arrows' || act.kind === 'perma_shock') {
        const ranked = [];
        for (let c = 0; c < this.cols; c++) {
          const tip = this.tipCell(c);
          if (tip >= 0) ranked.push({ tip, h: this.colHeight(c) });
        }
        ranked.sort((a, b) => b.h - a.h);
        targets = ranked.slice(0, act.kind === 'evo8_arrows' ? 3 : 2).map((x) => x.tip);
      } else if (act.kind === 'evo10_phantom') {
        const iced = [];
        for (let i = 0; i < this.size; i++) if (this.board[i] > 0 && this.frozen[i]) iced.push(i);
        while (targets.length < 3 && iced.length) {
          targets.push(iced.splice(Math.floor(this.rand() * iced.length), 1)[0]);
        }
        if (targets.length < 3) {
          const ranked = [];
          for (let c = 0; c < this.cols; c++) {
            const tip = this.tipCell(c);
            if (tip >= 0 && !targets.includes(tip)) ranked.push({ tip, h: this.colHeight(c) });
          }
          ranked.sort((a, b) => b.h - a.h);
          for (const x of ranked) {
            if (targets.length >= 3) break;
            targets.push(x.tip);
          }
        }
      }

      targets = [...new Set(targets)].filter((i) => i >= 0 && i < this.size && this.board[i]);
      if (!targets.length) continue;
      this.roleProcsThisDrop[act.pet] = true;
      this.autoWavesThisDrop++;
      this.lastRolePet = act.pet;
      if (act.pet === 4 && this.rogue) this.rogue.tornadoTriggered += targets.length;
      if (['sec_ignite', 'cross_blast', 'evo3_ember_blast', 'evo6_pohui', 'card_blast'].includes(act.kind)) {
        this.blastsThisDrop = (this.blastsThisDrop || 0) + 1;
        this.emit('blastProc', this.blastsThisDrop);
      }
      meta.targets = targets;
      this.emit('roleEffect', meta);
      this.beginWave({ hits: targets, rockDamage: 2 }, 'role');
      return true;
    }
    return false;
  }
  resolveWave() {
    const pointsBefore = this.points;
    const energyBefore = this.energy;
    const { removed, shattered, rocksBroken = [], rocksCracked = [], source, lines } = this.wave;
    const m = this.settings.rogue;
    const automatic = source === 'attachment' || source === 'role';
    const previousColor = this.rogue?.lastColor;

    // Snapshot tile types, marks & board metrics before clearing.
    const tallColsBefore = m?.bladeDance ? this.countTallCols(6) : 0;
    const horizontal = new Set(lines?.horizontal.flat());
    const exclusive = matchPolicy(this.rogue).verticalPets || [];
    const usesGlobal = m?.allVertical && lines?.vertical.some(line =>
      line.some(i => removed.includes(i)) && !line.some(i => exclusive.includes(this.board[i])));
    const groupMeta = [];
    let wildBridge = false;
    let maxGroupLen = 0;
    const dRow = this.dangerRow();
    const topRowCleared = !this.direct && removed.some((i) => Math.floor(i / this.cols) === dRow);
    const jueCells = [];
    const wildCells = [];
    let wildMatched = false;

    for (const gr of this.groups) {
      if (gr.length > maxGroupLen) maxGroupLen = gr.length;
      let hasWild = false;
      const counts = {};
      const normals = new Set();
      let highRow = false;
      let wolfMarked = 0;
      for (const idx of gr) {
        const t = this.board[idx];
        const rIdx = Math.floor(idx / this.cols);
        if (this.baseGravityUp ? rIdx >= 4 : rIdx <= 3) highRow = true;
        if (this.marks[idx] === 'wolf') wolfMarked++;
        if (t === WILD) {
          hasWild = true;
          wildMatched = true;
          wildCells.push(idx);
        } else if (t > 0) {
          normals.add(t);
          counts[t] = (counts[t] || 0) + 1;
          if (t === 6) jueCells.push(idx);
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
      const vertical = !this.direct && !horizontal.has(gr[0]);
      const globalOnly = vertical && !exclusive.some(p => normals.has(p));
      const exclusiveVert = vertical && !globalOnly;
      groupMeta.push({ gr, len: gr.length, hasWild, counts, normals, mainColor, highRow, vertical, globalOnly, exclusiveVert, wolfMarked });
    }

    // Snapshot conduct marks adjacent to or inside natural removed cells, plus Chen Qianyu vertical line.
    const removedSet = new Set(removed);
    const conductOrigins = [];
    let chenLine = null;
    if (!automatic && !this.direct && m) {
      for (let i = 0; i < this.size; i++) {
        if (this.marks[i] !== 'conduct' || !this.board[i]) continue;
        if (removedSet.has(i)) {
          conductOrigins.push(i);
          continue;
        }
        const adj = [-1, 1, -this.cols, this.cols].some((d) => {
          const j = i + d;
          if (j < 0 || j >= this.size) return false;
          if (Math.abs(d) === 1 && Math.floor(j / this.cols) !== Math.floor(i / this.cols)) return false;
          return removedSet.has(j);
        });
        if (adj) conductOrigins.push(i);
      }
      if (lines?.vertical?.length) {
        for (const vline of lines.vertical) {
          if (vline.some((idx) => this.board[idx] === 12)) {
            if (!chenLine || vline.length > chenLine.length) chenLine = vline.slice();
          }
        }
      }
    }

    for (const i of shattered) this.frozen[i] = 0;
    for (const i of rocksCracked) {
      if (this.board[i] === ROCK) this.rocks[i] = Math.max(1, (this.rocks[i] || 2) - 1);
    }
    if (rocksBroken.length) {
      for (const i of rocksBroken) {
        this.board[i] = 0;
        this.rocks[i] = 0;
        this.frozen[i] = 0;
        this.attachments[i] = null;
        this.marks[i] = null;
      }
      this.points += rocksBroken.length;
    }
    BoardOps.removeTiles(this, removed);
    const remainingFrozen = m?.iceMuseum
      ? this.frozen.reduce((acc, f, idx) => acc + (f && this.board[idx] > 0 ? 1 : 0), 0)
      : 0;

    const { level: oldLevel, iceRate: oldIce } = this.settings;
    this.lastWaveBonus = 0;
    this.groupScores = [];

    if (removed.length) {
      if (automatic) {
        // Automatic hits never recharge, proc cards or start their own combo.
        const stormBoost =
          m?.stormProtocol &&
          ((source === 'attachment' && this.lastAttachmentKind === 'lightning') ||
            (source === 'role' && (this.lastRolePet === 7 || this.lastRolePet === 13)));
        const points = stormBoost ? removed.length + 4 : Math.ceil(removed.length / 2);
        this.groupScores.push(points);
        this.points += points;
      } else if (!m) {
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
        if (m.allVertical && lines) {
          // Meter is per wave, not per group. Crosses cost and refill together.
          const refill = groupMeta.some(group => !group.vertical);
          const n = Math.min(2, m.verticalCharges + Number(refill) - Number(usesGlobal));
          this.rogue.verticalCharges = n;
          if (m.verticalCharges && !n)
            this.emit('rogueProc', { id: 'global_vertical', text: '纵消耗尽 · 横消补充' });
        }
        this.scoreRogueWave(m, groupMeta, tallColsBefore, remainingFrozen);
      }
    }

    if (shattered.length) {
      this.iceBroken += shattered.length;
      if (!automatic) this.applyIceBreakRewards(shattered.length);
      this.emit('thaw', shattered);
    }
    if (rocksCracked.length || rocksBroken.length) {
      this.emit('rockDamage', { cracked: rocksCracked, broken: rocksBroken });
    }
    if (!automatic && !this.direct && m && removed.length) {
      this.applyRogueAbilities(
        m,
        groupMeta,
        removed,
        { conductOrigins, jueCells, wildCells, wildMatched, chenLine, intersections: lines?.intersections || [],
          boost: (m.iceMuseum && remainingFrozen > 0) || (m.bladeDance && tallColsBefore > 0) },
        energyBefore,
      );
      CardEffects.onMatch(this, m, groupMeta, previousColor, wildCells);
    }
    if (!automatic && m && this.rogue.cards.length) {
      const extra = this.points - pointsBefore - removed.length;
      const energy = this.energy - energyBefore;
      if (extra || energy > (this.direct ? 0 : 1)) {
        this.emit('cardBonus', { extra, energy });
      }
    }
    if (removed.length) {
      const countsByPet = {};
      if (!automatic) {
        for (const gm of groupMeta) {
          for (const [k, v] of Object.entries(gm.counts)) {
            countsByPet[k] = (countsByPet[k] || 0) + v;
          }
        }
        if (wildCells.length) countsByPet[WILD] = (countsByPet[WILD] || 0) + wildCells.length;
      }
      if (m && (!this.direct || source === 'role')) {
        // Attribute each group's actual points to its cleared members. A character's
        // follow-up belongs to its caster, while neutral card hits have no owner.
        const totals = this.rogue.contributions ||= {};
        const credit = (id, pts) => { if (id) totals[id] = (totals[id] || 0) + pts; };
        if (source === 'role') {
          const pet = Number.isInteger(this.lastRolePet) ? this.lastRolePet :
            Number(/^evo(\d+)/.exec(this.lastRolePet)?.[1]);
          credit(pet, this.groupScores[0]);
        } else groupMeta.forEach((gm, i) => {
          let points = this.groupScores[i], left = gm.len;
          for (const [id, n] of Object.entries(gm.counts)) {
            const share = Math.round(points * n / left);
            credit(id, share);
            points -= share;
            left -= n;
          }
          if (left) credit(WILD, points);
        });
      }
      this.emit('wave', {
        removedCount: removed.length,
        maxGroupLen,
        groupCount: this.groups.length,
        combo: this.combo,
        direct: this.direct,
        directFullRow: (source === 'clear' || source === 'shield') && removed.length >= this.cols,
        effectSource: source,
        lines,
        countsByPet,
        hasIntersection: !!(lines?.intersections?.length),
        actionFreeTag: this.actionFreeTag || '',
        source: this.actionSource,
        wildBridge,
        clutchTop: this.actionSource === 'drop' && this.droppedOverLine && topRowCleared,
      });
      this.emit('score', removed);
    }
    this.marking = [];
    this.wave = null;
    this.direct = false;
    if (this.mode === 'rogue' && this.runNextRoleAction()) return;
    this.settle();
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
          this.frozen = this.newFrozen;
          this.attachments = this.newAttachments;
          if (this.newRocks) this.rocks = this.newRocks;
          if (this.newMarks) this.marks = this.newMarks;
          this.emit('land', this.moves);
          this.moves = [];
          this.setPhase('bounce', 94);
          break;
        case 'bounce':
          if (this.pendingLanding !== null) this.resolveLanding();
          else this.check();
          break;
        case 'ceiling':
          this.skillFlipping = false;
          this.settle();
          break;
        case 'flash':
          this.resolveWave();
          break;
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
          // Aegis Shield ("名刀"): auto-clears the load-bearing row to save the run!
          if (this.rogue && this.rogue.shield > 0) {
            this.rogue.shield--;
            this.rogue.shieldProgress = 0;
            this.overflowMs = 0;
            this.overflowActive = false;
            this.rogue.linuoRescueBonusMs = 0;
            this.picked = -1;
            const shieldRow = this.baseGravityUp ? 0 : ROWS - 1;
            const last = [];
            for (let i = shieldRow * this.cols; i < (shieldRow + 1) * this.cols; i++) if (this.board[i]) last.push(i);
            this.emit('shieldSave');
            if (last.length) this.beginWave({ hits: last, rockDamage: 2 }, 'shield');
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
  matchPolicy,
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
  ROCK,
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
