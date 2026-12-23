import assert from "node:assert/strict";
import fs from "node:fs";
import {
  amortizingPayment,
  fundPayout,
  mortgageQuote,
  pfkAmountFromPremium,
  pfkCell,
  pfkSchedule,
  portfolioPayout,
  remainingPrincipal,
} from "../js/real-estate.js";
import { quoteSavings } from "../js/calc.js";
import {
  mortgageSchedule,
  planSchedule,
  projectUos,
  uosPayout,
} from "../js/real-estate-v9.js";

const loan = 1000 * 10000;
const payment = amortizingPayment(loan, 2.6, 30, 0);
assert.equal(Math.round(payment), 40034);
for (const [year, balance] of [[15, 5961811], [16, 5632505], [20, 4226322]]) {
  assert.equal(Math.round(remainingPrincipal(year * 12, loan, 2.6, 30, 0)), balance);
}
const brief = mortgageQuote({
  principalWan: 1000,
  annualPercent: 2.6,
  years: 30,
  graceYears: 0,
  investWan: 600,
  dividendPercent: 10.68,
  monthsPaid: 192,
});
assert.equal(Math.round(brief.payment), 40034);
assert.equal(Math.round(brief.dividend), 53400);
assert.equal(Math.round(brief.paymentGap), 13366);
assert.equal(Math.round(brief.remaining), 5632505);
assert.equal(Math.round(mortgageQuote({ ...brief && {
  principalWan: 1000, annualPercent: 2.6, years: 30, graceYears: 0, investWan: 600, dividendPercent: 10.68, monthsPaid: 180,
} }).remaining), 5961811);

for (const [input, text] of [
  [{ principalWan: NaN, annualPercent: 2.6, years: 30, graceYears: 0, investWan: 0, dividendPercent: 0, monthsPaid: 0 }, "請輸入"],
  [{ principalWan: 0, annualPercent: 2.6, years: 30, graceYears: 0, investWan: 0, dividendPercent: 0, monthsPaid: 0 }, "大於 0"],
  [{ principalWan: -1, annualPercent: 2.6, years: 30, graceYears: 0, investWan: 0, dividendPercent: 0, monthsPaid: 0 }, "大於 0"],
  [{ principalWan: 1000, annualPercent: 2.6, years: 30, graceYears: 30, investWan: 0, dividendPercent: 0, monthsPaid: 0 }, "寬限期"],
  [{ principalWan: 1000, annualPercent: 2.6, years: 30, graceYears: -1, investWan: 0, dividendPercent: 0, monthsPaid: 0 }, "不可為負"],
  [{ principalWan: 1000, annualPercent: 2.6, years: 30, graceYears: 0, investWan: 0, dividendPercent: 0, monthsPaid: -5 }, "已繳期數"],
]) {
  const result = mortgageQuote(input);
  assert.match(result.error, new RegExp(text));
  assert.equal(Object.values(result).some((value) => value === Infinity || Number.isNaN(value)), false);
}
const past = mortgageQuote({
  principalWan: 1000, annualPercent: 2.6, years: 30, graceYears: 0, investWan: 0, dividendPercent: 0, monthsPaid: 999,
});
assert.equal(past.remaining, 0);
assert.match(past.notes.join(""), /超過/);

const quote = mortgageQuote({
  principalWan: 800,
  annualPercent: 2.6,
  years: 30,
  graceYears: 3,
  investWan: 300,
  dividendPercent: 10.68,
  monthsPaid: 180,
});
assert.equal(Math.round(quote.interestOnly), 17333);
assert.equal(Math.round(quote.payment), 34389);
assert.equal(Math.round(quote.dividend), 26700);
assert.ok(quote.paymentGap < 0);
assert.equal(Math.round(quote.remaining), 5121238);
assert.equal(mortgageQuote({
  principalWan: 800,
  annualPercent: 2.6,
  years: 30,
  graceYears: 3,
  investWan: 300,
  dividendPercent: 10.68,
  monthsPaid: 12,
}).remaining, 800 * 10000);

const funds = JSON.parse(fs.readFileSync("data/real-estate/funds.json", "utf8"));
const portfolio = portfolioPayout({
  amountTwd: 6000000,
  usdRate: 32,
  fee: 0.95,
  rows: [
    { code: "NGB2", percent: 50 },
    { code: "ACB22", percent: 30 },
    { code: "JFP11", percent: 20 },
  ],
  funds: funds.funds,
  rates: funds.rates,
});
assert.equal(Math.round(portfolio.monthly), 71987);
assert.equal(portfolio.lines[0].units.toFixed(2), "2501.05");
const one = fundPayout({ allocationTwd: 3000000, fx: 32, fee: 0.95, nav: 35.61, dividend: 0.59, periods: 12 });
assert.equal(Math.round(one.monthly), 47220);
const badWeight = portfolioPayout({
  amountTwd: 6000000, usdRate: 32, fee: 0.95,
  rows: [{ code: "NGB2", percent: 40 }],
  funds: funds.funds, rates: funds.rates,
});
assert.match(badWeight.notes.join(""), /100/);
assert.equal(Number.isFinite(badWeight.monthly), true);
const negative = portfolioPayout({
  amountTwd: -1, usdRate: 0, fee: -1,
  rows: [],
  funds: funds.funds, rates: funds.rates,
});
assert.match(negative.error, /總投資金額/);
assert.equal(negative.monthly, 0);
const cleared = portfolioPayout({
  amountTwd: 6000000, usdRate: 32, fee: 0.95, rows: [], funds: funds.funds, rates: funds.rates,
});
assert.equal(cleared.monthly, 0);
assert.match(cleared.notes.join(""), /至少一檔/);

const pfk = JSON.parse(fs.readFileSync("data/real-estate/pfk.json", "utf8"));
const cell = pfkCell(pfk.grid, "F", 2, 60);
const premium = Math.round(2063949 / 32);
const amount = pfkAmountFromPremium(cell, premium, pfk.meta);
assert.equal(premium, 64498);
assert.equal(amount, 25.19);
const badRate = pfkSchedule({
  cell, scenario: "M", amountWan: amount, fx: 0, unit: "USD", premiumUsd: premium, payYears: 2, age: 60,
  loan: { principal: loan, annualPercent: 2.6, years: 30, graceYears: 0 },
});
assert.match(badRate.error, /匯率/);
assert.equal(badRate.rows.length, 0);
const schedule = pfkSchedule({
  cell,
  scenario: "M",
  amountWan: amount,
  fx: 32,
  unit: "TWD",
  premiumUsd: premium,
  payYears: 2,
  age: 60,
  loan: { principal: loan, annualPercent: 2.6, years: 30, graceYears: 0 },
});
assert.equal(schedule.crossover, 16);
assert.equal(Math.round(schedule.rows[14].cash), 5763109);
assert.equal(Math.round(schedule.rows[14].balance), 5961811);
assert.equal(Math.round(schedule.rows[15].cash), 5961727);
assert.equal(Math.round(schedule.rows[15].balance), 5632505);

const sheet = pfkCell(pfk.grid, "M", 1, 28);
const sheetSchedule = pfkSchedule({
  cell: sheet,
  scenario: "M",
  amountWan: 28.9,
  fx: 32,
  unit: "TWD",
  premiumUsd: 55333,
  payYears: 1,
  age: 28,
  loan: { principal: 800 * 10000, annualPercent: 2.6, years: 30, graceYears: 3 },
});
assert.equal(sheetSchedule.crossover, 21);

const v9Loan = mortgageSchedule({ principal: 8500000, years: 30, graceMonths: 0, rate1: 3 });
assert.equal(Math.round(v9Loan.firstPayment), 35836);
assert.equal(Math.round(v9Loan.yearEnds[0]), 8322537);
const v9Pay = uosPayout({
  premium: 5100000, buyFx: 32, payoutFx: 32,
  funds: [{ percent: 100, nav: 67.74, dividend: 0.8322, periods: 12 }],
});
assert.equal(v9Pay.fee, 0.03);
assert.equal(Math.round(v9Pay.monthly), 60775);
assert.equal(Math.round(v9Pay.annual), 729299);
assert.equal(Math.round(v9Pay.monthly - v9Loan.firstPayment), 24939);
const uosTables = JSON.parse(fs.readFileSync("data/real-estate/uos.json", "utf8"));
const uos = projectUos({ premium: 5100000, age: 46, sex: 1, assumedReturn: 0.03, tables: uosTables });
assert.equal(Math.round(uos.rows[0].death), 7140000);
assert.equal(Math.round(uos.rows[16].death), 8100755);
const fpeMeta = JSON.parse(fs.readFileSync("data/savings/FPE.json", "utf8"));
const fpeTable = JSON.parse(fs.readFileSync("data/savings/FPE/2.json", "utf8"));
const fpe = quoteSavings({ ...fpeMeta, tables: fpeTable }, {
  age: 46, sex: 1, term: 2, sum: 28.7, scenario: 2, mode: "PUA",
  method1: "金融機構轉帳", method2: "金融機構轉帳",
});
const v9Plan = planSchedule({
  mortgage: v9Loan,
  policyRows: fpe.rows.map((row) => ({ age: row.age, cash: row.X, death: row.W })),
  uosRows: uos.rows,
  annualDividend: v9Pay.annual,
  fx: 32,
});
assert.equal(v9Plan.crossover, 17);
assert.equal(Math.round(v9Plan.rows[0].gap), -7471177);
assert.equal(Math.round(v9Plan.rows[16].gap), 10812);
assert.equal(Math.round(v9Plan.rows[0].deathBalance), 654263);
assert.equal(Math.round(v9Plan.rows[16].deathBalance), 14266255);
assert.equal(Math.round(v9Plan.rows[0].cash), 851360);
assert.ok(v9Plan.rows[16].usable < v9Plan.rows[17].usable);

const fundCatalog = JSON.parse(fs.readFileSync("data/real-estate/funds.json", "utf8"));
const p0050 = fundCatalog.funds.find((fund) => fund.code === "P0050");
assert.equal(p0050.name, "元大台灣卓越50證券投資信託基金");
assert.equal(p0050.currency, "TWD");
assert.equal(p0050.frequency, "半年配");
assert.equal(p0050.periods, 2);
assert.equal(p0050.nav, 89.55);
assert.equal(p0050.dividend, 0.6);
const p0050Pay = uosPayout({
  premium: 5100000,
  buyFx: 32,
  payoutFx: 32,
  funds: [{ percent: 100, currency: "TWD", nav: p0050.nav, dividend: p0050.dividend, periods: p0050.periods }],
});
const p0050Units = 5100000 * 0.97 / 89.55;
assert.equal(p0050Pay.lines[0].units, p0050Units);
assert.equal(p0050Pay.monthly, p0050Units * 0.6 * 2 / 12);
assert.notEqual(Math.round(p0050Pay.monthly), Math.round(p0050Units * 0.6));
assert.notEqual(Math.round(p0050Pay.monthly), Math.round(p0050Units * 0.6 * 2 / 12 / 32));
const p0050PayFx1 = uosPayout({
  premium: 5100000,
  buyFx: 1,
  payoutFx: 1,
  funds: [{ percent: 100, currency: "TWD", nav: p0050.nav, dividend: p0050.dividend, periods: p0050.periods }],
});
assert.equal(p0050PayFx1.monthly, p0050Pay.monthly);
const aceUsd = uosPayout({
  premium: 5100000, buyFx: 32, payoutFx: 32,
  funds: [{ percent: 100, currency: "USD", nav: 67.74, dividend: 0.8322, periods: 12 }],
});
assert.equal(Math.round(aceUsd.monthly), 60775);

const page = fs.readFileSync("real-estate/index.html", "utf8");
assert.match(page, /noindex,nofollow/);
assert.match(page, /配息不保證/);
assert.match(page, /紅利不保證/);
assert.match(page, /不是投資建議/);
assert.match(page, /正式建議書/);
assert.match(page, /data-tab="script"[^>]*hidden/);
assert.match(fs.readFileSync("js/app-real-estate.js", "utf8"), /notes.*=== "1"/);
assert.doesNotMatch(page, /09\d{2}-?\d{3}-?\d{3}|0\d{1,2}-\d{7}/);

console.log("real-estate checks passed");
