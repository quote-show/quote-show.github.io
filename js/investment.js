/**
 * U 系列投資型壽險：保費費用、保險成本、自動配置與專屬帳戶逐月模擬。
 * 純函式，不讀檔、不碰 DOM。
 */

export const VU_AGES = [31, 41, 51, 61, 71, 91];
export const ACCOUNT_CURRENCY = { NTD02: "TWD", USD02: "USD" };
export const CURRENCY_NAME = { TWD: "台幣", USD: "美元" };

export function roundHalfUp(value) {
  return Math.sign(value) * Math.floor(Math.abs(value) + 0.5);
}

export function round2(value) {
  return Math.round(value * 100) / 100;
}

export function roundCost(currency, value) {
  return currency === "TWD" ? roundHalfUp(value) : round2(value);
}

export function parseLooseNumber(value) {
  const text = String(value ?? "")
    .trim()
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xFEE0))
    .replace(/[，,]/g, "")
    .replace(/[．]/g, ".");
  if (text === "") return NaN;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return NaN;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function feeRate(product, premium) {
  if (product.feeKind === "flat") return product.feeRate;
  if (product.feeKind === "tiered-usd") {
    if (premium < 66600) return 0.05;
    if (premium < 166600) return 0.04;
    if (premium < 333300) return 0.03;
    return 0.02;
  }
  if (premium < 2000000) return 0.05;
  if (premium < 5000000) return 0.04;
  if (premium < 10000000) return 0.03;
  return 0.02;
}

export function faceMultiples(age, fee) {
  if (age < 15) return [3, 2, 3, 2];
  if (age <= 30) return [1.9, 0.9, 2, 1];
  if (age <= 40) return [1.6, 0.6, 2, 1];
  if (age <= 50) return [1.4, 0.4, 2, 1];
  if (age <= 60) return [1.2, 0.2, 2, 1];
  if (age <= 64) return [1.1, 0.1, 2, 1];
  if (age <= 70) return [1.1 * (1 - fee), 0.1 * (1 - fee), 1.1 * (1 - fee), 0.1 * (1 - fee)];
  return [1.02 * (1 - fee), 0.02 * (1 - fee), 1.02 * (1 - fee), 0.02 * (1 - fee)];
}

export function faceRange(age, fee, premium, type) {
  const multiples = faceMultiples(age, fee);
  const index = type === "A" ? 0 : 1;
  return {
    min: Math.ceil(premium * multiples[index] - 1e-6),
    max: Math.floor(premium * multiples[index + 2] + 1e-6),
  };
}

export function parseBirthday(value) {
  const raw = String(value || "").trim().replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xFEE0));
  let year;
  let month;
  let day;
  let roc;
  const matched = raw.match(/^(\d{1,4})\D+(\d{1,2})\D+(\d{1,2})$/);
  if (matched) {
    const year0 = Number(matched[1]);
    month = Number(matched[2]);
    day = Number(matched[3]);
    if (year0 >= 1900) {
      year = year0;
      roc = year0 - 1911;
    } else {
      roc = year0;
      year = year0 + 1911;
    }
  } else if (/^\d{6}$/.test(raw)) {
    roc = Number(raw.slice(0, 2));
    month = Number(raw.slice(2, 4));
    day = Number(raw.slice(4, 6));
    year = roc + 1911;
  } else if (/^\d{7}$/.test(raw)) {
    roc = Number(raw.slice(0, 3));
    month = Number(raw.slice(3, 5));
    day = Number(raw.slice(5, 7));
    year = roc + 1911;
  } else if (/^\d{8}$/.test(raw)) {
    year = Number(raw.slice(0, 4));
    month = Number(raw.slice(4, 6));
    day = Number(raw.slice(6, 8));
    roc = year - 1911;
  } else {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return {
    year,
    roc,
    month,
    day,
    formatted: `${roc}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`,
  };
}

export function insuranceAgeFromBirthday(value, asOf = new Date()) {
  const parsed = parseBirthday(value);
  if (!parsed) return null;
  const { year, month, day } = parsed;
  let full = asOf.getFullYear() - year;
  const currentMonth = asOf.getMonth() + 1;
  const currentDay = asOf.getDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) full -= 1;
  if (full < 0) return null;
  const six = new Date(year + full, month - 1 + 6, day);
  return asOf > six ? full + 1 : full;
}

export function examAmount(type, face, premium) {
  if (type === "B") return face;
  return Math.max(face - premium, 0);
}

export function examItems(age, amountTwd) {
  const wan = amountTwd / 10000;
  const band = age <= 40 ? "le40" : age <= 50 ? "a41" : age <= 55 ? "a51" : age <= 60 ? "a56" : age <= 65 ? "a61" : age <= 70 ? "a66" : "gt70";
  const basic = "普通體檢、尿液常規檢查";
  const ecg = `${basic}、靜止心電圖`;
  const full = `${ecg}、胸部 X 光、血液檢查十四項`;
  const tread = `${full}、運動心電圖（跑步機）`;
  if (wan > 10000) return tread;
  if (wan > 2000) return full;
  if (wan > 1200) return band === "le40" || band === "a41" ? ecg : full;
  if (wan > 1000) return band === "le40" || band === "a41" || band === "a51" ? ecg : full;
  if (wan > 600) return band === "le40" || band === "a41" ? ecg : full;
  if (wan > 400) return band === "le40" ? ecg : full;
  if (wan > 200) return band === "le40" || band === "a41" || band === "a51" ? ecg : full;
  if (wan > 150) return band === "le40" || band === "a41" || band === "a51" || band === "a56" ? ecg : full;
  if (wan > 100) return band === "gt70" ? ecg : basic;
  return band === "gt70" ? basic : "未達表列加做項目，仍依核保通知";
}

export function vuRatio(age, type) {
  let ratio;
  if (age < 31) ratio = 1.9;
  else if (age < 41) ratio = 1.6;
  else if (age < 51) ratio = 1.4;
  else if (age < 61) ratio = 1.2;
  else if (age < 71) ratio = 1.1;
  else if (age < 91) ratio = 1.02;
  else ratio = 1;
  if (type === "B") ratio = Math.round((ratio - 1) * 100) / 100;
  return ratio;
}

export function vuFace(face, accountValue, age, type) {
  const next = Math.min(face, Math.ceil(vuRatio(age, type) * Math.max(accountValue, 0) - 1e-8));
  return next > 0 ? next : 0;
}

export function payoutThresholds(currency, fx) {
  if (currency === "TWD") return [1000, 2000];
  return fx > 0 ? [1000 / fx, 2000 / fx] : [null, null];
}

export function shownAnnual(row) {
  if (!row) return null;
  return row.unitsAnnual != null ? row.unitsAnnual : row.reinvestAnnual;
}

export function shownCumulative(row) {
  if (!row) return null;
  return row.unitsCumulative != null ? row.unitsCumulative : row.reinvestCumulative;
}

export function growthRate(item, returns) {
  const row = returns[item.code];
  if (!row) return null;
  const reinvest = Math.min(100, Math.max(0, item.reinvest || 0)) / 100;
  return row.navAnnual + reinvest * (row.reinvestAnnual - row.navAnnual);
}

export function examRow(table, age) {
  return (table || []).find((row) => age >= row.min && age <= row.max) || null;
}

export function examCheck({ table, age, type, currency, face, premium, fx }) {
  const row = examRow(table, age);
  const typeB = type === "B";
  if (!row) return { status: "out-of-range", row: null, limit: null, riskAmount: null };
  if (typeB && row.bAlwaysExam) {
    return { status: "exam-required", row, limit: null, riskAmount: null, items: "一律體檢" };
  }
  const limitWan = typeB ? row.bLimitWan : row.aLimitWan;
  const limit = limitWan * 10000;
  const usd = currency === "USD";
  if (usd && !(fx > 0)) {
    return { status: "need-fx", row, limit, riskAmount: null };
  }
  const faceTwd = usd ? face * fx : face;
  const premiumTwd = usd ? premium * fx : premium;
  const riskAmount = examAmount(type, faceTwd, premiumTwd);
  const over = riskAmount > limit;
  return {
    status: over ? "over" : "within",
    row,
    limit,
    riskAmount,
    faceTwd,
    premiumTwd,
    items: over ? examItems(age, riskAmount) : null,
  };
}

function coiTable(catalog, sex) {
  return sex === "F" ? catalog.coiFemale : catalog.coiMale;
}

export function baseline(catalog, input) {
  const product = catalog.products[input.product];
  const currency = product.currency;
  const coi = coiTable(catalog, input.sex);
  const typeA = input.type === "A";
  const monthlyGrowth = (1 + input.assumedReturn) ** (1 / 12);
  let account = input.net;
  let face = input.face;
  const rows = [];
  const years = Math.min(111 - input.age, 70);
  for (let year = 1; year <= years; year += 1) {
    const age = input.age + year - 1;
    let yearCost = 0;
    let yearFee = 0;
    for (let month = 1; month <= 12; month += 1) {
      if (account <= 0) break;
      if (input.vu15 && month === 1 && year > 1 && VU_AGES.includes(age)) {
        face = vuFace(face, account, age, input.type);
      }
      const nar = typeA ? Math.max(face - account, 0) : face;
      const health = input.healthDiscount && year > 1 ? 0.95 : 1;
      const cost = roundCost(currency, nar * coi[Math.min(age, 110)] * health);
      const fee = Math.min(input.monthlyFee, Math.max(account - cost, 0));
      yearCost += cost;
      yearFee += fee;
      account = Math.max(account - cost - fee, 0) * monthlyGrowth;
    }
    rows.push({ year, age, cost: yearCost, fee: yearFee, account, face });
    if (account <= 0) break;
  }
  const withCost = rows.filter((row) => row.cost > 0);
  let peak = withCost[0] || { year: 1, cost: 0, fee: 0 };
  withCost.forEach((row) => {
    if (row.cost + row.fee > peak.cost + peak.fee) peak = row;
  });
  const monthly = (row) => (row.cost + row.fee) / 12;
  return {
    rows,
    year1Monthly: rows[0] ? monthly(rows[0]) : 0,
    year1CostMonthly: rows[0] ? rows[0].cost / 12 : 0,
    avgMonthly: withCost.length ? withCost.reduce((sum, row) => sum + monthly(row), 0) / withCost.length : 0,
    avgCostMonthly: withCost.length ? withCost.reduce((sum, row) => sum + row.cost, 0) / withCost.length / 12 : 0,
    costYears: withCost.length,
    maxMonthly: monthly(peak),
    maxCostMonthly: peak.cost / 12,
    maxYear: peak.year,
  };
}

export function simulate(catalog, fundsByCode, returns, input, items, years) {
  const product = catalog.products[input.product];
  const currency = product.currency;
  const coi = coiTable(catalog, input.sex);
  const typeA = input.type === "A";
  const [low, high] = payoutThresholds(currency, input.fx);
  const values = {};
  items.forEach((item) => {
    if (!item.account) values[item.code] = input.net * item.weight / 100;
  });
  let face = input.face;
  const cash = { TWD: 0, USD: 0 };
  const order = items.slice().sort((a, b) => a.order - b.order);
  const months = [];
  const yearly = [];
  const growth = {};
  items.forEach((item) => {
    if (item.account) return;
    const rate = growthRate(item, returns);
    growth[item.code] = rate == null ? 1 : (1 + rate) ** (1 / 12);
  });
  for (let year = 1; year <= years; year += 1) {
    const age = input.age + year - 1;
    const row = {
      year, age, cost: 0, fee: 0, income: 0, remit: 0, direct: 0, fromFund: 0, lack: 0, values: {},
    };
    for (let month = 1; month <= 12; month += 1) {
      const accountValue = Object.values(values).reduce((sum, value) => sum + value, 0) + cash.TWD + cash.USD;
      if (input.vu15 && month === 1 && year > 1 && VU_AGES.includes(age)) {
        face = vuFace(face, accountValue, age, input.type);
      }
      const nar = typeA ? Math.max(face - accountValue, 0) : face;
      const health = input.healthDiscount && year > 1 ? 0.95 : 1;
      const cost = roundCost(currency, nar * coi[Math.min(age, 110)] * health);
      row.cost += cost;
      row.fee += input.monthlyFee;
      let need = cost + input.monthlyFee;
      const took = [];
      for (const item of order) {
        if (need <= 0.0001) break;
        const balance = item.account ? cash[item.currency] : (values[item.code] || 0);
        const taken = Math.min(balance, need);
        if (taken > 0) {
          if (item.account) cash[item.currency] -= taken;
          else {
            values[item.code] -= taken;
            row.fromFund += taken;
          }
          need -= taken;
          took.push({ code: item.code, amount: taken });
        }
      }
      row.lack += Math.max(need, 0);
      let intoCash = 0;
      items.forEach((item) => {
        if (item.account) return;
        const fund = fundsByCode[item.code];
        values[item.code] *= growth[item.code];
        const payout = values[item.code] * fund.yield / 12;
        const paid = payout * (1 - (item.reinvest || 0) / 100);
        if (item.code === input.incomeCode) row.income += payout;
        if (paid <= 0) return;
        if (low == null ? item.code === input.incomeCode : paid < low) {
          cash[fund.currency] += paid;
          intoCash += paid;
        } else {
          row.direct += paid;
        }
      });
      let remit = 0;
      if (high != null && cash.TWD + cash.USD > high) {
        remit = cash.TWD + cash.USD;
        cash.TWD = 0;
        cash.USD = 0;
      }
      row.remit += remit;
      if (year === 1) {
        months.push({
          month,
          cost: cost + input.monthlyFee,
          took,
          intoCash,
          twd: cash.TWD,
          usd: cash.USD,
          remit,
        });
      }
    }
    Object.keys(values).forEach((code) => {
      row.values[code] = values[code];
    });
    row.account = Object.values(values).reduce((sum, value) => sum + value, 0) + cash.TWD + cash.USD;
    row.cashEnd = cash.TWD + cash.USD;
    row.face = face;
    yearly.push(row);
    if (row.account <= 0) break;
  }
  return { months, years: yearly };
}

export function depletedYear(sim) {
  return sim.years.find((row) => row.account <= 0.01 || row.lack > 0.01) || null;
}

export function irrFromSimulation(net, sim) {
  const years = sim.years;
  if (!years.length || !(net > 0)) return null;
  const flows = [-net];
  years.forEach((row, index) => {
    flows.push((row.direct || 0) + (row.remit || 0) + (index === years.length - 1 ? (row.account || 0) : 0));
  });
  const npv = (rate) => flows.reduce((sum, cash, t) => sum + cash / (1 + rate) ** t, 0);
  let lo = -0.9999;
  let hi = 10;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export function periodAverageReturn(net, sim) {
  let product = 1;
  let count = 0;
  let previous = net;
  let ok = true;
  sim.years.forEach((row) => {
    if (!(previous > 0)) {
      ok = false;
      return;
    }
    const ratio = (row.account + row.direct + row.remit) / previous;
    if (!(ratio > 0)) {
      ok = false;
      return;
    }
    product *= ratio;
    count += 1;
    previous = row.account;
  });
  return ok && count ? product ** (1 / count) - 1 : null;
}

function eligible(funds, product) {
  return funds.filter((fund) => fund.products.includes(product));
}

export function isSlotProduct(product) {
  return product === "UOS" || product === "UOU";
}

export function isFxProduct(product) {
  return product === "UOT" || product === "UOV";
}

export function defaultAllocState(product) {
  return {
    mainCode: "JFP11",
    incomePick: "auto",
    incomeCurrency: "TWD",
    targetYield: 6,
    multiple: 1.4,
    basis: "avg",
    diaCode: isFxProduct(product) ? "FRD11" : "none",
    diaWeight: isFxProduct(product) ? 5 : 0,
    slotPick: { a: "DSE11", b: "FBT9" },
    slotWeight: { a: 5, b: 5 },
    extras: [],
    manualWeights: null,
  };
}

export function autoAlloc(catalog, funds, returns, input, state) {
  const product = catalog.products[input.product];
  const fundsByCode = Object.fromEntries(funds.map((fund) => [fund.code, fund]));
  const base = baseline(catalog, input);
  const why = [];
  const warns = [];
  const [low] = payoutThresholds(product.currency, input.fx);
  const multiple = Number(state.multiple) || 1.4;
  const basisValue = state.basis === "y1" ? base.year1Monthly : state.basis === "max" ? base.maxMonthly : base.avgMonthly;
  const basisName = state.basis === "y1"
    ? "第 1 年月平均"
    : state.basis === "max"
      ? `最高那年（第 ${base.maxYear} 年）月平均`
      : `有成本 ${base.costYears} 年的月平均`;
  const target = basisValue * multiple;
  const items = product.accounts.map((code, index) => ({
    code, account: true, currency: ACCOUNT_CURRENCY[code], weight: 0, order: index + 1, reinvest: 0,
  }));
  let order = items.length + 1;
  const mainCode = state.mainCode || "JFP11";
  const diaFunds = eligible(funds, input.product).filter((fund) => fund.discretionary).sort((a, b) => a.code.localeCompare(b.code));
  let diaCode = state.diaCode;
  let diaWeight = state.diaWeight;
  if (diaCode !== "none" && !diaFunds.some((fund) => fund.code === diaCode)) {
    diaCode = "none";
    diaWeight = 0;
  }
  if (diaWeight > 100) {
    warns.push("全委配置不可超過 100%，已改為 100%。");
    diaWeight = 100;
  }
  const diaOn = diaCode !== "none" && diaWeight > 0;
  if (diaOn) {
    items.push({ code: diaCode, weight: diaWeight, order: order++, reinvest: 100, discretionary: true });
    why.push(`全委 ${diaCode} 配 ${diaWeight}%：現金提解 100% 回補買回 ${diaCode}，不進專屬帳戶。`);
  }
  if (isSlotProduct(input.product)) {
    const code = state.slotPick.a;
    const fund = fundsByCode[code];
    if (fund && fund.products.includes(input.product) && !items.some((item) => item.code === code)) {
      if (state.slotWeight.a > 0) {
        items.push({ code, weight: state.slotWeight.a, order: order++, reinvest: 0, slot: "a" });
        why.push(`${code} 配 ${state.slotWeight.a}%。`);
      } else {
        why.push(`${code} 設 0%，不配置；這一列不佔扣取順序，後面標的順位往上遞補。`);
      }
    } else if (fund) {
      warns.push(`${code} 已經在配置表裡，這一列沒有列入計算，請改選別檔。`);
    }
  }
  let incomeCode = null;
  const feeText = input.monthlyFee ? "保險成本＋管理費" : "保險成本";
  if (basisValue > 0 && (low == null || basisValue < low)) {
    const currency = product.currency === "USD" ? "USD" : state.incomeCurrency;
    let pick = state.incomePick;
    const targetYield = Number(state.targetYield) / 100;
    if (isSlotProduct(input.product) && pick === "auto") pick = state.slotPick.b;
    if (isSlotProduct(input.product) && !(state.slotWeight.b > 0)) pick = null;
    else if (pick === "auto" || !fundsByCode[pick]) {
      const candidates = eligible(funds, input.product)
        .filter((fund) => !fund.discretionary && fund.yield > 0 && fund.currency === currency && fund.code !== mainCode && fund.code !== diaCode);
      candidates.sort((a, b) => Math.abs(a.yield - targetYield) - Math.abs(b.yield - targetYield));
      pick = candidates.length ? candidates[0].code : null;
    }
    if (isSlotProduct(input.product) && pick && items.some((item) => item.code === pick)) {
      warns.push(`${pick} 已經在配置表裡，這一列沒有列入計算，請改選別檔。`);
      pick = null;
    }
    if (isSlotProduct(input.product) && !(state.slotWeight.b > 0)) {
      why.push(`${state.slotPick.b} 設 0%，不配置；這一列不佔扣取順序，後面標的順位往上遞補。`);
    }
    if (pick) {
      const fund = fundsByCode[pick];
      const per1 = input.net * 0.01 * fund.yield / 12;
      const need = Math.ceil(target / per1 - 1e-9);
      let weight = Math.max(5, need);
      if (low != null && per1 * weight >= low) {
        const cap = Math.ceil(low / per1) - 1;
        if (cap >= 5) {
          weight = cap;
          warns.push(`要達到 ${multiple} 倍，${pick} 每月配息會滿新臺幣 1,000 元而直接匯給客戶，所以只配到 ${weight}%。`);
        } else {
          warns.push(`${pick} 配 5% 每月配息約 ${formatAmount(product.currency, per1 * 5)} ${product.currency === "TWD" ? "元" : "美元"}，已滿新臺幣 1,000 元，會直接匯給客戶，進不了專屬帳戶。`);
        }
      }
      if (low == null) {
        warns.push("還沒填美元匯率，無法判斷配息有沒有滿新臺幣 1,000 元；目前先當作扣成本用的那檔進美元專屬帳戶、其他配息匯給客戶，25 日匯出也先不算。");
      }
      if (isSlotProduct(input.product)) weight = state.slotWeight.b;
      items.push({
        code: pick,
        weight,
        order: order++,
        reinvest: 0,
        slot: isSlotProduct(input.product) ? "b" : undefined,
      });
      incomeCode = pick;
      const unit = product.currency === "TWD" ? "元" : "美元";
      why.push(`每月${feeText} ${basisName} 約 ${formatAmount(product.currency, basisValue)} ${unit}${low != null ? "，低於新臺幣 1,000 元" : ""}，所以配一檔${CURRENCY_NAME[fund.currency]}月配息標的扣成本。目標每月配息 ${formatAmount(product.currency, basisValue)} × ${multiple} ＝ ${formatAmount(product.currency, target)} ${unit}。${pick}（${fund.name}）年化配息 ${(fund.yield * 100).toFixed(2)}%，回推要 ${(target * 12 / fund.yield / input.net * 100).toFixed(2)}%${need < 5 ? "，低於 5%，用最低 5%。" : `，以 1% 為單位進位成 ${weight}%。`}`);
    }
  } else if (basisValue > 0) {
    const unit = product.currency === "TWD" ? "元" : "美元";
    why.push(`每月${feeText}約 ${formatAmount(product.currency, basisValue)} ${unit}，已達新臺幣 1,000 元，不另配扣成本用的配息標的；費用依扣取順序從各標的扣。`);
  }
  const used = items.reduce((sum, item) => sum + (item.account ? 0 : item.weight), 0);
  const existingMain = items.find((item) => item.code === mainCode);
  if (existingMain) existingMain.weight += 100 - used;
  else items.push({ code: mainCode, weight: 100 - used, order: order++, reinvest: 0 });
  why.push(`其餘 ${100 - used}% 放 ${mainCode}（${fundsByCode[mainCode].name}）。`);
  if (state.manualWeights) {
    items.forEach((item) => {
      if (!item.account && item.slot == null && state.manualWeights[item.code] != null) {
        item.weight = state.manualWeights[item.code];
      }
    });
    const manualSum = items.filter((item) => !item.account).reduce((sum, item) => sum + item.weight, 0);
    why.push(`已改用你調整的配置比例：${items.filter((item) => !item.account).map((item) => `${item.code} ${item.weight}%`).join("、")}，合計 ${manualSum}%。`);
  }
  (state.extras || []).forEach((extra, index) => {
    if (extra.code && fundsByCode[extra.code] && !items.some((item) => item.code === extra.code)) {
      items.push({ code: extra.code, weight: extra.weight, order: order++, reinvest: 0, extra: index });
    } else if (extra.code) {
      warns.push(`${extra.code} 已經在配置表裡，新增的那一列沒有列入計算，請改選別檔或移除。`);
    }
  });
  const diaDefault = isFxProduct(input.product) ? 5 : 0;
  const diaNow = diaOn ? diaWeight : 0;
  const extraSum = items.filter((item) => item.extra != null).reduce((sum, item) => sum + item.weight, 0);
  if (extraSum > 0 && !(state.manualWeights && state.manualWeights[mainCode] != null)) {
    const mainItem = items.find((item) => item.code === mainCode && item.extra == null && !item.discretionary);
    if (mainItem) {
      mainItem.weight += -extraSum;
      why.push(`${diaNow !== diaDefault ? `全委改成 ${diaNow ? `${diaCode} ${diaNow}%` : "不配置"}，` : ""}${extraSum > 0 ? `新增的其他標的共 ${extraSum}%，` : ""}主要標的 ${mainCode} 調整為 ${mainItem.weight}%，合計維持 100%。`);
    }
  }
  if (state.manualWeights && state.manualWeights[mainCode] == null) {
    const mainItem = items.find((item) => item.code === mainCode && item.extra == null && !item.discretionary && item.slot == null);
    if (mainItem) {
      const others = items.filter((item) => !item.account && item !== mainItem).reduce((sum, item) => sum + item.weight, 0);
      mainItem.weight = 100 - others;
    }
  }
  const mainItem = items.find((item) => item.code === mainCode && item.extra == null && !item.discretionary && !item.account && item.slot == null);
  let nextItems = items;
  if (mainItem) {
    nextItems = items.filter((item) => item !== mainItem);
    nextItems.push(mainItem);
  }
  nextItems.forEach((item, index) => {
    item.order = index + 1;
  });
  const fundsOnly = nextItems.filter((item) => !item.account);
  const negative = fundsOnly.filter((item) => item.weight < 0);
  const over = fundsOnly.reduce((sum, item) => sum + item.weight, 0);
  if (negative.length || over !== 100) {
    warns.push(negative.length
      ? `配置不可出現負比例（${negative.map((item) => `${item.code} ${item.weight}%`).join("、")}）。請把全委或其他標的降到合計不超過 100%，且每檔至少 5%。`
      : `配置合計 ${over}%，須為 100%。`);
  }
  if (diaWeight > 100) {
    warns.push("全委配置不可超過 100%。");
  }
  return { items: nextItems, why, warns, incomeCode, diaCode, diaWeight, baseline: base, invalidWeights: negative.length > 0 || over !== 100 };
}

export function validateInputs(product, raw) {
  const errors = [];
  const premium = parseLooseNumber(raw.premium);
  const face = parseLooseNumber(raw.face);
  const ageRaw = parseLooseNumber(raw.age);
  const assumed = parseLooseNumber(raw.assumedReturn);
  const fx = raw.fx === "" || raw.fx == null ? 0 : parseLooseNumber(raw.fx);
  if (!Number.isFinite(premium)) errors.push("請輸入有效的躉繳保費。");
  else if (!(premium > 0)) errors.push("躉繳保費須大於 0。");
  if (!Number.isFinite(face)) errors.push("請輸入有效的基本保額。");
  else if (!(face > 0)) errors.push("基本保額須大於 0。");
  if (!Number.isFinite(ageRaw)) errors.push("請輸入有效的保險年齡。");
  else if (!Number.isInteger(ageRaw)) errors.push("保險年齡須為整數。");
  else if (ageRaw < 0 || ageRaw > 80) errors.push("保險年齡須為 0～80 歲。");
  if (!Number.isFinite(assumed)) errors.push("請輸入有效的假設投資報酬率。");
  if (product.currency === "USD" && raw.fx !== "" && raw.fx != null && !Number.isFinite(fx)) errors.push("請輸入有效的美元匯率。");
  return {
    ok: errors.length === 0,
    errors,
    premium,
    face,
    age: ageRaw,
    assumedReturn: assumed,
    fx: Number.isFinite(fx) ? fx : 0,
  };
}

export function formatAmount(currency, value) {
  if (!Number.isFinite(value)) return "—";
  if (currency === "TWD") return Math.round(value).toLocaleString("en-US");
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function quoteInvestment(catalog, fundsFile, raw) {
  const product = catalog.products[raw.product];
  if (!product) return { error: "請選擇商品" };
  const checked = validateInputs(product, raw);
  if (!checked.ok) return { error: checked.errors.join(" "), errors: checked.errors };
  const premium = checked.premium;
  const face = checked.face;
  const age = checked.age;
  const assumedReturn = checked.assumedReturn;
  const fx = checked.fx;
  const fee = feeRate(product, premium);
  const monthlyFee = product.monthlyFee && !raw.eNotice ? product.monthlyFee : 0;
  const input = {
    product: raw.product,
    type: raw.type === "B" ? "B" : "A",
    sex: raw.sex === "F" ? "F" : "M",
    age,
    premium,
    face,
    fee,
    net: premium * (1 - fee),
    assumedReturn,
    monthlyFee,
    fx,
    vu15: Boolean(raw.vu15),
    healthDiscount: Boolean(raw.healthDiscount),
    incomeCode: null,
  };
  const funds = fundsFile.funds;
  const returns = fundsFile.returns;
  const state = { ...defaultAllocState(raw.product), ...(raw.alloc || {}) };
  const allocated = autoAlloc(catalog, funds, returns, input, state);
  input.incomeCode = allocated.incomeCode;
  const years = Math.max(allocated.baseline.costYears, 20, Math.min(111 - age, 40));
  const badWeights = allocated.items.some((item) => !item.account && (!(item.weight >= 5) || item.weight < 0));
  const weightSum = allocated.items.filter((item) => !item.account).reduce((sum, item) => sum + item.weight, 0);
  const sim = badWeights || weightSum !== 100
    ? { months: [], years: [] }
    : simulate(catalog, Object.fromEntries(funds.map((fund) => [fund.code, fund])), returns, input, allocated.items, years);
  const exam = examCheck({
    table: catalog.examTable,
    age,
    type: input.type,
    currency: product.currency,
    face,
    premium,
    fx,
  });
  const range = faceRange(age, fee, premium, input.type);
  return {
    input,
    product,
    fee,
    net: input.net,
    feeAmount: premium * fee,
    range,
    exam,
    allocated,
    baseline: allocated.baseline,
    sim,
    depleted: depletedYear(sim),
    periodReturn: periodAverageReturn(input.net, sim),
    irr: irrFromSimulation(input.net, sim),
  };
}
