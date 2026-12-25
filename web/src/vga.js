'use strict';

// Lab 8 stack_font.v (5×7, MSB first) and stack_sprites.mem (RGB444, 54×54 visible face).
const OrbiVga = (() => {
  const bits = {
    'r': 0x0016cc210,
    'b': 0x4216cc63e,
    'i': 0x100c2108e,
    'o': 0x000e8c62e,
    'm': 0x001aad6b5,
    '/': 0x042222210,
    '!': 0x108421004,
    '0': 0x3a33ae62e,
    '1': 0x11842108e,
    '2': 0x3a211111f,
    '3': 0x78217043e,
    '4': 0x08ca97c42,
    '5': 0x7e10f043e,
    '6': 0x3a10f462e,
    '7': 0x7c2222108,
    '8': 0x3a317462e,
    '9': 0x3a317842e,
    'A': 0x3a31fc631,
    'B': 0x7a31f463e,
    'C': 0x3e108420f,
    'D': 0x7a318c63e,
    'E': 0x7e10f421f,
    'F': 0x7e10f4210,
    'G': 0x3e10bc62e,
    'H': 0x4631fc631,
    'I': 0x7c842109f,
    'J': 0x1c4210a4c,
    'K': 0x4654c5251,
    'L': 0x42108421f,
    'M': 0x4775ac631,
    'N': 0x4739ace71,
    'O': 0x3a318c62e,
    'P': 0x7a31f4210,
    'Q': 0x3a318d64d,
    'R': 0x7a31f5251,
    'S': 0x3e107043e,
    'T': 0x7c8421084,
    'U': 0x46318c62e,
    'V': 0x46318c544,
    'W': 0x4631ad771,
    'X': 0x462a22a31,
    'Y': 0x462a21084,
    'Z': 0x7c222221f,
  };
  const sheet = new Image();
  sheet.src = './assets/vga.png';
  const skin = [null, 2, 1, 0, 4, 3]; // Web pet IDs differ from FPGA texture indices.

  function text(canvas, label, color, split = label.length) {
    if (canvas.dataset.label === label) return;
    canvas.dataset.label = label;
    canvas.width = label.length * 8 - 3;
    canvas.height = 7;
    const pen = canvas.getContext('2d');
    [...label].forEach((ch, i) => {
      pen.fillStyle = i < split ? color : '#beb';
      // A character has 35 bits, wider than JS bitwise operators.
      for (let j = 0; j < 35; j++) {
        if (Math.floor(bits[ch] / 2 ** (34 - j)) % 2) {
          pen.fillRect(i * 8 + (j % 5), Math.floor(j / 5), 1, 1);
        }
      }
    });
  }
  const byId = (id) => document.getElementById(id);
  text(byId('vgaTitle'), 'OrbiPom!POP!', '#fed', 8);
  text(byId('vgaNext'), 'NEXT', '#beb');
  text(byId('vgaScore'), 'SCORE', '#dbd');
  const labels = Array.from(document.querySelectorAll('.skill'), (button) => {
    const label = document.createElement('canvas');
    label.className = 'vgaLabel';
    label.setAttribute('aria-hidden', 'true');
    button.insertBefore(label, button.querySelector('small'));
    return label;
  });
  function sync(game) {
    text(byId('vgaEnergy'), 'ENERGY ' + game.energy + '/7', '#beb');
    const names = [game.phase === 'pick' ? 'CANCEL' : 'SWAP', 'FLIP', 'ROW'];
    labels.forEach((canvas, i) => text(canvas, names[i], '#fed'));
    byId('nextWrap').style.setProperty('--skin', skin[game.next] * 25 + '%');
  }
  function tile(ctx, type, x, y, scale) {
    if (!sheet.naturalWidth) return false;
    const size = 100 * (54 / 64) * scale;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sheet, 0, 54 * skin[type], 54, 54, x - size / 2, y - size / 2, size, size);
    ctx.restore();
    return true;
  }
  return { sync, tile };
})();
