import { expect, test } from '@playwright/test';

test('pending and linked clients stay in the workspace, including document editors', async ({ page }) => {
  const client = '00000000-0000-4000-8000-000000000003';
  const workspace = `/loan-packaging?adminClientId=${client}`;
  let pending = true;
  let attachments = 0;
  const debt = 'business_debt_summary';
  const template = { id: 'template', template_type: 'balance_sheet', form_data: { name: 'Fixture' } };
  await page.addInitScript(() => {
    localStorage.setItem('sb-example-auth-token', JSON.stringify({
      access_token: 'mock', refresh_token: 'mock', expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'fixture', email: 'admin@example.invalid', user_metadata: {} },
    }));
  });
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/api/access/me':
        return route.fulfill({ json: { isAdmin: true, canAccessLoanPackaging: true } });
      case '/api/borrower-readiness':
        return route.fulfill({ json: { profile: { input: { businessName: 'Fixture' } } } });
      case `/api/admin/clients/${client}/template`:
        return route.fulfill({ json: { submissions: [template] } });
      case '/api/loan-packaging/documents':
        expect(url.searchParams.get('adminClientId')).toBe(client);
        expect(route.request().postDataJSON()).toEqual({ loanRequestId: 'loan', analysisId: 'report' });
        attachments++;
        return route.fulfill({ json: { changed: true } });
      case '/api/loan-packaging/dashboard':
        return route.fulfill({ json: pending ? { pendingAccount: true } : {
          sharedProfile: {}, loanRequest: { id: 'loan', status: 'in_progress', service_type: 'loan_packaging' },
          cashFlowWorkspacePrefill: { id: 'report', debtScheduleVersion: 'version', debts: { reportGenerated: true, entries: [] } },
          requirements: [
            { requirement_key: debt, display_name: 'Business Debt Summary', template_key: debt },
            { requirement_key: 'balance_sheet', display_name: 'Balance Sheet', template_key: 'balance_sheet' },
            ...[1, 2].map(n => ({ requirement_key: `personal_tax_return_year_${n}`, slot_context: { target_year: 2026 - n } })),
            ...['', '_2', '_3'].map(n => ({ requirement_key: `additional_supporting_documents${n}` })),
          ],
          documents: attachments ? [{ requirement_key: debt, status: 'generated', file_path: 'debt.pdf', metadata: { cash_flow_debt_version: 'version' } }] : [],
          templateSubmissions: [], legacyTemplateSubmissions: [template],
          progress: { completedRequired: 0, totalRequired: 0, percentage: 0 },
        } });
      default: return route.fulfill({ json: {} });
    }
  });
  await page.goto(`${workspace}&phase=prequalify`);
  await expect(page.getByRole('tab', { name: /Step 1/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: /Step 2/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save Client Readiness' })).toBeVisible();
  pending = false;
  await page.goto(`${workspace}&phase=documents`);
  await expect(page.getByText('Obtained from cash flow analysis.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Additional Supporting Documents' })).toHaveCount(1);
  await expect(page.getByLabel('Add files', { exact: true })).toHaveAttribute('multiple', '');
  const returns = page.getByRole('heading', { name: 'Personal Tax Returns' }).locator('../..');
  await expect(returns.getByText('Upload 2025')).toBeVisible();
  await expect(returns.getByText('Upload 2024')).toBeVisible();
  await page.getByRole('button', { name: 'Continue Template' }).click();
  await expect(page.frameLocator('iframe[title="Balance Sheet"]').locator('textarea')).toBeVisible();
  await expect(page).toHaveURL(/phase=documents/);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'View or edit debts' }).click();
  await expect(page.getByRole('button', { name: 'Edit debts', exact: true })).toBeVisible();
  expect(attachments).toBe(1);
});

test('admin actions, client switching and isolated draft saves', async ({ page }) => {
  const clients = ['Avery', 'Riley'].map((fullName, index) => ({
    id: `00000000-0000-4000-8000-00000000000${index}`,
    fullName, businessName: `${fullName} Services`, email: `${fullName}@example.invalid`,
    services: [], grantedTemplateTypes: [], hasAccount: true, lastUpdate: '2026-01-01',
  }));
  const writes: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const client = clients.find((row) => row.id === url.searchParams.get('adminClientId'));
    if (req.method() !== 'GET') writes.push(url.pathname + url.search);
    switch (url.pathname) {
      case '/api/access/me':
        return route.fulfill({ json: { isAuthenticated: true, isAdmin: true, canAccessLoanPackaging: true, canAccessTemplates: true } });
      case '/api/admin/dashboard': return route.fulfill({ json: { kpis: {} } });
      case '/api/admin/client-options':
      case '/api/admin/clients': return route.fulfill({ json: { clients } });
      case '/api/loan-packaging/dashboard':
        return route.fulfill({ json: {
          cashFlowSummary: { years: [{label: '2025', ebitda: 94000, dscr: 1.42}] },
          sharedProfile: {}, loanRequest: { id: 'loan', status: 'submitted', service_type: 'loan_packaging' }, requirements: [{ requirement_key: 'tax', display_name: 'Tax return', required: true }], documents: [], templateSubmissions: [],
          legacyTemplateSubmissions: [], progress: { completedRequired: 0, totalRequired: 0, percentage: 0 },
          cashFlowWorkspacePrefill: {
            id: 'draft', status: 'submitted', loan_purpose: 'Equipment Purchase', desired_amount: 250000,
            financials: { year2025: { input: { revenue: '94000' } } },
          },
        } });
      case '/api/loan-packaging/business-research':
        return route.fulfill({ json: {
          suggestions: { employeeCount: '51', industry: 'Equipment maintenance' },
          sources: [{ url: 'https://example.invalid/', title: 'Sample public source' }],
        } });
      case '/api/borrower-readiness':
        return route.fulfill({ json: { profile: { input: req.method() === 'POST' ? req.postDataJSON() : {
          businessAddress: '12 Main Street', firstName: client?.fullName, businessName: client?.businessName, loanPurpose: 'Equipment Purchase',
          loanAmount: 250000, creditScoreKnown: false, monthlyNetIncome: 2500, currentMonthlyDebtService: 3200,
        } } } });
      default: return route.fulfill({ json: {} });
    }
  });
  // Only the Playwright server's dummy Supabase project uses this mock.
  await page.addInitScript(() => {
    localStorage.setItem('sb-example-auth-token', JSON.stringify({
      access_token: 'mock', refresh_token: 'mock', expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'fixture', email: 'admin@example.invalid', user_metadata: {} },
    }));
    localStorage.setItem('bla-borrower-readiness-draft-v1', JSON.stringify({ input: { firstName: 'Personal' } }));
  });
  await page.goto('/admin');
  await page.getByRole('button', { name: 'More', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Grant Packaging' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByText('Avery', { exact: true }).click();
  await expect(page.getByLabel('Your full name')).toHaveValue('Avery');
  await expect(page.getByText('Estimated monthly payment', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue to Cash Flow' }).click();
  await expect(page).toHaveURL(/phase=validate/);
  expect(writes).toContain(`/api/borrower-readiness?adminClientId=${clients[0]!.id}`);
  await expect(page.getByText('Your cash-flow analysis is ready.')).toBeVisible();
  const estimate = page.getByText(/Estimated loan amount at 1.25/).locator('..');
  await expect(estimate).toBeVisible();
  expect(await estimate.evaluate((card) => card.scrollWidth <= card.clientWidth)).toBe(true);
  await expect(page.getByText(/pro forma/i)).toHaveCount(0);
  await expect(page.locator("[id='2024-revenue-bank']")).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit financials and debts' }).click();
  await page.locator("[id='2024-revenue-bank']").fill('200000');
  await page.getByLabel('No real estate debt').check();
  await expect(page.getByLabel('No real estate debt')).toBeChecked();
  await page.getByRole('button', { name: 'Save client analysis' }).click();
  await expect.poll(() => writes).toContain(`/api/admin/clients/${clients[0]!.id}`);
  await page.getByRole('tab', { name: /Step 3 Documents/ }).click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByText('Skip this document')).toBeVisible();
  await page.getByRole('tab', { name: /Step 4 Cover Letter/ }).click();
  await expect(page.getByText('Live outline')).toBeVisible();
  await expect(page.getByText('12 Main Street')).toBeVisible();
  await expect(page.getByText(/To whom it may concern:/)).toBeVisible();
  await expect(page.getByRole('cell', { name: '1.42×' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Revise with AI' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Generate Draft' })).toBeEnabled();
  const employees = page.getByRole('spinbutton', { name: /How many employees/ });
  await employees.fill('12');
  await page.getByRole('button', { name: 'Research + Pre-Fill Answers' }).click();
  await expect(page.getByRole('link', { name: 'Sample public source' })).toBeVisible();
  await expect(page.locator('input[value="Equipment maintenance"]')).toBeVisible();
  await expect(employees).toHaveValue('12');
  expect(writes).toContain(`/api/loan-packaging/business-research?adminClientId=${clients[0]!.id}`);
  await page.getByRole('tab', { name: /Step 5/ }).click();
  await expect(page.getByText('Create Lender Access Link')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Build & Download ZIP' })).toBeEnabled();
  await page.getByRole('button', { name: 'Open documents', exact: true }).click();
  await expect(page).toHaveURL(/phase=documents/);
  await page.getByRole('button', { name: 'Preview a client workspace' }).click();
  await page.getByRole('button', { name: /Riley Services/ }).click();
  await expect(page.getByLabel('Your full name')).toHaveValue('Riley');
  await page.getByRole('button', { name: 'Add Client', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /invitation email/ })).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('bank-level-cash-flow-draft-v1'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('bla-borrower-readiness-draft-v1'))).toContain('Personal');
  expect(errors).toEqual([]);
});
