/* =========================================================================
   Key2Nest — calculator maths (pure functions, no DOM).
   Loaded before main.js in the browser (window.K2NCalc) and required
   directly by the regression suite in tests/ so the published numbers are
   checked against an independent reference implementation.
   ========================================================================= */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.K2NCalc = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Standard fixed-rate amortisation: M = P·r(1+r)^n / ((1+r)^n − 1). */
  const monthlyPI = (principal, annualRatePct, years) => {
    const r = annualRatePct / 100 / 12;
    const n = Math.round(years * 12);
    if (!(principal > 0) || !(n > 0)) return 0;
    if (r === 0) return principal / n;
    const g = Math.pow(1 + r, n);
    return (principal * r * g) / (g - 1);
  };

  /* Inverse of monthlyPI: the principal a given monthly P&I payment supports. */
  const principalForPayment = (payment, annualRatePct, years) => {
    const r = annualRatePct / 100 / 12;
    const n = Math.round(years * 12);
    if (!(payment > 0) || !(n > 0)) return 0;
    if (r === 0) return payment * n;
    return (payment * (1 - Math.pow(1 + r, -n))) / r;
  };

  /* Mortgage payment: P&I on (price − down) plus whatever monthly add-ons the
     visitor entered. Nothing is assumed: tax, insurance, HOA and mortgage
     insurance are zero unless supplied. */
  const payment = ({ price, down, ratePct, years, tax = 0, ins = 0, hoa = 0, pmi = 0 }) => {
    const loan = Math.max(0, price - down);
    const pi = monthlyPI(loan, ratePct, years);
    return { loan, pi, total: pi + tax + ins + hoa + pmi };
  };

  /* Affordability: the monthly ceiling is income × DTI − debts. Housing costs
     the visitor enters (taxes, insurance, HOA, mortgage insurance) come out of
     that ceiling first; the remainder is the P&I payment the loan is sized on. */
  const affordability = ({ income, debts, down, ratePct, years, housing = 0, dti = 0.36 }) => {
    const ceiling = Math.max(0, (income / 12) * dti - debts);
    const maxPI = Math.max(0, ceiling - housing);
    const maxLoan = principalForPayment(maxPI, ratePct, years);
    return { ceiling, maxPI, maxLoan, maxPrice: maxLoan > 0 ? maxLoan + down : 0 };
  };

  /* Refinance: same balance and remaining term at two rates. */
  const refinance = ({ balance, rateOldPct, rateNewPct, years }) => {
    const oldMonthly = monthlyPI(balance, rateOldPct, years);
    const newMonthly = monthlyPI(balance, rateNewPct, years);
    const savings = oldMonthly - newMonthly;
    return { oldMonthly, newMonthly, savings, lifetime: savings * Math.round(years * 12) };
  };

  /* Extra principal: walk the schedule month by month. The final payment is
     only what is still owed (balance + that month's interest), so interest
     saved is exact rather than "payment × rounded-up months". */
  const extraPayment = ({ balance, ratePct, years, extra = 0 }) => {
    const r = ratePct / 100 / 12;
    const origMonths = Math.round(years * 12);
    const origMonthly = monthlyPI(balance, ratePct, years);
    const newMonthly = origMonthly + extra;
    const origInterest = Math.max(0, origMonthly * origMonths - balance);

    let months = origMonths;
    let newInterest = origInterest;
    if (extra > 0 && balance > 0) {
      let bal = balance;
      months = 0;
      newInterest = 0;
      while (bal > 0.005 && months < origMonths) {
        const interest = bal * r;
        newInterest += interest;
        bal -= Math.min(bal, newMonthly - interest);
        months += 1;
      }
    }
    return {
      origMonthly, newMonthly, origMonths,
      newMonths: months,
      monthsSaved: Math.max(0, origMonths - months),
      origInterest, newInterest,
      interestSaved: Math.max(0, origInterest - newInterest),
    };
  };

  return { monthlyPI, principalForPayment, payment, affordability, refinance, extraPayment };
});
