import { calculateMonthlyLoanPayment, calculatePrincipalFromPaymentCapacity } from './financial/dscr';

interface Worksheet {
  title: string;
  inputs: [label: string, initialValue: number][];
  calculate: (...values: number[]) => [label: string, value: string][] | string;
}

const money = (amount: number, digits = 0) => amount.toLocaleString('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits,
});

const worksheets = {
  capacity: {
    title: 'Business loan affordability calculator',
    inputs: [['Annual cash before debt ($)', 90000], ['Annual existing payments ($)', 36000], ['Target coverage (x)', 1.25], ['Annual fixed rate (%)', 10], ['Term in whole years', 10]],
    calculate: (cash, debt, target, rate, years) => {
      if (target < 1 || rate > 100 || !Number.isInteger(years) || years < 1 || years > 50) return 'Use coverage of at least 1, a rate up to 100% and 1 to 50 whole years.';
      const monthly = Math.max(0, (cash / target - debt) / 12);
      return [
        ['Monthly payment room', money(monthly, 2)],
        ['Estimated principal before fees', money(calculatePrincipalFromPaymentCapacity(monthly, rate / 100, years * 12, false))],
      ];
    },
  },
  salesTarget: {
    title: 'Sales needed for a proposed loan',
    inputs: [['Loan amount ($)', 500000], ['Annual fixed rate (%)', 10], ['Term in whole years', 10], ['Annual existing payments ($)', 24000], ['Target coverage (x)', 1.25], ['Cash before debt as % of sales', 10]],
    calculate: (amount, rate, years, debt, target, margin) => {
      if (!amount || !margin || margin > 100 || target < 1 || rate > 100 || !Number.isInteger(years) || years < 1 || years > 50) return 'Use a positive loan and margin, percentages up to 100, coverage of at least 1 and 1 to 50 whole years.';
      const payment = calculateMonthlyLoanPayment(amount, rate / 100, years * 12);
      const cash = (payment * 12 + debt) * target;
      return [['Monthly installment', money(payment, 2)], ['Annual cash target', money(cash)], ['Annual sales target', money(cash * 100 / margin)]];
    },
  },
  cashCycle: {
    title: 'Cash conversion cycle calculator',
    inputs: [['Average inventory at cost ($)', 80000], ['Annual cost of goods sold ($)', 730000], ['Average trade receivables ($)', 90000], ['Annual net credit sales ($)', 1095000], ['Average trade payables ($)', 40000], ['Annual credit purchases ($)', 730000]],
    calculate: (stock, costs, invoices, sales, bills, purchases) => {
      if (!costs || !sales || !purchases) return 'Enter positive annual costs, credit sales and credit purchases to calculate all three periods.';
      const held = stock / costs * 365;
      const collection = invoices / sales * 365;
      const supplier = bills / purchases * 365;
      const days = (n: number) => `${n.toFixed(1)} days`;
      return [
        ['Inventory held', days(held)], ['Collection period', days(collection)],
        ['Supplier credit', days(supplier)], ['Cash conversion cycle', days(held + collection - supplier)],
        ['Inventory + receivables less trade payables', money(stock + invoices - bills)],
      ];
    },
  },
  trailingYear: {
    title: 'Trailing 12-month P&L calculator',
    inputs: [['Last full year sales ($)', 900000], ['Last full year expenses ($)', 810000], ['Prior year through cutoff month: sales ($)', 360000], ['Prior year through cutoff month: expenses ($)', 342000], ['Current year through same month: sales ($)', 420000], ['Current year through same month: expenses ($)', 411000]],
    calculate: (sales, costs, oldSales, oldCosts, newSales, newCosts) => {
      const revenue = sales - oldSales + newSales;
      const expenses = costs - oldCosts + newCosts;
      return [
        ['Trailing sales', money(revenue)], ['Trailing expenses', money(expenses)],
        ['Trailing profit or loss', money(revenue - expenses)],
        ['Profit change from last full year', money(newSales - newCosts - oldSales + oldCosts)],
      ];
    },
  },
  concentration: {
    title: 'Customer concentration risk calculator',
    inputs: [['Annual sales ($)', 1200000], ['Sales to this buyer ($)', 420000], ['All open invoices ($)', 180000], ['Open invoices for this buyer ($)', 108000], ['Annual costs avoided if buyer leaves ($)', 270000], ['Annual cash before debt today ($)', 210000], ['Annual debt payments ($)', 96000]],
    calculate: (sales, buyer, invoices, owed, avoided, cash, payments) => {
      if (!sales || buyer > sales || owed > invoices) return 'Enter positive total sales and keep buyer amounts within their respective totals.';
      const remaining = cash - buyer + avoided;
      return [
        ['Share of sales', `${(buyer / sales * 100).toFixed(1)}%`],
        ['Share of open invoices', invoices ? `${(owed / invoices * 100).toFixed(1)}%` : 'No open invoices'],
        ['Cash before debt if buyer leaves', money(remaining)],
        ['Cash after debt if buyer leaves', money(remaining - payments)],
      ];
    },
  },
  loanComparison: {
    title: 'Compare SBA 7(a) and conventional payments',
    inputs: [['Amount borrowed ($)', 250000], ['Cash after existing debt ($/month)', 4300], ['Conventional rate (%)', 8], ['Conventional term (years)', 5], ['SBA example rate (%)', 10], ['SBA example term (years)', 10]],
    calculate: (amount, cash, bankRate, bankYears, sbaRate, sbaYears) => {
      if (!amount || bankRate > 100 || sbaRate > 100 || ![bankYears, sbaYears].every(n => Number.isInteger(n) && n >= 1 && n <= 50)) {
        return 'Enter a positive loan amount, rates up to 100% and whole terms of 1 to 50 years.';
      }
      const bank = calculateMonthlyLoanPayment(amount, bankRate / 100, bankYears * 12);
      const sba = calculateMonthlyLoanPayment(amount, sbaRate / 100, sbaYears * 12);
      return [
        ['Conventional monthly payment', money(bank, 2)],
        ['SBA monthly payment', money(sba, 2)],
        ['Conventional cash left each month', money(cash - bank, 2)],
        ['SBA cash left each month', money(cash - sba, 2)],
        ['Conventional total interest', money(bank * bankYears * 12 - amount)],
        ['SBA total interest', money(sba * sbaYears * 12 - amount)],
      ];
    },
  },
  restaurant: {
    title: 'Restaurant prime cost calculator',
    inputs: [['Net sales ($)', 100000], ['Food and beverage used ($)', 30000], ['Fully loaded labor ($)', 34000], ['Other cash needs ($)', 27000]],
    calculate: (sales, food, labor, other) => sales <= 0 ? 'Enter positive net sales.' : [
      ['Prime cost', money(food + labor)],
      ['Share of sales', `${((food + labor) / sales * 100).toFixed(1)}%`],
      ['Cash before debt', money(sales - food - labor - other)],
    ],
  },
  trucking: {
    title: 'Cost per loaded mile calculator',
    inputs: [['Monthly cash costs ($)', 18000], ['Total miles', 10000], ['Empty miles', 2000], ['All-in rate per loaded mile ($)', 2.5]],
    calculate: (cost, miles, empty, rate) => empty >= miles ? 'Total miles must exceed empty miles.' : [
      ['Cost per total mile', money(cost / miles, 2)],
      ['Break-even per loaded mile', money(cost / (miles - empty), 2)],
      ['Monthly surplus', money((miles - empty) * rate - cost)],
    ],
  },
  construction: {
    title: 'Work-in-progress calculator',
    inputs: [['Contract value ($)', 600000], ['Costs incurred ($)', 240000], ['Estimated cost to finish ($)', 240000], ['Billed to date, gross ($)', 270000]],
    calculate: (contract, cost, remaining, billed) => {
      if (!cost && !remaining) return 'Enter an incurred or remaining cost.';
      const progress = cost / (cost + remaining);
      const earned = progress * contract;
      return [
        ['Percent complete', `${(progress * 100).toFixed(1)}%`],
        ['Revenue earned', money(earned)],
        [earned >= billed ? 'Underbilling' : 'Overbilling', money(Math.abs(earned - billed))],
      ];
    },
  },
  franchise: {
    title: 'Franchise cash break-even calculator',
    inputs: [['Fixed cash costs incl. debt ($)', 32000], ['Variable costs before fees (%)', 35], ['Royalty (%)', 6], ['Ad fund (%)', 2]],
    calculate: (fixed, variable, royalty, ads) => {
      const margin = 100 - variable - royalty - ads;
      if (margin <= 0) return 'Variable costs and fees consume all sales. There is no positive contribution to fixed costs.';
      return [['Contribution margin', `${margin.toFixed(1)}%`], ['Monthly sales needed', money(Math.ceil(fixed * 100 / margin))]];
    },
  },
  dental: {
    title: 'Dental practice collections bridge',
    inputs: [['Gross production ($)', 120000], ['Contractual reductions ($)', 20000], ['Opening receivables ($)', 75000], ['Closing receivables ($)', 85000]],
    calculate: (gross, reductions, opening, closing) => {
      const adjusted = gross - reductions;
      const cash = adjusted + opening - closing;
      if (adjusted <= 0 || cash < 0) return 'Check production, adjustments and receivables. This model assumes positive adjusted production and no refunds or write-offs.';
      return [['Adjusted production', money(adjusted)], ['Implied collections', money(cash)], ['Period collection ratio', `${(100 * cash / adjusted).toFixed(1)}%`]];
    },
  },
  salon: {
    title: 'Tenant improvement funding calculator',
    inputs: [['Total project costs ($)', 150000], ['Qualifying costs ($)', 110000], ['Allowance cap ($)', 45000], ['Cash available upfront ($)', 35000]],
    calculate: (cost, eligible, cap, cash) => eligible > cost ? 'Qualifying costs cannot exceed total costs.' : [
      ['Expected reimbursement', money(Math.min(eligible, cap))],
      ['Peak financing need', money(Math.max(0, cost - cash))],
      ['Need after payment', money(Math.max(0, cost - cash - Math.min(eligible, cap)))],
    ],
  },
  inventory: {
    title: 'Inventory loan sell-through calculator',
    inputs: [['Units available', 1000], ['Cash due at maturity ($)', 30000], ['Net cash per sale ($)', 50], ['Units paid out by maturity', 520]],
    calculate: (units, payoff, net, sold) => {
      if (!Number.isInteger(units) || !Number.isInteger(sold) || !units || sold > units || !net) return 'Use whole units, positive stock and positive cash per sale. Paid units cannot exceed stock.';
      const required = Math.ceil(payoff / net);
      return [['Units needed', required.toLocaleString('en-US')], ['Required share of stock', `${(100 * required / units).toFixed(1)}%`], ['Cash after payoff', money(sold * net - payoff)]];
    },
  },
  property: {
    title: 'Commercial balloon payment calculator',
    inputs: [['Original principal ($)', 500000], ['Fixed annual rate (%)', 7.2], ['Amortization (years)', 25], ['Maturity (years)', 5]],
    calculate: (loan, rate, years, term) => {
      if (!loan || !Number.isInteger(years) || !Number.isInteger(term) || !term || term > years || years > 100 || rate > 100) return 'Use positive principal, whole years (1 to 100), maturity no longer than amortization and a rate up to 100%.';
      const monthly = rate / 1200;
      const factor = (months: number) => monthly ? -Math.expm1(-months * Math.log1p(monthly)) / monthly : months;
      const payment = loan / factor(years * 12);
      const balance = payment * factor((years - term) * 12);
      return [['Monthly payment', money(payment, 2)], ['Remaining principal after last installment', money(balance, 2)], ['Total due in final month', money(balance + payment, 2)]];
    },
  },
  landscaping: {
    title: 'Seasonal credit line sizing worksheet',
    inputs: [['Starting cash ($)', 24000], ['Cash floor ($)', 10000], ['Month 1 net outflow ($)', 18000], ['Month 2 net outflow ($)', 32000], ['Month 3 net inflow ($)', 26000]],
    calculate: (cash, floor, first, second, recovery) => {
      const peak = Math.max(0, floor - cash + first + second);
      return [['Peak draw', money(peak)], ['Month 3 paydown', money(Math.min(recovery, peak))], ['Still outstanding', money(Math.max(0, peak - recovery))]];
    },
  },
  buyout: {
    title: 'Partner buyout price worksheet',
    inputs: [['Enterprise value ($)', 900000], ['Debt outstanding ($)', 240000], ['Excess cash ($)', 40000], ['Departing stake (%)', 40]],
    calculate: (value, debt, cash, stake) => stake > 100 ? 'Ownership cannot exceed 100%.' : [
      ['Illustrative equity value', money(value - debt + cash)],
      ['Pro rata share before adjustments', money((value - debt + cash) * stake / 100)],
    ],
  },
} satisfies Record<string, Worksheet>;

export type WorksheetId = keyof typeof worksheets;
export type Industry = Exclude<WorksheetId, 'loanComparison' | 'cashCycle' | 'trailingYear' | 'concentration' | 'capacity' | 'salesTarget'>;

export function getWorksheet(id: WorksheetId): Worksheet {
  return worksheets[id];
}
