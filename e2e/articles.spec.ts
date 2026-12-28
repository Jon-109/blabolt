import { expect, test } from '@playwright/test';

test('public articles are discoverable without client JavaScript', async ({ browser, baseURL, request }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('/blog');
    const links = await page.locator('main a[href^="/blog/"]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
    expect(new Set(links).size).toBeGreaterThanOrEqual(100);
    expect(new Set(links).size).toBe(links.length);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    for (const path of links) expect(sitemap).toContain(`${path}</loc>`);
    await page.goto('/blog/how-to-calculate-dscr');
    await expect(page.locator('article h1')).toBeVisible();
    await expect(page.locator('article figure')).toContainText('1.25x');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://www.businesslendingadvocate.com/blog/how-to-calculate-dscr');
    expect(await page.locator('article script[type="application/ld+json"]').textContent()).toContain('BlogPosting');
  } finally {
    await context.close();
  }
});

test('article pagination respects page size and resets for a new topic', async ({ page }) => {
  await page.goto('/blog');
  const cards = page.locator('main a[href^="/blog/"]');
  const size = page.getByLabel('Articles per page');
  await expect(cards).toHaveCount(12);
  const first = await cards.first().getAttribute('href');
  await size.selectOption('48');
  await expect(cards).toHaveCount(48);
  const next = page.getByRole('navigation', { name: 'Article pages' }).getByRole('button', { name: 'Next' });
  await next.click();
  await expect(cards.first()).not.toHaveAttribute('href', first!);
  await next.click();
  await expect(cards).toHaveCount(4);
  await expect(next).toBeDisabled();
  await page.getByRole('button', { name: 'Industry guides' }).click();
  await expect(cards).toHaveCount(10);
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(cards.first()).toHaveAttribute('href', first!);
  await size.selectOption({ label: 'Show all' });
  await expect(cards).toHaveCount(100);
});

test('the library combines reading paths, search and interactive filters on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/blog');
  const count = page.getByRole('status');
  await expect(count).toHaveText('100 articles');
  await page.getByRole('button', { name: 'List view' }).click();
  await page.getByLabel('Reading path', { exact: true }).selectOption('From sales to a safe payment');
  await expect(count).toHaveText('5 articles');
  await page.getByRole('button', { name: 'Interactive only' }).click();
  await expect(count).toHaveText('2 articles');
  await page.getByRole('searchbox').fill('500k');
  await expect(count).toHaveText('1 article');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(count).toHaveText('100 articles');
  await page.getByRole('searchbox').fill('second location sales');
  await page.getByRole('link', { name: /opening a second location/i }).click();
  const sheet = page.locator('#worksheet');
  await expect(sheet.getByRole('status')).toContainText('-$4,000.00');
  await sheet.getByLabel('New site operating contribution').fill('14000');
  await expect(sheet.getByRole('status')).toContainText('$2,000.00');
  await sheet.getByRole('button', { name: 'Reset example' }).click();
  await expect(sheet.getByRole('status')).toContainText('-$4,000.00');
});

test('SBA inquiry carries the reader’s edited question and article source without sending email', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await page.route('https://**/*', route => route.abort());
  const payloads: Record<string, unknown>[] = [];
  await page.route('**/api/send-contact-email', route => {
    payloads.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true } });
  });
  await page.goto('/blog');
  await page.getByRole('searchbox').fill('SBA 7a conventional');
  await page.getByRole('link', { name: /SBA 7\(a\) vs. a conventional business loan/i }).click();
  await page.getByRole('button', { name: 'Ask about an SBA 7(a) loan' }).click();
  const dialog = page.getByRole('dialog', { name: 'Funding interest form' });
  const interest = dialog.getByRole('checkbox', { name: 'SBA 7(a) loan' });
  const message = dialog.getByLabel('Anything else we should know?');
  await expect(interest).toBeChecked();
  await expect(message).toHaveValue(/compare a conventional loan/);
  expect(await message.evaluate(field => field.scrollHeight <= field.clientHeight)).toBe(true);
  const edited = `${await message.inputValue()} We need a replacement washer.`;
  await message.fill(edited);
  await interest.uncheck();
  await expect(message).toHaveValue(edited);
  await interest.check();
  await dialog.getByLabel('First name').fill('Example');
  await dialog.getByLabel('Last name').fill('Owner');
  await dialog.getByLabel('Email').fill('example@example.com');
  await dialog.getByLabel('What is the money for?').selectOption('Buy equipment or vehicles');
  await dialog.getByLabel('How much funding do you need?').selectOption('$100k - $250k');
  await dialog.getByLabel('I already have business debt').check();
  expect(payloads).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Submit Funding Interest Form' }).click();
  await expect(dialog.getByText('Request received.')).toBeVisible();
  expect(payloads).toEqual([expect.objectContaining({
    services: ['SBA 7(a) loan'], message: edited, source: '/blog/sba-7a-vs-conventional-business-loan',
    loanPurpose: 'Buy equipment or vehicles', prefersPhoneCall: false,
  })]);
});

test('SBA guide defaults stay out of a general contact request', async ({ page }) => {
  await page.goto('/sba-7a-loans');
  await page.getByRole('button', { name: 'Discuss My SBA Request' }).click();
  const dialog = page.getByRole('dialog', { name: 'Funding interest form' });
  const interest = dialog.getByRole('checkbox', { name: 'SBA 7(a) loan' });
  await expect(interest).toBeChecked();
  await interest.uncheck();
  await expect(dialog.getByLabel('Anything else we should know?')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: 'Contact form', exact: true }).click();
  await expect(interest).not.toBeChecked();
  await expect(dialog.getByLabel('Anything else we should know?')).toHaveValue('');
});

test('a mobile reader can filter, reset and follow a worked example', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/blog');
  await page.getByRole('button', { name: 'Loan documents' }).click();
  await page.getByRole('searchbox').fill('oven');
  await page.getByRole('button', { name: 'Show all articles' }).click();
  await page.getByRole('searchbox').fill('bakery');
  await page.getByRole('link', { name: /how to calculate dscr/i }).click();
  await expect(page.locator('article h1')).toHaveText(/how to calculate dscr/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(page.locator('[data-article-cta]')).toHaveAttribute('href', '/cash-flow-analysis');
});

test('a reader can move from invoice aging to the cash cycle and test longer supplier terms', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/blog');
  await page.getByRole('searchbox').fill('receivable aging');
  await page.getByRole('link', { name: /how to build an accounts receivable aging/i }).click();
  const path = page.getByRole('navigation', { name: 'Reading path' });
  await path.getByRole('link', { name: /cash conversion cycle/i }).click();
  await expect(path.locator('[aria-current="page"]')).toContainText('Cash conversion cycle');
  const sheet = page.locator('#worksheet');
  await expect(sheet.getByRole('status')).toContainText('50.0 days');
  await sheet.getByLabel('Average trade payables ($)').fill('60000');
  await expect(sheet.getByRole('status')).toContainText('40.0 days');
  await expect(page.locator('article figure')).toContainText('50 days');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('the industry filter leads to an editable, resettable mobile calculator', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/blog');
  await page.getByRole('button', { name: 'Industry guides' }).click();
  await expect(page.getByRole('status')).toHaveText('10 articles');
  await page.getByRole('searchbox').fill('trucking');
  await page.getByRole('link', { name: /trucking cost per mile/i }).click();
  await page.getByRole('link', { name: 'Try the calculator' }).click();
  const calculator = page.locator('#worksheet');
  await calculator.getByLabel('Empty miles').fill('3000');
  await expect(calculator.getByRole('status')).toContainText('-$500');
  await calculator.getByLabel('Empty miles').fill('10000');
  await expect(calculator.getByRole('status')).toContainText('Total miles must exceed empty miles');
  await calculator.getByRole('button', { name: 'Reset example' }).click();
  await expect(calculator.getByRole('status')).toContainText('$2,000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
