import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import axe from 'axe-core';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { inspectTargetContrast } from './target-contrast.mjs';

const data = JSON.parse(await readFile(new URL('../data/study.json', import.meta.url)));
const opening = data.challenges.find(({ start, goal }) => start === 'compare' && goal === 'analyze');
const directory = new URL('../screens/', import.meta.url);
const sitePath = '/embedding-blindspot/';
const host = await serve(0, sitePath);
const origin = new URL(host.url).origin;
const requests = [];
const errors = [];
const captures = [];
const audited = [];
const overlaps = [];
const targetContrast = [];
let browser;

function isSiteRequest({ url, method, body }) {
  const address = new URL(url);
  return address.origin === origin && address.pathname.startsWith(sitePath) && method === 'GET' && body === null;
}

function requestDetails(request) {
  return { url: request.url(), method: request.method(), body: request.postData() };
}

function moveControl(page, word) {
  return page.getByRole('button', { name: word, exact: true });
}

async function tabTo(page, control) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await control.evaluate((node) => node === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail(`Tab could not reach ${await control.textContent()}`);
}

async function keyActivate(page, control) {
  await tabTo(page, control);
  await page.keyboard.press('Enter');
}

async function assertFocus(page, word) {
  const control = moveControl(page, word);
  const focus = await control.evaluate((node) => ({
    active: node === document.activeElement,
    visible: node.matches(':focus-visible'),
    outline: getComputedStyle(node).outlineStyle,
    outlineWidth: Number.parseFloat(getComputedStyle(node).outlineWidth),
  }));
  assert(focus.active && focus.visible && focus.outline === 'solid' && focus.outlineWidth >= 3, JSON.stringify(focus));
}

async function open(viewport, mobile = false) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  context.on('request', (request) => requests.push(requestDetails(request)));
  await context.route('**/*', (route) =>
    isSiteRequest(requestDetails(route.request())) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', (response) => {
    if (!response.ok()) errors.push(`HTTP ${response.status()} for ${new URL(response.url()).pathname}`);
  });
  await page.goto(host.url);
  assert.equal(page.url(), host.url);
  await page.locator('#load-status[data-ready="true"]').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('#current-word').textContent(), opening.start);
  assert.equal(await page.locator('#goal-word').textContent(), opening.goal);
  assert.equal(await page.locator('#proximity-value').textContent(), '32.4%');
  assert.equal(await page.locator('#move-count').textContent(), '0 / 3');
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  assert.equal(await page.locator('#map-labels button').count(), 4);
  assert.equal(await page.locator('#other-choices button').count(), 12);
  return page;
}

async function screenshot(page, name) {
  await page.screenshot({ path: fileURLToPath(new URL(name, directory)), animations: 'disabled' });
  captures.push(name);
}

async function audit(page, state) {
  if (!await page.evaluate(() => Boolean(window.axe))) await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) }));
  });
  assert.deepEqual(violations, [], `axe violations in ${state}`);
  audited.push(state);
}

async function paletteContrast(page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    function luminance(name) {
      let hex = style.getPropertyValue('--' + name).trim().slice(1);
      if (hex.length === 3) hex = Array.from(hex, (part) => part + part).join('');
      const channels = hex.match(/../g).map((part) => Number.parseInt(part, 16) / 255);
      const linear = channels.map((value) => value <= 0.04045
        ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    }
    const surfaces = ['paper', 'panel', 'pale'];
    const terrain = ['terrain-paper', 'terrain-crest', 'terrain-line',
      'terrain-index', 'terrain-hatch', 'terrain-grain'];
    const text = [
      ['ink', 'panel'], ['ink', 'paper'], ['ink', 'pale'], ['muted', 'panel'],
      ['muted', 'paper'], ['muted', 'pale'], ['disabled', 'paper'],
      ['panel', 'ink'], ['panel', 'edge'],
    ];
    const indicators = [
      ...[...surfaces, ...terrain].map((surface) => ['focus', surface]),
      ...['ink', 'edge', 'trail'].flatMap((mark) => terrain.map((surface) => [mark, surface])),
      ...surfaces.map((surface) => ['line', surface]), ['ink', 'pale'],
    ];
    const pairings = [
      ...text.map((pair) => [...pair, 4.5]),
      ...indicators.map((pair) => [...pair, 3]),
    ];
    return pairings.map(([foreground, background, minimum]) => {
      const [bright, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return { foreground, background, minimum, ratio: (bright + 0.05) / (dark + 0.05) };
    });
  });
}

async function observeTargetContrast(page, viewport, board, state) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => scrollTo(0, 0));
  const sample = await inspectTargetContrast(page);
  targetContrast.push({ viewport, board: board.id, goal: board.goal, state, ...sample });
}

async function observeMapLayout(page, board, step) {
  const collisions = await page.locator('#map-labels').evaluate((scope) => {
    const elements = [...scope.children].filter((node) => !node.hidden);
    const collisions = [];
    for (const node of elements) {
      const bounds = node.getBoundingClientRect();
      const stage = scope.parentElement.getBoundingClientRect();
      if (bounds.left < stage.left || bounds.right > stage.right) {
        collisions.push(`${node.textContent} leaves the map`);
      }
      if (node.tagName !== 'BUTTON') continue;
      for (const other of elements.slice(elements.indexOf(node) + 1)) {
        const next = other.getBoundingClientRect();
        const width = Math.min(bounds.right, next.right) - Math.max(bounds.left, next.left);
        const height = Math.min(bounds.bottom, next.bottom) - Math.max(bounds.top, next.top);
        if (width > 3 && height > 3) collisions.push(`${node.textContent} overlaps ${other.textContent}`);
      }
    }
    return collisions;
  });
  if (collisions.length) overlaps.push({ board: board.id, step, collisions });
}

try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  });
  await mkdir(directory, { recursive: true });
  const desktopSize = { width: 1440, height: 900 };
  const mobileSize = { width: 390, height: 844 };
  const page = await open(desktopSize);
  const initialRequests = requests.length;

  await page.keyboard.press('Tab');
  await assertFocus(page, 'test');
  await screenshot(page, 'desktop-1440x900-start.png');
  await audit(page, 'desktop opening');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#current-word').textContent(), 'test');
  assert.equal(await page.locator('#move-count').textContent(), '1 / 3');
  assert.equal(await page.locator('#proximity-value').textContent(), '44.8%');
  await assertFocus(page, 'examine');
  await screenshot(page, 'desktop-1440x900-after-move.png');
  await audit(page, 'desktop after one move');

  await page.keyboard.press('Enter');
  await assertFocus(page, 'analyze');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#route-heading').textContent(), 'Target reached');
  assert.equal(await page.locator('#proximity-value').textContent(), '100%');
  assert.deepEqual(await page.locator('#route-words li').allTextContents(), opening.route);
  assert.equal(await page.locator('#progress').textContent(), '1 of 30 solved');
  await audit(page, 'desktop reached target');
  await keyActivate(page, page.getByRole('button', { name: 'Undo', exact: true }));
  assert.equal(await page.locator('#current-word').textContent(), 'examine');
  await keyActivate(page, page.getByRole('button', { name: 'Get a hint' }));
  await assertFocus(page, 'analyze');
  await keyActivate(page, page.getByRole('button', { name: 'Restart' }));
  assert.equal(await page.locator('#move-count').textContent(), '0 / 3');

  await keyActivate(page, page.getByRole('button', { name: '12 more words' }));
  assert(await page.locator('#other-neighbors').isVisible());
  const sort = page.getByLabel('Sort by');
  await tabTo(page, sort);
  await page.keyboard.press('End');
  assert.equal(await sort.inputValue(), 'goal');
  const sorted = await page.locator('#other-choices button').evaluateAll((nodes) => nodes.map((node) => Number(node.title.split(': ')[1])));
  assert(sorted.every((value, index) => index === 0 || sorted[index - 1] >= value));
  await audit(page, 'desktop expanded neighbors');
  await keyActivate(page, moveControl(page, 'alike'));
  assert.equal(await page.locator('#current-word').textContent(), 'alike');
  for (let i = 0; i < 2; i++) {
    await keyActivate(page, page.locator('#map-labels button[data-kind="nearby"]').first());
  }
  assert.equal(await page.locator('#move-count').textContent(), '3 / 3');
  assert.equal(await page.locator('#route-heading').textContent(), 'Move limit reached');
  assert.equal(await page.locator('#map-labels button').count(), 0);
  assert.equal(await page.locator('#undo').evaluate((node) => node === document.activeElement), true);
  await audit(page, 'desktop move limit');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#move-count').textContent(), '2 / 3');
  assert.equal(await page.locator('#map-labels button').count(), 4);
  await keyActivate(page, page.getByRole('button', { name: 'Restart' }));

  const rules = page.getByRole('button', { name: 'How to play' });
  await keyActivate(page, rules);
  assert(await page.getByRole('dialog').isVisible());
  await keyActivate(page, page.getByRole('button', { name: 'Reveal shortest route' }));
  assert.equal(await page.locator('#solution').textContent(), `3 moves · ${opening.route.join(' → ')}`);
  await audit(page, 'how to play dialog');
  await page.keyboard.press('Escape');
  assert(!await page.getByRole('dialog').isVisible());
  assert(await rules.evaluate((node) => node === document.activeElement));

  await keyActivate(page, page.getByRole('link', { name: 'Blind spot study' }));
  await page.getByRole('heading', { name: 'Where the model misses' }).waitFor();
  assert.equal(await page.locator('#blindspot-rows tr').count(), 20);
  assert.deepEqual(await page.locator('#study-scores dd').allTextContents(), ['0.4462', '0.02526', '999']);
  await audit(page, 'study');
  await keyActivate(page, page.getByRole('link', { name: 'Back to play' }));
  await page.locator('#study').waitFor({ state: 'hidden' });

  const chooser = page.getByLabel('Challenge', { exact: true });
  await tabTo(page, chooser);
  await page.keyboard.press('End');
  assert.equal(await chooser.inputValue(), String(data.challenges.at(-1).id));
  assert.equal(await page.locator('#current-word').textContent(), data.challenges.at(-1).start);
  assert.deepEqual(requests.slice(initialRequests), [], 'Keyboard play or opening the study made a network request');

  const playedDesktop = [];
  for (const board of data.challenges) {
    await chooser.selectOption(String(board.id));
    await observeTargetContrast(page, 'desktop', board, 'opening');
    for (const word of board.route.slice(1)) {
      const control = moveControl(page, word);
      if (!await control.isVisible()) await page.locator('#more-button').click();
      await control.click();
    }
    assert.equal(await page.locator('#route-heading').textContent(), 'Target reached');
    assert.equal(await page.locator('#move-count').textContent(), `${board.shortest} / ${board.shortest}`);
    await observeTargetContrast(page, 'desktop', board, 'reached');
    playedDesktop.push(board.id);
  }
  assert.equal(await page.locator('#progress').textContent(), '30 of 30 solved');

  const mobile = await open(mobileSize, true);
  await screenshot(mobile, 'mobile-390x844-start.png');
  await audit(mobile, 'mobile opening');
  await moveControl(mobile, 'test').tap();
  assert.equal(await mobile.locator('#move-count').textContent(), '1 / 3');
  assert.equal(await mobile.locator('#proximity-value').textContent(), '44.8%');
  await screenshot(mobile, 'mobile-390x844-after-move.png');
  await audit(mobile, 'mobile after one move');

  const playedMobile = [];
  for (const board of data.challenges) {
    await mobile.getByLabel('Challenge', { exact: true }).selectOption(String(board.id));
    await observeTargetContrast(mobile, 'mobile', board, 'opening');
    for (const [step, word] of board.route.slice(1).entries()) {
      await observeMapLayout(mobile, board, step);
      const control = moveControl(mobile, word);
      if (!await control.isVisible()) await mobile.locator('#more-button').tap();
      await control.tap();
    }
    assert.equal(await mobile.locator('#route-heading').textContent(), 'Target reached');
    assert.equal(await mobile.locator('#move-count').textContent(), `${board.shortest} / ${board.shortest}`);
    assert(await mobile.evaluate(() => document.documentElement.scrollWidth === innerWidth));
    await observeTargetContrast(mobile, 'mobile', board, 'reached');
    playedMobile.push(board.id);
  }
  assert.equal(await mobile.locator('#progress').textContent(), '30 of 30 solved');

  const contrast = await paletteContrast(page);
  assert(contrast.every(({ ratio, minimum }) => ratio >= minimum), JSON.stringify(contrast));
  await keyActivate(page, page.getByRole('link', { name: 'Blind spot study' }));
  await keyActivate(page, page.getByRole('link', { name: 'Data sources and licenses' }));
  await page.waitForURL(new URL('credits.txt', host.url).href);
  assert.match(await page.locator('body').textContent(), /SimLex-999 by Felix Hill/);
  assert.deepEqual(errors, []);
  const unexpectedRequests = requests.filter((request) => !isSiteRequest(request));
  assert.deepEqual(unexpectedRequests, []);
  const assets = [...new Set(requests.map(({ url }) => new URL(url).pathname.slice(sitePath.length) || 'index.html'))].sort();
  assert(assets.some((path) => path.endsWith('.woff2')), 'Expected local web fonts');
  for (const path of ['index.html', 'style.css', 'app.mjs', 'core.mjs', 'word-map.mjs', 'credits.txt',
    'data/map.json', 'data/study.json', 'data/neighbors.u16', 'data/embeddings.f32']) {
    assert(assets.includes(path), `Browser did not request ${path}`);
  }
  const report = {
    chromium: browser.version(),
    viewports: { desktop: desktopSize, mobile: mobileSize },
    sitePath,
    screenshots: captures,
    keyboard: ['Next word', 'Undo', 'Restart', 'Hint', 'More words', 'Sort', 'Rules dialog',
      'Reveal route', 'Open study', 'Back to play', 'Challenge picker', 'Recover from move limit', 'Open credits'],
    axeStatesWithoutViolations: audited,
    paletteContrast: contrast.map((entry) => ({ ...entry, ratio: Number(entry.ratio.toFixed(2)) })),
    targetContrast: {
      statesMeasured: targetContrast.length,
      threshold: 4.5,
      minimum: Math.min(...targetContrast.map(({ minimum }) => minimum)),
      belowThreshold: targetContrast.filter(({ belowAA }) => belowAA > 0),
    },
    desktopRoutesPlayed: playedDesktop.length,
    mobileRoutesPlayed: playedMobile.length,
    mobileMapOverlaps: overlaps,
    totalRequests: requests.length,
    assets,
    unexpectedRequests: unexpectedRequests.length,
    pageErrors: errors.length,
  };
  assert.deepEqual(overlaps, [], 'Some mobile labels overlap or leave the map');
  assert.equal(report.targetContrast.statesMeasured, 120);
  assert.deepEqual(report.targetContrast.belowThreshold, [], 'Some target glyphs fall below 4.5:1');
  const json = JSON.stringify(report, null, 2) + '\n';
  await writeFile(new URL('../evidence/browser.json', import.meta.url), json);
  process.stdout.write(json);
} finally {
  try { await browser?.close(); } finally { await host.close(); }
}
