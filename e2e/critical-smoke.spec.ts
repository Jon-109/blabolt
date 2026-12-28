import { expect, test } from '@playwright/test';

test('homepage renders the acquisition surface', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Business Lending Advocate/);
  await expect(page.locator('body')).toContainText(/Get lender-ready faster/i);
  await page.getByText('What is cash flow, and what does a DSCR of 1.25 mean?').click();
  await expect(page.getByText(/If you have \$5,000 available/)).toBeVisible();
  await page.getByRole('link', { name: /Step 3 .*Documents/ }).click();
  await expect(page.getByText('Know what lenders will ask for before you pay.')).toBeVisible({ timeout: 15000 });
});

test('sample workspace is interactive without modifying borrower drafts', async ({ page }) => {
  await page.goto('/');
  const tabs = page.getByRole('tablist', { name: 'Loan readiness workflow phases' });
  await expect(tabs.getByRole('tab')).toHaveCount(5);
  await expect(tabs.getByRole('tab', { name: /Documents/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('5 of 10 required documents complete').first()).toBeVisible();
  await tabs.getByRole('tab', { name: /Pre-Qualify/ }).click();
  await page.getByLabel('Business Name', { exact: true }).first().fill('Fictional Equipment');
  await tabs.getByRole('tab', { name: /Validate Cash Flow/ }).click();
  await expect(page.getByLabel('2025 Revenue', { exact: true })).toBeVisible();
  await expect(page.getByLabel('2025 Operating expenses', { exact: true })).toBeVisible();
  await expect(page.getByLabel('2025 Depreciation', { exact: true })).toHaveCount(0);
  await tabs.getByRole('tab', { name: /Cover Letter/ }).click();
  await expect(page.getByText('Editable lender-facing draft')).toBeVisible();
  await tabs.getByRole('tab', { name: /Deliver/ }).click();
  await expect(page.getByText('Demo next step:')).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('bla-borrower-readiness-draft-v1'))).toBeNull();
});

test('full demo uses the borrower workspace without reading or saving an account', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (/\/api\/(borrower-readiness|loan-packaging)\b/.test(request.url())) requests.push(request.url());
  });
  await page.goto('/loan-packaging-demo?phase=validate');
  const tabs = page.getByRole('tablist', { name: 'Loan readiness workflow phases' });
  await expect(page.getByLabel('2025 Depreciation', { exact: true })).toBeVisible();
  await page.getByLabel('2025 Revenue', { exact: true }).fill('1300000');
  await expect(page.getByText('Use-of-funds breakdown')).toHaveCount(0);
  await page.getByRole('button', { name: 'Generate My Analysis' }).click();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await tabs.getByRole('tab', { name: /Cover Letter/ }).click();
  await expect(page.getByRole('cell', { name: '$1,300,000' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '1.70×' })).toBeVisible();
  await page.getByRole('button', { name: /Loan plan/ }).first().click();
  await expect(page.getByText('Use-of-funds breakdown', { exact: true })).toBeVisible();
  await tabs.getByRole('tab', { name: /Pre-Qualify/ }).click();
  await expect(page.locator('input[value="Mesa Verde Equipment Co."]').first()).toBeVisible();
  await tabs.getByRole('tab', { name: /Documents/ }).click();
  await expect(page.getByText('Obtained from cash flow analysis.')).toBeVisible();
  await page.getByRole('button', { name: 'Simulate bulk upload' }).click();
  await expect(page.getByText(/Sample checklist updated/)).toBeVisible();
  await tabs.getByRole('tab', { name: /Cover Letter/ }).click();
  await tabs.getByRole('tab', { name: /Deliver/ }).click();
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => /readiness|cash-flow/.test(key)))).toEqual([]);
});

test('mobile workspace keeps draft actions on screen and the footer flush with the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/loan-packaging-demo?phase=cover-letter');
  const generate = page.getByRole('button', { name: 'Regenerate Draft' });
  await expect(generate).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Continue To Delivery' })).toBeInViewport();
  expect(await generate.evaluate(button => {
    const bar = button.closest('.sticky')!;
    return bar.scrollWidth <= bar.clientWidth && Math.abs(bar.getBoundingClientRect().bottom - innerHeight) < 1;
  })).toBe(true);
  const header = page.locator('header').filter({ hasText: 'Step 4' });
  await header.getByRole('button', { name: 'Collapse' }).click();
  await expect(page.getByText('Letter preview')).toBeHidden();
  await header.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('Letter preview')).toBeVisible();
});

test('quick DSCR calculator completes a real calculation', async ({ page }) => {
  const response = await page.goto('/cash-flow-analysis');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/DSCR Calculator/);

  const monthlyIncomeInput = page.locator('input[name="monthlyNetIncome"]:visible').first();
  await monthlyIncomeInput.scrollIntoViewIfNeeded();
  await monthlyIncomeInput.fill('10000.55');
  await expect(monthlyIncomeInput).toHaveValue('10,000.55');
  const loanAmountInput = page.locator('input[name="loanAmount"]:visible').first();
  await loanAmountInput.fill('100000.56');
  await expect(loanAmountInput).toHaveValue('100,000.56');
  await page.locator('#loanPurpose:visible').first().click();
  await page.getByRole('option', { name: /Working Capital/ }).click();
  await page.locator('#dscr-calc-btn-calculate:visible').first().click();

  await expect(page.getByText('DSCR Result').first()).toBeVisible();
  await expect(page.getByText('DSCR Score').first()).toBeVisible();
  let attempts = 0;
  await page.route('**/api/dscr-results/email', async route => {
    expect(route.request().postDataJSON()).toMatchObject({
      email: 'borrower@example.com',
      result: { monthlyNetIncome: 10000.55, loanPurpose: 'Working Capital' },
    });
    if (++attempts === 1) return route.abort();
    await route.fulfill({ json: { success: true } });
  });
  const send = page.getByRole('button', { name: 'Email My Result' });
  await page.getByPlaceholder('you@business.com').fill('borrower@example.com');
  await send.click();
  await expect(page.getByText(/could not confirm delivery/)).toBeVisible();
  await send.click();
  await expect(page.getByText('Your DSCR result is on its way.')).toBeVisible();
  await page.getByRole('button', { name: 'Start Free Bank-Level Analysis' }).first().click();
  await expect(page.getByRole('tab', { name: 'Bank-Level Analysis' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Quick Check' }).click();
  await expect(page.locator('input[name="loanAmount"]:visible').first()).toHaveValue('100,000.56');
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Quick Check' })).toHaveAttribute('aria-selected', 'true');
});


test('unified borrower workspace carries pre-qualification into validation and package previews', async ({ page }) => {
  const response = await page.goto('/loan-packaging');
  expect(response?.status()).toBe(200);

  await page.getByLabel('Your full name').fill('Jordan Smith');
  await page.getByPlaceholder('Acme Services LLC').fill('Summit Services LLC');
  await page.locator('#readiness-loan-purpose').selectOption('Equipment Purchase');
  await page.locator('#readiness-loan-amount').fill('150000.56');
  await page.getByLabel('I do not know my score').uncheck();
  await page.locator('#readiness-credit-score').fill('730');
  await page.locator('#readiness-business-start-date').fill('2020-01');
  await expect(page.getByText(/Operating history:/)).toBeVisible();
  await page.getByRole('button', { name: 'No', exact: true }).click();

  await expect(page.getByRole('tab', { name: /Step 2 Validate Cash Flow/ })).toBeVisible();
  await expect(page.getByText('Estimated DSCR')).toHaveCount(0);
  await expect(page.getByText('Estimated monthly payment', { exact: true })).toBeVisible();
  await expect(page.getByText('7%', { exact: true })).toBeVisible();
  await expect(page.getByText('60 months')).toBeVisible();
  await expect(page.getByText('Jordan Smith', { exact: true })).toBeVisible();
  await expect(page.getByText(/Recommended next step:/)).toBeVisible();

  await page.getByRole('tab', { name: /Step 2 Validate Cash Flow/ }).click();
  await expect(page.getByRole('heading', { name: /Choose how you want to validate the payment/ })).toBeVisible();
  await expect(page.getByText('Unlock the full package workflow only after the free steps make sense.')).toHaveCount(0);
  await page.getByRole('button', { name: /Bank-Level Cash-Flow Analysis/ }).click();
  await expect(page.getByRole('heading', { name: /Choose how you want to validate the payment/ })).toBeHidden();
  await expect(page.getByText('Unlock the full package workflow only after the free steps make sense.')).toBeVisible();
  await page.locator("[id='2024-revenue-bank']").fill('1234567.89');
  await expect(page.locator("[id='2024-revenue-bank']")).toHaveValue('$1,234,567.89');
  await expect(page.getByRole('tablist', { name: 'Bank-level analysis steps' })).toHaveCount(0);
  await page.getByLabel('No real estate debt').check();
  await page.getByLabel('No vehicle/equipment debt').check();
  await page.getByLabel('No credit card debt').check();
  await page.getByLabel('No line of credit debt').check();
  await page.getByLabel('No other debt').check();
  await expect(page.getByRole('button', { name: 'Add Real Estate', exact: true })).toHaveCount(0);
  await page.getByLabel('No real estate debt').uncheck();
  await expect(page.getByRole('button', { name: 'Add Real Estate', exact: true })).toBeVisible();
  await page.getByLabel('No real estate debt').check();
  await expect(page.locator('#bank-requested-amount')).toHaveCount(0);
  await page.getByRole('button', { name: 'Generate My Analysis' }).click();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await expect(page.getByText('Where to find it:')).toHaveCount(0);
  await expect(page.getByText('$1,234,567.89').first()).toBeVisible();

  const bankDraft = await page.evaluate(() => JSON.parse(window.localStorage.getItem('bank-level-cash-flow-draft-v1') ?? '{}'));
  expect(bankDraft.loanInfo?.requestedAmount).toBe('150000.56');
  expect(bankDraft.loanInfo?.loanPurpose).toBe('Equipment Purchase');
  expect(Object.values(bankDraft.noDebtCategories ?? {}).every(Boolean)).toBe(true);

  await page.locator('button').filter({ hasText: 'Documents' }).first().click();
  await expect(page.getByText('Know what lenders will ask for before you pay.')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Unlock the complete adaptive checklist')).toBeVisible();

  await page.locator('button').filter({ hasText: 'Deliver' }).first().click();
  await expect(page.getByText('Choose how you want lender outreach to work.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Guided Loan Packaging' })).toBeVisible();

  await page.getByRole('tab', { name: /Pre-Qualify/ }).first().click();
  await page.getByRole('button', { name: /I already know I qualify/ }).click();
  await expect(page.getByText('Know what lenders will ask for before you pay.')).toBeVisible({ timeout: 15000 });
  const readinessDraft = await page.evaluate(() => JSON.parse(window.localStorage.getItem('bla-borrower-readiness-draft-v1') ?? '{}'));
  expect(readinessDraft.input?.skipped).toBe(true);
});


test('anonymous continue keeps the draft and opens cash flow without requiring login', async ({ page }) => {
  const response = await page.goto('/loan-packaging');
  expect(response?.status()).toBe(200);

  await page.locator('#readiness-loan-purpose').selectOption('Working Capital');
  await page.locator('#readiness-loan-amount').fill('75000');
  await page.locator('#readiness-business-start-date').fill('2021-01');
  await page.getByRole('button', { name: 'No', exact: true }).click();

  await expect(page.getByRole('link', { name: /Check my free score at Experian/ })).toHaveAttribute('href', 'https://www.experian.com/credit/credit-score/');

  await page.getByLabel('Business street address (optional)').fill('12 Main Street');
  await page.getByRole('button', { name: 'Continue to Cash Flow' }).click();
  await expect(page).toHaveURL(/phase=validate/);
  const readinessDraft = await page.evaluate(() => JSON.parse(window.localStorage.getItem('bla-borrower-readiness-draft-v1') ?? '{}'));
  expect(readinessDraft.input?.businessAddress).toBe('12 Main Street');
  expect(readinessDraft.input?.loanPurpose).toBe('Working Capital');
  expect(readinessDraft.input?.loanAmount).toBe(75000);
  expect(readinessDraft.input?.businessStartDate).toBe('2021-01');
  expect(readinessDraft.input?.yearsInBusiness).toBeGreaterThan(4);
});

test('login page exposes sign-in and self-service signup modes', async ({ page }) => {
  const response = await page.goto('/login');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Sign In/);
  await expect(page.locator('#email')).toBeVisible();
  await expect(page.locator('#password')).toBeVisible();

  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByRole('button', { name: 'Create Account' })).toBeVisible();
  await expect(page.locator('#password')).toHaveAttribute('autocomplete', 'new-password');
});

test('checkout requires authentication before payment creation', async ({ page }) => {
  await page.goto('/checkout/templates_bundle');
  await page.waitForURL(/\/login\?redirectTo=/);
  await expect(page.getByText(/sign in before payment/i)).toBeVisible();
});

test('critical money and document APIs reject unauthenticated requests without server errors', async ({ request }) => {
  const checkoutResponse = await request.post('/api/create-checkout-session', {
    data: { productType: 'templates_bundle' },
  });
  expect(checkoutResponse.status()).toBe(401);

  const uploadResponse = await request.post('/api/loan-packaging/documents/upload', {
    multipart: {
      loanRequestId: '00000000-0000-0000-0000-000000000000',
      requirementKey: 'business_tax_return_year_1',
      file: {
        name: 'tax-return.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7\n'),
      },
    },
  });
  expect([401, 403]).toContain(uploadResponse.status());

  const dashboardResponse = await request.get('/api/loan-packaging/dashboard');
  expect([401, 403]).toContain(dashboardResponse.status());

  const readinessResponse = await request.get('/api/borrower-readiness');
  expect(readinessResponse.status()).toBe(401);

  const adminOptionsResponse = await request.get('/api/admin/client-options');
  expect(adminOptionsResponse.status()).toBe(401);

  const adminPreviewResponse = await request.get('/api/loan-packaging/dashboard?adminClientId=00000000-0000-0000-0000-000000000000');
  expect(adminPreviewResponse.status()).toBe(401);
});

test('stripe webhook rejects missing signatures before processing', async ({ request }) => {
  const response = await request.post('/api/stripe-webhook', {
    data: '{}',
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status()).toBe(400);
  expect(await response.text()).toContain('stripe-signature');
});
