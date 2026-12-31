import assert from "node:assert/strict";
import fs from "node:fs";
import {
  baseline,
  defaultAllocState,
  examCheck,
  faceRange,
  feeRate,
  insuranceAgeFromBirthday,
  parseBirthday,
  parseLooseNumber,
  quoteInvestment,
  vuFace,
  vuRatio,
} from "../js/investment.js";

const catalog = JSON.parse(fs.readFileSync("data/investment/products.json", "utf8"));
const funds = JSON.parse(fs.readFileSync("data/investment/funds.json", "utf8"));

assert.equal(catalog.coiMale.length, 111);
assert.equal(catalog.coiFemale.length, 111);
assert.equal(funds.funds.length, 166);
assert.ok(funds.returns.FBT9);
assert.ok(funds.returns.JFP11);

const parsed = parseBirthday("61/10/14");
assert.equal(parsed.formatted, "61/10/14");
assert.equal(parseBirthday("611014").formatted, "61/10/14");
assert.equal(insuranceAgeFromBirthday("61/10/14", new Date(2026, 3, 14)), 53);
assert.equal(insuranceAgeFromBirthday("61/10/14", new Date(2026, 3, 15)), 54);
assert.equal(insuranceAgeFromBirthday("61/10/14", new Date(2026, 9, 14)), 54);

assert.equal(feeRate(catalog.products.UOS, 1550000), 0.05);
assert.equal(feeRate(catalog.products.UOS, 2000000), 0.04);
assert.equal(feeRate(catalog.products.UOT, 50000), 0.05);
assert.equal(feeRate(catalog.products.UOU, 1550000), 0.015);

const range = faceRange(54, 0.05, 1550000, "A");
assert.equal(range.min, 1860000);
assert.equal(range.max, 3100000);

const exam = examCheck({
  table: catalog.examTable,
  age: 54,
  type: "A",
  currency: "TWD",
  face: 2000000,
  premium: 1550000,
  fx: 0,
});
assert.equal(exam.status, "within");
assert.equal(exam.limit, 10000000);
assert.equal(exam.riskAmount, 450000);
assert.equal(exam.premiumLimit, undefined);
assert.equal(catalog.examTable[0].aLimitWan, 1200);
assert.equal(catalog.examUpdated, "115/12/11");

assert.equal(parseLooseNumber("1，550，000"), 1550000);
assert.equal(parseLooseNumber("１，５５０，０００"), 1550000);
assert.equal(Number.isNaN(parseLooseNumber("abc")), true);
assert.equal(insuranceAgeFromBirthday("120/1/1", new Date(2026, 11, 30)), null);

const blank = quoteInvestment(catalog, funds, {
  product: "UOS", type: "A", sex: "M", age: "", premium: "", face: "abc", assumedReturn: 0.015,
});
assert.match(blank.error, /躉繳保費/);
const zeroPrem = quoteInvestment(catalog, funds, {
  product: "UOS", type: "A", sex: "M", age: 54, premium: 0, face: 2000000, assumedReturn: 0.015,
});
assert.match(zeroPrem.error, /大於 0/);
const decimalAge = quoteInvestment(catalog, funds, {
  product: "UOS", type: "A", sex: "M", age: 54.5, premium: 1550000, face: 2000000, assumedReturn: 0.015,
});
assert.match(decimalAge.error, /整數/);
const overAlloc = quoteInvestment(catalog, funds, {
  product: "UOS", type: "A", sex: "M", age: 54, premium: 1550000, face: 2000000, assumedReturn: 0.015,
  alloc: { diaCode: "DSE11", diaWeight: 5 },
});
assert.ok(overAlloc.allocated.items.every((item) => item.account || item.weight >= 0));
const badDia = quoteInvestment(catalog, funds, {
  product: "UOT", type: "A", sex: "M", age: 54, premium: 50000, face: 70000, assumedReturn: 0.015, fx: 32,
  alloc: { diaCode: "FRD11", diaWeight: 150 },
});
assert.equal(badDia.sim.years.length, 0);
assert.ok(badDia.allocated.warns.some((text) => text.includes("100%") || text.includes("負比例")));

const typeB = examCheck({ table: catalog.examTable, age: 72, type: "B", currency: "TWD", face: 100000, premium: 50000, fx: 0 });
assert.equal(typeB.status, "exam-required");
const typeA71 = examCheck({ table: catalog.examTable, age: 72, type: "A", currency: "TWD", face: 200000, premium: 100000, fx: 0 });
assert.equal(typeA71.riskAmount, 100000);
assert.equal(typeA71.status, "over");
assert.equal(typeA71.limit, 50000);

const quote = quoteInvestment(catalog, funds, {
  product: "UOS",
  type: "A",
  sex: "M",
  age: 54,
  premium: 1550000,
  face: 2000000,
  assumedReturn: 0.015,
  vu15: false,
  eNotice: true,
  fx: 0,
});
assert.equal(quote.feeAmount, 77500);
assert.equal(quote.net, 1472500);
assert.equal(quote.baseline.rows[0].cost, 2378);
assert.equal(Math.round(quote.baseline.year1Monthly * 100) / 100, 198.17);
assert.equal(quote.baseline.costYears, 24);
assert.equal(quote.baseline.maxYear, 13);
assert.equal(quote.allocated.incomeCode, "FBT9");
assert.deepEqual(
  quote.allocated.items.filter((item) => !item.account).map((item) => [item.code, item.weight]),
  [["DSE11", 5], ["FBT9", 5], ["JFP11", 90]],
);
assert.equal(Math.round(quote.sim.months[0].cost), 202);
assert.equal(Math.round(quote.sim.years[0].cashEnd), 1019);
assert.equal(Math.round(quote.sim.years[0].account), 1401471);
assert.equal(quote.exam.limit, 10000000);

assert.equal(vuRatio(61, "A"), 1.1);
assert.equal(vuRatio(61, "B"), 0.1);
assert.equal(vuFace(2000000, 1472500, 61, "A"), 1619750);

const vuQuote = quoteInvestment(catalog, funds, {
  product: "UOS",
  type: "A",
  sex: "M",
  age: 54,
  premium: 1550000,
  face: 2000000,
  assumedReturn: 0.015,
  vu15: true,
  eNotice: true,
  fx: 0,
});
assert.equal(vuQuote.sim.years[6].face, 2000000);
assert.ok(vuQuote.sim.years[7].face < 2000000);
assert.equal(vuQuote.baseline.rows[6].face, 2000000);
assert.ok(vuQuote.baseline.rows[7].face < 2000000);
assert.ok(vuQuote.sim.years[7].face <= vuQuote.sim.years[6].face);

const uot = quoteInvestment(catalog, funds, {
  product: "UOT",
  type: "A",
  sex: "M",
  age: 54,
  premium: 50000,
  face: 70000,
  assumedReturn: 0.015,
  vu15: false,
  eNotice: true,
  fx: 32,
});
assert.equal(uot.product.currency, "USD");
assert.equal(uot.fee, 0.05);
assert.equal(uot.feeAmount, 2500);
assert.equal(uot.net, 47500);
assert.equal(uot.allocated.items[0].code, "USD02");
assert.ok(uot.allocated.items.some((item) => item.code === "FRD11" && item.weight === 5 && item.reinvest === 100));
assert.ok(uot.allocated.incomeCode);
assert.equal(uot.exam.status, "within");
assert.equal(defaultAllocState("UOT").diaCode, "FRD11");
assert.equal(defaultAllocState("UOS").diaCode, "none");

const html = fs.readFileSync("investment/index.html", "utf8");
assert.match(html, /noindex, nofollow/);
assert.match(html, /115\/12\/11|客戶簡報模式/);
assert.match(html, /id="chartAlloc"/);
assert.match(html, /歷史假設模擬/);
assert.match(html, /js\/theme-boot\.js/);
assert.doesNotMatch(html, /業務須知|佣金|電話/);
assert.doesNotMatch(html, /uploads\//);

const engine = fs.readFileSync("js/investment.js", "utf8");
assert.doesNotMatch(engine, /uploads\//);
assert.doesNotMatch(fs.readFileSync("js/app-investment.js", "utf8"), /佣金|業務須知/);

console.log("investment tests ok");
