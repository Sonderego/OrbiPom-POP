'use strict';
// IDs are part of saved games, records and the FPGA artwork. Never renumber them.
const OrbiPets = (() => {
  const catalog = [
    [1, '祀', 91],
    [2, '洛茜', 82],
    [3, '莱万汀', 83],
    [4, '汤汤', 88],
    [5, '伊冯', 83],
    [6, '诀', 70],
    [7, '庄方宜', 87],
    [8, '提弗洛斯', 98],
    [9, '管理员', 108, 'wild'],
    [10, '别礼', 106, 'rogue'],
    [11, '梨诺', 106, 'rogue'],
    [12, '陈千语', 100, 'rogue'],
    [13, '佩丽卡', 118, 'rogue'],
  ].map(([id, name, height, kind = 'standard']) =>
    Object.freeze({ id, name, height, kind, src: './assets/p' + id + '.webp' }));
  const byId = Object.freeze(Object.fromEntries(catalog.map(p => [p.id, p])));
  const names = [''];
  for (const p of catalog) names[p.id] = p.name;
  return Object.freeze({
    catalog: Object.freeze(catalog),
    byId,
    names: Object.freeze(names),
    wild: catalog.find(p => p.kind === 'wild').id,
    normal: Object.freeze(catalog.filter(p => p.kind !== 'wild').map(p => p.id)),
    squadLimit: 8,
  });
})();
if (typeof module !== 'undefined' && module.exports) module.exports = OrbiPets;
