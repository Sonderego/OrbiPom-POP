// 消除！山团团！ Character / Card / Archetype Codex (DOM-free, zero stat buffs).
'use strict';
(function () {
  const Pets = typeof OrbiPets !== 'undefined' ? OrbiPets : require('./pets.js');
  const Rogue = typeof OrbiRogue !== 'undefined' ? OrbiRogue : require('./roguelike.js');

  const VALID_ATTACH = Object.freeze(['blast', 'lightning', 'prism', 'frost', 'gravity']);
  const VALID_PET_IDS = Object.freeze(Pets.catalog.map((p) => p.id));
  const catalog = [...Rogue.STATIC_CARDS, ...Pets.normal.map(Rogue.makeInviteCard)];
  const VALID_CARD_IDS = new Set(catalog.map((c) => c.id));
  const VALID_ARCH_IDS = new Set(Object.keys(Rogue.ARCHETYPES));

  function nonNegInt(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function normalize(raw) {
    const pets = {};
    for (const id of VALID_PET_IDS) {
      const src = raw?.pets?.[String(id)] || raw?.pets?.[id];
      pets[String(id)] = {
        seen: !!src?.seen,
        cleared: nonNegInt(src?.cleared),
        // Before v2 all role effects shared the 'ults' field. Preserve the total only.
        triggers: nonNegInt(src?.triggers ?? src?.ults),
        ults: nonNegInt(src?.triggers === undefined ? 0 : src?.ults),
        contribution: nonNegInt(src?.contribution),
        bestRunScore: nonNegInt(src?.bestRunScore),
        wins: nonNegInt(src?.wins),
      };
    }
    const cards = {};
    if (raw?.cards && typeof raw.cards === 'object') {
      for (const [id, src] of Object.entries(raw.cards)) {
        if (!VALID_CARD_IDS.has(id) || !src || typeof src !== 'object') continue;
        cards[id] = {
          seen: !!src.seen,
          picked: nonNegInt(src.picked),
          maxLevel: Math.min(Rogue.getCard(id).max, nonNegInt(src.maxLevel) || Number(src.picked > 0)),
          wins: nonNegInt(src.wins),
        };
      }
    }
    const archetypes = {};
    if (raw?.archetypes && typeof raw.archetypes === 'object') {
      for (const [id, src] of Object.entries(raw.archetypes)) {
        if (!VALID_ARCH_IDS.has(id) || !src || typeof src !== 'object') continue;
        archetypes[id] = {
          wins: nonNegInt(src.wins),
          bestScore: nonNegInt(src.bestScore),
        };
      }
    }
    const seenAttachTips = {};
    if (raw?.seenAttachTips && typeof raw.seenAttachTips === 'object') {
      for (const k of VALID_ATTACH) {
        if (raw.seenAttachTips[k]) seenAttachTips[k] = true;
      }
    }
    return { pets, cards, archetypes, seenAttachTips };
  }

  function ensurePet(state, petId) {
    const key = String(petId);
    if (!state.pets[key]) return null;
    return state.pets[key];
  }

  function ensureCard(state, cardId) {
    if (!VALID_CARD_IDS.has(cardId)) return null;
    if (!state.cards[cardId]) state.cards[cardId] = { seen: false, picked: 0, wins: 0, maxLevel: 0 };
    return state.cards[cardId];
  }

  function recordSquad(state, pool = [], hasWild = false) {
    if (!state || !Array.isArray(pool)) return;
    for (const id of pool) {
      const entry = ensurePet(state, id);
      if (entry) entry.seen = true;
    }
    if (hasWild) {
      const w = ensurePet(state, Pets.wild);
      if (w) w.seen = true;
    }
  }

  function recordWave(state, countsByPet = {}, runPoints = 0, contributions = {}) {
    if (!state || !countsByPet || typeof countsByPet !== 'object') return;
    for (const [id, points] of Object.entries(contributions)) {
      const entry = ensurePet(state, id);
      if (entry) entry.contribution = Math.max(entry.contribution, nonNegInt(points));
    }
    const pts = nonNegInt(runPoints);
    for (const [id, cnt] of Object.entries(countsByPet)) {
      const entry = ensurePet(state, id);
      const n = nonNegInt(cnt);
      if (!entry || n <= 0) continue;
      entry.seen = true;
      entry.cleared += n;
      if (pts > entry.bestRunScore) entry.bestRunScore = pts;
    }
  }

  function recordRoleProc(state, petId, ultimate = false) {
    if (!state) return;
    const num = Number(petId);
    if (!Number.isInteger(num) || num < 1) return;
    const entry = ensurePet(state, num);
    if (!entry) return;
    entry.seen = true;
    entry.triggers += 1;
    if (ultimate) entry.ults += 1;
  }

  function recordCardOffer(state, offerIds = []) {
    if (!state || !Array.isArray(offerIds)) return;
    for (const id of offerIds) {
      const entry = ensureCard(state, id);
      if (entry) entry.seen = true;
    }
  }

  function recordCardPick(state, cardId, level = 1) {
    if (!state || typeof cardId !== 'string') return;
    const entry = ensureCard(state, cardId);
    if (!entry) return;
    entry.seen = true;
    entry.picked += 1;
    entry.maxLevel = Math.max(entry.maxLevel, Math.min(Rogue.getCard(cardId).max, nonNegInt(level)));
  }

  function recordRunEnd(state, rogue, points = 0, won = false, analysis = null) {
    if (!state || !rogue) return;
    const pts = nonNegInt(points);
    const activePets = new Set(Array.isArray(rogue.pool) ? rogue.pool.slice() : []);
    if (Array.isArray(rogue.cards) && rogue.cards.includes('wild_contract')) {
      activePets.add(Pets.wild);
    }
    for (const id of activePets) {
      const entry = ensurePet(state, id);
      if (!entry) continue;
      entry.seen = true;
      if (pts > entry.bestRunScore) entry.bestRunScore = pts;
      if (won) entry.wins += 1;
    }
    if (won) {
      const uniqueCards = new Set(Array.isArray(rogue.cards) ? rogue.cards : []);
      for (const cid of uniqueCards) {
        const entry = ensureCard(state, cid);
        if (!entry) continue;
        entry.seen = true;
        entry.wins += 1;
      }
      const archId = analysis?.primary?.id;
      if (archId && VALID_ARCH_IDS.has(archId)) {
        if (!state.archetypes[archId]) state.archetypes[archId] = { wins: 0, bestScore: 0 };
        state.archetypes[archId].wins += 1;
        if (pts > state.archetypes[archId].bestScore) state.archetypes[archId].bestScore = pts;
      }
    }
  }

  function markAttachTip(state, kind) {
    if (!state || !VALID_ATTACH.includes(kind)) return false;
    if (state.seenAttachTips[kind]) return false;
    state.seenAttachTips[kind] = true;
    return true;
  }

  function summary(state) {
    const petsUnlocked = VALID_PET_IDS.filter((id) => state?.pets?.[String(id)]?.seen).length;
    const cardsFound = catalog.filter((c) => state?.cards?.[c.id]?.seen).length;
    const archetypesWon = Object.keys(Rogue.ARCHETYPES).filter(
      (id) => (state?.archetypes?.[id]?.wins || 0) > 0,
    ).length;
    return {
      petsUnlocked,
      petsTotal: VALID_PET_IDS.length,
      cardsFound,
      cardsTotal: catalog.length,
      archetypesWon,
      archetypesTotal: Object.keys(Rogue.ARCHETYPES).length,
    };
  }

  const OrbiCodex = {
    catalog, VALID_ATTACH,
    normalize,
    recordSquad,
    recordWave,
    recordRoleProc,
    recordCardOffer,
    recordCardPick,
    recordRunEnd,
    markAttachTip,
    summary,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = OrbiCodex;
  if (typeof window !== 'undefined') window.OrbiCodex = OrbiCodex;
})();
