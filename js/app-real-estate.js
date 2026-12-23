import { fillVersion, loadJson } from "./ui.js";
import { quoteSavings } from "./calc.js";
import { pfkCell, pfkPremiumFromAmount, pfkSchedule } from "./real-estate.js";
import {
  borrowingCapacity,
  milestoneYears,
  mortgageSchedule,
  planSchedule,
  projectUos,
  uosFeeRate,
  uosPayout,
} from "./real-estate-v9.js";

const STORE = "quote-show-estate-v9";
const THEME = "quote-show-estate-theme";
const $ = (id) => document.querySelector(id);
const num = (id) => {
  const text = String($(id).value).replace(/,/g, "").trim();
  if (text === "") return NaN;
  return Number(text);
};
const whole = (value) => (Number.isFinite(value) ? Math.round(value).toLocaleString("zh-Hant") : "—");
const esc = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
const signedClass = (value) => (Number.isFinite(value) && value < 0 ? "up" : "");

function showError(id, message) {
  const node = $(id);
  node.hidden = !message;
  node.textContent = message || "";
}

let funds = [];
let rates = [];
let fundByCode = new Map();
let pfk = { meta: {}, grid: {} };
let uosTables = null;
let fpeMeta = null;
const fpeTables = new Map();
let sex = 1;
let product = "FPE";
let term = 2;
let scenario = "M";
let graceUnit = "month";
let honor = "先生";
let viewYear = 5;
let rows = [{ code: "ACE17", percent: 100, nav: 67.74, dividend: 0.8322 }];
let latest = null;
let hydrating = false;

const defaults = () => ({
  age: "46", sex: 1, product: "FPE", term: 2, scenario: "M", sumWan: "28.7", fx: "32",
  loanWan: "850", rate1: "3", rate2: "", rate3: "", loanYears: "30", grace: "0", graceUnit: "month",
  salary: "80", dti: "60", investWan: "510", uosReturn: "3", buyFx: "32", payoutFx: "32",
  useYield: false, yieldRate: "14.3", clientName: "客戶", honor: "先生",
  rows: [{ code: "ACE17", percent: 100, nav: 67.74, dividend: 0.8322 }],
});

function applyTheme(mode) {
  const dark = mode === "dark" || (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("#themeToggle").textContent = dark ? "淺色模式" : "深色模式";
}

function setSeg(id, attr, value) {
  document.querySelectorAll(`#${id} button`).forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset[attr] === String(value) ? "true" : "false");
  });
}

function readState() {
  return {
    age: $("#age").value, sex, product, term, scenario, sumWan: $("#sumWan").value, fx: $("#fx").value,
    loanWan: $("#loanWan").value, rate1: $("#rate1").value, rate2: $("#rate2").value, rate3: $("#rate3").value,
    loanYears: $("#loanYears").value, grace: $("#grace").value, graceUnit,
    salary: $("#salary").value, dti: $("#dti").value, investWan: $("#investWan").value, uosReturn: $("#uosReturn").value,
    buyFx: $("#buyFx").value, payoutFx: $("#payoutFx").value, useYield: $("#useYield").checked, yieldRate: $("#yieldRate").value,
    clientName: $("#clientName").value, honor, rows,
  };
}

function remember() {
  if (hydrating) return;
  localStorage.setItem(STORE, JSON.stringify(readState()));
}

function restore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || "null"); } catch { saved = null; }
  const state = saved && typeof saved === "object" ? { ...defaults(), ...saved } : defaults();
  hydrating = true;
  for (const id of ["age", "sumWan", "fx", "loanWan", "rate1", "rate2", "rate3", "loanYears", "grace", "salary", "dti", "investWan", "uosReturn", "buyFx", "payoutFx", "yieldRate", "clientName"]) {
    if (state[id] != null) $(`#${id}`).value = state[id];
  }
  $("#useYield").checked = Boolean(state.useYield);
  sex = Number(state.sex) === 2 ? 2 : 1;
  product = state.product === "PFK" ? "PFK" : "FPE";
  term = Number(state.term) === 1 ? 1 : 2;
  scenario = ["M", "L", "G"].includes(state.scenario) ? state.scenario : "M";
  graceUnit = state.graceUnit === "year" ? "year" : "month";
  honor = state.honor === "小姐" ? "小姐" : "先生";
  rows = Array.isArray(state.rows) && state.rows.length ? state.rows : defaults().rows;
  setSeg("sexSeg", "sex", sex);
  setSeg("productSeg", "product", product);
  setSeg("termSeg", "term", term);
  setSeg("scenarioSeg", "scenario", scenario);
  setSeg("graceSeg", "grace", graceUnit);
  setSeg("honorSeg", "honor", honor);
  hydrating = false;
}

async function fpeProduct() {
  if (!fpeMeta) fpeMeta = await loadJson("/data/savings/FPE.json");
  if (!fpeTables.has(term)) fpeTables.set(term, await loadJson(`/data/savings/FPE/${term}.json`));
  return { ...fpeMeta, tables: fpeTables.get(term) };
}

function fundOf(row) {
  const fund = fundByCode.get(row.code);
  if (!fund) return null;
  return {
    ...fund,
    nav: Number(row.nav) > 0 ? Number(row.nav) : fund.nav,
    dividend: row.dividend === "" || row.dividend == null ? fund.dividend : Number(row.dividend),
  };
}

function renderFundRows() {
  $("#fundRows").innerHTML = rows.map((row, index) => {
    const fund = fundOf(row);
    return `<div class="fund">
      <div class="finder">
        <label>基金 ${index + 1}<input data-search="${index}" type="search" autocomplete="off" placeholder="輸入代碼或名稱" value="${esc(fund ? `${fund.code} ${fund.shortName}` : row.code || "")}"></label>
        <div class="matches" data-matches="${index}" hidden></div>
      </div>
      <div class="two">
        <label>比例（%）<input data-weight="${index}" type="text" inputmode="decimal" value="${esc(row.percent)}"></label>
        <label>淨值<input data-nav="${index}" type="text" inputmode="decimal" value="${esc(row.nav ?? fund?.nav ?? "")}"></label>
        <label>每單位配息<input data-div="${index}" type="text" inputmode="decimal" value="${esc(row.dividend ?? fund?.dividend ?? "")}"></label>
        <button type="button" class="ghost" data-remove="${index}">刪除</button>
      </div>
    </div>`;
  }).join("");
}

function matches(query) {
  const text = query.trim().toLowerCase();
  const pool = text ? funds.filter((fund) => `${fund.code} ${fund.shortName} ${fund.name || ""}`.toLowerCase().includes(text)) : funds;
  return pool.slice(0, 12);
}

async function policyRows() {
  const age = num("#age");
  const sum = num("#sumWan");
  const fx = num("#fx");
  if (product === "FPE") {
    const item = await fpeProduct();
    const scenarioNo = scenario === "L" ? 1 : scenario === "G" ? 3 : 2;
    const quote = quoteSavings(item, {
      age, sex, term, sum, scenario: scenarioNo, mode: "PUA",
      method1: "金融機構轉帳", method2: "金融機構轉帳",
    });
    return {
      premium: quote.renewal || quote.first || quote.payable,
      rows: quote.rows.slice(0, 40).map((row) => ({ year: row.t, age: row.age, cash: row.X, death: row.W })),
      fx,
    };
  }
  const cell = pfkCell(pfk.grid, sex === 1 ? "M" : "F", term, age);
  if (!cell) throw new Error("PFK 沒有這個年齡或繳費年期的資料");
  const premium = pfkPremiumFromAmount(cell, sum, pfk.meta);
  const schedule = pfkSchedule({
    cell, scenario, amountWan: sum, fx: 1, unit: "USD", premiumUsd: premium, payYears: term, age,
    loan: { principal: 1, annualPercent: 0, years: 1, graceYears: 0 },
  });
  if (schedule.error) throw new Error(schedule.error);
  return {
    premium,
    rows: schedule.rows.slice(0, 40).map((row) => ({ year: row.year, age: row.age, cash: row.cash, death: row.cover })),
    fx,
  };
}

function chartSvg(rows, crossover) {
  const width = 640;
  const height = 240;
  const pad = 36;
  const maxLoan = Math.max(...rows.map((row) => Math.max(row.loanBalance, row.cash)), 1);
  const maxUse = Math.max(...rows.map((row) => Math.abs(row.usable)), 1);
  const x = (year) => pad + (year - 1) / 39 * (width - pad * 2);
  const yLeft = (value) => height - pad - value / maxLoan * (height - pad * 2);
  const yRight = (value) => height - pad - value / maxUse * (height - pad * 2);
  const line = (key, scale) => rows.map((row, index) => `${index ? "L" : "M"}${x(row.year).toFixed(1)},${scale(row[key]).toFixed(1)}`).join(" ");
  const mark = crossover ? `<line x1="${x(crossover)}" x2="${x(crossover)}" y1="${pad}" y2="${height - pad}" /><text class="hit" x="${x(crossover) + 4}" y="${pad + 12}">交叉 ${crossover}</text>` : "";
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="房貸餘額、保單現價與每年可運用配息">
    <path class="loan" d="${line("loanBalance", yLeft)}"></path>
    <path class="cash" d="${line("cash", yLeft)}"></path>
    <path class="use" d="${line("usable", yRight)}"></path>
    ${mark}
    <text x="${pad}" y="16">左軸：房貸餘額與保單現價</text>
    <text x="${width - pad}" y="16" text-anchor="end">右軸：每年可運用配息</text>
  </svg>`;
}

function paintYear(plan) {
  const row = plan.rows[viewYear - 1] || plan.rows[0];
  if (!row) return;
  $("#yearSlider").value = String(row.year);
  $("#yearLabel").textContent = `第 ${row.year} 年`;
  const progress = row.loanBalance > 0 ? Math.min(100, row.cash / row.loanBalance * 100) : 100;
  $("#heroCards").innerHTML = `
    <article><span>現價清償進度</span><b>${progress.toFixed(1)}%</b><small class="${signedClass(row.gap)}">現價－房貸 ${whole(row.gap)}</small></article>
    <article><span>每月可運用配息</span><b>${whole(row.usable / 12)}</b><small>年配息 ${whole(latest.payout.annual)}</small></article>
    <article><span>合計身故餘額</span><b class="${signedClass(row.deathBalance)}">${whole(row.deathBalance)}</b><small>合計身故金 ${whole(row.totalDeath)}</small></article>`;
  $("#detailKpis").innerHTML = `
    <div><span>房貸餘額</span><b>${whole(row.loanBalance)}</b></div>
    <div><span>分紅保單現價</span><b>${whole(row.cash)}</b></div>
    <div><span>可領回金額</span><b>${whole(row.reclaim)}</b></div>
    <div><span>分紅身故金</span><b>${whole(row.policyDeath)}</b></div>
    <div><span>真鑫富身故金</span><b>${whole(row.uosDeath)}</b></div>
    <div><span>真鑫富帳戶價值</span><b>${whole(row.uosAccount)}</b></div>
    <div><span>每年可運用配息</span><b>${whole(row.usable)}</b></div>
    <div><span>當年房貸還款</span><b>${whole(row.yearPayments)}</b></div>`;
}

function paintTables(plan) {
  const head = `<tr><th>年</th><th>房貸餘額</th><th>保單現價</th><th>現價－房貸</th><th>合計身故金</th><th>身故餘額</th><th>可領回</th><th>可運用配息</th></tr>`;
  const body = plan.rows.map((row) => `<tr class="${row.year === plan.crossover ? "hl" : ""}"><td>${row.year}</td><td>${whole(row.loanBalance)}</td><td>${whole(row.cash)}</td><td class="${signedClass(row.gap)}">${whole(row.gap)}</td><td>${whole(row.totalDeath)}</td><td class="${signedClass(row.deathBalance)}">${whole(row.deathBalance)}</td><td>${whole(row.reclaim)}</td><td>${whole(row.usable)}</td></tr>`).join("");
  $("#yearTable").innerHTML = head + body;
  $("#yearCards").innerHTML = plan.rows.map((row) => `<article class="${row.year === plan.crossover ? "hl" : ""}"><b>第 ${row.year} 年</b><span>房貸餘額 ${whole(row.loanBalance)}</span><span>保單現價 ${whole(row.cash)}</span><span class="${signedClass(row.gap)}">現價－房貸 ${whole(row.gap)}</span><span class="${signedClass(row.deathBalance)}">身故餘額 ${whole(row.deathBalance)}</span><span>可領回 ${whole(row.reclaim)}</span><span>可運用配息 ${whole(row.usable)}</span></article>`).join("");
  const miles = milestoneYears(plan.crossover, 30);
  $("#mileTable").innerHTML = `<tr><th>年</th><th>房貸餘額</th><th>現價</th><th>現價－房貸</th><th>身故餘額</th><th>可運用配息</th></tr>` + miles.map((year) => {
    const row = plan.rows[year - 1];
    return `<tr class="${year === plan.crossover ? "hl" : ""}"><td>${year}${year === plan.crossover ? " 交叉" : ""}</td><td>${whole(row.loanBalance)}</td><td>${whole(row.cash)}</td><td class="${signedClass(row.gap)}">${whole(row.gap)}</td><td class="${signedClass(row.deathBalance)}">${whole(row.deathBalance)}</td><td>${whole(row.usable)}</td></tr>`;
  }).join("");
  $("#refTable").innerHTML = `<tr><th>年</th><th>真鑫富帳戶</th><th>真鑫富身故</th><th>分紅身故</th></tr>` + [1, 5, 10, 17, 20, 30, 40].map((year) => {
    const row = plan.rows[year - 1];
    return `<tr><td>${year}</td><td>${whole(row.uosAccount)}</td><td>${whole(row.uosDeath)}</td><td>${whole(row.policyDeath)}</td></tr>`;
  }).join("");
}

async function render() {
  remember();
  const premium = num("#investWan") * 10000;
  const graceRaw = num("#grace");
  const graceMonths = graceUnit === "year" ? graceRaw * 12 : graceRaw;
  const mortgage = mortgageSchedule({
    principal: num("#loanWan") * 10000,
    years: num("#loanYears"),
    graceMonths,
    rate1: num("#rate1"),
    rate2: $("#rate2").value.trim() === "" ? "" : num("#rate2"),
    rate3: $("#rate3").value.trim() === "" ? "" : num("#rate3"),
  });
  if (mortgage.error) {
    showError("#planError", mortgage.error);
    return;
  }
  let payout;
  if ($("#useYield").checked) {
    const monthly = premium * num("#yieldRate") / 100 / 12;
    payout = { fee: uosFeeRate(premium), monthly, annual: monthly * 12, lines: [], weight: 100 };
  } else {
    payout = uosPayout({
      premium,
      buyFx: num("#buyFx"),
      payoutFx: num("#payoutFx"),
      funds: rows.map((row) => {
        const fund = fundOf(row);
        return fund ? { ...row, nav: fund.nav, dividend: fund.dividend, periods: fund.periods, currency: fund.currency } : { ...row, missing: true };
      }),
    });
  }
  if (payout.error) {
    showError("#planError", payout.error);
    return;
  }
  const uos = projectUos({
    premium, age: num("#age"), sex, assumedReturn: num("#uosReturn") / 100, tables: uosTables,
  });
  if (uos.error) {
    showError("#planError", uos.error);
    return;
  }
  let policy;
  try { policy = await policyRows(); } catch (error) {
    showError("#planError", error.message || "分紅保單無法試算");
    return;
  }
  showError("#planError", "");
  const plan = planSchedule({
    mortgage,
    policyRows: policy.rows,
    uosRows: uos.rows,
    annualDividend: payout.annual,
    fx: num("#fx"),
  });
  const capacity = borrowingCapacity({ salaryWan: num("#salary"), dti: num("#dti") / 100, annualPercent: num("#rate1"), years: num("#loanYears") });
  latest = { mortgage, payout, uos, policy, plan, premium, capacity };
  if (!plan.crossover && viewYear === 5) viewYear = 5;
  if (plan.crossover && $("#yearSlider").dataset.ready !== "1") {
    viewYear = plan.crossover;
    $("#yearSlider").dataset.ready = "1";
  }
  viewYear = Math.min(40, Math.max(1, viewYear));
  const feeText = payout.fee == null ? "—" : `${(payout.fee * 100).toFixed(0)}%`;
  $("#planNote").textContent = `月付 ${whole(mortgage.firstPayment)} 元，總利息 ${whole(mortgage.totalInterest)} 元。可貸初估 ${capacity == null ? "—" : whole(capacity / 10000)} 萬。真鑫富費用率 ${feeText}，基本保額 ${whole(uos.face)} 元。月配息 ${whole(payout.monthly)} 元，扣房貸後 ${whole(payout.monthly - mortgage.firstPayment)} 元。分紅保費每期 ${whole(policy.premium)} 美元。配息、紅利與報酬都不是保證。`;
  $("#crossNote").textContent = plan.crossover
    ? `第 ${plan.crossover} 年起，分紅保單現價試算高於房貸餘額。交叉年及之前，每年可運用配息已扣除當年房貸。`
    : "表列 40 年內，分紅保單現價試算還沒有高於房貸餘額。";
  $("#fundTable").innerHTML = `<tr><th>基金</th><th>單位數</th><th>每月配息</th></tr>${(payout.lines || []).map((line) => `<tr><td>${esc(line.code || "")}</td><td>${line.units ? line.units.toFixed(2) : "—"}</td><td>${whole(line.monthly)}</td></tr>`).join("")}<tr class="hl"><td>合計</td><td></td><td>${whole(payout.monthly)}</td></tr>`;
  $("#fundWeight").textContent = Math.abs((payout.weight || 0) - 100) < 1e-6 ? "比例合計 100%" : `比例合計 ${payout.weight || 0}%`;
  paintYear(plan);
  paintTables(plan);
  $("#planChart").innerHTML = chartSvg(plan.rows, plan.crossover);
  const y1 = plan.rows[0];
  const cross = plan.crossover ? plan.rows[plan.crossover - 1] : null;
  $("#compareCards").innerHTML = `
    <article class="story"><h3>規劃前</h3><p>貸款 ${whole(num("#loanWan"))} 萬，每月房貸 ${whole(mortgage.firstPayment)} 元由自己支付。沒有這張分紅保單的現價可對照剩餘本金。</p></article>
    <article class="plan"><h3>規劃後（舉例）</h3><p>月配息試算 ${whole(payout.monthly)} 元，扣房貸後 ${whole(payout.monthly - mortgage.firstPayment)} 元。第 1 年現價減房貸 ${whole(y1.gap)} 元。${cross ? `第 ${plan.crossover} 年現價減房貸 ${whole(cross.gap)} 元，身故餘額 ${whole(cross.deathBalance)} 元。` : ""}配息與紅利不保證。</p></article>`;
  $("#refNote").textContent = `基金清單 ${funds.length} 檔。淨值與配息是快照，可在上方改。`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawClientCard() {
  if (!latest) return;
  const canvas = $("#cardCanvas");
  const ctx = canvas.getContext("2d");
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#fbf6ee");
  bg.addColorStop(1, "#f3e6d2");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#1d3354";
  ctx.font = "700 42px 'Noto Sans TC', sans-serif";
  const name = ($("#clientName").value || "客戶").trim();
  ctx.fillText(name, 64, 110);
  ctx.font = "500 28px 'Noto Sans TC', sans-serif";
  ctx.fillStyle = "#8a6232";
  ctx.fillText(honor, 64 + ctx.measureText(name).width + 120, 110);
  ctx.fillStyle = "#1d3354";
  ctx.font = "700 36px 'Noto Sans TC', sans-serif";
  ctx.fillText("房產活化規劃摘要", 64, 170);
  const cross = latest.plan.crossover;
  const row = cross ? latest.plan.rows[cross - 1] : latest.plan.rows[4];
  const lines = [
    `條件：${$("#age").value} 歲${sex === 1 ? "男" : "女"}，貸款 ${$("#loanWan").value} 萬，利率 ${$("#rate1").value}%`,
    `${product} 保額 ${$("#sumWan").value} 萬美元，真鑫富 ${$("#investWan").value} 萬`,
    `交叉年：${cross ? `第 ${cross} 年` : "40 年內未交叉"}`,
    `每月可運用配息：${whole((latest.payout.monthly || 0) - latest.mortgage.firstPayment)} 元`,
    `該年合計身故餘額：${whole(row.deathBalance)} 元`,
  ];
  ctx.font = "500 26px 'Noto Sans TC', sans-serif";
  lines.forEach((line, index) => ctx.fillText(line, 64, 230 + index * 42));
  ctx.fillStyle = "#5a5147";
  ctx.font = "500 22px 'Noto Sans TC', sans-serif";
  ctx.fillText("米色：房貸餘額　　深藍：分紅保單現價", 64, 470);
  const years = [1, 5, 10, 15, 20, 30];
  const baseY = 900;
  const max = Math.max(...years.map((year) => Math.max(latest.plan.rows[year - 1].cash, latest.plan.rows[year - 1].loanBalance)), 1);
  years.forEach((year, index) => {
    const item = latest.plan.rows[year - 1];
    const x = 90 + index * 160;
    const loanH = item.loanBalance / max * 280;
    const cashH = item.cash / max * 280;
    ctx.fillStyle = "#c4b49a";
    ctx.fillRect(x, baseY - loanH, 46, loanH);
    ctx.fillStyle = "#1d3354";
    ctx.fillRect(x + 52, baseY - cashH, 46, cashH);
    ctx.fillStyle = "#5a5147";
    ctx.font = "500 22px 'Noto Sans TC', sans-serif";
    ctx.fillText(`${year}年`, x + 18, baseY + 32);
  });
  ctx.fillStyle = "#8a6232";
  roundRect(ctx, 48, 1188, 984, 120, 18);
  ctx.fill();
  ctx.fillStyle = "#fffdf9";
  ctx.font = "500 22px 'Noto Sans TC', sans-serif";
  ctx.fillText("分紅非保證，配息率、匯率與利率都可能波動。", 72, 1236);
  ctx.fillText("本圖是舉例試算，不構成投資或收益承諾。以正式建議書為準。", 72, 1274);
  const url = canvas.toDataURL("image/png");
  const preview = $("#cardPreview");
  preview.src = url;
  preview.hidden = false;
  const link = document.createElement("a");
  link.href = url;
  link.download = `房產活化-${name}.png`;
  link.click();
}

function bind() {
  document.querySelectorAll(".maintabs button").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".maintabs button").forEach((item) => item.setAttribute("aria-selected", item === button ? "true" : "false"));
      $("#tabCalc").hidden = button.dataset.tab !== "calc";
      $("#tabScript").hidden = button.dataset.tab !== "script";
      $("#tabRef").hidden = button.dataset.tab !== "ref";
    });
  });
  const rerender = () => { render(); };
  document.querySelector(".estate").addEventListener("input", (event) => {
    const target = event.target;
    if (target.matches("[data-search]")) {
      const index = Number(target.dataset.search);
      const host = document.querySelector(`[data-matches="${index}"]`);
      host.hidden = false;
      host.innerHTML = matches(target.value).map((fund) => `<button type="button" data-pick="${esc(fund.code)}" data-row="${index}">${esc(fund.code)} ${esc(fund.shortName)}</button>`).join("");
      return;
    }
    if (target.matches("[data-weight]")) rows[Number(target.dataset.weight)].percent = Number(String(target.value).replace(/,/g, ""));
    if (target.matches("[data-nav]")) rows[Number(target.dataset.nav)].nav = target.value;
    if (target.matches("[data-div]")) rows[Number(target.dataset.div)].dividend = target.value;
    if (target.id === "yearSlider") {
      viewYear = Number(target.value);
      if (latest) paintYear(latest.plan);
      return;
    }
    if (target.matches("input")) rerender();
  });
  document.querySelector(".estate").addEventListener("click", (event) => {
    const pick = event.target.closest("[data-pick]");
    if (pick) {
      const fund = fundByCode.get(pick.dataset.pick);
      rows[Number(pick.dataset.row)] = { code: fund.code, percent: rows[Number(pick.dataset.row)].percent, nav: fund.code === "ACE17" ? 67.74 : fund.nav, dividend: fund.dividend };
      renderFundRows();
      rerender();
    }
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      rows.splice(Number(remove.dataset.remove), 1);
      renderFundRows();
      rerender();
    }
  });
  $("#sexSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    sex = Number(button.dataset.sex);
    setSeg("sexSeg", "sex", sex);
    honor = sex === 1 ? "先生" : "小姐";
    setSeg("honorSeg", "honor", honor);
    rerender();
  });
  $("#productSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    product = button.dataset.product;
    setSeg("productSeg", "product", product);
    rerender();
  });
  $("#termSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    term = Number(button.dataset.term);
    setSeg("termSeg", "term", term);
    rerender();
  });
  $("#scenarioSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    scenario = button.dataset.scenario;
    setSeg("scenarioSeg", "scenario", scenario);
    rerender();
  });
  $("#graceSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    graceUnit = button.dataset.grace;
    setSeg("graceSeg", "grace", graceUnit);
    rerender();
  });
  $("#honorSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    honor = button.dataset.honor;
    setSeg("honorSeg", "honor", honor);
  });
  $("#yearPrev").addEventListener("click", () => { viewYear = Math.max(1, viewYear - 1); if (latest) paintYear(latest.plan); });
  $("#yearNext").addEventListener("click", () => { viewYear = Math.min(40, viewYear + 1); if (latest) paintYear(latest.plan); });
  $("#jumpCross").addEventListener("click", () => { if (latest?.plan.crossover) { viewYear = latest.plan.crossover; paintYear(latest.plan); } });
  $("#fundAdd").addEventListener("click", () => { rows.push({ code: "", percent: 0 }); renderFundRows(); });
  $("#fundEven").addEventListener("click", () => {
    const share = rows.length ? +(100 / rows.length).toFixed(2) : 0;
    rows.forEach((row) => { row.percent = share; });
    renderFundRows();
    rerender();
  });
  $("#makeCard").addEventListener("click", drawClientCard);
  $("#resetAll").addEventListener("click", () => {
    localStorage.removeItem(STORE);
    $("#yearSlider").dataset.ready = "";
    restore();
    renderFundRows();
    rerender();
  });
  $("#themeToggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem(THEME, next);
    applyTheme(next);
  });
  document.querySelectorAll("input[data-group]").forEach((input) => {
    input.addEventListener("blur", () => {
      const value = Number(String(input.value).replace(/,/g, ""));
      if (Number.isFinite(value)) input.value = value.toLocaleString("zh-Hant");
    });
  });
}

applyTheme(localStorage.getItem(THEME) || "system");
try {
  const catalog = await loadJson("/data/products.json");
  fillVersion(catalog);
} catch { /* 版號讀不到時仍可試算 */ }
try {
  const fundFile = await loadJson("/data/real-estate/funds.json");
  funds = fundFile.funds || [];
  rates = fundFile.rates || [];
  fundByCode = new Map(funds.map((fund) => [fund.code, fund]));
  $("#fundSource").textContent = fundFile.source || "";
} catch {
  showError("#bootError", "基金清單載入失敗。");
}
try { pfk = await loadJson("/data/real-estate/pfk.json"); } catch { pfk = { meta: {}, grid: {} }; }
try { uosTables = await loadJson("/data/real-estate/uos.json"); } catch { showError("#bootError", "真鑫富費率載入失敗。"); }
restore();
bind();
renderFundRows();
await render();
