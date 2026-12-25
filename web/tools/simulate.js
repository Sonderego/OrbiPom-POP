#!/usr/bin/env node
// 消除！山团团！ 零号委托 2.0 — Multi-core Monte Carlo Balance Simulator (zero npm deps).
'use strict';

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const { OrbiGame, ROWS, WILD, ROCK } = require('../src/game.js');
const OrbiBoard = require('../src/board.js');
const OrbiRogue = require('../src/roguelike.js');
const OrbiPets = require('../src/pets.js');

const PROFILES = Object.freeze({
  novice: {
    name: 'novice',
    label: '新手',
    targetMin: 0.05,
    targetMax: 0.15,
    overflowThinkMs: 2400,
    defaultDraft: 'random',
    noise: 2.8,
    useHold: false,
    useSwap: false,
    proactiveFlip: false,
    searchSwap: false,
    lookahead: 0,
  },
  casual: {
    name: 'casual',
    label: '普通玩家',
    targetMin: 0.25,
    targetMax: 0.40,
    overflowThinkMs: 1700,
    defaultDraft: 'balanced',
    noise: 0.9,
    useHold: true,
    useSwap: true,
    proactiveFlip: false,
    searchSwap: false,
    lookahead: 0,
  },
  skilled: {
    name: 'skilled',
    label: '熟练玩家',
    targetMin: 0.55,
    targetMax: 0.75,
    overflowThinkMs: 1250,
    defaultDraft: 'synergy',
    noise: 0.15,
    useHold: true,
    useSwap: true,
    proactiveFlip: true,
    searchSwap: true,
    lookahead: 0,
  },
  expert: {
    name: 'expert',
    label: '高水平玩家',
    targetMin: 0.80,
    targetMax: 0.95,
    overflowThinkMs: 950,
    defaultDraft: 'meta',
    noise: 0.0,
    useHold: true,
    useSwap: true,
    proactiveFlip: true,
    searchSwap: true,
    lookahead: 1,
  },
});

const TIER_ORDER = ['novice', 'casual', 'skilled', 'expert'];

// Tiny deterministic PRNG for bot tie-breaking & novice noise (never touches game RNG).
function makeBotRng(seed) {
  let s = (seed ^ 0x9e3779b9) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const { matchPolicy: matchPolicyOf } = require('../src/game.js');

function boardStats(board, cols, up) {
  const heights = new Array(cols).fill(0);
  let maxH = 0;
  let rocks = 0;
  for (let c = 0; c < cols; c++) {
    let h = 0;
    for (let r = 0; r < ROWS; r++) {
      const v = board[r * cols + c];
      if (v !== 0) {
        h = up ? r + 1 : ROWS - r;
        if (v === ROCK) rocks++;
        if (up) continue;
        break;
      }
    }
    heights[c] = h;
    if (h > maxH) maxH = h;
  }
  let bumpiness = 0;
  for (let c = 0; c < cols - 1; c++) bumpiness += Math.abs(heights[c] - heights[c + 1]);
  return { heights, maxH, bumpiness, rocks };
}

function countAdjacency(board, cols, target, type, up) {
  if (type <= 0) return 0;
  const r = Math.floor(target / cols);
  const c = target % cols;
  const match = (v) => v === type || (type === WILD && v > 0) || (v === WILD && type > 0);
  let score = 0;

  // Immediate horizontal pairs & bridge setups (A-A-_, A-_-A) are THE #1 skill in horizontal match-3!
  const left1 = c - 1 >= 0 ? board[r * cols + c - 1] : -9;
  const left2 = c - 2 >= 0 ? board[r * cols + c - 2] : -9;
  const right1 = c + 1 < cols ? board[r * cols + c + 1] : -9;
  const right2 = c + 2 < cols ? board[r * cols + c + 2] : -9;

  if (match(left1)) score += 7.5;
  if (match(right1)) score += 7.5;
  // Open-ended extension (empty slot ready to finish 3-in-a-row!)
  if (match(left1) && right1 === 0) score += 2.5;
  if (match(right1) && left1 === 0) score += 2.5;
  // Gap-1 bridge setup (A _ A)
  if (left1 === 0 && match(left2)) score += 4.5;
  if (right1 === 0 && match(right2)) score += 4.5;

  // Slight bonus if matching tile already sits directly below (setup for flip / Chen Qianyu)
  const underR = up ? r - 1 : r + 1;
  if (underR >= 0 && underR < ROWS) {
    const uv = board[underR * cols + c];
    if (uv === type) score -= 0.4; // avoid vertically burying unless vertical-capable
    // Also penalize covering an open horizontal pair neighbor on the row below
    const ul = c - 1 >= 0 ? board[underR * cols + c - 1] : -9;
    const ur = c + 1 < cols ? board[underR * cols + c + 1] : -9;
    if (uv > 0 && (uv === ul || uv === ur)) score -= 3.2; // don't bury a pair!
  }
  return score;
}

// Count how many exposed horizontal pairs exist on the top layer (potential ready matches)
function countPotential(board, cols, policy, up) {
  let pot = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = board[r * cols + c];
      const b = board[r * cols + c + 1];
      if (a > 0 && b > 0 && (a === b || a === WILD || b === WILD)) {
        const leftOpen = c > 0 && board[r * cols + c - 1] === 0;
        const rightOpen = c + 2 < cols && board[r * cols + c + 2] === 0;
        if (leftOpen || rightOpen) pot += 2.2;
        else pot += 0.6;
      }
      if (c + 2 < cols) {
        const d = board[r * cols + c + 2];
        if (a > 0 && d > 0 && b === 0 && (a === d || a === WILD || d === WILD)) {
          pot += 1.6;
        }
      }
    }
  }
  // Reward stacked vertical pairs for vertical-capable pets (Chen Qianyu / 定向训练 / 全局纵消)
  if (policy && (policy.allVertical || policy.verticalPets?.length)) {
    const vpSet = policy.allVertical ? null : new Set(policy.verticalPets);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < ROWS - 1; r++) {
        const a = board[r * cols + c];
        const b = board[(r + 1) * cols + c];
        if (a > 0 && a === b && (!vpSet || vpSet.has(a))) pot += 1.4;
      }
    }
  }
  void up;
  return pot;
}

function compactSim(b, f, rk, cols, up) {
  for (let c = 0; c < cols; c++) {
    const vals = [];
    for (let r = 0; r < ROWS; r++) {
      const i = r * cols + c;
      if (b[i] !== 0) vals.push([b[i], f[i], rk[i]]);
    }
    if (up) {
      for (let r = 0; r < ROWS; r++) {
        const i = r * cols + c;
        const e = vals[r];
        b[i] = e ? e[0] : 0;
        f[i] = e ? e[1] : 0;
        rk[i] = e ? e[2] : 0;
      }
    } else {
      const pad = ROWS - vals.length;
      for (let r = 0; r < ROWS; r++) {
        const i = r * cols + c;
        const e = r >= pad ? vals[r - pad] : null;
        b[i] = e ? e[0] : 0;
        f[i] = e ? e[1] : 0;
        rk[i] = e ? e[2] : 0;
      }
    }
  }
}

function cloneAndDrop(board, frozen, rocks, cols, up, col, type, isFrozen, attachment, policy, mod) {
  const b = board.slice();
  const f = frozen.slice();
  const rk = rocks.slice();
  let target = -1;
  if (up) {
    for (let r = 0; r < ROWS; r++) {
      if (b[r * cols + col] === 0) {
        target = r * cols + col;
        break;
      }
    }
  } else {
    for (let r = ROWS - 1; r >= 0; r--) {
      if (b[r * cols + col] === 0) {
        target = r * cols + col;
        break;
      }
    }
  }
  if (target < 0) return null;

  b[target] = type;
  f[target] = isFrozen ? 1 : 0;

  let cleared = 0;
  let iceBreaks = 0;
  let rockBreaks = 0;
  let comboWaves = 0;
  let attachHits = 0;

  if (attachment) {
    const eff = OrbiBoard.landing(b, cols, target, attachment, up, policy, {
      blastExpanded: mod?.blastExpanded,
      lightningRange: mod?.lightningRange,
    });
    b[target] = eff.type;
    if (eff.hits && eff.hits.length) {
      attachHits = eff.hits.length;
      for (const idx of eff.hits) {
        if (b[idx] === ROCK) {
          b[idx] = 0;
          rk[idx] = 0;
          rockBreaks++;
        } else if (b[idx] > 0) {
          if (f[idx]) {
            f[idx] = 0;
            iceBreaks++;
          }
          b[idx] = 0;
          cleared++;
        }
      }
      compactSim(b, f, rk, cols, up);
    } else if (eff.shifts && eff.shifts.length) {
      for (const { from, to } of eff.shifts) {
        [b[from], b[to]] = [b[to], b[from]];
        [f[from], f[to]] = [f[to], f[from]];
        [rk[from], rk[to]] = [rk[to], rk[from]];
      }
    }
  }

  for (let iter = 0; iter < 5; iter++) {
    const res = OrbiBoard.scan(b, cols, policy);
    if (!res.hits.length) break;
    comboWaves++;
    const hitSet = new Set(res.hits);
    const toRemove = [];
    for (const idx of res.hits) {
      if (f[idx]) {
        if (mod?.brittleIce) {
          f[idx] = 0;
          iceBreaks++;
          toRemove.push(idx);
        } else {
          f[idx] = 0;
          iceBreaks++;
        }
      } else {
        toRemove.push(idx);
      }
    }
    // Adjacent ice/rock damage
    for (const idx of toRemove) {
      for (const d of [-1, 1, -cols, cols]) {
        const j = idx + d;
        if (j < 0 || j >= b.length) continue;
        if (Math.abs(d) === 1 && Math.floor(j / cols) !== Math.floor(idx / cols)) continue;
        if (hitSet.has(j)) continue;
        if (b[j] === ROCK) {
          rk[j] = (rk[j] || 2) - 1;
          if (rk[j] <= 0) {
            b[j] = 0;
            rk[j] = 0;
            rockBreaks++;
          }
        } else if (f[j] && b[j] > 0) {
          f[j] = 0;
          iceBreaks++;
        }
      }
    }
    for (const idx of toRemove) {
      b[idx] = 0;
      f[idx] = 0;
      cleared++;
    }
    if (!toRemove.length) break;
    compactSim(b, f, rk, cols, up);
  }

  return { target, b, f, rk, cleared, iceBreaks, rockBreaks, comboWaves, attachHits };
}

function evalDropCol(g, col, pieceType, pieceFrozen, pieceAttach, profile, policy, mod) {
  const cols = g.cols;
  const up = !!g.baseGravityUp;
  const dRow = up ? ROWS - 1 : 0;
  if (g.board[dRow * cols + col] !== 0) return -1e9;

  if (profile.name === 'novice') {
    const pv = g.previewDrop(col);
    if (!pv) return -1e9;
    let s = 0;
    if (pv.matches && pv.matches.length) s += 16 + pv.matches.length * 3;
    const h = up ? Math.floor(pv.target / cols) : ROWS - 1 - Math.floor(pv.target / cols);
    s -= h * 1.1;
    if (pv.overLine && !(pv.matches && pv.matches.length)) s -= 18;
    return s;
  }

  const sim = cloneAndDrop(g.board, g.frozen, g.rocks, cols, up, col, pieceType, pieceFrozen, pieceAttach, policy, mod);
  if (!sim) return -1e9;

  const st = boardStats(sim.b, cols, up);
  const dangerRowFilled = (() => {
    let n = 0;
    for (let c = 0; c < cols; c++) if (sim.b[dRow * cols + c] !== 0) n++;
    return n;
  })();

  let score = 0;
  score += sim.cleared * (profile.name === 'casual' ? 7.5 : 9.0);
  score += sim.comboWaves > 1 ? (sim.comboWaves - 1) * (profile.name === 'casual' ? 10 : 18) : 0;
  score += sim.iceBreaks * (mod?.iceBreakScore ? 6.0 : 3.5);
  score += sim.rockBreaks * 8.5;
  score += sim.attachHits * 5.2;
  // Strong danger penalty so bots protect the red line cleanly
  score -= Math.pow(Math.max(0, st.maxH - 3), 1.65) * (profile.name === 'casual' ? 1.8 : 2.6);
  score -= st.bumpiness * (profile.name === 'casual' ? 0.12 : 0.18);
  score -= dangerRowFilled * (g.overflowActive ? 65 : 38);

  // Height of placed tile (mild tie-breaker, never overrides making pairs!)
  const rPos = Math.floor(sim.target / cols);
  const hPos = up ? rPos : ROWS - 1 - rPos;
  score -= hPos * (profile.name === 'casual' ? 0.55 : 0.72);

  // Horizontal pair/bridge setup + board-potential check for skilled/expert
  if (sim.cleared === 0 && !pieceAttach) {
    score += countAdjacency(g.board, cols, sim.target, pieceType, up) * (profile.name === 'casual' ? 0.55 : 1.0);
  }
  if (profile.name !== 'casual') {
    score += countPotential(sim.b, cols, policy, up) * (profile.name === 'expert' ? 0.95 : 0.7);
  }
  // Reward vertical stacking for Chen Qianyu / vertical-capable pets
  if ((policy.verticalPets.includes(pieceType) || (policy.allVertical && policy.stack)) && sim.cleared === 0) {
    const belowR = up ? rPos - 1 : rPos + 1;
    if (belowR >= 0 && belowR < ROWS && g.board[belowR * cols + col] === pieceType) score += 7.2;
  }
  // Don't waste WILD on an empty placement unless clearing or completing a pair
  if (pieceType === WILD && sim.cleared === 0) score -= 5.0;

  // Expert 1-step lookahead using known next piece
  if (profile.lookahead > 0 && g.next && !(g.rogue?.activeEvent?.type === 'signal_jam')) {
    let bestNext = -1e9;
    const nt = g.next;
    const nf = !!g.nextFrozen;
    const na = g.nextAttachment || null;
    for (let c2 = 0; c2 < cols; c2++) {
      if (sim.b[dRow * cols + c2] !== 0) continue;
      const s2 = cloneAndDrop(sim.b, sim.f, sim.rk, cols, up, c2, nt, nf, na, policy, mod);
      if (!s2) continue;
      const st2 = boardStats(s2.b, cols, up);
      let v2 =
        s2.cleared * 7.5 +
        (s2.comboWaves > 1 ? (s2.comboWaves - 1) * 14 : 0) +
        s2.rockBreaks * 6 +
        s2.iceBreaks * 2.5 +
        (s2.cleared === 0 ? countAdjacency(sim.b, cols, s2.target, nt, up) * 0.65 : 0);
      v2 -= Math.pow(Math.max(0, st2.maxH - 3), 1.55) * 2.2 + st2.bumpiness * 0.14;
      for (let cc = 0; cc < cols; cc++) if (s2.b[dRow * cols + cc] !== 0) v2 -= 32;
      if (v2 > bestNext) bestNext = v2;
    }
    if (bestNext > -1e8) score += 0.55 * bestNext;
  }

  return score;
}

function evalFlipGain(g, policy) {
  const b = g.board.slice();
  const f = g.frozen.slice();
  const rk = g.rocks.slice();
  compactSim(b, f, rk, g.cols, !g.baseGravityUp);
  const r1 = OrbiBoard.scan(b, g.cols, policy);
  compactSim(b, f, rk, g.cols, !!g.baseGravityUp);
  const r2 = OrbiBoard.scan(b, g.cols, policy);
  return r1.hits.length + r2.hits.length;
}

function findBestSwap(g, profile, policy, mod) {
  const cols = g.cols;
  const allowFrozen = !!mod?.swapFrozenAllowed;
  const cells = [];
  for (let i = 0; i < g.size; i++) {
    const v = g.board[i];
    if (v > 0 && (allowFrozen || !g.frozen[i])) cells.push(i);
  }
  if (cells.length < 2) return null;

  // Limit candidate pairs for speed: focus on dangerous columns + matching opportunities
  const up = !!g.baseGravityUp;
  const dRow = up ? ROWS - 1 : 0;
  const overSet = new Set(g.overCols());
  const hot = profile.name === 'casual'
    ? cells.slice(0, 18)
    : cells.slice().sort((a, b) => {
        const ao = overSet.has(a % cols) ? 2 : Math.abs(Math.floor(a / cols) - dRow) <= 2 ? 1 : 0;
        const bo = overSet.has(b % cols) ? 2 : Math.abs(Math.floor(b / cols) - dRow) <= 2 ? 1 : 0;
        return bo - ao;
      }).slice(0, profile.name === 'expert' ? 22 : 16);

  let best = null;
  for (let x = 0; x < hot.length; x++) {
    const a = hot[x];
    for (let y = x + 1; y < hot.length; y++) {
      const b = hot[y];
      if (g.board[a] === g.board[b] && g.frozen[a] === g.frozen[b]) continue;
      const nb = g.board.slice();
      [nb[a], nb[b]] = [nb[b], nb[a]];
      const res = OrbiBoard.scan(nb, cols, policy);
      if (!res.hits.length) continue;
      let val = res.hits.length * 4;
      for (const idx of res.hits) {
        if (overSet.has(idx % cols)) val += 14;
      }
      if (!best || val > best.val) best = { a, b, val };
    }
  }
  return best;
}

const SURVIVAL_CARDS = new Set([
  'aegis_shield', 'hold_slot', 'hold_warm', 'heat_sweep', 'double_sweep', 'all_in_sweep',
  'nimble_swap', 'zero_g_party', 'emergency_repair', 'pet_4', 'pet_7', 'pet_8', 'pet_11',
  'evo_4', 'evo_7', 'evo_8', 'evo_11', 'energy_tank', 'slim_squad', 'extreme_compress',
]);

// Same expert planner for all builds. Bias drafts, without forcing the offers.
const BUILD_PICKS = {
  horizontal: ['long_run','double_salute','combo_score','combo_resonate','wild_contract','wild_bridge'],
  blast: ['attach_blast','secondary_ignition','meltdown_protocol','chain_reaction','pet_3'],
  ice: ['ice_contract','brittle_ice','thermal_rec','flame_ripple','permafrost_domain','pet_3','pet_5','pet_10'],
  flip: ['zero_g_party','gravity_echo','zero_g_domain','pet_8','energy_tank','free_chain'],
};
function scoreCardForStrategy(rogue, id, strategy, rng) {
  const c = OrbiRogue.getCard(id);
  if (!c) return 0;
  if (BUILD_PICKS[strategy]) {
    if (BUILD_PICKS[strategy].includes(id)) return 24;
    if (id === 'global_vertical' || id === 'focused_vertical') return -10;
    strategy = 'meta';
  }
  if (strategy === 'vertical') {
    if (id === 'global_vertical') return 100;
    if (id === 'focused_vertical' || id === 'pet_12') return 24;
    if (id === 'slim_squad' || id === 'extreme_compress') return -10;
    strategy = 'meta';
  }
  if (strategy === 'random') return rng() * 10;

  const analysis = OrbiRogue.analyzeBuild(rogue);
  const syn = OrbiRogue.cardSynergies(rogue, id);
  const rarityScore = c.isEvolution ? 18 : c.rarity === 'legendary' ? 9 : c.rarity === 'rare' ? 5.5 : 3;

  if (strategy === 'rarity') return rarityScore + rng() * 0.4;
  if (strategy === 'pet_focus') {
    return (c.isEvolution ? 16 : c.cat === 'pet' ? 12 : c.invitePet ? 4 : rarityScore) + rng() * 0.4;
  }
  if (strategy === 'survival') {
    let s = rarityScore * 0.7;
    if (SURVIVAL_CARDS.has(id)) s += 8;
    if (c.cost) s -= 1.2;
    return s + rng() * 0.4;
  }

  // balanced / synergy / meta
  let s = rarityScore * (strategy === 'meta' ? 1.1 : 0.85);
  if (c.isEvolution) s += 20;
  if (c.cat === 'pet') s += strategy === 'balanced' ? 4.5 : 6.0;
  if (syn.unlocksEvo.length) s += strategy === 'balanced' ? 5 : 10;
  if (analysis.tags.some((t) => t.id === c.arch)) s += strategy === 'balanced' ? 2.5 : 5.0;
  if (SURVIVAL_CARDS.has(id)) s += strategy === 'meta' ? 4.0 : 3.0;
  if (id === 'hold_slot') s += 5.5;
  if (id === 'energy_tank' || id === 'combo_score') s += 4.5;
  if (id === 'pet_7' || id === 'pet_11' || id === 'pet_4' || id === 'pet_3') s += 3.0;
  if (id === 'minimalist' && strategy !== 'random') s -= 6.5; // risky unless intentionally built
  if (id === 'gambler_glass' && strategy !== 'random') s -= 3.5;
  if (c.invitePet && rogue.pool.length >= 6) s -= 2.5;
  return s + rng() * (strategy === 'balanced' ? 1.5 : 0.25);
}

function chooseDraft(g, strategy, rng) {
  const r = g.rogue;
  const scoreOffer = (offer) =>
    offer.map((id) => ({ id, s: scoreCardForStrategy(r, id, strategy, rng) })).sort((a, b) => b.s - a.s);

  let ranked = scoreOffer(r.offer);
  // Skilled/expert reroll weak offers when free reroll is available
  if (
    (strategy === 'synergy' || strategy === 'meta') &&
    r.rerolls > 0 &&
    !r.offerIsContract &&
    ranked[0] &&
    ranked[0].s < 9.0
  ) {
    g.rerollDraft();
    ranked = scoreOffer(g.rogue.offer);
  }
  const picked = ranked[0]?.id || r.offer[0];
  if (picked) {
    const choices = OrbiRogue.pickTargets(r, picked);
    g.chooseCard(picked, choices.length ? choices[Math.floor(rng() * choices.length)] : undefined);
  }
}

function runGame(seed, profileName = 'casual', draftStrategy = null, opts = {}) {
  const profile = PROFILES[profileName] || PROFILES.casual;
  const strat = draftStrategy || profile.defaultDraft;
  const botRng = makeBotRng(seed * 7919 + 13);
  const maxDrops = opts.maxDrops || 900;

  let firstDraftDrop = -1;
  let attachSpawns = 0;
  let attachEligibleSpawns = 0;
  let maxAutoWavesInDrop = 0;
  let curAutoWaves = 0;
  const roleProcsByPet = {};

  const draftDrops = [];
  const g = new OrbiGame((name, val) => {
    if (name === 'cardPicked') draftDrops.push(g.drops);
    if (name === 'draft' && firstDraftDrop < 0) firstDraftDrop = g.drops;
    if (name === 'roleEffect' && val) {
      let pid = Number.isInteger(val.pet) ? val.pet : 0;
      if (!pid && typeof val.kind === 'string') {
        const m = /^evo(\d+)/.exec(val.kind);
        if (m) pid = Number(m[1]);
      }
      if (pid >= 1 && pid <= 13) {
        roleProcsByPet[pid] = (roleProcsByPet[pid] || 0) + 1;
      }
      curAutoWaves++;
      if (curAutoWaves > maxAutoWavesInDrop) maxAutoWavesInDrop = curAutoWaves;
    }
  }, seed, 'rogue');
  g.reset('aim', 'rogue', seed);

  // Track natural attachment spawn rate once any attachment card is owned
  const origRoll = g.rollPiece.bind(g);
  g.rollPiece = function () {
    const p = origRoll();
    if (g.settings.rogue && g.settings.rogue.totalAttachRate > 0 && p.type !== WILD && !p.frozen) {
      attachEligibleSpawns++;
      if (p.attachment) attachSpawns++;
    }
    return p;
  };

  let stalled = false;
  let iter = 0;
  while (g.phase !== 'over' && g.phase !== 'victory' && iter++ < maxDrops * 4) {
    if (g.phase === 'draft') {
      chooseDraft(g, strat, botRng);
      g.settleAnimations();
      continue;
    }
    if (g.phase !== 'aim') {
      g.settleAnimations();
      continue;
    }
    if (g.drops >= maxDrops) {
      stalled = true;
      break;
    }

    // Apply realistic red-line think time while overflowing
    if (g.overflowActive && !g.overflowFrozen) {
      g.tick(profile.overflowThinkMs);
      if (g.phase === 'over' || g.phase === 'victory') break;
    }

    const mod = g.settings.rogue;
    const policy = matchPolicyOf(g.rogue);
    policy.stack = strat === 'vertical';
    const st = boardStats(g.board, g.cols, !!g.baseGravityUp);
    curAutoWaves = 0;

    // 1) Emergency / proactive skills
    const costs = g.settings.costs;
    const disabled = g.settings.disabledSkills || [false, false, false];
    const canSkill = (n) => !disabled[n - 1] && g.energy >= costs[n - 1];

    let acted = false;
    if (g.overflowActive) {
      // Try free swap/targeted swap first when overflowing
      if (profile.searchSwap && canSkill(1)) {
        const sw = findBestSwap(g, profile, policy, mod);
        if (sw && sw.val >= 14) {
          g.skill(1);
          g.pick(sw.a);
          g.pick(sw.b);
          g.settleAnimations();
          acted = true;
        }
      }
      if (!acted && canSkill(3)) {
        g.skill(3);
        g.settleAnimations();
        acted = true;
      } else if (!acted && canSkill(2) && (profile.name !== 'novice' || botRng() < 0.45)) {
        g.skill(2);
        g.settleAnimations();
        acted = true;
      } else if (!acted && profile.useSwap && canSkill(1)) {
        const sw = findBestSwap(g, profile, policy, mod);
        if (sw) {
          g.skill(1);
          g.pick(sw.a);
          g.pick(sw.b);
          g.settleAnimations();
          acted = true;
        }
      }
    } else if (profile.proactiveFlip && canSkill(2) && (costs[1] === 0 || (st.maxH >= 5 && g.energy >= costs[1]))) {
      const fg = evalFlipGain(g, policy);
      if ((costs[1] === 0 && fg >= 3) || fg >= (profile.name === 'expert' ? 6 : 9)) {
        g.skill(2);
        g.settleAnimations();
        acted = true;
      }
    }
    if (!acted && !g.overflowActive && profile.searchSwap && canSkill(1) && costs[0] === 0) {
      const sw = findBestSwap(g, profile, policy, mod);
      if (sw && sw.val >= 12) {
        g.skill(1);
        g.pick(sw.a);
        g.pick(sw.b);
        g.settleAnimations();
        acted = true;
      }
    } else if (profile.name !== 'novice' && canSkill(3) && st.maxH >= 6 && g.energy >= g.settings.cap - 1) {
      g.skill(3);
      g.settleAnimations();
      acted = true;
    } else if (profile.useSwap && canSkill(1) && st.maxH >= 6) {
      const sw = findBestSwap(g, profile, policy, mod);
      if (sw && sw.val >= 18) {
        g.skill(1);
        g.pick(sw.a);
        g.pick(sw.b);
        g.settleAnimations();
        acted = true;
      }
      if (g.overflowActive && g.energy >= costs[2] && !disabled[2]) {
        g.skill(3);
        g.settleAnimations();
        acted = true;
      }
    }
    if (acted) continue;

    // 2) Evaluate drops (and Hold option if enabled)
    let bestCol = -1;
    let bestScore = -1e9;
    let useHoldNow = false;

    for (let c = 0; c < g.cols; c++) {
      let s = evalDropCol(g, c, g.current, g.currentFrozen, g.currentAttachment, profile, policy, mod);
      if (profile.noise > 0 && s > -1e8) s += (botRng() - 0.5) * profile.noise * 2;
      if (s > bestScore) {
        bestScore = s;
        bestCol = c;
        useHoldNow = false;
      }
    }

    if (profile.useHold && g.settings.hold && g.holdUsesThisTurn < (mod?.holdLimit || 0)) {
      const altType = g.hold || g.next;
      const altFrozen = g.hold ? g.holdFrozen : g.nextFrozen;
      const altAttach = g.hold ? g.holdAttachment : g.nextAttachment;
      if (altType && (altType !== g.current || altFrozen !== g.currentFrozen || altAttach !== g.currentAttachment)) {
        for (let c = 0; c < g.cols; c++) {
          let s = evalDropCol(g, c, altType, altFrozen, altAttach, profile, policy, mod);
          // Slight hold preference threshold so bots don't churn unnecessarily
          s -= g.hold ? 1.2 : 1.8;
          if (s > bestScore) {
            bestScore = s;
            bestCol = c;
            useHoldNow = true;
          }
        }
      }
    }

    if (bestCol < 0) {
      // All columns blocked — let overflow finish cleanly
      g.tick(g.overflowLimit + 1000);
      if (g.phase === 'aim') break;
      continue;
    }

    if (useHoldNow) {
      g.holdPiece();
      if (g.phase !== 'aim') {
        g.settleAnimations();
        continue;
      }
    }

    g.col = bestCol;
    g.drop();
    g.settleAnimations();
  }

  const won = g.phase === 'victory' || !!g.rogue?.won;
  const evolutionsCount = (g.rogue?.cards || []).filter((id) => OrbiRogue.getCard(id)?.isEvolution).length;
  return {
    seed,
    profile: profile.name,
    strategy: strat,
    won,
    endReason: won ? 'victory' : g.endReason || (stalled ? 'stalled' : 'overflow'),
    points: g.points,
    drops: g.drops,
    highestCombo: g.highest,
    draftDrops,
    firstDraftDrop,
    draftsCount: g.rogue?.draftCount || 0,
    finalStage: g.rogue?.stage || 0,
    cards: (g.rogue?.cards || []).slice(),
    evolutionsCount,
    pool: (g.rogue?.pool || []).slice(),
    attachSpawns,
    attachEligibleSpawns,
    roleProcsByPet,
    maxAutoWavesInDrop,
    skillsUsed: g.skillsUsed,
    freeFlipsUsed: g.freeFlipsUsed || 0,
    stalled,
  };
}

function summarize(results) {
  const n = results.length;
  if (!n) return null;
  const wins = results.filter((r) => r.won);
  const pts = results.map((r) => r.points).sort((a, b) => a - b);
  const drops = results.map((r) => r.drops);
  const fDraft = results.filter((r) => r.firstDraftDrop >= 0).map((r) => r.firstDraftDrop);
  const stageDeaths = new Array(OrbiRogue.STAGES.length).fill(0);
  let attSpawns = 0;
  let attElig = 0;
  let stalled = 0;
  let maxCombo = 0;
  let maxAuto = 0;

  const cardStats = {};
  const petStats = {};
  for (let id = 1; id <= 13; id++) petStats[id] = { runs: 0, wins: 0, procs: 0 };

  for (const r of results) {
    if (!r.won) stageDeaths[r.finalStage] = (stageDeaths[r.finalStage] || 0) + 1;
    attSpawns += r.attachSpawns;
    attElig += r.attachEligibleSpawns;
    if (r.stalled) stalled++;
    if (r.highestCombo > maxCombo) maxCombo = r.highestCombo;
    if (r.maxAutoWavesInDrop > maxAuto) maxAuto = r.maxAutoWavesInDrop;

    const seenPets = new Set(r.pool);
    if (r.cards.includes('wild_contract')) seenPets.add(WILD);
    for (const pid of seenPets) {
      if (petStats[pid]) {
        petStats[pid].runs++;
        if (r.won) petStats[pid].wins++;
      }
    }
    for (const [pid, cnt] of Object.entries(r.roleProcsByPet)) {
      if (petStats[pid]) petStats[pid].procs += cnt;
    }

    const uniqCards = new Set(r.cards);
    for (const cid of uniqCards) {
      if (!cardStats[cid]) cardStats[cid] = { picks: 0, wins: 0 };
      cardStats[cid].picks++;
      if (r.won) cardStats[cid].wins++;
    }
  }

  return {
    n,
    winRate: wins.length / n,
    wins: wins.length,
    avgPoints: pts.reduce((a, b) => a + b, 0) / n,
    medianPoints: pts[Math.floor(n / 2)],
    avgDrops: drops.reduce((a, b) => a + b, 0) / n,
    avgFirstDraftDrop: fDraft.length ? fDraft.reduce((a, b) => a + b, 0) / fDraft.length : 0,
    avgDraftsAll: results.reduce((a, r) => a + r.draftsCount, 0) / n,
    avgDraftsWin: wins.length ? wins.reduce((a, r) => a + r.draftsCount, 0) / wins.length : 0,
    avgEvoAll: results.reduce((a, r) => a + r.evolutionsCount, 0) / n,
    avgEvoWin: wins.length ? wins.reduce((a, r) => a + r.evolutionsCount, 0) / wins.length : 0,
    attachRate: attElig > 0 ? attSpawns / attElig : 0,
    attachElig: attElig,
    stageDeaths,
    stalled,
    maxCombo,
    maxAuto,
    cardStats,
    petStats,
  };
}

function mergeSummaries(list) {
  const valid = list.filter(Boolean);
  if (!valid.length) return null;
  const totalN = valid.reduce((a, s) => a + s.n, 0);
  const totalWins = valid.reduce((a, s) => a + s.wins, 0);
  const stageDeaths = new Array(OrbiRogue.STAGES.length).fill(0);
  const cardStats = {};
  const petStats = {};
  for (let id = 1; id <= 13; id++) petStats[id] = { runs: 0, wins: 0, procs: 0 };

  let attElig = 0;
  let attRateSum = 0;
  let stalled = 0;
  let maxCombo = 0;
  let maxAuto = 0;
  let draftsWinSum = 0;
  let evoWinSum = 0;

  for (const s of valid) {
    for (let i = 0; i < stageDeaths.length; i++) stageDeaths[i] += s.stageDeaths[i] || 0;
    attElig += s.attachElig;
    attRateSum += s.attachRate * s.attachElig;
    stalled += s.stalled;
    if (s.maxCombo > maxCombo) maxCombo = s.maxCombo;
    if (s.maxAuto > maxAuto) maxAuto = s.maxAuto;
    draftsWinSum += s.avgDraftsWin * s.wins;
    evoWinSum += s.avgEvoWin * s.wins;
    for (const [k, v] of Object.entries(s.cardStats)) {
      if (!cardStats[k]) cardStats[k] = { picks: 0, wins: 0 };
      cardStats[k].picks += v.picks;
      cardStats[k].wins += v.wins;
    }
    for (const [k, v] of Object.entries(s.petStats)) {
      petStats[k].runs += v.runs;
      petStats[k].wins += v.wins;
      petStats[k].procs += v.procs;
    }
  }

  return {
    n: totalN,
    wins: totalWins,
    winRate: totalWins / totalN,
    avgPoints: valid.reduce((a, s) => a + s.avgPoints * s.n, 0) / totalN,
    medianPoints: valid.reduce((a, s) => a + s.medianPoints * s.n, 0) / totalN,
    avgDrops: valid.reduce((a, s) => a + s.avgDrops * s.n, 0) / totalN,
    avgFirstDraftDrop: valid.reduce((a, s) => a + s.avgFirstDraftDrop * s.n, 0) / totalN,
    avgDraftsAll: valid.reduce((a, s) => a + s.avgDraftsAll * s.n, 0) / totalN,
    avgDraftsWin: totalWins ? draftsWinSum / totalWins : 0,
    avgEvoAll: valid.reduce((a, s) => a + s.avgEvoAll * s.n, 0) / totalN,
    avgEvoWin: totalWins ? evoWinSum / totalWins : 0,
    attachRate: attElig > 0 ? attRateSum / attElig : 0,
    attachElig: attElig,
    stageDeaths,
    stalled,
    maxCombo,
    maxAuto,
    cardStats,
    petStats,
  };
}

async function runBatchParallel(profileName, games, seedStart, strategy = null, maxWorkers = 0) {
  const numWorkers = Math.max(1, Math.min(maxWorkers || Math.min(20, Math.max(1, os.cpus().length - 2)), games));
  if (numWorkers === 1) {
    const out = [];
    for (let i = 0; i < games; i++) out.push(runGame(seedStart + i, profileName, strategy));
    return summarize(out);
  }
  const chunk = Math.ceil(games / numWorkers);
  const promises = [];
  for (let w = 0; w < numWorkers; w++) {
    const start = seedStart + w * chunk;
    const count = Math.min(chunk, games - w * chunk);
    if (count <= 0) break;
    promises.push(
      new Promise((resolve, reject) => {
        const worker = new Worker(__filename, {
          workerData: { profileName, start, count, strategy },
        });
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', (code) => {
          if (code !== 0) reject(new Error('Worker exited with code ' + code));
        });
      }),
    );
  }
  const parts = await Promise.all(promises);
  return mergeSummaries(parts);
}

function formatReport(tierResults) {
  const lines = [];
  lines.push('=== 零号委托 2.0 Monte Carlo 平衡报告 ===');
  for (const tier of TIER_ORDER) {
    const s = tierResults[tier];
    if (!s) continue;
    const p = PROFILES[tier];
    const pct = (s.winRate * 100).toFixed(1) + '%';
    const target = (p.targetMin * 100).toFixed(0) + '%-' + (p.targetMax * 100).toFixed(0) + '%';
    const flag = s.winRate < p.targetMin ? 'LOW' : s.winRate > p.targetMax ? 'HIGH' : 'OK';
    lines.push(
      `[${tier.padEnd(7)}] n=${s.n} win=${pct.padStart(6)} (target ${target}, ${flag}) ` +
        `avgPts=${s.avgPoints.toFixed(0)} med=${s.medianPoints.toFixed(0)} drops=${s.avgDrops.toFixed(0)} ` +
        `1stDraft=${s.avgFirstDraftDrop.toFixed(1)} draftsW=${s.avgDraftsWin.toFixed(1)} ` +
        `evoAll=${s.avgEvoAll.toFixed(2)} evoW=${s.avgEvoWin.toFixed(2)} ` +
        `attach=${(s.attachRate * 100).toFixed(1)}% maxC=${s.maxCombo} maxAuto=${s.maxAuto} stalled=${s.stalled}`,
    );
    const sd = s.stageDeaths.slice(0, 6).map((c, i) => `${OrbiRogue.STAGES[i].roman}:${c}`).join(' ');
    lines.push(`          deaths: ${sd}`);
  }

  // Card lift across casual + skilled + expert
  const poolCards = {};
  let baseWins = 0;
  let baseN = 0;
  for (const tier of ['casual', 'skilled', 'expert']) {
    const s = tierResults[tier];
    if (!s) continue;
    baseWins += s.wins;
    baseN += s.n;
    for (const [cid, st] of Object.entries(s.cardStats)) {
      if (!poolCards[cid]) poolCards[cid] = { picks: 0, wins: 0 };
      poolCards[cid].picks += st.picks;
      poolCards[cid].wins += st.wins;
    }
  }
  const baseWR = baseN ? baseWins / baseN : 0;
  const rankedCards = Object.entries(poolCards)
    .filter(([cid, st]) => st.picks >= 40 && !cid.startsWith('invite_'))
    .map(([cid, st]) => ({ cid, name: OrbiRogue.getCard(cid)?.name || cid, picks: st.picks, wr: st.wins / st.picks, lift: st.wins / st.picks - baseWR }))
    .sort((a, b) => b.lift - a.lift);
  const deadCards = OrbiRogue.STATIC_CARDS.filter((c) => !(poolCards[c.id]?.picks > 0)).map((c) => c.id);

  lines.push('\nTop 10 Cards (min 40 picks, casual+skilled+expert):');
  for (const c of rankedCards.slice(0, 10)) {
    lines.push(`  + ${c.cid.padEnd(20)} ${c.name.padEnd(8)} picks=${String(c.picks).padStart(4)} wr=${(c.wr * 100).toFixed(1)}% (lift ${(c.lift * 100 >= 0 ? '+' : '') + (c.lift * 100).toFixed(1)}%)`);
  }
  lines.push('Bottom 10 Cards:');
  for (const c of rankedCards.slice(-10).reverse()) {
    lines.push(`  - ${c.cid.padEnd(20)} ${c.name.padEnd(8)} picks=${String(c.picks).padStart(4)} wr=${(c.wr * 100).toFixed(1)}% (lift ${(c.lift * 100 >= 0 ? '+' : '') + (c.lift * 100).toFixed(1)}%)`);
  }
  if (deadCards.length) lines.push('Dead (0-pick) static cards: ' + deadCards.join(', '));

  // Character balance across skilled + casual
  lines.push('\nCharacter Balance (casual+skilled):');
  for (let id = 1; id <= 13; id++) {
    const runs = (tierResults.casual?.petStats[id]?.runs || 0) + (tierResults.skilled?.petStats[id]?.runs || 0);
    const wins = (tierResults.casual?.petStats[id]?.wins || 0) + (tierResults.skilled?.petStats[id]?.wins || 0);
    const procs = (tierResults.casual?.petStats[id]?.procs || 0) + (tierResults.skilled?.petStats[id]?.procs || 0);
    const wr = runs ? (wins / runs * 100).toFixed(1) + '%' : 'n/a';
    const avgP = runs ? (procs / runs).toFixed(2) : '0';
    lines.push(`  p${String(id).padEnd(2)} ${OrbiPets.names[id].padEnd(4)} runs=${String(runs).padStart(4)} wr=${wr.padStart(6)} avgProcs=${avgP}`);
  }
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const opt = { games: 1000, seedStart: 10000, out: '', compareDrafts: false, workers: 0 };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--games') opt.games = Number(args[++i]);
    else if (args[i] === '--seed-start') opt.seedStart = Number(args[++i]);
    else if (args[i] === '--out') opt.out = args[++i];
    else if (args[i] === '--compare-drafts') opt.compareDrafts = true;
    else if (args[i] === '--workers') opt.workers = Number(args[++i]);
  }

  const t0 = performance.now();
  if (args.includes('--pace')) {
    const gaps = [];
    let wins = 0, picks = 0;
    for (let i = 0; i < opt.games; i++) {
      const result = runGame(opt.seedStart + i, 'expert');
      const d = result.draftDrops;
      for (let j = 7; j < d.length; j++) gaps.push(d[j] - d[j - 1]);
      if (result.won) { wins++; picks += d.length; }
    }
    gaps.sort((a,b)=>a-b);
    const mid = Math.floor(gaps.length / 2);
    console.log('Confirmed late drafts', { intervals:gaps.length, min:gaps[0],
      median:gaps.length ? (gaps[mid] + gaps[Math.floor((gaps.length-1)/2)])/2 : null,
      mean:gaps.length ? gaps.reduce((sum,n)=>sum+n,0)/gaps.length : null,
      consecutive:gaps.filter(n=>n===0).length, wins, picksPerWin:wins ? picks/wins : null });
    return;
  }
  if (args.includes('--builds')) {
    for (const strategy of ['vertical', ...Object.keys(BUILD_PICKS)]) {
      const s = await runBatchParallel('expert', opt.games, opt.seedStart, strategy, opt.workers);
      console.log(strategy, { games: opt.games, win: s.winRate, drops: s.avgDrops, draftsW: s.avgDraftsWin, stalled: s.stalled });
    }
    return;
  }
  if (args.includes('--vertical')) {
    const s = await runBatchParallel('expert', opt.games, opt.seedStart, 'vertical', opt.workers);
    console.log('Vertical priority', { games: opt.games, win: s.winRate, drops: s.avgDrops, stalled: s.stalled });
    return;
  }
  if (opt.compareDrafts) {
    console.log(`Comparing draft strategies on skilled bot (games=${opt.games}, seedStart=${opt.seedStart})...`);
    const out = {};
    for (const strat of ['random', 'rarity', 'pet_focus', 'survival', 'synergy', 'meta']) {
      const s = await runBatchParallel('skilled', opt.games, opt.seedStart, strat, opt.workers);
      out[strat] = s;
      console.log(`  [${strat.padEnd(10)}] win=${(s.winRate * 100).toFixed(1)}% avgPts=${s.avgPoints.toFixed(0)} evoW=${s.avgEvoWin.toFixed(2)} drops=${s.avgDrops.toFixed(0)}`);
    }
    if (opt.out) {
      fs.mkdirSync(path.dirname(opt.out), { recursive: true });
      fs.writeFileSync(opt.out, JSON.stringify({ opt, elapsedMs: performance.now() - t0, strategies: out }, null, 2));
    }
    return;
  }

  const tierResults = {};
  for (const tier of TIER_ORDER) {
    tierResults[tier] = await runBatchParallel(tier, opt.games, opt.seedStart, null, opt.workers);
  }
  const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(formatReport(tierResults));
  console.log(`\nElapsed: ${elapsed}s (${opt.games * TIER_ORDER.length} games)`);
  if (opt.out) {
    fs.mkdirSync(path.dirname(opt.out), { recursive: true });
    fs.writeFileSync(opt.out, JSON.stringify({ opt, elapsedSec: Number(elapsed), tiers: tierResults }, null, 2));
    console.log('Saved report:', opt.out);
  }
}

if (!isMainThread) {
  const { profileName, start, count, strategy } = workerData;
  const results = [];
  for (let i = 0; i < count; i++) {
    results.push(runGame(start + i, profileName, strategy));
  }
  parentPort.postMessage(summarize(results));
} else if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { PROFILES, TIER_ORDER, runGame, summarize, runBatchParallel };
