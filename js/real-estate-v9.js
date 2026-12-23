function finite(value) {
  return Number.isFinite(value);
}

export function excelRound(value, digits = 0) {
  const factor = 10 ** digits;
  const scaled = value * factor;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : Math.ceil(scaled - 0.5);
  return rounded / factor;
}

export function uosFeeRate(premium) {
  const amount = Number(premium);
  if (!(amount >= 500000)) return null;
  if (amount < 2000000) return 0.05;
  if (amount < 5000000) return 0.04;
  if (amount < 10000000) return 0.03;
  return 0.02;
}

export function loanRateForMonth(month, rate1, rate2, rate3) {
  if (month <= 12) return rate1;
  if (month <= 24) return finite(rate2) ? rate2 : rate1;
  if (finite(rate3)) return rate3;
  if (finite(rate2)) return rate2;
  return rate1;
}

function pmt(principal, monthlyRate, months) {
  if (!(months > 0)) return null;
  if (monthlyRate === 0) return principal / months;
  return principal * monthlyRate / (1 - (1 + monthlyRate) ** -months);
}

export function mortgageSchedule(input) {
  const principal = Number(input.principal);
  const years = Number(input.years);
  const graceMonths = Number(input.graceMonths) || 0;
  const rate1 = Number(input.rate1) / 100;
  const rate2 = input.rate2 === "" || input.rate2 == null ? NaN : Number(input.rate2) / 100;
  const rate3 = input.rate3 === "" || input.rate3 == null ? NaN : Number(input.rate3) / 100;
  if (!(principal > 0)) return { error: "貸款本金要大於 0" };
  if (!(years > 0)) return { error: "貸款年期要大於 0" };
  if (graceMonths < 0) return { error: "寬限期不可為負" };
  const totalMonths = Math.round(years * 12);
  if (graceMonths >= totalMonths) return { error: "寬限期要小於貸款年期" };
  if (![rate1, finite(rate2) ? rate2 : 0, finite(rate3) ? rate3 : 0].every((rate) => rate >= 0 && rate <= 1)) {
    return { error: "貸款利率請填 0–100%" };
  }
  const months = [];
  let balance = principal;
  let paid = 0;
  let interestTotal = 0;
  for (let month = 1; month <= totalMonths; month += 1) {
    const annual = loanRateForMonth(month, rate1, rate2, rate3);
    const monthly = annual / 12;
    const interest = balance * monthly;
    let principalPaid = 0;
    let payment = interest;
    if (month > graceMonths) {
      const remain = totalMonths - (month - 1);
      payment = pmt(balance, monthly, remain);
      principalPaid = payment - interest;
      if (month === totalMonths || principalPaid > balance) principalPaid = balance;
      payment = principalPaid + interest;
    }
    balance = Math.max(0, balance - principalPaid);
    paid += payment;
    interestTotal += interest;
    months.push({ month, rate: annual, payment, interest, principalPaid, balance });
  }
  const yearEnds = [];
  for (let year = 1; year <= Math.max(years, 40); year += 1) {
    const index = Math.min(year, years) * 12 - 1;
    yearEnds.push(year <= years ? months[index].balance : 0);
  }
  return {
    months,
    yearEnds,
    firstPayment: months[0].payment,
    amortizingPayment: months[Math.min(graceMonths, months.length - 1)].payment,
    totalPaid: paid,
    totalInterest: interestTotal,
  };
}

export function borrowingCapacity({ salaryWan, dti, annualPercent, years }) {
  const salary = Number(salaryWan) * 10000;
  const ratio = Number(dti);
  const rate = Number(annualPercent) / 100 / 12;
  const months = Number(years) * 12;
  if (!(salary > 0) || !(ratio > 0) || !(months > 0) || rate < 0) return null;
  const payment = salary * ratio / 12;
  if (rate === 0) return payment * months;
  return payment * (1 - (1 + rate) ** -months) / rate;
}

export function uosPayout({ premium, buyFx, payoutFx, funds }) {
  const fee = uosFeeRate(premium);
  if (fee == null) return { error: "真鑫富保費未達 50 萬，無法套用保單費用率" };
  if (!(buyFx > 0) || !(payoutFx > 0)) return { error: "買進匯率與配息匯率都要大於 0" };
  const net = Number(premium) * (1 - fee);
  let monthly = 0;
  let weight = 0;
  const lines = (funds || []).map((fund) => {
    const percent = Number(fund.percent) || 0;
    weight += percent;
    const nav = Number(fund.nav);
    const dividend = Number(fund.dividend) || 0;
    const periods = Number(fund.periods);
    const twd = fund.currency === "TWD";
    const fxBuy = twd ? 1 : (Number(fund.buyFx) > 0 ? Number(fund.buyFx) : buyFx);
    const fxPay = twd ? 1 : (Number(fund.payoutFx) > 0 ? Number(fund.payoutFx) : payoutFx);
    if (!(nav > 0) || !(fxBuy > 0)) return { ...fund, missing: "淨值或匯率無法計算" };
    const allocation = net * percent / 100;
    const units = allocation / fxBuy / nav;
    const monthlyLocal = units * dividend * (finite(periods) ? periods : 12) / 12;
    const monthlyTwd = monthlyLocal * fxPay;
    monthly += monthlyTwd;
    return { ...fund, allocation, units, monthly: monthlyTwd };
  });
  return { fee, net, weight, monthly, annual: monthly * 12, lines };
}

export function projectUos({ premium, age, sex, face, assumedReturn, years = 40, tables }) {
  const fee = uosFeeRate(premium);
  if (fee == null) return { error: "真鑫富保費未達 50 萬" };
  const sexKey = String(sex);
  const multiple = tables?.faceMultiple?.[sexKey]?.[String(age)];
  if (!multiple) return { error: "此年齡沒有真鑫富保額倍數" };
  const minFace = Number(premium) * multiple.min;
  const maxFace = Number(premium) * multiple.max;
  const chosen = finite(Number(face)) && Number(face) > 0 ? Number(face) : minFace;
  if (chosen < minFace - 1 || chosen > maxFace + 1) {
    return { error: `基本保額要在 ${Math.round(minFace).toLocaleString("zh-Hant")}–${Math.round(maxFace).toLocaleString("zh-Hant")} 元` };
  }
  const rate = finite(Number(assumedReturn)) ? Number(assumedReturn) : 0.03;
  const rows = [];
  let account = 0;
  let currentFace = chosen;
  for (let year = 1; year <= years; year += 1) {
    const attained = Number(age) + year - 1;
    const coi = tables?.coi?.[sexKey]?.[String(attained)];
    if (coi == null) return { error: `缺少 ${attained} 歲危險保費率` };
    for (let month = 1; month <= 12; month += 1) {
      const incoming = year === 1 && month === 1 ? Number(premium) : 0;
      const charge = year === 1 && month === 1 ? excelRound(incoming * fee, 0) : 0;
      const start = month === 1 && year === 1 ? Math.max(incoming - charge, 0) : account;
      const nar = year === 1 && month === 1
        ? Math.max(currentFace - (incoming - charge), 0)
        : Math.max(currentFace - start, 0);
      const coiCharge = start === 0 && !(year === 1 && month === 1) ? 0 : excelRound(nar * coi, 0);
      const grown = excelRound(Math.max(start - coiCharge, 0) * ((1 + rate) ** (1 / 12)), 8);
      account = Math.max(grown, 0);
      if (account > currentFace) currentFace = account;
    }
    const death = account === 0 ? 0 : excelRound(Math.max(account, chosen), 0);
    rows.push({ year, age: attained, account, death, face: chosen });
  }
  return { fee, face: chosen, minFace, maxFace, rows };
}

export function reclaimable(cash, loanBalance, death) {
  if (!(death > 0)) return 0;
  return Math.max(0, cash - loanBalance * cash / death);
}

export function planSchedule({ mortgage, policyRows, uosRows, annualDividend, fx = 1 }) {
  const rows = [];
  let crossover = 0;
  const horizon = Math.max(policyRows.length, 40);
  for (let year = 1; year <= horizon; year += 1) {
    const policy = policyRows[year - 1];
    if (!policy) break;
    const loanBalance = mortgage.yearEnds[year - 1] ?? 0;
    const cash = policy.cash * fx;
    const policyDeath = policy.death * fx;
    const uos = uosRows?.[year - 1];
    const uosDeath = uos ? uos.death : 0;
    const uosAccount = uos ? uos.account : 0;
    const totalDeath = policyDeath + uosDeath;
    const gap = cash - loanBalance;
    if (!crossover && gap > 0) crossover = year;
    const yearPayments = mortgage.months
      .filter((item) => item.month > (year - 1) * 12 && item.month <= year * 12)
      .reduce((sum, item) => sum + item.payment, 0);
    rows.push({
      year,
      age: policy.age,
      loanBalance,
      cash,
      policyDeath,
      uosDeath,
      uosAccount,
      totalDeath,
      deathBalance: totalDeath - loanBalance,
      gap,
      reclaim: reclaimable(cash, loanBalance, policyDeath),
      yearPayments,
      usable: 0,
    });
  }
  for (const row of rows) {
    row.usable = crossover && row.year > crossover ? annualDividend : annualDividend - row.yearPayments;
  }
  return { rows, crossover };
}

export function milestoneYears(crossover, horizon = 30) {
  const years = [1, 2, 5, 6, 10, 15, 20, 25, 30].filter((year) => year <= horizon);
  if (crossover && !years.includes(crossover) && crossover <= horizon) years.push(crossover);
  return years.sort((a, b) => a - b);
}
