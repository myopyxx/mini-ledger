const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  fs.mkdirSync('work/screenshots', { recursive: true });
  try {
    await page.goto('http://127.0.0.1:4291/', { waitUntil: 'networkidle' });
    await page.locator('#onboarding-budget').fill('0');
    await page.locator('#onboarding-budget-form button[type=submit]').click();
    await page.locator('[data-action=skip-trial]').click();
    await page.locator('.today-screen').waitFor();
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      for (const tab of ['today', 'analytics', 'plan', 'settings']) {
        await page.locator(`[data-tab=${tab}]`).click();
        await page.waitForTimeout(150);
        const result = await page.evaluate(() => {
          const view = document.querySelector('#app-view');
          view.scrollTop = view.scrollHeight;
          const screen = view.querySelector('.screen');
          const last = screen.lastElementChild.getBoundingClientRect();
          const bar = document.querySelector('.tab-bar').getBoundingClientRect();
          const style = getComputedStyle(screen);
          return { gap: bar.top - last.bottom, left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight), width: document.documentElement.scrollWidth };
        });
        console.log(theme, tab, result);
        assert.ok(result.gap >= 12, `${tab}: bottom gap ${result.gap}`);
        assert.equal(result.left, 16); assert.equal(result.right, 16); assert.equal(result.width, 375);
        await page.screenshot({ path: `work/screenshots/geometry-${tab}-${theme}.png` });
      }
      await page.locator('[data-action=open-quick-add]').click();
      await page.locator('.modal-backdrop.is-open').waitFor(); await page.waitForTimeout(400);
      await page.evaluate(() => { document.documentElement.style.setProperty('--safe-top','47px'); document.documentElement.style.setProperty('--safe-bottom','34px'); });
      const sheet = await page.evaluate(() => {
        const head = document.querySelector('.sheet-header').getBoundingClientRect();
        const body = document.querySelector('.sheet-body');
        const first = body.firstElementChild.getBoundingClientRect();
        const save = document.querySelector('#entry-save').getBoundingClientRect();
        return { head: head.bottom, first: first.top, scroll: body.scrollHeight, height: body.clientHeight, save: save.bottom, keys: Math.min(...[...document.querySelectorAll('.key')].map(x => x.getBoundingClientRect().height)) };
      });
      console.log(theme, 'sheet', sheet);
      assert.ok(sheet.first > sheet.head); assert.ok(sheet.scroll <= sheet.height + 1); assert.ok(sheet.save <= 778); assert.ok(sheet.keys >= 44);
      for (const key of ['4', '5', '0', '+', '1', '2', '0']) await page.locator(`[data-action=calculator-key][data-key="${key}"]`).click();
      const filled = await page.locator('.sheet-body').evaluate(body => ({ scroll: body.scrollHeight, height: body.clientHeight }));
      assert.ok(filled.scroll <= filled.height + 1, `entered expression scrolls: ${JSON.stringify(filled)}`);
      assert.equal(await page.locator('.sheet-body .template-rail').count(), 0);
      assert.equal(await page.locator('#entry-contexts').textContent(), 'Нужное');
      await page.locator('[data-action=cycle-context]').click();
      assert.equal(await page.locator('#entry-contexts').textContent(), 'Импульс');
      await page.locator('[data-kind=transfer][data-action=entry-kind]').click();
      assert.equal(await page.locator('#entry-contexts').isVisible(), false);
      await page.locator('[data-kind=expense][data-action=entry-kind]').click();
      assert.equal(await page.locator('#entry-contexts').textContent(), 'Нужное');
      await page.locator('[data-action=toggle-entry-note]').click();
      assert.equal(await page.locator('#entry-note').isVisible(), true);
      await page.locator('#entry-note').fill('Проверка');
      await page.locator('[data-action=toggle-entry-note]').click();
      assert.equal(await page.locator('#entry-note').inputValue(), 'Проверка');
      const controls = await page.evaluate(() => {
        const amount = document.querySelector('.amount-value');
        const keys = [...document.querySelectorAll('.key')];
        return { font: getComputedStyle(amount).fontSize, weight: getComputedStyle(amount).fontWeight,
          clipped: [...document.querySelectorAll('.entry-meta, .entry-date, .entry-selectors')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => `${el.className}:${el.scrollWidth}/${el.clientWidth}`),
          transparent: getComputedStyle(keys[0]).backgroundColor, height: keys[0].getBoundingClientRect().height };
      });
      assert.equal(controls.font, '52px'); assert.equal(controls.weight, '700'); assert.deepEqual(controls.clipped, []);
      assert.equal(controls.transparent, 'rgba(0, 0, 0, 0)'); assert.equal(controls.height, 54);
      await page.screenshot({ path: `work/screenshots/geometry-sheet-${theme}.png` });
      await page.locator('[data-action=close-sheet]').click(); await page.locator('.quick-sheet').waitFor({ state: 'detached' });
      await page.evaluate(() => { document.documentElement.style.removeProperty('--safe-top'); document.documentElement.style.removeProperty('--safe-bottom'); });
    }
    assert.deepEqual(errors, []);
    console.log('PASS: geometry, 375×812, DPR 3, light and dark');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
