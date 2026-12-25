'use strict';
// Pure board operations. Positions are row-major. A tile keeps its ID through all layers.
const OrbiBoard = (() => {
  const pets = typeof module !== 'undefined' && module.exports ? require('./pets.js') : OrbiPets;
  const WILD = pets.wild;
  const ROCK = -1;
  const MARKS = Object.freeze(['wolf', 'conduct']);
  const attachments = Object.freeze(['blast', 'lightning', 'frost', 'prism', 'gravity']);

  // Merge wildcard bridges on one axis. Rocks always break a line.
  // Vertical scans pass minNormal=2 so wildcard vertical matches require at least
  // two eligible regular tiles instead of wildcards alone.
  function scanLine(board, start, stride, length, allowed, lines, minNormal = 1) {
    const colors = new Set();
    for (let j = 0; j < length; j++) {
      const id = board[start + j * stride];
      if (!id || id === ROCK) continue;
      if (minNormal >= 2 && id === WILD) continue;
      if (!allowed || allowed.includes(id)) colors.add(id);
    }
    const spans = [];
    for (const color of colors) {
      let first = 0, normalCount = 0;
      for (let j = 0; j <= length; j++) {
        const id = j < length ? board[start + j * stride] : 0;
        if (id === color || (id === WILD && color !== ROCK)) {
          if (id === color) normalCount++;
          continue;
        }
        if (j - first >= 3 && normalCount >= minNormal) spans.push([first, j]);
        first = j + 1;
        normalCount = 0;
      }
    }
    spans.sort((a, b) => a[0] - b[0]);
    let end = 0;
    for (const [from, to] of spans) {
      if (from >= end) lines.push([]);
      const line = lines[lines.length - 1];
      for (let j = Math.max(end, from); j < to; j++) line.push(start + j * stride);
      end = Math.max(end, to);
    }
  }

  function scan(board, cols, { verticalPets = [], allVertical = false } = {}) {
    const horizontal = [], vertical = [];
    for (let i = 0; i < board.length; i += cols)
      scanLine(board, i, 1, cols, null, horizontal, 1);
    if (allVertical || verticalPets.length) {
      for (let c = 0; c < cols; c++)
        scanLine(board, c, cols, board.length / cols, allVertical ? null : verticalPets, vertical, 2);
    }
    // Keep full lines for direction/length triggers. Horizontal lines own shared
    // cells for score, freeze damage, counters and per-pet accounting.
    const groups = horizontal.slice();
    const seen = new Set(horizontal.flat());
    const intersections = [];
    for (const line of vertical) {
      const unique = [];
      for (const i of line) {
        if (seen.has(i)) intersections.push(i);
        else {
          unique.push(i);
          seen.add(i);
        }
      }
      if (unique.length) groups.push(unique);
    }
    return { horizontal, vertical, intersections, groups, hits: [...seen] };
  }

  function around(i, size, cols, diagonals = false) {
    const cells = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || (!diagonals && dx && dy)) continue;
        const col = i % cols + dx, n = i + dy * cols + dx;
        if (col >= 0 && col < cols && n >= 0 && n < size) cells.push(n);
      }
    }
    return cells;
  }

  // Compute the entire wave once, before animation. A frozen hit either
  // cracks or disappears. Rocks take 1 dmg from adjacent natural matches,
  // or rockDamage (default 2) from direct attacks. Multiple overlapping attacks only damage once.
  function planWave(board, frozen, cols, match, source, mods, rocks = null) {
    const direct = source !== 'match';
    const rockDamage = match.rockDamage ?? (direct ? 2 : 0);
    const hits = [...new Set(match.hits)].filter(i => Number.isInteger(i) && board[i] !== 0);
    const hitSet = new Set(hits);
    const petHits = hits.filter(i => board[i] > 0);
    const removed = petHits.filter(i => direct || mods?.iceInstantClear || !frozen[i]);
    const gone = new Set(removed);
    const shattered = new Set();
    const rocksBroken = new Set();
    const rocksCracked = new Set();
    const groups = direct ? [removed] : match.groups.map(group => group.filter(i => gone.has(i)));

    for (const i of hits) {
      if (board[i] === ROCK) {
        const hp = rocks?.[i] ?? 2;
        if (hp <= rockDamage) rocksBroken.add(i);
        else if (rockDamage > 0) rocksCracked.add(i);
        continue;
      }
      if (frozen[i]) shattered.add(i);
      for (const neighbor of around(i, board.length, cols, mods?.iceNineGrid)) {
        if (!hitSet.has(neighbor) && frozen[neighbor]) shattered.add(neighbor);
      }
      if (!direct) {
        for (const neighbor of around(i, board.length, cols, false)) {
          if (board[neighbor] === ROCK && !hitSet.has(neighbor) && !rocksBroken.has(neighbor) && !rocksCracked.has(neighbor)) {
            const hp = rocks?.[neighbor] ?? 2;
            if (hp <= 1) rocksBroken.add(neighbor);
            else rocksCracked.add(neighbor);
          }
        }
      }
    }
    return {
      source,
      direct,
      hits: [...new Set([...hits, ...rocksBroken, ...rocksCracked])],
      removed,
      groups: groups.filter(g => g.length),
      shattered: [...shattered],
      rocksBroken: [...rocksBroken],
      rocksCracked: [...rocksCracked],
      lines: direct ? null : match,
    };
  }

  function removeTiles(state, cells) {
    for (const i of cells) {
      if (state.board[i] === WILD) state.wildCleared++;
      state.board[i] = 0;
      state.frozen[i] = 0;
      state.attachments[i] = null;
      if (state.marks) state.marks[i] = null;
      if (state.rocks) state.rocks[i] = 0;
    }
    state.clearedCount += cells.length;
  }

  function compact(board, up, frozen, cols, layer, extras = null) {
    const result = Array(board.length).fill(0), moves = [];
    const out = { result, moves };
    if (frozen) out.frozen = Array(board.length).fill(0);
    if (layer) out.attachments = Array(board.length).fill(null);
    const rocks = extras?.rocks || null;
    const marks = extras?.marks || null;
    if (rocks) out.rocks = Array(board.length).fill(0);
    if (marks) out.marks = Array(board.length).fill(null);
    const step = up ? cols : -cols;
    for (let c = 0; c < cols; c++) {
      let target = up ? c : board.length - cols + c;
      for (let i = target; i >= 0 && i < board.length; i += step) {
        if (!board[i]) continue;
        result[target] = board[i];
        if (frozen) out.frozen[target] = frozen[i] ? 1 : 0;
        if (layer) out.attachments[target] = layer[i];
        if (rocks) out.rocks[target] = rocks[i] || 0;
        if (marks) out.marks[target] = marks[i] || null;
        if (i !== target) moves.push({
          from: i, to: target, type: board[i], frozen: !!frozen?.[i],
          ...(layer?.[i] ? { attachment: layer[i] } : {}),
          ...(rocks?.[i] ? { rockHp: rocks[i] } : {}),
          ...(marks?.[i] ? { mark: marks[i] } : {}),
        });
        target += step;
      }
    }
    return out;
  }

  function validLayers(s) {
    const a = s.attachments;
    if (a !== undefined) {
      if (s.mode !== 'rogue' || s.version !== 5 || !a || !Array.isArray(a.board) ||
          a.board.length !== s.board.length) return false;
      const valid = (value, id, ice) => value === null ||
        (pets.normal.includes(id) && !ice && attachments.includes(value));
      for (let i = 0; i < a.board.length; i++)
        if (!valid(a.board[i], s.board[i], s.frozen?.[i])) return false;
      if (!['current', 'next', 'hold'].every(k => valid(a[k], s[k], s[k + 'Frozen']))) return false;
    }
    if (s.rocks !== undefined) {
      if (s.mode !== 'rogue' || s.version !== 5 || !Array.isArray(s.rocks) ||
          s.rocks.length !== s.board.length) return false;
      for (let i = 0; i < s.rocks.length; i++) {
        const hp = s.rocks[i];
        if (s.board[i] === ROCK) {
          if (hp !== 1 && hp !== 2) return false;
          if (s.frozen?.[i] || s.attachments?.board?.[i]) return false;
        } else if (hp !== 0) {
          return false;
        }
      }
    } else if (s.board.includes(ROCK)) {
      return false;
    }
    if (s.marks !== undefined) {
      if (s.mode !== 'rogue' || s.version !== 5 || !Array.isArray(s.marks) ||
          s.marks.length !== s.board.length) return false;
      for (let i = 0; i < s.marks.length; i++) {
        const mk = s.marks[i];
        if (mk !== null && (!MARKS.includes(mk) || s.board[i] <= 0)) return false;
      }
    }
    return true;
  }

  // On landing, consume exactly one attachment. No RNG, including during preview.
  function landing(board, cols, target, kind, up, policy, opts = null) {
    const neighbors = around(target, board.length, cols);
    const hits = [], shifts = [];
    let type = board[target];
    if (kind === 'blast') {
      hits.push(target, ...around(target, board.length, cols, true));
      if (opts?.blastExpanded) {
        const r = Math.floor(target / cols), c = target % cols;
        if (c - 2 >= 0) hits.push(target - 2);
        if (c + 2 < cols) hits.push(target + 2);
        if (r - 2 >= 0) hits.push(target - 2 * cols);
        if (r + 2 < board.length / cols) hits.push(target + 2 * cols);
      }
    }
    if (kind === 'frost') hits.push(target, ...neighbors);
    if (kind === 'lightning') {
      const range = opts?.lightningRange || 4;
      for (let k = 1; k <= range; k++) {
        const idx = target + k * (up ? -cols : cols);
        if (idx >= 0 && idx < board.length && board[idx]) hits.push(idx);
      }
    }
    if (kind === 'prism') {
      // Prefer the largest match at the landing cell, then the most neighbors.
      let best = -1;
      const nearby = neighbors.map(i => board[i]);
      for (const id of new Set([type, ...nearby])) {
        if (!pets.normal.includes(id)) continue;
        const trial = board.slice();
        trial[target] = id;
        const result = scan(trial, cols, policy);
        const value = (result.hits.includes(target) ? result.hits.length * 10 : 0) +
          nearby.filter(v => v === id).length;
        if (value > best) { best = value; type = id; }
      }
    }
    if (kind === 'gravity') {
      // Pull the closest occupied cell on each side into an adjacent gap. Stop at rocks.
      const start = target - target % cols;
      for (const step of [-1, 1]) {
        for (let i = target + step; i >= start && i < start + cols; i += step) {
          if (!board[i]) continue;
          if (board[i] === ROCK) break;
          if (i !== target + step) shifts.push({ from: i, to: target + step });
          break;
        }
      }
    }
    return { hits: hits.filter(i => i >= 0 && i < board.length && board[i] !== 0), type, shifts };
  }

  return { scan, planWave, removeTiles, compact, validLayers, landing, attachments, ROCK, MARKS };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiBoard;
