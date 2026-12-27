import { industryArticles } from './industry-articles';
import { getWorksheet, type WorksheetId } from './industry-worksheets';
import { lendingArticles } from './lending-articles';
import { borrowerArticles, readingPaths as borrowerPaths } from './borrower-articles';
import { fieldbookPaths, fieldbookPosts } from './fieldbook';

export const readingPaths = [...fieldbookPaths, ...borrowerPaths];

export const origin = 'https://www.businesslendingadvocate.com';

type Reference = readonly [label: string, href: string];
export interface PostSummary {
  slug: string;
  title: string;
  description: string;
  topic: string;
  date: string;
  image: string;
  minutes: number;
  keywords: string;
  worksheet?: WorksheetId;
  path?: string;
  interactive?: boolean;
}

export interface Article extends Omit<PostSummary, 'minutes' | 'keywords'> {
  banker?: string;
  sbaQuestion?: string;
  letter?: string[];
  seoTitle: string;
  alt: string;
  answer: string;
  sections: [heading: string, ...paragraphs: string[]][];
  chart: { title: string; rows: [string, number][]; ratio?: boolean; unit?: 'days' | 'sq ft'; note: string; operation?: '+' | '-' };
  sources: Reference[];
  guide: Reference;
  action: [heading: string, explanation: string, label: string, href: string];
  related: string[];
}

export const originalPost: PostSummary = {
  slug: 'how-to-make-your-business-loan-ready-5-mistakes',
  title: 'How to make your business loan-ready: 5 mistakes to avoid',
  description: 'Catch mixed finances, missing records and lender-fit problems before you submit an application.',
  topic: 'Loan documents', date: '2025-06-03', image: '/images/business-loan-readiness-cover.png',
  minutes: 4, keywords: 'denial rejection credit application checklist',
};

export function summary(post: Article): PostSummary {
  const { slug, title, description, image, date, topic, sections } = post;
  const text = [...sections.flat(), post.banker, ...(post.letter ?? [])].join(' ');
  return {
    slug, title, description, image, date, topic, worksheet: post.worksheet,
    path: readingPaths.find(path => path.slugs.includes(slug))?.title,
    interactive: Boolean(post.worksheet || post.chart.operation),
    minutes: Math.ceil((text + ' ' + post.answer + ' ' + post.chart.note).split(/\s+/).length / 200),
    keywords: [post.seoTitle, post.alt, post.answer, post.guide[0], post.chart.title, post.worksheet && getWorksheet(post.worksheet).title, ...sections.map(([heading]) => heading)].join(' '),
  };
}

const finances = ['SBA: Managing business finances', 'https://www.sba.gov/counseling/manage-your-business/#manage-your-finances'] as const;
const loans = ['SBA: Comparing loan options and lender terms', 'https://www.sba.gov/loans/'] as const;
const sevenA = ['SBA: 7(a) loan uses and repayment', 'https://www.sba.gov/loans/7a-loans/'] as const;
const records = ['IRS: Recordkeeping for small businesses', 'https://www.irs.gov/businesses/small-businesses-self-employed/recordkeeping'] as const;
const planning = 'https://www.sba.gov/counseling/plan-your-business/';
const plan = ['SBA: Business plans and financial projections', `${planning}#business-plan`] as const;
const breakEven = ['SBA: Calculating a break-even point', `${planning}#breakeven-point`] as const;
const dscr = 'how-to-calculate-dscr';
const forecast = '13-week-cash-flow-forecast';
const schedule = 'business-debt-schedule-example';
const project = 'sources-and-uses-of-funds-example';
const personal = 'sba-form-413-personal-financial-statement';
const equipment = 'equipment-financing-break-even';
const line = 'business-line-of-credit-borrowing-base';
const refinance = 'business-loan-refinance-cost';
const acquisition = 'business-acquisition-seller-add-backs';
const deposits = 'bank-deposits-vs-revenue';

function article(art: string, data: Omit<Article, 'image' | 'date'>): Article {
  return { ...data, date: '2026-12-27', image: `/images/articles/${art}.png` };
}

export const articles: Article[] = [
  ...fieldbookPosts,
  ...borrowerArticles,
  ...lendingArticles,
  ...industryArticles,
  article('bakery', {
    slug: dscr, topic: 'Cash flow', seoTitle: 'How to Calculate DSCR for a Business Loan',
    title: 'How to calculate DSCR before taking on a business loan',
    description: 'A bakery can cover its new oven payment in an average month. See why a 20% dip in available cash changes the decision.',
    alt: 'Bakery example: $5,000 available for $4,000 in monthly debt payments gives 1.25x coverage.',
    answer: 'Divide cash available for debt service by required principal and interest for the same period. At 1.25x, a business has $1.25 available for every $1 due. That extra quarter is not a guarantee of approval.',
    sections: [
      ['Start with the right cash figure',
        'Maple Street Bakery sells $42,000 a month. Its owner wants a second oven. Dividing sales by the loan payment would tell her almost nothing: flour, wages, rent and utilities all have a claim on those sales.',
        'For a first pass, she averages twelve months of customer collections and subtracts cash operating costs, a realistic allowance for owner pay, cash taxes and routine equipment replacement. That leaves $5,000 a month before debt payments. Opening bank balances and loan proceeds stay out. This is a planning estimate, not a prescribed underwriting formula.',
        'A bank may start with tax returns or adjusted earnings instead. Ask which expenses it adds back and whether it includes personal obligations or related companies. If you start with profit after interest, reconcile interest before counting the full payment below. Otherwise you may charge the business twice for the same interest.'],
      ['Calculate coverage with the new loan',
        'The bakery pays $2,200 on a build-out loan and $800 on a van. Today its debt service coverage ratio (DSCR) is $5,000 divided by $3,000, or 1.67x. The proposed oven adds $1,000. The new ratio is $5,000 divided by $4,000, or 1.25x.',
        'Check the calculation annually: $60,000 divided by $48,000 gives the same result if payments and cash flow stay level. A balloon payment, seasonal installment or rate reset breaks that shortcut. In that case, list the amounts actually due in each month.'],
      ['Find the month that breaks the plan',
        'In a quiet month the bakery has $4,000 available. The oven takes coverage to 1.00x and leaves nothing after scheduled payments. At $3,600 the business needs $400 from reserves. A decline of 20% in available cash is not the same as a 20% decline in sales: fixed costs can make the cash drop much faster.',
        'Put the slowest three months side by side. Carry each ending bank balance into the next month and mark payroll dates. A business that recovers in April can still miss a payment in February.'],
      ['Work backward to a payment ceiling',
        'Suppose the owner wants 1.30x coverage for her own planning. Divide $5,000 by 1.30 and subtract $3,000 of existing payments. That leaves about $846 a month for the oven, $154 below the quote. If the answer is negative, there is no additional payment room under that scenario.',
        'She can ask for a smaller oven quote, delay until the van is paid off or document orders the new oven would serve. She should compare each choice against the same slow months, not count extra sales before customers have committed.'],
    ],
    chart: { title: 'Maple Street Bakery / monthly coverage', ratio: true, rows: [['Existing loans', 1.67], ['With the oven', 1.25], ['With oven, 20% less cash', 1]], note: 'The oven uses half of the original $2,000 monthly cushion. In the slow case it uses all of it.' },
    sources: [['Bank of America: How a lender calculates DSCR', 'https://business.bankofamerica.com/en/resources/debt-service-coverage-ratio-video'], sevenA], guide: ['Equipment financing guide', '/loan-guides/equipment-purchase'],
    action: ['What payment fits your numbers?', 'Run a base case and a slow month with the same proposed payment. Compare the cushion, not just the ratio.', 'Try the free DSCR calculator', '/cash-flow-analysis'],
    related: [forecast, equipment, 'restaurant-prime-cost-calculator', 'global-cash-flow-analysis-example'],
  }),
  article('flowers', {
    slug: forecast, topic: 'Cash flow', seoTitle: '13-Week Cash Flow Forecast Example',
    title: 'How to build a 13-week cash flow forecast, one Friday at a time',
    description: 'A florist has a profitable wedding order and a payroll problem. Build a weekly forecast that shows the gap before the flowers arrive.',
    alt: 'Flower shop cash forecast: a $6,000 minimum balance and $2,000 low point leave a $4,000 gap.',
    answer: 'Use one column per week. Start with spendable cash, add receipts expected to clear, then subtract payments due. Carry the ending balance forward for 13 weeks. The largest shortfall below your cash floor is the gap to investigate.',
    sections: [
      ['Build a calendar, not a sales budget',
        'Friday morning, Fern & Finch has $12,000 available after outstanding checks. The shop has already collected a wedding deposit. It belongs in that opening balance, not in next week’s receipts. The couple owes another $9,000 after the event.',
        'Label 13 columns with actual week-ending dates. Under receipts, separate card settlements, cash sales and named invoices. Under payments, separate payroll, supplier orders, rent, taxes, debt payments and owner withdrawals. Put each amount in the week money is likely to move, not the invoice week.',
        'Keep an unfinanced closing balance above any new borrowing. Put proposed draws and repayments on separate rows below it. Otherwise a line of credit can hide the shortage you are trying to measure.'],
      ['Follow the first three Fridays',
        'Week one: $12,000 opening cash plus $4,000 of receipts minus $7,000 of payments leaves $9,000. Week two: another $3,000 comes in, but $10,000 goes out for flowers and payroll. The shop closes at $2,000.',
        'Week three: the $9,000 wedding balance clears alongside $3,000 of everyday sales. After $6,000 of bills the shop has $8,000. Over three weeks it never goes negative. Why worry? The owner keeps $6,000 available for an upcoming payroll run. Week two breaches that floor by $4,000.'],
      ['Move one receipt, not every assumption',
        'Copy the forecast and move the wedding balance to week four. Week three now starts at $2,000, collects $3,000 and spends $6,000. The result is negative $1,000, or $7,000 below the floor. That single late customer increases the peak need by $3,000.',
        'Try a different contract on the next order: collect $4,000 of the final balance before placing the flower order. Move it from week three to week two; do not add it twice. The base case now closes week two at $6,000. Check refund obligations before treating deposits as spendable.'],
      ['Make the forecast useful every week',
        'Replace week one estimates with cleared transactions, explain the largest misses and add week fourteen. Mark each miss as timing or amount. A late check moves forward; a canceled order disappears, and you need to revisit any associated costs.',
        'Check daily balances around payroll if payments leave Monday and receipts arrive Friday. Before asking for credit, extend the forecast through repayment. If the balance never rebuilds, review pricing and recurring costs before assuming a short-term line will solve it.'],
    ],
    chart: { title: 'Friday cash before new financing', rows: [['Opening cash', 12000], ['Week 1', 9000], ['Week 2', 2000], ['Week 3', 8000]], note: 'The owner’s $6,000 floor is a planning choice. At the low point, $6,000 minus $2,000 gives a $4,000 funding gap.' },
    sources: [plan, finances], guide: ['Working capital loan guide', '/loan-guides/working-capital'],
    action: ['Show a lender when the gap closes', 'Use the loan packaging demo to see where your forecast, supporting statements and repayment explanation fit together.', 'Explore the packaging demo', '/loan-packaging-demo'],
    related: [line, deposits, 'seasonal-line-of-credit-landscaping', 'cash-conversion-cycle-calculator'],
  }),
  article('truck', {
    slug: schedule, topic: 'Loan documents', seoTitle: 'Business Debt Schedule: Worked Example',
    title: 'A business debt schedule that matches your bank statements',
    description: 'Turn a truck loan, a credit line and a weekly debit into a lender-ready schedule. Spot the $2,000 annual error in a four-week month.',
    alt: 'Contractor truck and debt schedule showing $42,000 in annual payments, or $3,500 a month on average.',
    answer: 'A debt schedule lists what the business owes, when each obligation ends and how much cash it consumes. The balance sheet gives you the starting balances. Contracts and recent statements give you the payments.',
    sections: [
      ['Use one date and one row per obligation',
        'Cedar Electric closes its books on September 30. The owner downloads the same month’s statements, then checks the next statement for payments in transit. Using today’s online balance beside a September balance sheet would manufacture a difference.',
        'Build columns for creditor, borrower, last four account digits, original amount or limit, outstanding principal, interest terms, scheduled payment, frequency, maturity and collateral. Add a notes column for guarantees, balloons, proposed payoffs and the statement filename. Keep full account numbers out of ordinary email.',
        'Start with the liability accounts. Then scan three months of bank transactions for automatic debits, card payments, leases and advances. Ask the lender how it wants leases, shareholder notes and contingent guarantees shown. List them separately rather than ignoring them or automatically counting them twice.'],
      ['Convert weekly payments correctly',
        'The truck balance is $28,000 with $1,200 due monthly. A $20,000 line has $8,000 drawn and a current $133.33 interest payment. A separate installment contract has $24,000 outstanding and requires $500 each Friday. Assume 52 payments over the coming year.',
        'The weekly obligation costs $26,000 per year, or $2,166.67 per average month. Using four Fridays every month gives $24,000 per year. That misses four withdrawals. Total estimated monthly service is $1,200 plus $133.33 plus $2,166.67, or $3,500.'],
      ['Reconcile principal separately from payments',
        'Outstanding balances total $60,000: $28,000 plus $8,000 plus $24,000. The unused $12,000 line capacity does not belong in principal owed. If the balance sheet shows $54,000 in long-term loans, look for a $6,000 current portion before assuming something is missing.',
        'For each loan, take beginning principal, add draws and subtract principal paid. A $1,200 truck payment with $180 interest lowers principal by $1,020, not $1,200. Match the result to the lender statement. Document any timing difference rather than forcing a balancing entry.'],
      ['Show what changes after closing',
        'In a five-Friday month the weekly debit is $2,500. The line can also reprice or mature. Keep the payment calendar beside the average and flag any principal due at renewal. Request a payoff quote if refinancing: the payoff may include interest and fees beyond principal.',
        'Keep the original row visible and mark it “to be paid at closing.” Create a second total with that payment removed and the replacement payment added. That lets a reviewer reproduce both today’s debt service and the proposed amount.'],
    ],
    chart: { title: 'Cedar Electric / estimated annual payments', rows: [['Weekly installment contract', 26000], ['Truck loan', 14400], ['Line interest, rounded', 1600]], note: 'About $42,000 per year before a possible line payoff. This holds the draw and rate constant; use actual due dates for cash planning.' },
    sources: [records, finances], guide: ['Debt consolidation and refinancing guide', '/loan-guides/debt-refinance-consolidation'],
    action: ['Build your own debt schedule', 'See the fields in the business debt summary template, then gather statements for every row before entering balances.', 'View the debt summary template', '/services/templates/business-debt-summary'],
    related: [refinance, dscr, 'construction-wip-report-example'],
  }),
  article('coffee', {
    slug: project, topic: 'Loan documents', seoTitle: 'Sources and Uses of Funds Example',
    title: 'How to write a use-of-funds statement for a business loan',
    description: 'A coffee shop needs $120,000 to open a second counter. See how to document each cost, owner contribution and loan dollar.',
    alt: 'Coffee shop project: $120,000 total cost less $30,000 from the owner leaves a $90,000 request.',
    answer: 'List everything the project will cost under uses. Under sources, list who will pay for it. The two totals must match. The loan request is the part of the project that other confirmed sources do not cover.',
    sections: [
      ['Start with the project, not a round number',
        'Second Cupboard wants a walk-up coffee counter. Its initial request says “$100,000 for expansion.” A lender cannot tell whether that covers construction, a year of losses or an espresso machine. The owner replaces the sentence with a one-page budget.',
        'Give each use five fields: description, amount, evidence, due date and proposed funding source. Flag costs already paid. A quote estimates a cost; a receipt documents what was paid. A bank transaction helps show who paid it. Keep the three distinct.',
        'Check whether equipment quotes include sales tax, installation and freight. Confirm whether the contractor or equipment vendor supplies plumbing. A duplicated $4,000 connection can distort a small project as much as an omitted permit.'],
      ['Balance the two sides',
        'Uses: $52,000 for build-out, $36,000 for equipment delivered and installed, $6,000 for permits and deposits, $8,000 for opening inventory and $18,000 for operating cash. Total: $120,000. The operating cash estimate comes from a startup forecast showing a $14,000 low-point deficit plus a $4,000 reserve.',
        'Sources: $30,000 owner cash plus a requested $90,000 term loan. Total: $120,000. The owner is contributing 25% in this example. That is arithmetic, not a required percentage for a particular program. Confirm eligible uses and contribution rules before committing funds.'],
      ['Separate money spent from money still due',
        'The owner already paid a $10,000 contractor deposit from the planned $30,000 contribution. Leave the full $52,000 contract in total project uses. Mark $10,000 as paid and show $42,000 remaining. Across the project, $110,000 remains to be paid from $20,000 remaining owner cash and $90,000 requested financing.',
        'Do not add the deposit as a second use or assume the lender will reimburse it. Send proof of payment through the lender’s secure channel and ask whether the expenditure counts toward the contribution. Check when funds can actually be drawn relative to vendor deadlines.'],
      ['Write the explanation a reviewer needs',
        'Try this: “We request $90,000 toward a $120,000 second counter. The owner will fund $30,000, including a documented $10,000 deposit. The attached forecast shows the first location supporting payments during the opening period.” Only make that last claim if the numbers support it.',
        'If construction rises by 10%, another $5,200 is needed. Name the backup source or the work you can defer. Refresh the forecast if a delay also adds rent before opening. A balanced budget alone does not prove repayment capacity.'],
    ],
    chart: { title: 'Where the $120,000 goes', rows: [['Build-out', 52000], ['Equipment', 36000], ['Operating cash', 18000], ['Inventory', 8000], ['Permits and deposits', 6000]], note: 'The two largest quotes account for $88,000. Confirm scope and expiration dates on both before finalizing the request.' },
    sources: [['SBA: Calculate startup costs', `${planning}#startup-costs`], sevenA], guide: ['Expansion and new location guide', '/loan-guides/business-expansion-new-location'],
    action: ['Turn the budget into a loan package', 'Compare self-directed preparation and lender outreach support for organizing quotes, financial statements and a funding narrative.', 'Compare loan services', '/loan-services'],
    related: [forecast, personal, 'tenant-improvement-allowance-calculator', 'business-loan-cover-letter-example'],
  }),
  article('house', {
    slug: personal, topic: 'Loan documents', seoTitle: 'SBA Form 413: Personal Financial Statement',
    sbaQuestion: 'Which personal financial records should I prepare for my request?',
    title: 'SBA Form 413: how to prepare a personal financial statement',
    description: 'Follow a studio owner from mortgage statement to net worth. Learn where home equity gets counted twice and why net worth differs from cash.',
    alt: 'Home and mortgage illustration: $420,000 in assets minus $260,000 in liabilities equals $160,000 net worth.',
    answer: 'SBA Form 413 is a snapshot of personal finances. Start with assets and liabilities as of one date, calculate net worth and reconcile the details to supporting records. Use the current official instructions for your program.',
    sections: [
      ['Confirm who needs to complete the form',
        'A design studio owner, Jo, receives a request for a personal financial statement. Before entering anything, Jo asks the lender which owners or guarantors must provide one, which version it accepts and how recent the figures must be. Different programs and ownership situations can have different instructions.',
        'Download the form from the SBA link below or use the version the lender specifies. Read its certifications, instructions for jointly held property and signature requirements. Do not assume that splitting every joint balance in half is the right treatment.',
        'Choose an as-of date. Gather bank and brokerage statements, retirement balances, real estate value support, mortgage statements, vehicle values, loan balances and other obligations. Record the source and date beside each estimate in a private worksheet.'],
      ['Calculate net worth without double counting',
        'In a simplified example, Jo owns a home worth $360,000, has $20,000 in cash, $25,000 in retirement savings and a $15,000 vehicle. Total assets are $420,000. A $250,000 mortgage, $8,000 auto balance and $2,000 credit card balance bring liabilities to $260,000.',
        'Net worth is $160,000. Cross-check: liabilities plus net worth must equal assets. Home equity alone is $110,000. If Jo reports only $110,000 as the home value and also lists the mortgage, the calculation subtracts the same mortgage twice.'],
      ['Keep cash, income and guarantees separate',
        'Only $20,000 in this example is bank cash. A home may take months to sell. A retirement withdrawal may have tax consequences or restrictions. A $160,000 net worth figure says little about whether Jo can contribute $30,000 next week.',
        'An annual salary is a flow over time, not another asset to add to the bank balance. Likewise, a guarantee of a company loan may be a contingent obligation rather than a monthly personal debt. Read the contingent liability questions and disclose obligations as directed, even if the company currently makes every payment.',
        'This example isolates a few household items. On an actual statement, address business interests, other assets, unpaid taxes and any additional required schedules. Ask how to support private-company values rather than substituting gross annual sales.'],
      ['Review before signing or uploading',
        'Match the real estate detail to the front-page totals. Compare note balances to statements, not original amounts, and check that monthly payments did not land in balance fields. Explain unusual changes since the last statement with dated evidence.',
        'Use the designated secure portal for sensitive records. A preparation worksheet is not a signed SBA form. Confirm all required signatures and dates on the version the lender will accept and retain a secure copy.'],
    ],
    chart: { title: 'Jo’s personal balance sheet', rows: [['Assets', 420000], ['Liabilities', 260000], ['Net worth', 160000], ['Bank cash included in assets', 20000]], note: 'These bars compare amounts; do not add them. Cash is one part of assets, and net worth is the difference between assets and liabilities.' },
    sources: [['SBA: Official Form 413 and instructions', 'https://www.sba.gov/document/sba-form-413-personal-financial-statement/'], sevenA], guide: ['SBA 7(a) guide for borrowers', '/sba-7a-loans'],
    action: ['Organize balances before you sign', 'Preview our personal financial statement template as a preparation aid. Follow your lender’s instructions for the final submission.', 'View the personal statement template', '/services/templates/personal-financial-statement'],
    related: [schedule, project, 'franchise-fees-break-even-calculator', 'sba-7a-loan-document-checklist'],
  }),
  article('garage', {
    slug: equipment, topic: 'Financing decisions', seoTitle: 'Equipment Financing Break-Even Calculator Example',
    title: 'Will new equipment pay for itself? A break-even test',
    description: 'An auto shop is considering a second lift. Calculate how many extra repairs it needs each month and what happens if the lift sits idle.',
    alt: 'Auto lift example: $1,800 in new monthly costs requires 12 extra repairs at $150 contribution each.',
    answer: 'Divide the new monthly cash commitments by the extra cash contribution per job. Round up to a whole job. Then check whether you have the labor, demand and working capital to deliver that many additional jobs.',
    sections: [
      ['Price the lift in working condition',
        'North Bay Auto gets a $40,000 quote for a vehicle lift. Freight, installation, electrical work and inspection add $8,000. The owner expects to pay $8,000 in cash and finance $40,000. A dealer illustration shows a $1,250 monthly payment.',
        'Before modeling sales, ask whether the quote includes taxes, documentation fees, an end-of-term purchase payment or a deposit. Check how long the lift is likely to last and whether a landlord must approve the installation. A lift that cannot be installed has no earning power.',
        'New insurance, service and inspection reserves total $550 a month. Combined with the payment, that is $1,800 of cash commitments. Existing rent stays out of this incremental test because the shop pays it either way. Include any additional space the lift actually requires.'],
      ['Use contribution per repair, not the ticket price',
        'An average extra repair brings in $420. Parts cost $190, incremental labor costs $65 and payment fees and supplies cost $15. That leaves $150 to cover fixed commitments. Dividing $1,800 by $150 gives 12 additional repairs per month.',
        'At 12 repairs the shop collects $5,040, yet none of the extra contribution remains after the new commitments. Dividing $1,800 by the $420 ticket would suggest five repairs. Five actually contribute just $750, leaving a $1,050 shortfall.'],
      ['Test the real bottleneck',
        'The owner checks six weeks of declined appointments. Some customers needed a lift, but others needed a technician who was already booked. If each extra repair takes two technician hours, 12 repairs require 24 free hours. An empty bay does not create those hours.',
        'At 16 genuinely new jobs, the shop has $600 left each month. If a parts increase cuts contribution to $125, break-even becomes 14.4 jobs, rounded up to 15. At 16 jobs only $200 remains. If overtime is necessary, repeat the calculation with the overtime cost.'],
      ['Decide how much ramp-up you can fund',
        'Suppose the shop adds six repairs in month one, ten in month two and sixteen in month three. Monthly results after the new commitments are negative $900, negative $300 and positive $600. The deepest cumulative gap is $1,200, in addition to the initial $8,000 cash investment.',
        'This is cash break-even, not accounting profit or a full investment return. Compare the total payments, resale value and after-tax alternatives with an accountant. Show the lender both the incremental repair economics and the whole shop’s ability to pay if extra work is delayed.'],
    ],
    chart: { title: 'Contribution before the $1,800 monthly commitment', rows: [['8 extra repairs', 1200], ['12 extra repairs', 1800], ['16 extra repairs', 2400]], note: 'At eight repairs the existing business must supply $600. At sixteen repairs the new lift contributes $600 after its own monthly costs.' },
    sources: [breakEven, ['SBA: Buying assets and equipment', 'https://www.sba.gov/counseling/manage-your-business/#buy-assets-and-equip']], guide: ['Equipment purchase loan guide', '/loan-guides/equipment-purchase'],
    action: ['Replace the dealer estimate', 'Compare estimated monthly payments for two terms, then divide the difference by your contribution per job.', 'Calculate a loan payment', '/loan-payment-calculator'],
    related: [dscr, project, 'trucking-cost-per-mile-calculator'],
  }),
  article('warehouse', {
    slug: line, topic: 'Financing decisions', seoTitle: 'Borrowing Base Calculation for a Credit Line',
    title: 'Why a $100,000 credit line might have only $12,000 available',
    description: 'Calculate a borrowing base from receivables, inventory and reserves. See what changes when a distributor’s largest invoice ages out.',
    alt: 'Warehouse borrowing base: a $72,000 borrowing limit less $60,000 drawn leaves $12,000 available.',
    answer: 'On a borrowing-base line, the credit limit is a ceiling. Your current draw capacity depends on eligible collateral, advance rates, reserves and what you already owe. The signed agreement controls the calculation.',
    sections: [
      ['Read the definition of eligible',
        'Harbor Supply has a $100,000 revolving line and needs $20,000 for a supplier shipment. It has drawn $60,000. The owner sees $40,000 of unused commitment and wants to place the order today. The bank asks for an updated borrowing base certificate first.',
        'Start with an accounts receivable aging report and an inventory report as of the same date. Reconcile both to the general ledger. Read the agreement for aging limits, customer concentrations, disputes, related parties and which inventory locations or categories count.',
        'For this illustration only, the bank advances 80% against eligible invoices and 40% against eligible inventory, then deducts a $4,000 reserve. Other facilities use different rates, sublimits or no borrowing base at all.'],
      ['Calculate the draw available today',
        'Gross receivables are $105,000. Exclude $15,000 past the agreed age limit and $10,000 of separate disputed invoices. Eligible receivables are $80,000, supporting $64,000. If the same invoice fails two tests, exclude it only once.',
        'Inventory is $40,000 at the contract’s valuation basis. Of that, $10,000 is obsolete. The remaining $30,000 supports $12,000. Add $64,000 and $12,000, then subtract the $4,000 reserve. The borrowing base is $72,000.',
        'Take the lower of the $100,000 commitment and $72,000 base. Subtract $60,000 already drawn. Only $12,000 remains before any other holds. The planned purchase is $8,000 short.'],
      ['Watch what happens as invoices age',
        'A $20,000 eligible invoice crosses the age cutoff tomorrow without payment. At an 80% advance rate, support falls by $16,000. The base drops to $56,000 against $60,000 outstanding. That creates a $4,000 excess borrowing position, not just zero availability.',
        'Collection has a different effect. If the customer pays while eligible and the lender applies all $20,000 to the line, the base still falls to $56,000, but debt drops to $40,000. Availability becomes $16,000. Check how quickly the bank credits receipts and releases funds.'],
      ['Build a weekly warning report',
        'Sort eligible invoices by days until exclusion. Name the customer, amount, expected payment date and person responsible for collection. Recalculate availability after the largest two exposures age out. Keep this beside your weekly cash forecast.',
        'Before committing to the shipment, ask about pending reserves, reporting deadlines and the process for curing an overadvance. The supplier might accept staged deliveries. Do not assume buying new stock automatically creates availability before it arrives and qualifies.'],
    ],
    chart: { title: 'Harbor Supply / credit capacity today', rows: [['Contract ceiling', 100000], ['Base after reserve', 72000], ['Already drawn', 60000], ['Available to draw', 12000]], note: 'The difference between the ceiling and the borrowing base is $28,000. It is not money the distributor can draw today.' },
    sources: [['OCC: Asset-Based Lending handbook (PDF)', 'https://www.occ.gov/publications-and-resources/publications/comptrollers-handbook/files/asset-based-lending/pub-ch-asset-based-lending.pdf'], sevenA], guide: ['Business line of credit guide', '/loan-guides/business-line-of-credit'],
    action: ['Prepare for a line review', 'Organize the balance sheet supporting your receivables and inventory. Use the lender’s separate certificate for eligibility adjustments.', 'Preview the balance sheet template', '/services/templates/balance-sheet'],
    related: [forecast, schedule, 'inventory-financing-sell-through', 'accounts-receivable-aging-report-example'],
  }),
  article('dental', {
    slug: refinance, topic: 'Financing decisions', seoTitle: 'Business Loan Refinancing: Compare Total Cost',
    title: 'Does refinancing a business loan actually save money?',
    description: 'A dental practice can cut its payment by about $921 a month and still spend $8,711 more. Compare three offers from the same date.',
    alt: 'Dental practice refinance comparison: lower payment, but $8,711 more in total future cash outflow.',
    answer: 'Compare all remaining payments on your current loan with all payments and cash fees on the replacement. A lower rate can still cost more if you stretch repayment over additional years.',
    sections: [
      ['Start with the payoff, not the original loan',
        'Juniper Dental has $80,000 of principal left at a fixed 10% annual rate and 36 monthly payments remaining. The practice has already paid the original closing costs. Those dollars cannot be recovered and do not belong in today’s comparison.',
        'Request a payoff statement good through the proposed closing date. Ask about accrued interest, prepayment charges and lien release costs. For this example the payoff equals principal, there is no penalty and both replacements carry a $2,000 fee paid in cash.',
        'All loans here amortize fully with equal end-of-month payments, annual rate divided by twelve and no balloon. If the new loan finances fees, add them to the amount borrowed instead of counting them again as upfront cash.'],
      ['Compare three paths on equal terms',
        'Keep the existing loan: about $2,581.37 per month for 36 months, or $92,929 in remaining payments. Refinance at 9% over the same 36 months: about $2,543.98 per month, or $91,583 before fees and $93,583 after fees.',
        'Extend the 9% replacement to 60 months: about $1,660.67 per month, or $99,640 before fees and $101,640 after fees. The payment falls by about $921, but the practice sends checks for two additional years. Totals use unrounded payments.'],
      ['Check when fees are recovered',
        'On the equal-term offer, monthly relief is roughly $37.40. Dividing the $2,000 fee by that amount gives about 53.5 months. There are only 36 payments left. Even before discounting future savings, the fee is too high. At the quoted rate, the maximum break-even fee is about $1,346.',
        'Do not use that shortcut for the 60-month offer. It appears to recover fees in a little over two months, but after month 36 the old payment would have been zero. Compare payoff balances at your likely exit date if you expect to sell or refinance again.'],
      ['Decide what the extra liquidity buys',
        'If the practice needs lower fixed commitments during a renovation, the longer loan might still serve a purpose. Put the $921 of relief into the cash forecast. How many months would otherwise fall short? Would delaying construction or staging the renovation cost less?',
        'These are nominal dollars, not present values or tax-adjusted costs. Compare variable-rate resets, guarantees, collateral and restrictions on extra principal payments. Ask for an amortization schedule and written fee breakdown before choosing.'],
    ],
    chart: { title: 'Future cash outflow, including replacement fees', rows: [['Keep current loan', 92929], ['Refinance for 36 months', 93583], ['Refinance for 60 months', 101640]], note: 'The shorter refinance costs about $654 more than keeping the loan. The longer one costs about $8,711 more. Both lower the monthly payment.' },
    sources: [loans, sevenA], guide: ['Business debt refinancing guide', '/loan-guides/debt-refinance-consolidation'],
    action: ['Compare the same term first', 'Enter the current payoff and remaining months. Change only the rate, then try the longer term. Add cash fees separately.', 'Compare loan payments', '/loan-payment-calculator'],
    related: [schedule, dscr, 'commercial-loan-balloon-payment-calculator', 'sba-7a-prepayment-penalty'],
  }),
  article('cleaning', {
    slug: acquisition, topic: 'Financing decisions', seoTitle: 'Seller Add-Backs When Buying a Business',
    title: 'Buying a business: which seller add-backs hold up?',
    description: 'A cleaning company advertises $180,000 in owner earnings. Rebuild the cash available to a buyer who needs to hire a manager.',
    alt: 'Cleaning business acquisition: $180,000 in advertised earnings becomes $90,000 before acquisition debt.',
    answer: 'An add-back reverses an expense in historical earnings. Give it credit only to the extent the cost is documented, actually reduced reported profit and will disappear under your ownership. Then subtract replacement costs.',
    sections: [
      ['Reconstruct the seller’s number',
        'Bright Hall Cleaning lists $180,000 of seller’s discretionary earnings, often abbreviated SDE. The buyer receives a worksheet starting with $100,000 of annual operating profit before interest and taxes. It adds $60,000 of owner compensation, $12,000 of legal costs and $8,000 of vehicle costs.',
        'That arithmetic works. The economic question is different: who will do the seller’s work, and what bills will keep arriving? Ask for the profit and loss statement, tax returns, payroll detail and ledger entries supporting every adjustment.',
        'Check the starting line. If the seller took distributions rather than wages recorded as an expense, adding the distributions back to profit would inflate it. If the worksheet already starts before interest, adding interest again creates the same problem.'],
      ['Price the work that stays',
        'The seller schedules crews, quotes jobs and handles complaints. The buyer intends to keep a full-time job elsewhere. A replacement supervisor will cost $55,000 including payroll taxes and benefits. The $60,000 compensation adjustment now creates just $5,000 of net improvement.',
        'The $12,000 legal bill relates to a concluded dispute. The buyer verifies the invoice, settlement and absence of comparable costs in prior years, then tentatively accepts it. The van still carries supplies to client sites. None of its $8,000 expense disappears.',
        'Normalized operating earnings are $100,000 plus $60,000 minus $55,000 plus $12,000, or $117,000. The buyer sets aside another $27,000 for estimated cash taxes, replacement spending and working capital needs not already reflected in that figure. That leaves $90,000 in this simplified cash model.'],
      ['Stress the acquisition payment',
        'At $72,000 in annual acquisition debt service and no other debt, $90,000 gives 1.25x coverage. Rejecting the legal adjustment lowers cash to $78,000, about 1.08x if the other assumptions stay fixed. Using the advertised $180,000 directly would have suggested 2.50x.',
        'Now check customer contracts. If a departing account contributed $20,000 a year after avoidable costs, the base case falls to $70,000. A signed renewal may matter more to the deal than another debate about the van.'],
      ['Send a bridge, not a single adjusted total',
        'Use columns for reported expense, seller request, buyer assumption, evidence and reason. Mark unresolved adjustments as pending and show the downside without them. Give the lender both historical statements and your bridge.',
        'Review owner duties with employees where appropriate, confirm contract transfer terms with counsel and ask an accountant to check taxes and capital needs. A lender may use a different earnings definition. The bridge makes that difference visible.'],
    ],
    chart: { title: 'Annual earnings through the buyer’s lens', rows: [['Seller presentation', 180000], ['Normalized operations', 117000], ['Estimated cash for debt', 90000], ['Proposed debt service', 72000]], note: 'The base case leaves $18,000 after debt payments. Rejecting the legal add-back reduces that cushion to $6,000.' },
    sources: [['SBA: Buying an existing business or franchise', `${planning}#buy-franchise`], records], guide: ['Business acquisition loan guide', '/loan-guides/business-acquisition'],
    action: ['Pressure-test the purchase price', 'Compare cash flow across periods, identify supported adjustments and test the proposed payment before approaching lenders.', 'Explore cash flow analysis', '/cash-flow-analysis'],
    related: [dscr, deposits, 'business-partner-buyout-calculation', 'sba-7a-loan-buy-existing-business'],
  }),
  article('retail', {
    slug: deposits, topic: 'Cash flow', seoTitle: 'Bank Deposits vs. Revenue: Reconciliation',
    title: 'Why bank deposits don’t match revenue, and how to explain it',
    description: 'Reconcile a retailer’s $98,000 of deposits to $85,000 of sales. Separate transfers, card fees and invoices collected in a different month.',
    alt: 'Retail shop reconciliation: $98,000 of bank deposits and $85,000 of reported revenue.',
    answer: 'Deposits measure cash entering an account. Revenue measures sales recognized under your accounting method. Reconcile the two by identifying non-sales deposits, restoring amounts withheld from settlements and explaining timing differences.',
    sections: [
      ['Set the boundaries before doing the math',
        'Field Notes Outfitters reports $85,000 of June sales on an accrual-basis profit and loss statement. Its operating account shows $98,000 in deposits. The owner wants to send both to a lender without creating the impression that $13,000 of sales went unrecorded.',
        'Choose one entity and one period. Gather statements for every account that receives sales, a list of interaccount transfers, merchant settlement reports and opening and closing accounts receivable. Check whether the sales report includes sales tax, tips, refunds or gift cards. This example assumes none of those items and no unsettled card batches.',
        'Create a worksheet with date, amount, bank description, classification and evidence. Keep the original statement unchanged. The goal is to explain differences, not edit the source documents until they agree.'],
      ['Remove deposits that are not sales',
        'Of the $98,000, a $10,000 transfer came from the same company’s savings account and $5,000 was an owner contribution. Neither came from a customer. Subtract both to get $83,000 of net customer deposits. Match the transfer to the withdrawal and the contribution to the equity ledger.',
        'The card processor withheld $2,000 of fees before depositing proceeds. Its settlement report confirms the store records gross sales and fees separately. Add the fees back to the deposit figure to reconstruct $85,000 in gross customer receipts. This does not eliminate the expense from profit.'],
      ['Check timing even when the totals match',
        'The reconstructed receipts happen to equal June revenue. Stop here and you miss two important entries: $6,000 collected in June for May invoices, and $6,000 of June invoices still unpaid at month-end.',
        'With no write-offs or other receivable changes, accrual sales equal customer receipts plus ending receivables minus opening receivables. Here that is $85,000 plus $6,000 minus $6,000. The net adjustment is zero, but the two invoice lists show why.',
        'If the closing balance were $11,000 instead, the same collections would imply $90,000 of accrual sales. The extra $5,000 is not cash available for payroll. If your books use cash accounting, do not blindly apply an accrual adjustment. Confirm the treatment with your accountant.'],
      ['Give the lender a repeatable reconciliation',
        'Attach a one-page bridge with links or references to the transfer pair, contribution record, processor summary and invoice aging. Repeat for the prior two months. A difference that reverses next month may reflect settlement timing; one that grows merits investigation.',
        'Leave any unresolved amount clearly labeled. Check missing payment channels, chargebacks and deposits recorded on the last business day. Avoid using an unexplained “other sales” entry to force the reconciliation.'],
    ],
    chart: { title: 'June / from deposits to reported sales', rows: [['All bank deposits', 98000], ['After removing non-sales cash', 83000], ['Gross customer receipts', 85000], ['Accrual revenue', 85000]], note: 'Subtract $15,000 of non-sales deposits, restore $2,000 of withheld fees, then reconcile both $6,000 timing entries.' },
    sources: [['IRS Publication 538: Cash and accrual methods', 'https://www.irs.gov/publications/p538'], records], guide: ['Working capital and bank statements', '/loan-guides/working-capital'],
    action: ['Present sales and expenses separately', 'Use the income statement template to organize revenue and operating costs. Keep the bank reconciliation as supporting evidence.', 'View the income statement template', '/services/templates/income-statement'],
    related: [forecast, acquisition, 'dental-practice-production-vs-collections', 'schedule-c-business-loan-income'],
  }),
];
