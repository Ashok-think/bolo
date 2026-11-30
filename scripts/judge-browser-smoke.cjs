const { chromium } = require(process.env.BOLO_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BOLO_CHROME || undefined, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 840 }, isMobile: true, deviceScaleFactor: 1, hasTouch: true });
    const errors = [], network = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === 'http://127.0.0.1:8080') return route.continue();
      if (!['fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname)) network.push(url.origin);
      return route.abort();
    });
    await page.goto('http://127.0.0.1:8080');
    await page.getByText(/Bolo Demo/).waitFor();
    await page.getByText('Pending money', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Follow up' }).waitFor();
    await page.getByRole('button', { name: 'New bill' }).click();
    await page.getByText('Speak your bill').waitFor();
    await page.getByPlaceholder(/Type your bill/).fill('Ravi, 3 shirts 200 each, advance 300');
    await page.getByRole('button', { name: 'Review invoice' }).click();
    await page.getByText('Balance due', { exact: true }).waitFor();
    await page.getByPlaceholder('Customer name').fill('Ravi');
    await page.getByRole('button', { name: /Create invoice/ }).click();
    await page.getByText(/INV-0001/).first().waitFor();
    assert.match(await page.locator('body').innerText(), /₹300/);
    await page.reload();
    await page.getByText('Ravi', { exact: true }).first().waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log('Original dashboard, New bill, review, save, and reopen after reload passed with no configured keys.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
