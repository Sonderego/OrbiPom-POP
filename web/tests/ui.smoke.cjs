'use strict';
// Optional browser regression suite. The site itself has no npm dependencies.
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const { chromium } = require('playwright');
const url = pathToFileURL(resolve(__dirname, '../index.html')).href;
let browser;

before(async () => {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
});
after(async () => browser?.close());

async function openGame(t, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: width < 1000,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(url);
  return page;
}

test('五种说明与模式联动，VGA 开关仅作用于经典模式', async (t) => {
  const page = await openGame(t, 1280, 800);
  for (const mode of ['growth', 'daily', 'blitz', 'rogue', 'classic']) {
    const button = page.locator('[data-mode="' + mode + '"]');
    await button.click();
    await page.click('#guide');
    assert.ok((await page.textContent('#heading')).startsWith(await button.textContent()));
    assert.equal(await page.locator('#helpPanel details[open]').count(), 0);
    await page.click('#done');
    assert.equal(await page.isVisible('#home .vgaToggle'), mode === 'classic');
  }
  await page.click('#home .vgaToggle');
  await page.click('#start');
  assert.equal(await page.isVisible('#game.vga'), true);
  await page.reload();
  assert.equal(await page.getAttribute('#home .vgaToggle', 'aria-checked'), 'true');
  await page.click('[data-mode="growth"]');
  await page.click('#start');
  assert.equal(await page.isVisible('#game.vga'), false);
});

for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1280, 800]]) {
  test('零号委托预选、设置、确认与返回棋盘 ' + width + '×' + height, async (t) => {
    const page = await openGame(t, width, height);
    await page.tap('[data-mode="rogue"]');
    await page.tap('#start');
    await page.evaluate(() => {
      g.points = 20;
      g.rogue.offer = ['energy_tank', 'wild_contract', 'pet_4', 'long_run'];
      g.check();
    });
    assert.ok(await page.isDisabled('#confirmCard'));
    await page.tap('[data-card="energy_tank"]');
    await page.tap('[data-card="wild_contract"]');
    assert.equal(await page.evaluate(() => g.rogue.cards.length), 0);
    assert.equal(await page.locator('.draftBenefit:visible').count(), 1);
    await page.tap('#draftSettings');
    await page.tap('[data-draft-style="all"]');
    await page.tap('#themeDone');
    assert.equal(await page.getAttribute('[data-card="wild_contract"]', 'aria-pressed'), 'true');
    const count = await page.locator('.draftBenefit:visible').count();
    if (width === 1280) assert.equal(count, 4);
    if (width === 320) assert.equal(count, 1);
    const rect = await page.locator('#confirmCard').boundingBox();
    assert.ok(rect.y + rect.height <= height);
    await page.tap('#draftDeckBtn');
    await page.tap('#deckDone');
    await page.tap('#rerollBtn');
    assert.ok(await page.isDisabled('#confirmCard'));
    await page.locator('.draftCard').first().tap();
    await page.tap('#confirmCard');
    assert.equal(await page.evaluate(() => g.phase === 'aim' && !modal.open), true);
    await page.tap('#deckBtn');
    assert.equal(await page.locator('.deckItem[open]').count(), 0);
    await page.tap('.deckItem summary');
    assert.equal(await page.locator('.deckItem[open]').count(), 1);
    await page.reload();
    await page.tap('#start');
    assert.equal(await page.evaluate(() => g.rogue.cards.length), 1);
    assert.equal(await page.evaluate(() => g.phase), 'aim');
  });
}

test('触屏移出后滑回仍取消，正常拖动只投一只，按下换位即冻结', async (t) => {
  const page = await openGame(t, 390, 844);
  await page.tap('#start');
  const client = await page.context().newCDPSession(page);
  const rect = await page.locator('#board').boundingBox();
  const touch = (type, x, y) => client.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: x === undefined ? [] : [{ x: rect.x + x * rect.width, y: rect.y + y * rect.height }],
  });
  for (const [x, y] of [[0.4, 0.05], [-0.02, 0.5], [1.02, 0.5], [0.4, 1.03]]) {
    await touch('touchStart', 0.4, 0.4);
    await touch('touchMove', x, y);
    assert.ok(await page.isVisible('#cancelCue'));
    await touch('touchMove', 0.5, 0.5);
    await touch('touchEnd');
    assert.equal(await page.evaluate(() => g.drops), 0);
  }
  await touch('touchStart', 0.4, 0.4);
  await touch('touchMove', 0.8, 0.4);
  await touch('touchEnd');
  assert.deepEqual(await page.evaluate(() => [g.drops, g.col]), [1, 7]);
  await page.evaluate(() => {
    g.settleAnimations();
    g.energy = 3;
    for (let r = 0; r < 8; r++) g.board[r * 9] = 1;
    g.check();
  });
  const skill = await page.locator('[data-skill="1"]').boundingBox();
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: skill.x + 15, y: skill.y + 15 }],
  });
  assert.equal(await page.evaluate(() => g.phase), 'pick');
  await touch('touchEnd');
  assert.equal(await page.evaluate(() => g.phase), 'pick');
});

test('四位新伙伴在手机首页、手牌和续局棋盘均可显示', async t => {
  const page = await openGame(t, 390, 844);
  await page.tap('[data-mode="rogue"]');
  const names = await page.evaluate(async () => {
    const images = [...document.querySelectorAll('#gang img')].filter(i => /p1[0-3]\.webp$/.test(i.src));
    await Promise.all(images.map(i => i.decode()));
    return images.map(i => i.alt);
  });
  assert.deepEqual(names, ['别礼', '梨诺', '陈千语', '佩丽卡']);
  await page.tap('#start');
  await page.evaluate(() => {
    g.rogue.pool = [1, 10, 11, 12, 13];
    g.board.splice(63, 4, 10, 11, 12, 13);
    g.current = 12;
    g.next = 13;
    g.drops = 4;
    g.check();
  });
  await page.reload();
  await page.tap('#start');
  assert.deepEqual(await page.evaluate(() => g.board.slice(63, 67)), [10, 11, 12, 13]);
  assert.ok((await page.getAttribute('#next', 'alt')).includes('佩丽卡'));
});
