import { test } from "node:test";
import assert from "node:assert/strict";
import { signedAmount, planMath, reduceTxStats, aggregateAnalytics, evalAmountExpr, monthBreakdown, parseTngReply, tngKey, dateAmtKey } from "./money.ts";

test("dateAmtKey: loose amount+date match (ignores time)", () => {
  assert.equal(dateAmtKey(-5, "2026-07-19"), "5.00|2026-07-19");
  assert.equal(dateAmtKey(5, "2026-07-19"), dateAmtKey(-5, "2026-07-19"));
  assert.notEqual(dateAmtKey(5, "2026-07-19"), dateAmtKey(5, "2026-07-20"));
});

test("monthBreakdown: categories %, daily, accounts, merchants, income split", () => {
  const rows = [
    { amount: -50, occurred_on: "2026-07-02", category: "Food", note: "Grab", accountName: "TnG" },
    { amount: -30, occurred_on: "2026-07-02", category: "Food", note: "Grab", accountName: "TnG" },
    { amount: -20, occurred_on: "2026-07-10", category: "Transport", note: "MRT", accountName: "TnG" },
    { amount: 3000, occurred_on: "2026-07-01", category: "Salary", note: "Payslip", accountName: "Public Bank" },
    { amount: 100, occurred_on: "2026-07-05", category: "Gift", note: "Angpow", accountName: "Public Bank" },
    { amount: -500, occurred_on: "2026-07-03", category: "Transfer", note: "to TnG", accountName: "Public Bank" }, // excluded
  ];
  const b = monthBreakdown(rows, "2026-07");
  assert.equal(b.totalSpend, 100);
  assert.equal(b.totalIncome, 3100);
  assert.equal(b.net, 3000);
  assert.equal(b.daily.length, 31);
  assert.equal(b.daily[1].spend, 80);   // day 2 = 50+30
  assert.equal(b.daily[9].spend, 20);   // day 10
  assert.deepEqual(b.categories[0], { category: "Food", total: 80, count: 2, pct: 80 });
  assert.equal(b.accounts.find((a) => a.name === "TnG")?.spend, 100);
  assert.equal(b.accounts.find((a) => a.name === "Public Bank")?.income, 3100);
  assert.equal(b.topMerchants[0].name, "Grab");
  assert.equal(b.income.salary, 3000);
  assert.equal(b.income.other, 100);
});

test("parseTngReply: array of signed rows -> abs amount + kind, junk skipped", () => {
  const txt = `Here:\n\`\`\`json
[{"amount":-5.00,"merchant":"Starbucks","date":"2026-07-15","time":"09:14"},
 {"amount":-12.5,"merchant":"Grab","date":"2026-07-15","time":"12:30:00"},
 {"amount":50,"merchant":"Reload","date":"2026-07-15","time":"08:00","kind":"income"},
 {"amount":0,"merchant":"bad"}]\`\`\``;
  const items = parseTngReply(txt);
  assert.equal(items.length, 3);
  assert.deepEqual(items[0], { amount: 5, kind: "spend", merchant: "Starbucks", date: "2026-07-15", time: "09:14" });
  assert.equal(items[1].time, "12:30");  // seconds trimmed
  assert.equal(items[2].kind, "income");
  assert.equal(parseTngReply("no array here").length, 0);
});

test("tngKey: stable dedup key on amount+date+time", () => {
  assert.equal(tngKey(-5, "2026-07-15", "09:14"), "5.00|2026-07-15|09:14");
  assert.equal(tngKey(5, "2026-07-15", "09:14:33"), "5.00|2026-07-15|09:14");
  assert.notEqual(tngKey(5, "2026-07-15", "09:14"), tngKey(5, "2026-07-15", "09:15"));
});

test("evalAmountExpr: arithmetic, aliases, junk rejection", () => {
  assert.equal(evalAmountExpr("12+7.5"), 19.5);
  assert.equal(evalAmountExpr("10*3-5"), 25);
  assert.equal(evalAmountExpr("45/2"), 22.5);
  assert.equal(evalAmountExpr("(4+6)×1.5"), 15);       // alias ×
  assert.equal(evalAmountExpr("30.65"), 30.65);        // plain number passes through
  assert.equal(evalAmountExpr("1,200+50"), 1250);      // commas stripped
  assert.equal(evalAmountExpr("-20+5"), 15);           // result forced positive (abs)
  assert.equal(evalAmountExpr("10/3"), 3.33);          // rounded to 2dp
  assert.ok(Number.isNaN(evalAmountExpr("")));
  assert.ok(Number.isNaN(evalAmountExpr("abc")));
  assert.ok(Number.isNaN(evalAmountExpr("1+alert(1)")));
  assert.ok(Number.isNaN(evalAmountExpr("(1+2")));     // unbalanced paren
  assert.ok(Number.isNaN(evalAmountExpr("1++")));      // dangling operator
});
import { parseReceiptReply } from "./receipt.ts";

test("spend is negative, income is positive, sign of input ignored", () => {
  assert.equal(signedAmount("spend", 25), -25);
  assert.equal(signedAmount("spend", -25), -25); // abs first
  assert.equal(signedAmount("income", 3000), 3000);
});

test("below buffer: not safe, reports how much to go", () => {
  const r = planMath(6000, 2000, 6); // target 12000
  assert.equal(r.target, 12000);
  assert.equal(r.safe, false);
  assert.equal(r.toGo, 6000);
  assert.equal(r.surplus, 0);
});

test("above buffer: safe, reports idle surplus", () => {
  const r = planMath(15000, 2000, 6); // target 12000
  assert.equal(r.safe, true);
  assert.equal(r.surplus, 3000);
  assert.equal(r.toGo, 0);
});

test("exactly at buffer counts as safe", () => {
  const r = planMath(12000, 2000, 6);
  assert.equal(r.safe, true);
  assert.equal(r.surplus, 0);
});

test("reduceTxStats: splits month vs 90-day, spend/income by sign", () => {
  const rows = [
    { amount: -100, occurred_on: "2026-07-05" }, // this month spend
    { amount: 3000, occurred_on: "2026-07-01" }, // this month income
    { amount: -50, occurred_on: "2026-06-20" },  // last month spend (in 90d)
  ];
  const r = reduceTxStats(rows, "2026-07-01");
  assert.equal(r.month.spend, 100);
  assert.equal(r.month.income, 3000);
  assert.equal(r.month.net, 2900);
  assert.equal(r.avgSpendRaw, 150 / 3); // (100+50)/3
  assert.equal(r.hasData, true);
});

test("reduceTxStats: no rows => hasData false, zero avg", () => {
  const r = reduceTxStats([], "2026-07-01");
  assert.equal(r.hasData, false);
  assert.equal(r.avgSpendRaw, 0);
  assert.equal(r.month.net, 0);
});

test("transfers are excluded from spend/income stats", () => {
  const rows = [
    { amount: -100, occurred_on: "2026-07-05", category: "Transfer" }, // bank -> TnG
    { amount: 100, occurred_on: "2026-07-05", category: "Transfer" },
    { amount: -30, occurred_on: "2026-07-06", category: "Food" },
  ];
  const r = reduceTxStats(rows, "2026-07-01");
  assert.equal(r.month.spend, 30);   // transfer's -100 NOT counted
  assert.equal(r.month.income, 0);   // transfer's +100 NOT counted
});

test("aggregateAnalytics: month buckets + category totals, transfers skipped", () => {
  const rows = [
    { amount: -50, occurred_on: "2026-07-02", category: "Food" },
    { amount: -20, occurred_on: "2026-07-03", category: "Food" },
    { amount: -10, occurred_on: "2026-07-04", category: "Transport" },
    { amount: 3000, occurred_on: "2026-07-01", category: null },
    { amount: -99, occurred_on: "2026-06-15", category: "Bills" },   // last month
    { amount: -500, occurred_on: "2026-07-05", category: "Transfer" }, // skipped
  ];
  const a = aggregateAnalytics(rows, "2026-07-14", 3);
  assert.equal(a.months.length, 3);
  assert.deepEqual(a.months.map((m) => m.ym), ["2026-05", "2026-06", "2026-07"]);
  assert.equal(a.months[2].spend, 80);
  assert.equal(a.months[2].income, 3000);
  assert.equal(a.months[1].spend, 99);
  assert.deepEqual(a.categories[0], { category: "Food", total: 70 }); // sorted desc, this month only
  assert.equal(a.categories.find((c) => c.category === "Transfer"), undefined);
});

test("parseReceiptReply: clean JSON, fenced JSON, and junk", () => {
  const clean = parseReceiptReply('{"amount": 25.5, "merchant": "TNG", "date": "2026-07-10", "category": "Transport"}');
  assert.equal(clean.amount, 25.5);
  assert.equal(clean.merchant, "TNG");
  assert.equal(clean.date, "2026-07-10");

  const fenced = parseReceiptReply('Here you go:\n```json\n{"amount": 12, "merchant": "KFC", "date": null, "category": "Food"}\n```');
  assert.equal(fenced.amount, 12);
  assert.equal(fenced.category, "Food");

  const junk = parseReceiptReply("sorry, I cannot read this image");
  assert.equal(junk.amount, null);

  const badDate = parseReceiptReply('{"amount": 5, "merchant": "X", "date": "10/07/2026", "category": "Other"}');
  assert.equal(badDate.date, null); // non-ISO date rejected
  assert.equal(badDate.amount, 5);
});
