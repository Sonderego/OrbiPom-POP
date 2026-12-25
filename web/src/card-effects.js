// Card attacks resolve through the same bounded queue as character attacks.
// Coordinates refer to the board before gravity, so no splash wraps a row.
'use strict';
const OrbiCardEffects = (() => {
  function grant(g, kind) {
    if (g.next !== 9 && !g.nextFrozen && !g.nextAttachment) g.nextAttachment = kind;
    else {
      const queue = g.rogue.gifts ||= [];
      if (queue.length < 4) queue.push(kind);
      else g.addEnergy(1);
    }
  }

  function afterDrop(g) {
    const r = g.rogue;
    if (r.rewriteWait) r.rewriteWait--;
    if (r.dispatchWait) r.dispatchWait--;
    if (!r.cards.includes('gambler_glass')) return;
    r.glassTurns = ((r.glassTurns || 0) + 1) % 12;
    if (r.glassTurns) return;
    const good = g.rand() < 0.5;
    if (good) grant(g, 'blast');
    else if (g.next !== 9 && !g.nextAttachment && !g.nextFrozen) g.nextFrozen = true;
    else r.glassIce = 1;
    g.emit('rogueProc', { id: 'gambler_glass', text: good ? '沙漏 · 爆破附着' : '沙漏 · 寒潮来袭' });
  }

  function attack(g, id, kind, options) {
    const pet = 'card_' + id + (options.volley || '');
    if (g.roleProcsThisDrop[pet] || g.roleQueue.some(a => a.pet === pet)) return;
    g.roleQueue.push({ pet, kind, card: id, ...options });
  }

  // Retarget missiles after previous actions, preferring the exposed side of tall columns.
  function targets(g, act) {
    const cells = [];
    for (let i = 0; i < g.size; i++) {
      if (!g.board[i]) continue;
      const row = Math.floor(i / g.cols);
      const depth = g.gravityUp ? g.size / g.cols - 1 - row : row;
      if (act.layer !== undefined && depth !== g.size / g.cols - 1 - act.layer) continue;
      if (act.center !== undefined) {
        const dx = Math.abs(i % g.cols - act.center % g.cols);
        const dy = Math.abs(row - Math.floor(act.center / g.cols));
        if (act.kind === 'card_blast' ? Math.max(dx, dy) > 1 : dx + dy > 1) continue;
      }
      cells.push({ i, depth });
    }
    return cells.sort((a,b) => a.depth - b.depth || g.frozen[b.i] - g.frozen[a.i])
      .slice(0, act.limit ?? cells.length).map(cell => cell.i);
  }

  function onMatch(g, m, groups, previous, wildCells) {
    const r = g.rogue;
    const has = id => r.cards.includes(id);
    const horizontal = groups.filter(s => !s.vertical);
    const long = horizontal.some(s => s.len >= 4);
    const main = groups[0].mainColor;
    const center = group => group.gr[Math.floor(group.len / 2)];
    const once = (id, kind) => {
      const key = 'gift_' + id;
      if (g.roleProcsThisDrop[key]) return;
      g.roleProcsThisDrop[key] = true;
      grant(g, kind);
      g.emit('rogueProc', { id, text: {blast:'爆破', prism:'棱镜', gravity:'引力'}[kind] + '附着已装填' });
    };
    if (long && m.longRunLayers) once('long_run', 'blast');
    if (g.combo === 3 && has('combo_score')) once('combo_score', 'prism');
    if (g.combo >= 2 && has('combo_resonate')) {
      r.resonance = ((r.resonance || 0) + 1) % 3;
      if (!r.resonance) attack(g, 'combo_resonate', 'card_blast', { center: center(groups[0]) });
    }
    if (m.aegisShield && !r.shield && (long || g.combo >= 2)) {
      r.shieldProgress = (r.shieldProgress || 0) + 1;
      if (r.shieldProgress >= 4) {
        r.shield = 1;
        r.shieldProgress = 0;
        g.emit('rogueProc', { id:'aegis_shield', text:'应急护盾已重充' });
      }
    }
    if (m.doubleSalute && groups.length >= 2) attack(g, 'double_salute', 'card_missile', { limit: 2 });
    if (m.wildBridge && groups.some(s => s.hasWild && s.normals.size > 1))
      attack(g, 'wild_bridge', 'card_cross', { center: wildCells[0] });
    if (m.swapMaster && g.actionSource === 'swap' && g.combo === 1)
      attack(g, 'swap_master', 'card_cross', { center: center(groups[0]) });
    if (m.zeroGParty && g.actionSource === 'flip' && g.skillFlipping) once('zero_g_party', 'gravity');
    if (m.gravityEcho && g.actionSource === 'flip' && g.combo <= 2)
      attack(g, 'gravity_echo', 'card_arrow', { limit: g.combo, volley: g.combo });
    const high = m.highAltitude && groups.find(s => s.highRow);
    if (high) attack(g, 'high_altitude', 'card_cross', { center: center(high) });
    if (m.colorWeave && previous && main && previous !== main) {
      r.weave = ((r.weave || 0) + 1) % 2;
      if (!r.weave) attack(g, 'color_weave', 'card_missile', { limit: 1 });
    }
    if (has('full_bloom') && main) {
      const streak = r.bloom || [];
      const last = streak.indexOf(main);
      r.bloom = [...streak.slice(last + 1), main];
      if (r.bloom.length === 3) {
        r.bloom = [];
        g.addEnergy(2);
        once('full_bloom', 'prism');
      }
    }
    if (r.voltage >= 4 && !g.roleProcsThisDrop.card_super_cap && g.board.some(Boolean)) {
      r.voltage -= 4;
      attack(g, 'super_cap', 'card_arc', { limit: 2 });
    }
    for (const id of r.recruits || []) {
      if (groups.some(group => group.counts[id])) {
        attack(g, 'invite_' + id, 'card_missile', { limit: 1 });
        r.recruits = r.recruits.filter(p => p !== id);
      }
    }
  }

  function useActive(g, id, target) {
    const r = g.rogue;
    if (!r || g.phase !== 'aim' || !r.cards.includes(id)) return false;
    if (id === 'rewrite') {
      if (r.rewriteWait || g.current === 9 || g.current === target || !r.pool.includes(target)) return false;
      g.current = target;
      r.rewriteWait = 8;
    } else if (id === 'dispatch') {
      if (r.dispatchWait || g.energy < 1) return false;
      g.energy--;
      g.advanceQueue();
      r.dispatchWait = 10;
    } else return false;
    r.fromHoldWild = false;
    g.emit('state');
    return true;
  }
  return { grant, onMatch, targets, attack, afterDrop, useActive };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiCardEffects;
