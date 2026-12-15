'use strict';
/* Calculator maths — calc-core.js checked against an INDEPENDENT reference.
   The reference shares no code with the site: it walks the amortisation
   schedule month by month and finds the level payment by bisection, instead
   of using the closed-form formula the site uses. */
const test = require('node:test');
const assert = require('node:assert/strict');
const Calc = require('../calc-core.js');

// ---- independent reference -------------------------------------------------
const balanceAfter = (principal, r, n, pay) => {
  let bal = principal;
  for (let i = 0; i < n; i++) bal = bal * (1 + r) - pay;
  return bal;
};
const refPayment = (principal, ratePct, years) => {
  const r = ratePct / 1200; const n = years * 12;
  if (principal <= 0) return 0;
  let lo = 0; let hi = principal * (1 + r) + 1;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (balanceAfter(principal, r, n, mid) > 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
};
const refSchedule = (principal, ratePct, pay, maxMonths) => {
  const r = ratePct / 1200; let bal = principal; let months = 0; let interest = 0;
  while (bal > 0.005 && months < maxMonths) {
    const i = bal * r; interest += i;
    const toPrincipal = Math.min(bal, pay - i);
    bal -= toPrincipal; months++;
  }
  return { months, interest };
};
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} (±${tol})`);

// ---- 1. Monthly P&I ----------------------------------------------------------
test('monthly P&I matches hand-checked textbook values', () => {
  // Reference figures computed separately with 40-digit decimal arithmetic (Python Decimal).
  near(Calc.monthlyPI(400000, 6, 30), 2398.20, 0.005, '$400k 6% 30y');
  near(Calc.monthlyPI(200000, 5, 15), 1581.59, 0.005, '$200k 5% 15y');
  near(Calc.monthlyPI(100000, 7.5, 30), 699.21, 0.005, '$100k 7.5% 30y');
  near(Calc.monthlyPI(300000, 3, 30), 1264.81, 0.005, '$300k 3% 30y');
  near(Calc.monthlyPI(1000000, 14, 40), 11711.40, 0.005, '$1M 14% 40y');
  assert.equal(Calc.monthlyPI(120000, 0, 10), 1000, '0% is straight-line');
  assert.equal(Calc.monthlyPI(0, 6, 30), 0);
  assert.equal(Calc.monthlyPI(-5, 6, 30), 0);
});

test('monthly P&I matches the independent bisection reference across the input range', () => {
  let n = 0;
  for (const principal of [10000, 87500, 320000, 500000, 1234567, 3000000]) {
    for (const rate of [0.5, 2.875, 6, 7.5, 10.05, 14]) {
      for (const years of [1, 5, 10, 15, 20, 28, 30, 40]) {
        near(Calc.monthlyPI(principal, rate, years), refPayment(principal, rate, years), 0.005, `${principal}@${rate}%/${years}y`);
        n++;
      }
    }
  }
  assert.equal(n, 288);
});

test('a loan paid at the calculated payment amortises to zero', () => {
  for (const [p, rate, y] of [[400000, 6, 30], [150000, 3.25, 15], [900000, 9.9, 40]]) {
    near(balanceAfter(p, rate / 1200, y * 12, Calc.monthlyPI(p, rate, y)), 0, 0.01, 'final balance');
  }
});

// ---- 2. Mortgage payment panel ------------------------------------------------
test('payment: loan, P&I and total with user-entered add-ons only', () => {
  const out = Calc.payment({ price: 500000, down: 100000, ratePct: 6, years: 30, tax: 520, ins: 140, hoa: 60, pmi: 95 });
  assert.equal(out.loan, 400000);
  near(out.pi, 2398.20, 0.005, 'P&I');
  near(out.total, 2398.20 + 520 + 140 + 60 + 95, 0.005, 'total');
  const bare = Calc.payment({ price: 500000, down: 100000, ratePct: 6, years: 30 });
  near(bare.total, bare.pi, 1e-9, 'nothing is assumed when no add-ons are entered');
  assert.equal(Calc.payment({ price: 300000, down: 300000, ratePct: 6, years: 30 }).total, 0, '100% down');
  assert.equal(Calc.payment({ price: 300000, down: 400000, ratePct: 6, years: 30 }).loan, 0, 'loan never negative');
});

// ---- 3. Affordability ------------------------------------------------------------
test('affordability: 36% DTI ceiling, housing costs reduce the P&I budget', () => {
  const a = Calc.affordability({ income: 120000, debts: 600, down: 60000, ratePct: 6, years: 30 });
  assert.equal(a.ceiling, 3000);                 // 10,000 × 36% − 600
  assert.equal(a.maxPI, 3000);
  // the loan it reports must cost exactly that payment (independent check)
  near(refPayment(a.maxLoan, 6, 30), 3000, 0.005, 'payment on max loan');
  near(a.maxPrice, a.maxLoan + 60000, 1e-6, 'price = loan + down');

  const b = Calc.affordability({ income: 120000, debts: 600, down: 60000, ratePct: 6, years: 30, housing: 850 });
  assert.equal(b.maxPI, 2150);
  near(refPayment(b.maxLoan, 6, 30), 2150, 0.005, 'payment on max loan with housing costs');
  assert.ok(b.maxPrice < a.maxPrice);

  const none = Calc.affordability({ income: 30000, debts: 1200, down: 20000, ratePct: 6, years: 30 });
  assert.equal(none.maxPI, 0);
  assert.equal(none.maxLoan, 0);
  assert.equal(none.maxPrice, 0, 'no loan → no "affordable price" made of the down payment alone');
});

// ---- 4. Refinance --------------------------------------------------------------------
test('refinance: payments at both rates, monthly and lifetime difference', () => {
  const out = Calc.refinance({ balance: 320000, rateOldPct: 7.5, rateNewPct: 6, years: 28 });
  near(out.oldMonthly, refPayment(320000, 7.5, 28), 0.005, 'old');
  near(out.newMonthly, refPayment(320000, 6, 28), 0.005, 'new');
  near(out.savings, out.oldMonthly - out.newMonthly, 1e-9, 'savings');
  near(out.lifetime, out.savings * 336, 1e-6, 'lifetime');
  assert.ok(Calc.refinance({ balance: 320000, rateOldPct: 5, rateNewPct: 6, years: 28 }).savings < 0, 'higher new rate is a loss');
  assert.equal(Calc.refinance({ balance: 320000, rateOldPct: 6, rateNewPct: 6, years: 28 }).savings, 0);
});

// ---- 5. Extra payment (the audit's K2N-004) -----------------------------------------------
test('extra payment: months and interest saved match a month-by-month schedule', () => {
  const cases = [
    [350000, 6, 30, 300], [350000, 6, 30, 25], [350000, 6, 30, 3000], [200000, 4.5, 15, 500],
    [900000, 7.25, 30, 1000], [10000, 14, 1, 50], [1500000, 0.5, 40, 100], [320000, 6.875, 27, 20000],
  ];
  for (const [balance, rate, years, extra] of cases) {
    const out = Calc.extraPayment({ balance, ratePct: rate, years, extra });
    const pay = refPayment(balance, rate, years);
    const orig = refSchedule(balance, rate, pay, years * 12 + 1);
    const withExtra = refSchedule(balance, rate, pay + extra, years * 12 + 1);
    const label = `${balance}@${rate}%/${years}y +${extra}`;
    assert.equal(out.newMonths, withExtra.months, `${label}: payoff months`);
    assert.equal(out.monthsSaved, years * 12 - withExtra.months, `${label}: months saved`);
    near(out.interestSaved, orig.interest - withExtra.interest, 0.5, `${label}: interest saved`);
    near(out.newMonthly, pay + extra, 0.005, `${label}: new monthly`);
  }
});

test('extra payment: the audit failure case is fixed ($350k, 6%, 30y, +$300)', () => {
  const out = Calc.extraPayment({ balance: 350000, ratePct: 6, years: 30, extra: 300 });
  // Before the fix the site billed the final partial payment in full and under-reported the saving.
  const naive = out.origMonthly * 360 - out.newMonthly * out.newMonths;
  assert.ok(out.interestSaved > naive + 100, 'exact figure is larger than the old rounded-months figure');
  // Reference: 40-digit decimal schedule → 263 payments, $126,427.59 saved.
  // (Production before the fix showed $124,647.)
  assert.equal(out.newMonths, 263);
  assert.equal(out.monthsSaved, 97);
  near(out.interestSaved, 126427.59, 0.01, 'interest saved');
});

test('extra payment: zero extra changes nothing; total interest identity holds', () => {
  const out = Calc.extraPayment({ balance: 350000, ratePct: 6, years: 30, extra: 0 });
  assert.equal(out.monthsSaved, 0);
  assert.equal(out.interestSaved, 0);
  near(out.origInterest, refSchedule(350000, 6, refPayment(350000, 6, 30), 361).interest, 0.5, 'original interest');
});
