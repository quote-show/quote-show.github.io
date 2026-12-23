import { fillVersion, loadJson, watchTables } from "./ui.js";
import {
  CURRENCY_NAME,
  defaultAllocState,
  faceRange,
  feeRate,
  formatAmount,
  insuranceAgeFromBirthday,
  isFxProduct,
  isSlotProduct,
  parseBirthday,
  quoteInvestment,
  shownAnnual,
  shownCumulative,
  growthRate,
} from "./investment.js";

const THEME = "quote-show-estate-theme";
const $ = (id) => document.querySelector(id);
const esc = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
const num = (id) => {
  const text = String($(id).value).replace(/,/g, "").trim();
  if (text === "") return NaN;
  return Number(text);
};

let catalog = null;
let fundsFile = null;
let fundsByCode = new Map();
let type = "A";
let sex = "M";
let vu15 = false;
let alloc = defaultAllocState("UOS");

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

function money(value) {
  const product = catalog.products[$("#prod").value];
  return formatAmount(product.currency, value);
}

function unit() {
  return catalog.products[$("#prod").value].currency === "TWD" ? "元" : "美元";
}

function eligible(product) {
  return fundsFile.funds.filter((fund) => fund.products.includes(product));
}

function optInfo(fund) {
  const yieldText = fund.yield > 0 ? `配息 ${(fund.yield * 100).toFixed(2)}%` : "不配息";
  const annual = shownAnnual(fundsFile.returns[fund.code]);
  const annualText = annual == null ? "—" : `${(annual * 100).toFixed(2)}%`;
  return `（${CURRENCY_NAME[fund.currency] || "—"}，${yieldText}／含息年化 ${annualText}）`;
}

function optionsHtml(list, current, extra = "") {
  return extra + list.map((fund) => `<option value="${fund.code}"${fund.code === current ? " selected" : ""}>${esc(fund.code)} ${esc(fund.name)}${esc(optInfo(fund))}</option>`).join("");
}

function readAllocFromDom() {
  return {
    product: $("#prod").value,
    type,
    sex,
    age: num("#age"),
    premium: num("#prem"),
    face: num("#face"),
    assumedReturn: num("#ret") / 100,
    vu15,
    eNotice: $("#enotice").checked,
    fx: num("#fx") || 0,
    alloc,
  };
}

function destTag(item, quote) {
  const fund = fundsByCode.get(item.code);
  const payout = quote.net * item.weight / 100 * fund.yield / 12;
  const cash = payout * (1 - (item.reinvest || 0) / 100);
  const account = `${fund.currency === "TWD" ? "NTD02 台幣" : "USD02 美元"}專屬帳戶`;
  const [low] = quote.input.fx > 0 || quote.product.currency === "TWD"
    ? (quote.product.currency === "TWD" ? [1000] : [1000 / quote.input.fx])
    : [null];
  if (cash <= 0.0001) return `<span class="pill">${fund.discretionary ? "回補原標的" : "不配息"}</span>`;
  const extra = item.reinvest ? `＋${item.reinvest}% 回補` : "";
  if (low == null) {
    return item.code === quote.allocated.incomeCode
      ? `<span class="pill in">進${account}（待填匯率確認）</span>${extra}`
      : `<span class="pill out">匯給客戶（待填匯率確認）</span>${extra}`;
  }
  if (cash < low) return `<span class="pill in">進${account}</span>${extra}`;
  return `<span class="pill out">匯給客戶</span>${extra}`;
}

function renderExam(quote) {
  const box = $("#nmBox");
  const open = box.querySelector("details")?.open;
  const check = quote.exam;
  const typeName = quote.input.type === "B" ? "乙型" : "甲型";
  const row = check.row;
  let body = "";
  if (check.status === "under15") body = `<p class="demo">未滿 15 歲依投保規則</p>`;
  else if (check.status === "out-of-range") body = `<p class="demo">保險年齡超出 15～80 歲範圍</p>`;
  else if (check.status === "exam-required") body = `<p class="demo">71～80 歲甲型無免體檢額度表列（乙型一律體檢），依核保規則</p>`;
  else if (check.status === "need-fx") body = `<p class="demo">美元商品請先填匯率，才能換算台幣判斷</p>`;
  else {
    const wan = (value) => `${(value / 10000).toLocaleString("en-US")} 萬元`;
    body = `<div class="nm-grid">
      <div><span>免體檢額度</span><b>${wan(check.limit)}</b></div>
      <div><span>推算免體檢保費上限（約）</span><b>${wan(check.premiumLimit)}</b></div>
      <div><span class="pill ${check.status === "within" ? "in" : "out"}">${check.status === "within" ? "免體檢額度內" : "超過免體檢額度，可能需體檢"}</span></div>
    </div>
    <p class="demo">比較：基本保額 ${money(quote.input.face)} ${unit()}，免體檢額度 ${wan(check.limit)}；躉繳保費 ${money(quote.input.premium)} ${unit()}，推算保費上限 ${wan(check.premiumLimit)}。</p>`;
  }
  const rows = catalog.examTable.map((item) => {
    const last = item.min === 71;
    const hl = row && item.min === row.min ? " class=\"hl\"" : "";
    if (last) return `<tr${hl}><td>${item.label}</td><td>—</td><td>—</td><td colspan="2">一律體檢</td></tr>`;
    return `<tr${hl}><td>${item.label}</td><td>${item.aFaceWan.toLocaleString("en-US")} 萬元</td><td>${item.aPremWan.toLocaleString("en-US")} 萬元</td><td>${item.bFaceWan.toLocaleString("en-US")} 萬元</td><td>${item.bPremWan.toLocaleString("en-US")} 萬元</td></tr>`;
  }).join("");
  box.innerHTML = `<p><b>免體檢額度（${typeName}，保險年齡 ${quote.input.age} 歲${row ? `，${row.label}` : ""}）</b></p>${body}
    <details${open ? " open" : ""}>
      <summary>查看 15～80 歲免體檢額度對照表（含甲型／乙型）</summary>
      <div class="scroll"><table>
        <tr><th rowspan="2">被保險人年齡</th><th colspan="2">甲型</th><th colspan="2">乙型</th></tr>
        <tr><th>免體檢額度</th><th>推算免體檢保費上限（約）</th><th>免體檢額度</th><th>推算免體檢保費上限（約）</th></tr>
        ${rows}
      </table></div>
      <p class="demo">累計通算：與指定投資型壽險商品通算保額計算體檢額度；實際以正式投保規則與核保為準。額度以台幣計價基準。</p>
    </details>`;
}

function renderAlloc(quote) {
  const productCode = quote.input.product;
  const items = quote.allocated.items;
  const used = items.filter((item) => !item.account).map((item) => item.code);
  const slotOpts = (key) => {
    const current = alloc.slotPick[key];
    return optionsHtml(
      eligible(productCode).filter((fund) => !fund.discretionary && (fund.code === current || !used.includes(fund.code))).sort((a, b) => a.code.localeCompare(b.code)),
      current,
    );
  };
  const diaList = eligible(productCode).filter((fund) => fund.discretionary).sort((a, b) => a.code.localeCompare(b.code));
  const diaOn = items.some((item) => item.discretionary);
  const diaFund = alloc.diaCode !== "none" ? fundsByCode.get(alloc.diaCode) : null;
  const diaRow = `<tr>
    <td>${diaOn ? items.find((item) => item.discretionary).order : "—"}</td>
    <td><select id="diaSel"><option value="none"${alloc.diaCode === "none" ? " selected" : ""}>不配置</option>${diaList.map((fund) => `<option value="${fund.code}"${alloc.diaCode === fund.code ? " selected" : ""}>${esc(fund.code)} ${esc(fund.name)}${esc(optInfo(fund))}</option>`).join("")}</select><small>全委標的</small></td>
    <td>${diaFund ? CURRENCY_NAME[diaFund.currency] : "—"}</td>
    <td><input id="diaWin" type="number" min="0" max="100" step="1" value="${diaOn ? alloc.diaWeight : 0}">%</td>
    <td>${diaOn ? money(quote.net * alloc.diaWeight / 100) : "—"}</td>
    <td>${diaOn ? "100%" : "—"}</td>
    <td>${diaFund ? `${diaFund.dividend}（${diaFund.dividendDate}）` : "—"}</td>
    <td>${diaFund ? `${(diaFund.yield * 100).toFixed(2)}%` : "—"}</td>
  </tr>`;
  const zeroRow = (key) => {
    const fund = fundsByCode.get(alloc.slotPick[key]);
    return `<tr>
      <td>—</td>
      <td><select class="slotsel" data-k="${key}">${slotOpts(key)}</select><small>0% 不配置，不佔扣取順序</small></td>
      <td>${CURRENCY_NAME[fund.currency]}</td>
      <td><input class="wedit slotw" data-slot="${key}" data-code="${fund.code}" type="number" min="0" max="90" step="1" value="0">%</td>
      <td>0</td><td>—</td><td>0（—）</td><td>${(fund.yield * 100).toFixed(2)}%</td>
    </tr>`;
  };
  let html = `<tr><th>扣取順序</th><th>標的</th><th>幣別</th><th>配置比例</th><th>配置金額（${unit()}）</th><th>再投入比例</th><th>最近一次配息</th><th>年化配息率</th></tr>`;
  let diaDone = false;
  const slotShown = {};
  items.slice().sort((a, b) => a.order - b.order).forEach((item) => {
    if (item.account) {
      html += `<tr class="acct"><td>${item.order}</td><td>${item.code} ${CURRENCY_NAME[item.currency]}專屬帳戶</td><td>${CURRENCY_NAME[item.currency]}</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>`;
      return;
    }
    if (!diaDone) {
      html += diaRow;
      diaDone = true;
    }
    if (item.discretionary) return;
    if (isSlotProduct(productCode)) {
      if (!slotShown.a && !(alloc.slotWeight.a > 0)) {
        slotShown.a = true;
        html += zeroRow("a");
      }
      if (item.slot === "a") slotShown.a = true;
      if (slotShown.a && !slotShown.b && !(alloc.slotWeight.b > 0) && item.slot !== "a") {
        slotShown.b = true;
        html += zeroRow("b");
      }
      if (item.slot === "b") slotShown.b = true;
    }
    const fund = fundsByCode.get(item.code);
    if (item.extra != null) {
      const extraOpts = `<option value="">請選標的</option>${eligible(productCode).filter((fundItem) => !fundItem.discretionary && (fundItem.code === item.code || !used.includes(fundItem.code))).sort((a, b) => a.code.localeCompare(b.code)).map((fundItem) => `<option value="${fundItem.code}"${fundItem.code === item.code ? " selected" : ""}>${esc(fundItem.code)} ${esc(fundItem.name)}</option>`).join("")}`;
      html += `<tr><td>${item.order}</td><td><select class="exsel" data-k="${item.extra}">${extraOpts}</select> <button type="button" class="ghost exdel" data-k="${item.extra}">移除</button></td><td>${CURRENCY_NAME[fund.currency]}</td><td><input class="exw" data-k="${item.extra}" type="number" min="5" step="1" value="${item.weight}">%</td><td>${money(quote.net * item.weight / 100)}</td><td>—</td><td>${fund.yield > 0 ? `${fund.dividend}（${fund.dividendDate}）` : "0（—）"}</td><td>${(fund.yield * 100).toFixed(2)}%</td></tr>`;
      return;
    }
    if (item.code === alloc.mainCode && item.extra == null && !item.discretionary && item.slot == null) {
      alloc.extras.forEach((extra, index) => {
        if (!extra.code) {
          html += `<tr><td>—</td><td><select class="exsel" data-k="${index}"><option value="">請選標的</option>${eligible(productCode).filter((fundItem) => !fundItem.discretionary && !used.includes(fundItem.code)).map((fundItem) => `<option value="${fundItem.code}">${esc(fundItem.code)} ${esc(fundItem.name)}</option>`).join("")}</select> <button type="button" class="ghost exdel" data-k="${index}">移除</button></td><td>—</td><td><input class="exw" data-k="${index}" type="number" min="5" step="1" value="${extra.weight}">%</td><td>—</td><td>—</td><td>—</td><td>—</td></tr>`;
        }
      });
    }
    const mainOpts = eligible(productCode).filter((fundItem) => !fundItem.discretionary && fundItem.yield > 0 && (fundItem.code === item.code || !used.filter((code) => code !== alloc.mainCode).includes(fundItem.code))).sort((a, b) => (a.code === "JFP11" ? -1 : b.code === "JFP11" ? 1 : a.code.localeCompare(b.code)));
    const label = item.code === alloc.mainCode
      ? `<select id="mainSel">${optionsHtml(mainOpts, item.code)}</select><small>主力配息基金</small>`
      : item.slot != null
        ? `<select class="slotsel" data-k="${item.slot}">${slotOpts(item.slot)}</select><small>可改選其他標的；比例 0% 或 5% 以上</small>`
        : `${esc(item.code)} ${esc(fund.name)}`;
    html += `<tr>
      <td>${item.order}</td>
      <td>${label}</td>
      <td>${CURRENCY_NAME[fund.currency]}</td>
      <td><input class="${item.slot != null ? "wedit slotw" : "wedit"}" ${item.slot != null ? `data-slot="${item.slot}"` : ""} data-code="${item.code}" type="number" min="${item.slot != null ? 0 : 5}" max="90" step="1" value="${item.weight}">%</td>
      <td>${money(quote.net * item.weight / 100)}</td>
      <td>${fund.discretionary ? `${item.reinvest}%` : "—"}</td>
      <td>${fund.yield > 0 ? `${fund.dividend}（${fund.dividendDate}）` : "0（—）"}</td>
      <td>${(fund.yield * 100).toFixed(2)}%</td>
    </tr>`;
  });
  if (!diaDone) html += diaRow;
  if (isSlotProduct(productCode)) {
    for (const key of ["a", "b"]) {
      if (!slotShown[key] && !(alloc.slotWeight[key] > 0)) html += zeroRow(key);
    }
  }
  $("#alloc").innerHTML = html;
  const weightSum = items.filter((item) => !item.account).reduce((sum, item) => sum + item.weight, 0);
  $("#sumLine").textContent = `配置合計 ${weightSum}%｜實際投入 ${money(quote.net)} ${unit()}`;
}

function render() {
  if (!catalog || !fundsFile) return;
  const product = catalog.products[$("#prod").value];
  document.querySelectorAll(".u").forEach((node) => {
    node.textContent = product.currency === "TWD" ? "元" : "美元";
  });
  $("#curShow").value = CURRENCY_NAME[product.currency];
  $("#enoticeBox").hidden = !product.monthlyFee;
  $("#fxBox").hidden = product.currency !== "USD";
  const fee = feeRate(product, num("#prem"));
  const net = num("#prem") * (1 - fee);
  $("#premHint").textContent = `保費費用 ${(fee * 100).toFixed(1).replace(/\.0$/, "")}%，實際投入 ${formatAmount(product.currency, net)} ${product.currency === "TWD" ? "元" : "美元"}`;
  const range = faceRange(Math.floor(num("#age")), fee, num("#prem"), type);
  $("#faceHint").textContent = `參考範圍 ${formatAmount(product.currency, range.min)}～${formatAmount(product.currency, range.max)} ${product.currency === "TWD" ? "元" : "美元"}`;

  const quote = quoteInvestment(catalog, fundsFile, readAllocFromDom());
  alloc.diaCode = quote.allocated.diaCode;
  alloc.diaWeight = quote.allocated.diaWeight;
  const warns = [...quote.allocated.warns];
  if (quote.input.age < 0 || quote.input.age > 80) warns.push("保險年齡須為 0～80 歲。");
  let lo = product.premiumMin;
  let hi = product.premiumMax;
  if (quote.input.age < 15) {
    if (product.currency === "TWD") {
      lo = 200000;
      hi = type === "A" ? 200000 : 300000;
    } else hi = type === "A" ? 6000 : 9000;
  }
  if (quote.input.premium < lo || quote.input.premium > hi) warns.push(`躉繳保費須介於 ${money(lo)}～${money(hi)} ${unit()}。`);
  if (product.currency === "USD" && quote.input.premium === 1550000) warns.push(`目前保費 1,550,000 和基本保額 2,000,000 是沿用台幣案例的數字，${product.name} 以美元計價，這裡會當成美元計算，請改填美元金額。`);
  if (product.monthlyFeeUnconfirmed && quote.input.monthlyFee) warns.push("外幣計價真吉富的每月管理費是否為 100 美元，待確認；本頁暫以 100 計。");
  if (quote.input.face < quote.range.min - 0.5 || quote.input.face > quote.range.max + 0.5) {
    warns.push(`基本保額參考範圍 ${money(quote.range.min)}～${money(quote.range.max)} ${unit()}（依保費倍數）。`);
  }
  const funds = quote.allocated.items.filter((item) => !item.account);
  const weightSum = funds.reduce((sum, item) => sum + item.weight, 0);
  alloc.extras.forEach((extra) => {
    if (!extra.code) warns.push("有一列新增的標的還沒選標的物。");
  });
  funds.forEach((item) => {
    const fund = fundsByCode.get(item.code);
    if (!fund || !fund.products.includes(productCodeSafe())) warns.push(`${item.code} 不是 ${product.name} 可選的標的。`);
    if (item.weight < 5) warns.push(`${item.code} 配置 ${item.weight}%，每檔不得低於 5%。`);
  });
  if (weightSum !== 100) warns.push(`配置合計 ${weightSum}%，須為 100%。`);
  if (quote.depleted) {
    warns.unshift(`帳戶不足警示：照目前配置試算，第 ${quote.depleted.year} 年（保險年齡 ${quote.depleted.age} 歲）帳戶餘額會被保險成本扣完。`);
  }
  $("#warn").hidden = !warns.length;
  $("#warn").innerHTML = warns.length ? `<b>提醒</b><ul>${warns.map((text) => `<li>${esc(text)}</li>`).join("")}</ul>` : "";

  const year1 = quote.sim.years[0] || { cashEnd: 0, remit: 0 };
  const month1 = quote.sim.months[0] || { cost: 0 };
  let incomeMonth = 0;
  let toCash = 0;
  let toClient = 0;
  let reinvest = 0;
  const [low] = product.currency === "TWD" ? [1000] : (quote.input.fx > 0 ? [1000 / quote.input.fx] : [null]);
  funds.forEach((item) => {
    const fund = fundsByCode.get(item.code);
    const payout = quote.net * item.weight / 100 * fund.yield / 12;
    const back = payout * (item.reinvest || 0) / 100;
    const cash = payout - back;
    const into = cash > 0 && (low == null ? item.code === quote.allocated.incomeCode : cash < low);
    if (item.code === quote.allocated.incomeCode) incomeMonth = payout;
    if (into) toCash += cash;
    else toClient += cash;
    reinvest += back;
  });
  const multiple = alloc.multiple;
  const ok1 = incomeMonth >= quote.baseline.year1Monthly * multiple;
  const okA = incomeMonth >= quote.baseline.avgMonthly * multiple;
  const okM = incomeMonth >= quote.baseline.maxMonthly * multiple;
  let weighted = 0;
  let allReturn = true;
  funds.forEach((item) => {
    const annual = shownAnnual(fundsFile.returns[item.code]);
    if (annual == null) allReturn = false;
    else weighted += item.weight / 100 * annual;
  });
  const card = (title, value, note, extra = "") => `<article class="${extra}"><span>${title}</span><b>${value}</b>${note ? `<small>${note}</small>` : ""}</article>`;
  let cards = "";
  if (quote.depleted) cards += card("帳戶不足警示", `第 ${quote.depleted.year} 年（${quote.depleted.age} 歲）扣完`, "後期保險成本高於帳戶餘額", "bad");
  cards += card("商品", `${product.name} ${type === "A" ? "甲型" : "乙型"}`, `${CURRENCY_NAME[product.currency]}計價`);
  cards += card("躉繳保費", `${money(quote.input.premium)} ${unit()}`);
  cards += card(`保費費用（${(quote.fee * 100).toFixed(1).replace(/\.0$/, "")}%）`, `${money(quote.feeAmount)} ${unit()}`);
  cards += card("實際投入", `${money(quote.net)} ${unit()}`);
  cards += card("第 1 年保險成本", `${money(quote.baseline.rows[0]?.cost || 0)} ${unit()}`, `月平均 ${quote.baseline.year1CostMonthly.toFixed(2)} ${unit()}（第 1 個月 ${money(month1.cost - quote.input.monthlyFee)}）`);
  cards += card("有成本年度平均", `${quote.baseline.avgCostMonthly.toFixed(2)} ${unit()}／月`, `共 ${quote.baseline.costYears} 年有保險成本`);
  cards += card("最高那年", `${quote.baseline.maxCostMonthly.toFixed(2)} ${unit()}／月`, `第 ${quote.baseline.maxYear} 年`);
  if (product.monthlyFee) cards += card("每月管理費", `${money(quote.input.monthlyFee)} ${unit()}`, quote.input.monthlyFee ? "沒申請電子通知" : "已申請電子通知，免收");
  if (quote.allocated.incomeCode) {
    cards += card(`${quote.allocated.incomeCode} 每月配息`, `${money(incomeMonth)} ${unit()}`, `目標 ${multiple} 倍：第1年 ${money(quote.baseline.year1Monthly * multiple)}／平均 ${money(quote.baseline.avgMonthly * multiple)}／最高 ${money(quote.baseline.maxMonthly * multiple)}`, okA && ok1 ? "ok" : "bad");
  }
  cards += card("每月進專屬帳戶", `${money(toCash)} ${unit()}`, `扣完第 1 個月費用約留 ${money(toCash - month1.cost)}`);
  cards += card("第 1 年底專屬帳戶", `${money(year1.cashEnd)} ${unit()}`, `第 1 年 25 日匯出合計 ${money(year1.remit)}`);
  cards += card("每月直接匯給客戶", `${money(toClient)} ${unit()}`, "滿新臺幣 1,000 元的配息");
  cards += card("每月回補原標的", `${money(reinvest)} ${unit()}`);
  cards += card("整體報酬率", allReturn ? `${(weighted * 100).toFixed(2)}%` : "缺資料", "成立至今平均年化（含息），依配置比例加權");
  if (quote.allocated.incomeCode) {
    cards += card(`是否達 ${multiple} 倍`, `${ok1 ? "第1年 ✓" : "第1年 ✗"}｜${okA ? "平均 ✓" : "平均 ✗"}｜${okM ? "最高年 ✓" : "最高年 ✗"}`, "以利益表算法的每月費用比", okA ? "ok" : "bad");
  }
  $("#cards").innerHTML = cards;
  $("#why").innerHTML = quote.allocated.why.map(esc).join("<br>");
  if (quote.depleted || quote.periodReturn == null) {
    $("#allocRet").value = quote.irr == null ? "無法計算" : `${(quote.irr * 100).toFixed(2)}%${quote.depleted ? `（第 ${quote.depleted.year} 年帳戶扣完）` : "（改用實際領回換算）"}`;
  } else {
    $("#allocRet").value = `${(quote.periodReturn * 100).toFixed(2)}%`;
  }

  renderExam(quote);
  $("#retBox").innerHTML = `<b>整體報酬率（成立至今平均年化，含息，依配置比例加權）：${allReturn ? `${(weighted * 100).toFixed(2)}%` : "缺資料"}</b><br>${funds.map((item) => {
    const row = fundsFile.returns[item.code];
    if (!row) return `${item.code}：缺成立至今報酬資料`;
    return `${item.code} ${item.weight}%：含息年化 ${(shownAnnual(row) * 100).toFixed(2)}%（${item.reinvest >= 100 ? "撥回再投入，" : "單位數不變，"}成立至今累積 ${(shownCumulative(row) * 100).toFixed(2)}%，${row.source === "site" ? "專區公布" : "由淨值與配息紀錄計算"}，${row.inception}～${row.navDate}，約 ${row.years} 年）；淨值本身年化 ${(row.navAnnual * 100).toFixed(2)}%`;
  }).join("<br>")}`;
  renderAlloc(quote);

  $("#flow").innerHTML = `<tr><th>標的</th><th>配置金額</th><th>每月配息／撥回（約）</th><th>回補原標的</th><th>進專屬帳戶</th><th>匯給客戶</th><th>去哪裡</th></tr>${funds.map((item) => {
    const fund = fundsByCode.get(item.code);
    const payout = quote.net * item.weight / 100 * fund.yield / 12;
    const back = payout * (item.reinvest || 0) / 100;
    const cash = payout - back;
    const into = cash > 0 && (low == null ? item.code === quote.allocated.incomeCode : cash < low);
    return `<tr><td>${esc(item.code)} ${esc(fund.name)}</td><td>${money(quote.net * item.weight / 100)}</td><td>${money(payout)}</td><td>${money(back)}</td><td>${money(into ? cash : 0)}</td><td>${money(into ? 0 : cash)}</td><td>${destTag(item, quote)}</td></tr>`;
  }).join("")}<tr><th>合計（${unit()}）</th><th></th><th>${money(toCash + toClient + reinvest)}</th><th>${money(reinvest)}</th><th>${money(toCash)}</th><th>${money(toClient)}</th><th></th></tr>`;

  const hasTwd = product.accounts.includes("NTD02");
  $("#m12").innerHTML = `<tr><th>月</th><th>每月費用</th><th>從哪裡扣</th><th>進專屬帳戶</th>${hasTwd ? "<th>台幣專屬月底</th>" : ""}<th>美元專屬月底</th><th>25 日匯給客戶</th></tr>${quote.sim.months.map((row) => `<tr><td>${row.month}</td><td>${money(row.cost)}</td><td>${esc(row.took.map((item) => `${item.code} ${money(item.amount)}`).join("、") || "—")}</td><td>${money(row.intoCash)}</td>${hasTwd ? `<td>${money(row.twd)}</td>` : ""}<td>${money(row.usd)}</td><td>${row.remit ? money(row.remit) : "—"}</td></tr>`).join("")}`;

  $("#sec6hint").textContent = `利益表算法用假設投資報酬率 ${($("#ret").value || "1.50")}% 對照，並假設配息留在帳戶裡。本配置依各標的成立至今平均年化試算，配息領走的標的照淨值本身漲跌。過去的報酬不代表未來。`;
  $("#rettbl").innerHTML = `<tr><th>標的</th><th>比例</th><th>成立日</th><th>成立至今累積報酬（含息）</th><th>換算平均年化（含息）</th><th>淨值本身年化</th><th>本配置用的年化</th><th>說明</th></tr>${funds.map((item) => {
    const row = fundsFile.returns[item.code];
    const growth = growthRate(item, fundsFile.returns);
    if (!row) return `<tr><td>${item.code}</td><td>${item.weight}%</td><td colspan="6">缺資料</td></tr>`;
    const note = item.reinvest >= 100 ? `撥回 ${item.reinvest}% 再投入，用含息年化` : (fundsByCode.get(item.code).yield > 0 ? "配息領走，本金照淨值本身年化" : "不配息，照淨值本身年化");
    return `<tr><td>${esc(item.code)} ${esc(fundsByCode.get(item.code).name)}</td><td>${item.weight}%</td><td>${row.inception}</td><td>${(shownCumulative(row) * 100).toFixed(2)}%${row.source === "calc" ? "*" : ""}</td><td>${(shownAnnual(row) * 100).toFixed(2)}%</td><td>${(row.navAnnual * 100).toFixed(2)}%</td><td>${(growth * 100).toFixed(2)}%</td><td>${note}</td></tr>`;
  }).join("")}<tr><th>整體（比例加權）</th><th>${weightSum}%</th><th></th><th></th><th>${allReturn ? `${(weighted * 100).toFixed(2)}%` : "缺資料"}</th><th></th><th></th><th></th></tr>`;

  const dia = funds.find((item) => fundsByCode.get(item.code)?.discretionary);
  $("#yt").innerHTML = `<tr><th>第幾年</th><th>保險年齡</th><th>本配置基本保額</th><th>公司試算表平均每月保險成本</th><th>本配置平均每月保險成本</th><th>扣成本那檔平均每月配息</th><th>配息是成本的幾倍</th>${dia ? `<th>${dia.code} 年底金額</th>` : ""}<th>專屬帳戶年底剩下</th><th>這一年從標的扣掉的費用</th><th>本配置年底帳戶總額</th></tr>${quote.sim.years.map((row, index) => {
    const base = quote.baseline.rows[index] || { cost: 0 };
    const monthlyCost = row.cost / 12;
    const monthlyIncome = row.income / 12;
    const ratio = quote.allocated.incomeCode && monthlyCost > 0 ? monthlyIncome / monthlyCost : null;
    return `<tr><td>${row.year}</td><td>${row.age}</td><td>${money(row.face)}</td><td>${(base.cost / 12).toFixed(2)}</td><td>${monthlyCost.toFixed(2)}</td><td>${quote.allocated.incomeCode ? money(monthlyIncome) : "—"}</td><td class="${ratio == null ? "" : ratio >= multiple ? "down" : "up"}">${ratio == null ? "—" : ratio.toFixed(2)}</td>${dia ? `<td>${money(row.values[dia.code] || 0)}</td>` : ""}<td>${money(row.cashEnd)}</td><td>${money(row.fromFund)}</td><td>${money(row.account)}</td></tr>`;
  }).join("")}`;

  let paid = 0;
  $("#fv").innerHTML = `<tr><th>第幾年</th><th>年齡</th>${funds.map((item) => `<th>${item.code} 年底金額</th>`).join("")}<th>專屬帳戶</th><th>合計</th><th>客戶累積領走的利息</th></tr><tr><td>投保時</td><td>${quote.input.age} 歲</td>${funds.map((item) => `<td>${money(quote.net * item.weight / 100)}</td>`).join("")}<td>0</td><td>${money(quote.net)}</td><td>0</td></tr>${quote.sim.years.map((row) => {
    paid += row.direct + row.remit;
    return `<tr><td>${row.year}</td><td>${quote.input.age + row.year} 歲</td>${funds.map((item) => `<td>${money(row.values[item.code] || 0)}</td>`).join("")}<td>${money(row.cashEnd)}</td><td>${money(row.account)}</td><td>${money(paid)}</td></tr>`;
  }).join("")}`;

  const dates = funds.map((item) => `${item.code} ${fundsByCode.get(item.code).navDate}`).join("、");
  $("#src").textContent = `淨值與配息：投資型保險專區公開資料，${catalog.fetched} 抓取（${dates}）。年化配息率＝最近一次每單位配息 × 12 ÷ 淨值。可選標的依適用商品篩選。台幣保單裡的美元標的沒有用匯率換算。保險成本：甲型以「基本保額－帳戶價值」計，乙型以基本保額計。${product.monthlyFee ? "真吉富每月管理費 100（申請電子通知免收）。" : "真鑫富沒有每月管理費。"}標 * 的是專區沒有公布成立至今報酬，改用淨值與配息紀錄計算。過去績效不代表未來。`;
}

function productCodeSafe() {
  return $("#prod").value;
}

function resetAlloc() {
  alloc = defaultAllocState($("#prod").value);
}

function bind() {
  $("#themeToggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem(THEME, next);
    applyTheme(next);
  });
  $("#typSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    type = button.dataset.typ;
    setSeg("typSeg", "typ", type);
    render();
  });
  $("#sexSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    sex = button.dataset.sex;
    setSeg("sexSeg", "sex", sex);
    render();
  });
  $("#vuSeg").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    vu15 = button.dataset.vu === "1";
    setSeg("vuSeg", "vu", button.dataset.vu);
    render();
  });
  $("#bday").addEventListener("input", () => {
    const parsed = parseBirthday($("#bday").value);
    const age = parsed ? insuranceAgeFromBirthday(parsed.formatted) : null;
    if (age != null) {
      $("#age").value = String(age);
      $("#bdayHint").textContent = `${parsed.formatted}・保險年齡 ${age} 歲`;
    } else {
      $("#bdayHint").textContent = "格式：61/10/14 或 611014";
    }
    render();
  });
  $("#bday").addEventListener("blur", () => {
    const parsed = parseBirthday($("#bday").value);
    if (parsed) $("#bday").value = parsed.formatted;
  });
  ["age", "prem", "face", "ret", "fx", "enotice"].forEach((id) => {
    $(`#${id}`).addEventListener("change", render);
    $(`#${id}`).addEventListener("input", render);
  });
  ["prem", "face"].forEach((id) => {
    $(`#${id}`).addEventListener("blur", () => {
      const value = num(`#${id}`);
      if (value) $(`#${id}`).value = value.toLocaleString("en-US");
    });
  });
  $("#prod").addEventListener("change", () => {
    resetAlloc();
    if (isFxProduct($("#prod").value) && !$("#fx").value) $("#fx").value = "";
    render();
  });
  $("#auto").addEventListener("click", () => {
    resetAlloc();
    render();
  });
  $("#addFund").addEventListener("click", () => {
    alloc.extras = [...alloc.extras, { code: "", weight: 5 }];
    render();
  });
  $("#alloc").addEventListener("change", (event) => {
    const target = event.target;
    if (target.classList.contains("wedit")) {
      let weight = Math.round(Number(target.value));
      if (target.classList.contains("slotw")) {
        const key = target.dataset.slot;
        const previous = alloc.slotWeight[key];
        if (!Number.isFinite(weight) || weight <= 0) weight = 0;
        else if (previous >= 5 && weight === previous - 1 && weight < 5) weight = 0;
        else if (weight < 5) weight = 5;
        alloc.slotWeight[key] = weight;
        render();
        return;
      }
      if (!alloc.manualWeights) alloc.manualWeights = {};
      alloc.manualWeights[target.dataset.code] = Number.isFinite(weight) ? Math.max(5, weight) : 5;
      render();
      return;
    }
    if (target.classList.contains("slotsel")) {
      alloc.slotPick[target.dataset.k] = target.value;
      render();
      return;
    }
    if (target.id === "diaSel") {
      alloc.diaCode = target.value;
      alloc.diaWeight = target.value === "none" ? 0 : Math.max(5, alloc.diaWeight || 5);
      render();
      return;
    }
    if (target.id === "diaWin") {
      let weight = Math.round(Number(target.value));
      if (weight <= 0) {
        weight = 0;
        alloc.diaCode = "none";
      } else if (weight < 5) weight = 5;
      alloc.diaWeight = weight;
      render();
      return;
    }
    if (target.classList.contains("exsel")) {
      alloc.extras[Number(target.dataset.k)].code = target.value;
      render();
      return;
    }
    if (target.classList.contains("exw")) {
      const weight = Math.round(Number(target.value));
      alloc.extras[Number(target.dataset.k)].weight = Number.isFinite(weight) ? Math.max(5, weight) : 5;
      render();
      return;
    }
    if (target.id === "mainSel") {
      const previous = alloc.mainCode;
      alloc.mainCode = target.value;
      if (alloc.manualWeights && alloc.manualWeights[previous] != null && alloc.mainCode !== previous) {
        alloc.manualWeights[alloc.mainCode] = alloc.manualWeights[previous];
        delete alloc.manualWeights[previous];
      }
      render();
    }
  });
  $("#alloc").addEventListener("click", (event) => {
    const button = event.target.closest(".exdel");
    if (!button) return;
    alloc.extras.splice(Number(button.dataset.k), 1);
    render();
  });
}

applyTheme(localStorage.getItem(THEME) || "system");
bind();
watchTables();
try {
  catalog = await loadJson("/data/investment/products.json");
  fundsFile = await loadJson("/data/investment/funds.json");
  fundsByCode = new Map(fundsFile.funds.map((fund) => [fund.code, fund]));
  const catalogMeta = await loadJson("/data/products.json").catch(() => null);
  if (catalogMeta) fillVersion(catalogMeta);
  const birthdayAge = insuranceAgeFromBirthday($("#bday").value);
  if (birthdayAge != null) $("#bdayHint").textContent = `保險年齡 ${birthdayAge} 歲`;
  render();
} catch (error) {
  $("#bootError").hidden = false;
  $("#bootError").textContent = error.message || "讀不到投資型試算資料";
}
