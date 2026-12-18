import { expect, test } from '@playwright/test';

test('homepage renders the acquisition surface', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Business Lending Advocate/);
  await expect(page.locator('body')).toContainText(/Get lender-ready faster/i);
});

test('quick DSCR calculator completes a real calculation', async ({ page }) => {
  const response = await page.goto('/cash-flow-analysis');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/DSCR Calculator/);

  const monthlyIncomeInput = page.locator('input[name="monthlyNetIncome"]:visible').first();
  await monthlyIncomeInput.scrollIntoViewIfNeeded();
  await monthlyIncomeInput.fill('10000');
  await page.locator('input[name="loanAmount"]:visible').first().fill('100000');
  await page.locator('#loanPurpose:visible').first().click();
  await page.getByRole('option', { name: /Working Capital/ }).click();
  await page.locator('#dscr-calc-btn-calculate:visible').first().click();

  await expect(page.getByText('DSCR Result').first()).toBeVisible();
  await expect(page.getByText('DSCR Score').first()).toBeVisible();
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
});

test('stripe webhook rejects missing signatures before processing', async ({ request }) => {
  const response = await request.post('/api/stripe-webhook', {
    data: '{}',
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status()).toBe(400);
  expect(await response.text()).toContain('stripe-signature');
});
