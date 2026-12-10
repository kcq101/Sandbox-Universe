import { test, expect, type Page } from '@playwright/test';

type W = { __su: { sim: any; renderer: any } };
const minute = (p: Page) => p.evaluate(() => (window as unknown as W).__su.sim.s.minute as number);
const clickTab = (p: Page, k: string) => p.click(`[data-testid=tab-${k}]`);

async function open(page: Page, q = '') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/?fresh=1&nowelcome=1${q}`);
  await page.waitForFunction(() => !!(window as unknown as W).__su?.sim);
  await page.waitForTimeout(400);
  return errors;
}

test('welcome screen leads into Westhaven', async ({ page }) => {
  await page.goto('/?fresh=1');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await expect(page.getByText('You are the spirit of the valley')).toBeVisible();
  await page.getByTestId('enter').click();
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  await expect(page.getByTestId('clock')).toContainText('Spring 1');
  await expect(page.getByTestId('clock')).toContainText('Year 1');
});

test('the clock advances, pauses and changes speed', async ({ page }) => {
  const errors = await open(page, '&speed=4');
  const a = await minute(page);
  await page.waitForTimeout(1500);
  const b = await minute(page);
  expect(b).toBeGreaterThan(a + 30);
  await page.getByTestId('speed-0').click();
  const c = await minute(page);
  await page.waitForTimeout(800);
  expect(await minute(page)).toBe(c);
  await page.getByTestId('speed-5').click();
  await page.waitForTimeout(1000);
  expect(await minute(page)).toBeGreaterThan(c + 100);
  expect(errors).toEqual([]);
});

test('inspect a villager: dossier, bonds, mind and life', async ({ page }) => {
  await open(page, '&speed=0&days=4&hour=12');
  await clickTab(page, 'observe');
  await expect(page.getByText('The People of Westhaven')).toBeVisible();
  const first = page.locator('.person').first();
  const name = (await first.locator('b').textContent())!;
  await first.click();
  await expect(page.locator('.character h2')).toHaveText(name);
  await expect(page.getByText('Following')).toBeVisible();
  for (const t of ['Bonds', 'Mind', 'Life', 'Overview']) {
    await page.click(`.subtabs button:has-text("${t}")`);
  }
  await page.click('.subtabs button:has-text("Mind")');
  await expect(page.getByText('What they know')).toBeVisible();
  await expect(page.getByText('Decisions', { exact: true })).toBeVisible();
});

test('tap a villager on the map opens their dossier', async ({ page }) => {
  await open(page, '&speed=0&hour=14&days=1');
  const pos = await page.evaluate(() => {
    const { sim, renderer } = (window as unknown as W).__su;
    const vw = innerWidth, vh = innerHeight;
    for (const a of sim.s.agents) {
      if (!a.alive || a.inside >= 0) continue;
      const d = renderer.disp.get(a.id);
      if (!d) continue;
      const [x, y] = renderer.toScreen(d.x, d.y, 11);
      if (x > 40 && x < vw - 40 && y > 120 && y < vh - 120) return { x, y, id: a.id };
    }
    return null;
  });
  test.skip(!pos, 'no villager outdoors in view');
  await page.mouse.click(pos!.x, pos!.y);
  await expect(page.locator('.character h2')).toBeVisible();
});

test('chronicle reports events and opens an investigation', async ({ page }) => {
  await open(page, '&speed=0&days=6');
  await clickTab(page, 'chronicle');
  await expect(page.getByRole('heading', { name: 'The Westhaven Chronicle' })).toBeVisible();
  await page.locator('.lead').click();
  await expect(page.getByText('Competing accounts')).toBeVisible();
  await page.click('.sheet-bar .back');
  await page.click('.subtabs button:has-text("Historian")');
  await expect(page.locator('.hist').first()).toBeVisible();
});

test('world intelligence shows the state of the village', async ({ page }) => {
  await open(page, '&speed=0&days=3');
  await clickTab(page, 'village');
  await expect(page.getByText('The state of the village')).toBeVisible();
  await expect(page.locator('.weather-glass')).toBeVisible();
  await expect(page.locator('.figure')).toHaveCount(6);
  await expect(page.getByText('Market prices')).toBeVisible();
  await page.locator('.trade').first().click();
  await expect(page.locator('.building h2')).toBeVisible();
  // the building page opens on a painted plate of the building, with the people who work there
  const plate = page.locator('.plate img');
  await expect(plate).toBeVisible();
  expect(await plate.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
  await expect(page.locator('.building .pr-cell').first()).toBeVisible();
  await expect(page.locator('.building .stamp')).toBeVisible();
});

test('architect places a building on the map', async ({ page }) => {
  await open(page, '&speed=0');
  await clickTab(page, 'build');
  await page.click('.tool:has-text("Cottage")');
  await page.click('.sheet-bar .close');
  const target = await page.evaluate(() => {
    const { sim, renderer } = (window as unknown as W).__su;
    const w = sim.s.world;
    const free = (x: number, y: number) => { for (let j = y - 1; j <= y + 2; j++) for (let i = x - 1; i <= x + 2; i++) { const t = w.tiles[j * w.w + i]; if (!t || t.b >= 0 || !['grass', 'meadow'].includes(t.t) || t.tree) return false; } return true; };
    for (let y = 4; y < w.h - 4; y++) for (let x = 4; x < w.w - 4; x++) {
      if (!free(x, y)) continue;
      renderer.centerOnTile(x, y, false);
      renderer.cam.y += 10;
      const [sx, sy] = renderer.toScreen(x, y);
      return { sx, sy, n: sim.s.buildings.length };
    }
    return null;
  });
  expect(target).not.toBeNull();
  await page.waitForTimeout(200);
  await page.mouse.click(target!.sx, target!.sy);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__su.sim.s.buildings.length)).toBe(target!.n + 1);
});

test('spirit: powers cost favor and are refused when it runs short', async ({ page }) => {
  await open(page, '&speed=0');
  const favor = () => page.evaluate(() => (window as unknown as W).__su.sim.s.spirit.favor as number);
  await expect(page.getByTestId('favor')).toBeVisible();
  const before = await favor();
  await clickTab(page, 'influence');
  await expect(page.getByTestId('favor-card')).toBeVisible();
  await page.click('.tool:has-text("Summon rain")');
  expect(await page.evaluate(() => (window as unknown as W).__su.sim.s.world.weather)).toBe('rain');
  expect(await favor()).toBe(before - 12);
  // a technology costs more favor than is left on day one: the spirit is refused
  await page.locator('.tech-row', { hasText: 'Iron Plough' }).getByRole('button').click();
  expect(await page.evaluate(() => (window as unknown as W).__su.sim.s.village.technologies)).not.toContain('iron_plough');
  expect(await favor()).toBe(before - 12);
  await expect(page.locator('.toast').first()).toBeVisible();
});

test('spirit: answering a prayer works a miracle', async ({ page }) => {
  const errors = await open(page, '&speed=0');
  // let the village live until somebody prays
  const n = await page.evaluate(() => {
    const sim = (window as unknown as W).__su.sim;
    for (let i = 0; i < 14 * 24 && !sim.s.spirit.prayers.length; i++) sim.step(60);
    sim.s.spirit.favor = 200;
    return sim.s.spirit.prayers.length;
  });
  expect(n).toBeGreaterThan(0);
  await expect(page.getByTestId('prayer-badge')).toBeVisible();
  await clickTab(page, 'influence');
  await expect(page.getByTestId('prayer').first()).toBeVisible();
  await page.getByTestId('answer').first().click();
  const sp = await page.evaluate(() => {
    const s = (window as unknown as W).__su.sim.s;
    return { answered: s.spirit.answered, miracles: s.events.filter((e: any) => e.type === 'miracle').length };
  });
  expect(sp.answered).toBe(1);
  expect(sp.miracles).toBe(1);
  expect(errors).toEqual([]);
});

test('free play: every power is free', async ({ page }) => {
  await open(page, '&speed=0&free=1');
  await clickTab(page, 'influence');
  await page.click('.tool:has-text("Summon rain")');
  expect(await page.evaluate(() => (window as unknown as W).__su.sim.s.world.weather)).toBe('rain');
  await page.locator('.tech-row', { hasText: 'Iron Plough' }).getByRole('button').click();
  expect(await page.evaluate(() => (window as unknown as W).__su.sim.s.village.technologies)).toContain('iron_plough');
  await expect(page.locator('.toast').first()).toBeVisible();
});

test('lab: save, load, branch, experiment and determinism check', async ({ page }) => {
  await open(page, '&speed=0&days=1');
  await clickTab(page, 'lab');
  await page.click('button:has-text("Save world")');
  await expect(page.locator('.save').first()).toBeVisible();
  const saved = await minute(page);
  await page.evaluate(() => (window as unknown as W).__su.sim.runDays(1));
  await page.locator('.save').first().getByRole('button', { name: 'Load' }).click();
  await expect.poll(() => minute(page)).toBe(saved);
  await page.click('[data-testid=tab-lab]');
  await page.click('[data-testid=tab-lab]');
  await page.click('button:has-text("Snapshot")');
  await page.evaluate(() => { const s = (window as unknown as W).__su.sim; s.step(200); s.intervene('rain'); s.step(300); });
  await page.click('button:has-text("Verify replay")');
  await expect(page.getByText(/identical world/)).toBeVisible();
  await page.selectOption('.exp-form select >> nth=1', '7');
  await page.click('button:has-text("Run")');
  await expect(page.locator('.cmp-table')).toBeVisible({ timeout: 60_000 });
  await page.locator('.save').first().getByRole('button', { name: 'Branch' }).click();
  await expect(page.getByTestId('clock')).toContainText('Branch');
});

test('persistence survives a reload', async ({ page }) => {
  await open(page, '&speed=0&days=2');
  await clickTab(page, 'lab');
  await page.click('button:has-text("Save world")');
  await expect(page.locator('.save').first()).toBeVisible();
  const saved = await minute(page);
  await page.goto('/?nowelcome=1&speed=0');
  await page.waitForFunction(() => !!(window as unknown as W).__su?.sim);
  await clickTab(page, 'lab');
  await page.locator('.save').filter({ hasNotText: 'Autosave' }).first().getByRole('button', { name: 'Load' }).click();
  await expect.poll(() => minute(page)).toBe(saved);
});

test('importing a bad file fails gracefully', async ({ page }) => {
  await open(page, '&speed=0');
  await clickTab(page, 'lab');
  await page.setInputFiles('input[type=file]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
  await expect(page.getByText('not a Sandbox Universe world')).toBeVisible();
});

test('runs at top speed for a while without errors', async ({ page }) => {
  const errors = await open(page, '&speed=5');
  await page.waitForTimeout(6000);
  expect(await minute(page)).toBeGreaterThan(600);
  expect(errors).toEqual([]);
});

/** Pretend the tab was hidden for `hours`, then came back. */
async function awayFor(page: Page, hours: number) {
  await page.evaluate((h) => {
    let state = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
    const real = Date.now.bind(Date);
    Date.now = () => real() + h * 3_600_000;
    state = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  }, hours);
}

test('coming back after a night away shows what happened', async ({ page }) => {
  const errors = await open(page, '&speed=2&away=540');
  const digest = page.getByTestId('away-digest');
  await expect(digest).toBeVisible({ timeout: 30000 });
  await expect(digest).toContainText('Westhaven lived on for 7 days');
  await expect(digest).toContainText('You were gone 9 hours');
  expect(await minute(page)).toBeGreaterThanOrEqual(7 * 1440);
  // the world waits behind the summary
  const m = await minute(page);
  await page.waitForTimeout(700);
  expect(await minute(page)).toBe(m);
  // a headline opens the full event
  await digest.locator('.event-line').first().click();
  await expect(digest).toHaveCount(0);
  await expect(page.getByTestId('sheet')).toHaveClass(/open/);
  await page.waitForTimeout(700);
  expect(await minute(page)).toBeGreaterThan(m);
  expect(errors).toEqual([]);
});

test('a hidden tab catches up when it comes back', async ({ page }) => {
  const errors = await open(page, '&speed=1');
  const m0 = await minute(page);
  await awayFor(page, 3);
  const digest = page.getByTestId('away-digest');
  await expect(digest).toBeVisible({ timeout: 30000 });
  await expect(digest).toContainText('lived on for 3 days');
  expect(await minute(page)).toBeGreaterThanOrEqual(m0 + 3 * 1440);
  await page.getByTestId('away-close').click();
  await expect(digest).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the world waits if you leave it paused or choose so in the Lab', async ({ page }) => {
  await open(page, '&speed=0');
  const m0 = await minute(page);
  await awayFor(page, 3);
  await page.waitForTimeout(800);
  await expect(page.getByTestId('away-digest')).toHaveCount(0);
  expect(await minute(page)).toBe(m0);
  await clickTab(page, 'lab');
  await page.getByTestId('away-wait').click();
  await expect(page.getByTestId('away-wait')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('speed-1').click();
  await awayFor(page, 3);
  await page.waitForTimeout(800);
  await expect(page.getByTestId('away-digest')).toHaveCount(0);
  expect(await minute(page)).toBeLessThan(m0 + 200);
});

test('closing the game and reopening it hours later catches up from the autosave', async ({ page }) => {
  await open(page, '&speed=2');
  const m0 = await minute(page);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(1000); // autosave lands in IndexedDB
  await page.addInitScript(() => { const real = Date.now.bind(Date); Date.now = () => real() + 5 * 3_600_000; });
  await page.goto('/?nowelcome=1&speed=2');
  const digest = page.getByTestId('away-digest');
  await expect(digest).toBeVisible({ timeout: 30000 });
  await expect(digest).toContainText('lived on for 5 days');
  expect(await minute(page)).toBeGreaterThanOrEqual(m0 + 5 * 1440);
});
