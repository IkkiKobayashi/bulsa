// Shared isomorphic domain, dynamic wallet, math, quick-entry parser, and simulator engine for Bulsa.

export const WALLET_CATALOG = [
  { id: 'cash', label: 'Cash', shortLabel: 'Cash', kind: 'cash', note: 'Bills and coins', color: '#236146', aliases: ['cash', 'coins'] },
  { id: 'gcash', label: 'GCash', shortLabel: 'GCash', kind: 'ewallet', note: 'E-wallet and QR Ph', color: '#1B5AA6', aliases: ['gcash', 'gc', 'qr', 'qrph'] },
  { id: 'maya', label: 'Maya e-wallet', shortLabel: 'Maya', kind: 'ewallet', note: 'E-wallet and savings', color: '#1C7260', aliases: ['maya', 'paymaya'] },
  { id: 'maribank', label: 'MariBank', shortLabel: 'MariBank', kind: 'digital', note: 'Digital bank (formerly SeaBank)', color: '#B84C19', aliases: ['maribank', 'mari', 'seabank'] },
  { id: 'gotyme', label: 'GoTyme', shortLabel: 'GoTyme', kind: 'digital', note: 'GoTyme Bank and Go Save', color: '#166D75', aliases: ['gotyme', 'tyme'] },
  { id: 'bpi', label: 'BPI', shortLabel: 'BPI', kind: 'bank', note: 'Bank account', color: '#8C232A', aliases: ['bpi'] },
  { id: 'bdo', label: 'BDO', shortLabel: 'BDO', kind: 'bank', note: 'Bank account', color: '#1E3A70', aliases: ['bdo'] },
  { id: 'unionbank', label: 'UnionBank', shortLabel: 'UnionBank', kind: 'bank', note: 'Bank account', color: '#A95A14', aliases: ['unionbank', 'ub'] },
  { id: 'landbank', label: 'LandBank', shortLabel: 'LandBank', kind: 'bank', note: 'Bank account', color: '#2C6839', aliases: ['landbank', 'lbp'] }
];

export const DEFAULT_ONBOARDING_WALLET_IDS = ['cash', 'gcash', 'maya', 'maribank', 'gotyme'];

export const CUSTOM_WALLET_COLORS = ['#3A4B6B', '#6A4E36', '#4A6352', '#6C3F59', '#3D6270', '#7B5624'];

export const CATEGORIES = [
  'Food & drink',
  'Transport',
  'Bills & load',
  'School & work',
  'Essentials',
  'Personal & treats'
];

export const ENTRY_KINDS = ['expense', 'topup', 'transfer'];

export function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function slugifyWalletId(name) {
  const base = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return base ? `custom_${base}` : `custom_${Date.now().toString(36)}`;
}

const MONOGRAM_OVERRIDES = {
  cash: 'CS',
  gcash: 'GC',
  maya: 'MY',
  maribank: 'MB',
  gotyme: 'GT',
  bpi: 'BP',
  bdo: 'BD',
  unionbank: 'UB',
  landbank: 'LB'
};

export function monogramFor(label, id = '') {
  if (id && MONOGRAM_OVERRIDES[id]) return MONOGRAM_OVERRIDES[id];
  const lower = String(label || '').trim().toLowerCase();
  if (lower.startsWith('maya')) return 'MY';
  if (lower.startsWith('maribank') || lower.startsWith('mari')) return 'MB';
  if (lower.startsWith('gotyme')) return 'GT';
  if (lower.startsWith('unionbank')) return 'UB';
  if (lower.startsWith('landbank')) return 'LB';
  if (lower.startsWith('cash')) return 'CS';
  const clean = String(label || 'W').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export function walletFromCatalog(id, openingBalance = 0) {
  const cat = WALLET_CATALOG.find((w) => w.id === id);
  if (!cat) return null;
  return {
    id: cat.id,
    label: cat.label,
    shortLabel: cat.shortLabel,
    kind: cat.kind,
    note: cat.note,
    color: cat.color,
    openingBalance: round2(openingBalance)
  };
}

export function normalizeWallets(rawWallets, legacyOpeningBalances) {
  const seen = new Set();
  const list = [];

  if (Array.isArray(rawWallets) && rawWallets.length > 0) {
    rawWallets.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim().toLowerCase() : '';
      const cat = WALLET_CATALOG.find((c) => c.id === rawId);
      const id = cat ? cat.id : (rawId || slugifyWalletId(item.label || item.shortLabel));
      if (seen.has(id)) return;
      seen.add(id);

      const label = String(item.label || cat?.label || item.shortLabel || 'Custom wallet').trim().slice(0, 48);
      const shortLabel = String(item.shortLabel || cat?.shortLabel || label).trim().slice(0, 22);
      const kind = ['cash', 'ewallet', 'digital', 'bank', 'custom'].includes(item.kind) ? item.kind : (cat?.kind || 'custom');
      const note = String(item.note || cat?.note || 'Custom wallet').trim().slice(0, 64);
      const color = typeof item.color === 'string' && /^#[0-9a-f]{6}$/i.test(item.color)
        ? item.color
        : (cat?.color || CUSTOM_WALLET_COLORS[idx % CUSTOM_WALLET_COLORS.length]);
      const openingBalance = Number.isFinite(Number(item.openingBalance)) ? round2(item.openingBalance) : 0;

      list.push({ id, label, shortLabel, kind, note, color, openingBalance });
    });
  } else if (legacyOpeningBalances && typeof legacyOpeningBalances === 'object') {
    for (const [key, val] of Object.entries(legacyOpeningBalances)) {
      const cat = WALLET_CATALOG.find((c) => c.id === key);
      if (cat && !seen.has(cat.id)) {
        seen.add(cat.id);
        list.push(walletFromCatalog(cat.id, val));
      }
    }
  }

  if (list.length === 0) {
    return DEFAULT_ONBOARDING_WALLET_IDS.map((id) => walletFromCatalog(id, 0));
  }
  return list;
}

export function getActiveWallets(state) {
  return normalizeWallets(state?.wallets, state?.openingBalances);
}

export function findWallet(wallets, id) {
  if (Array.isArray(wallets)) {
    const hit = wallets.find((w) => w.id === id);
    if (hit) return hit;
  }
  const cat = WALLET_CATALOG.find((w) => w.id === id);
  if (cat) return walletFromCatalog(cat.id, 0);
  const pretty = String(id || 'Cash').replace(/^custom_/, '').replace(/_/g, ' ');
  const label = pretty ? pretty.charAt(0).toUpperCase() + pretty.slice(1) : 'Archived wallet';
  return { id: id || 'cash', label, shortLabel: label, kind: 'custom', note: 'Archived wallet', color: '#556074', openingBalance: 0 };
}

export function isValidISODate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function parseLocalDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatLocalISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayLocalISO(now = new Date()) {
  return formatLocalISO(now);
}

export function addDaysISO(dateStr, deltaDays) {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalISO(dt);
}

export function startOfWeekISO(dateStr) {
  const dt = parseLocalDate(dateStr);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return formatLocalISO(dt);
}

export function endOfWeekISO(dateStr) {
  return addDaysISO(startOfWeekISO(dateStr), 6);
}

export function startOfMonthISO(dateStr) {
  return `${dateStr.slice(0, 7)}-01`;
}

export function endOfMonthISO(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  const dt = new Date(y, m, 0);
  return formatLocalISO(dt);
}

export function daysBetweenInclusive(startStr, endStr) {
  const a = parseLocalDate(startStr);
  const b = parseLocalDate(endStr);
  const msA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const msB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  const diff = Math.round((msB - msA) / 86400000);
  return diff >= 0 ? diff + 1 : 0;
}

export function formatPeso(amount, { showSign = false, exact = true } = {}) {
  const n = round2(amount);
  const neg = n < 0;
  const abs = Math.abs(n);
  const formatted = exact
    ? abs.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : abs.toLocaleString('en-PH', { minimumFractionDigits: abs % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  if (neg) return `\u2212\u20B1${formatted}`;
  if (showSign && n > 0) return `+\u20B1${formatted}`;
  return `\u20B1${formatted}`;
}

export function formatPesoShort(amount) {
  const n = round2(amount);
  const neg = n < 0;
  const abs = Math.abs(n);
  let body;
  if (abs >= 1_000_000) body = `${(abs / 1_000_000).toFixed(2)}M`;
  else if (abs >= 10_000) body = `${(abs / 1_000).toFixed(1)}k`;
  else body = abs.toLocaleString('en-PH', { minimumFractionDigits: abs % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  return `${neg ? '\u2212' : ''}\u20B1${body}`;
}

export function monthKeyOf(dateStr) {
  return dateStr.slice(0, 7);
}

export function dueDateForMonth(dueDay, monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const clamped = Math.max(1, Math.min(lastDay, Number(dueDay) || 1));
  return `${monthKey}-${String(clamped).padStart(2, '0')}`;
}

export function entryPersonalSpend(entry) {
  if (!entry) return 0;
  if (entry.kind === 'expense') {
    const gross = round2(entry.amount);
    const owed = Math.min(gross, Math.max(0, round2(entry.splitOwed || 0)));
    return round2(gross - owed);
  }
  if (entry.kind === 'transfer') {
    return Math.max(0, round2(entry.fee || 0));
  }
  return 0;
}

export function normalizeBudgets(raw = {}, fallbackDate = todayLocalISO()) {
  const cleanOpt = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return null;
    return round2(n);
  };
  return {
    currentBudget: cleanOpt(raw.currentBudget),
    currentAnchorDate: isValidISODate(raw.currentAnchorDate) ? raw.currentAnchorDate : startOfMonthISO(fallbackDate),
    dailyBudget: cleanOpt(raw.dailyBudget),
    weeklyBudget: cleanOpt(raw.weeklyBudget),
    monthlyBudget: cleanOpt(raw.monthlyBudget),
    reserveBills: raw.reserveBills !== undefined ? Boolean(raw.reserveBills) : true
  };
}

export function computeSnapshot(state, todayStr = todayLocalISO()) {
  const today = isValidISODate(todayStr) ? todayStr : todayLocalISO();
  const weekStart = startOfWeekISO(today);
  const weekEnd = endOfWeekISO(today);
  const monthStart = startOfMonthISO(today);
  const monthEnd = endOfMonthISO(today);
  const currentMonthKey = monthKeyOf(today);

  const activeWallets = getActiveWallets(state);
  const activeWalletIds = new Set(activeWallets.map((w) => w.id));
  const fallbackWalletId = activeWallets[0]?.id || 'cash';

  const budgets = normalizeBudgets(state?.budgets, today);
  const entries = Array.isArray(state?.entries) ? state.entries : [];
  const recurringBills = Array.isArray(state?.recurringBills) ? state.recurringBills : [];
  const skippedItems = Array.isArray(state?.skippedItems) ? state.skippedItems : [];

  const walletBalances = {};
  const walletCounts = {};
  const openingBalances = {};
  const archivedWalletIds = new Set();

  for (const w of activeWallets) {
    openingBalances[w.id] = w.openingBalance;
    walletBalances[w.id] = w.openingBalance;
    walletCounts[w.id] = 0;
  }

  const ensureWalletSlot = (wId) => {
    const id = wId || fallbackWalletId;
    if (!(id in walletBalances)) {
      walletBalances[id] = 0;
      walletCounts[id] = 0;
      openingBalances[id] = 0;
      if (!activeWalletIds.has(id)) archivedWalletIds.add(id);
    }
    return id;
  };

  let totalOpening = round2(activeWallets.reduce((s, w) => s + w.openingBalance, 0));
  let totalTopUps = 0;
  let totalCollectedSplits = 0;
  let totalPersonalSpend = 0;
  let totalUncollectedSplits = 0;
  let totalTransferFees = 0;
  let totalGrossExpenses = 0;

  let spentToday = 0;
  let spentTodayEssential = 0;
  let spentTodayFlexible = 0;
  let spentWeekBeforeToday = 0;
  let spentThisWeek = 0;
  let spentMonthBeforeToday = 0;
  let spentThisMonth = 0;
  let spentThisMonthEssential = 0;
  let spentThisMonthFlexible = 0;
  let topUpsThisMonth = 0;

  let currentSpentSinceAnchor = 0;
  let currentTopUpsSinceAnchor = 0;

  const categoryTotalsMonth = {};
  for (const c of CATEGORIES) categoryTotalsMonth[c] = 0;

  const dailyBuckets = new Map();
  for (let i = 6; i >= 0; i--) {
    const d = addDaysISO(today, -i);
    dailyBuckets.set(d, { date: d, essential: 0, flexible: 0, total: 0, count: 0 });
  }

  const openSplits = [];
  const collectedSplits = [];

  for (const entry of entries) {
    const d = isValidISODate(entry.date) ? entry.date : today;
    const amt = Math.max(0, round2(entry.amount || 0));
    const wId = ensureWalletSlot(entry.wallet);

    if (entry.kind === 'expense') {
      const owed = Math.min(amt, Math.max(0, round2(entry.splitOwed || 0)));
      const net = round2(amt - owed);
      const isFlex = entry.necessity === 'flexible';

      walletBalances[wId] = round2(walletBalances[wId] - amt);
      walletCounts[wId] += 1;
      totalGrossExpenses = round2(totalGrossExpenses + amt);
      totalPersonalSpend = round2(totalPersonalSpend + net);

      if (owed > 0) {
        if (entry.splitCollected) {
          const cw = ensureWalletSlot(entry.splitCollectedWallet || wId);
          walletBalances[cw] = round2(walletBalances[cw] + owed);
          totalCollectedSplits = round2(totalCollectedSplits + owed);
          collectedSplits.push({ ...entry, splitOwed: owed, personalNet: net });
        } else {
          totalUncollectedSplits = round2(totalUncollectedSplits + owed);
          openSplits.push({ ...entry, splitOwed: owed, personalNet: net });
        }
      }

      if (d === today) {
        spentToday = round2(spentToday + net);
        if (isFlex) spentTodayFlexible = round2(spentTodayFlexible + net);
        else spentTodayEssential = round2(spentTodayEssential + net);
      }
      if (d >= weekStart && d < today) spentWeekBeforeToday = round2(spentWeekBeforeToday + net);
      if (d >= weekStart && d <= today) spentThisWeek = round2(spentThisWeek + net);
      if (d >= monthStart && d < today) spentMonthBeforeToday = round2(spentMonthBeforeToday + net);
      if (d >= monthStart && d <= today) {
        spentThisMonth = round2(spentThisMonth + net);
        if (isFlex) spentThisMonthFlexible = round2(spentThisMonthFlexible + net);
        else spentThisMonthEssential = round2(spentThisMonthEssential + net);
        const cat = CATEGORIES.includes(entry.category) ? entry.category : 'Essentials';
        categoryTotalsMonth[cat] = round2((categoryTotalsMonth[cat] || 0) + net);
      }
      if (d >= budgets.currentAnchorDate && d <= today) {
        currentSpentSinceAnchor = round2(currentSpentSinceAnchor + net);
      }

      const bucket = dailyBuckets.get(d);
      if (bucket) {
        if (isFlex) bucket.flexible = round2(bucket.flexible + net);
        else bucket.essential = round2(bucket.essential + net);
        bucket.total = round2(bucket.essential + bucket.flexible);
        bucket.count += 1;
      }
    } else if (entry.kind === 'topup') {
      walletBalances[wId] = round2(walletBalances[wId] + amt);
      walletCounts[wId] += 1;
      totalTopUps = round2(totalTopUps + amt);
      if (d >= monthStart && d <= today) {
        topUpsThisMonth = round2(topUpsThisMonth + amt);
      }
      if (entry.addToCurrentPool !== false && d >= budgets.currentAnchorDate && d <= today) {
        currentTopUpsSinceAnchor = round2(currentTopUpsSinceAnchor + amt);
      }
    } else if (entry.kind === 'transfer') {
      const altId = activeWallets.find((w) => w.id !== wId)?.id || (wId === 'cash' ? 'gcash' : 'cash');
      const toW = ensureWalletSlot(entry.toWallet && entry.toWallet !== wId ? entry.toWallet : altId);
      const fee = Math.max(0, round2(entry.fee || 0));
      walletBalances[wId] = round2(walletBalances[wId] - amt - fee);
      walletBalances[toW] = round2(walletBalances[toW] + amt);
      walletCounts[wId] += 1;
      walletCounts[toW] += 1;
      totalTransferFees = round2(totalTransferFees + fee);

      if (fee > 0) {
        if (d === today) {
          spentToday = round2(spentToday + fee);
          spentTodayEssential = round2(spentTodayEssential + fee);
        }
        if (d >= weekStart && d < today) spentWeekBeforeToday = round2(spentWeekBeforeToday + fee);
        if (d >= weekStart && d <= today) spentThisWeek = round2(spentThisWeek + fee);
        if (d >= monthStart && d < today) spentMonthBeforeToday = round2(spentMonthBeforeToday + fee);
        if (d >= monthStart && d <= today) {
          spentThisMonth = round2(spentThisMonth + fee);
          spentThisMonthEssential = round2(spentThisMonthEssential + fee);
          categoryTotalsMonth['Bills & load'] = round2((categoryTotalsMonth['Bills & load'] || 0) + fee);
        }
        if (d >= budgets.currentAnchorDate && d <= today) {
          currentSpentSinceAnchor = round2(currentSpentSinceAnchor + fee);
        }
        const bucket = dailyBuckets.get(d);
        if (bucket) {
          bucket.essential = round2(bucket.essential + fee);
          bucket.total = round2(bucket.essential + bucket.flexible);
          bucket.count += 1;
        }
      }
    }
  }

  const allTrackedIds = Object.keys(walletBalances);
  const totalCashOnHand = round2(allTrackedIds.reduce((s, id) => s + walletBalances[id], 0));
  const archivedBalanceTotal = round2([...archivedWalletIds].reduce((s, id) => s + walletBalances[id], 0));

  const walletSummaries = activeWallets.map((w) => ({
    ...w,
    balance: walletBalances[w.id] ?? 0,
    count: walletCounts[w.id] ?? 0
  }));

  // Recurring bills for current month
  const billsWithStatus = recurringBills.map((bill) => {
    const dueDate = dueDateForMonth(bill.dueDay, currentMonthKey);
    const paid = bill.lastPaidMonth === currentMonthKey;
    const daysUntilDue = daysBetweenInclusive(today, dueDate) - 1;
    const overdue = !paid && dueDate < today;
    const daysOverdue = overdue ? daysBetweenInclusive(dueDate, today) - 1 : 0;
    return {
      ...bill,
      amount: Math.max(0, round2(bill.amount || 0)),
      dueDate,
      paid,
      overdue,
      daysUntilDue: overdue ? -daysOverdue : daysUntilDue
    };
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const unpaidBills = billsWithStatus.filter((b) => !b.paid);
  const reservedBillsAmount = round2(unpaidBills.reduce((s, b) => s + b.amount, 0));
  const appliedHoldback = budgets.reserveBills ? reservedBillsAmount : 0;

  // Optional multi-horizon budgets & adaptive safe-to-spend
  const daysLeftWeek = daysBetweenInclusive(today, weekEnd);
  const daysLeftMonth = daysBetweenInclusive(today, monthEnd);

  const activeCaps = [];
  const capDetails = {};

  if (budgets.dailyBudget !== null) {
    const startToday = budgets.dailyBudget;
    const leftToday = round2(startToday - spentToday);
    const pct = startToday > 0 ? Math.round((spentToday / startToday) * 100) : (spentToday > 0 ? 100 : 0);
    capDetails.daily = {
      id: 'daily',
      label: 'Daily cap',
      enabled: true,
      limit: budgets.dailyBudget,
      spent: spentToday,
      remainingTotal: leftToday,
      allowanceToday: startToday,
      leftToday,
      pctUsed: pct,
      daysLeft: 1,
      status: leftToday < 0 ? 'over' : (pct >= 80 ? 'tight' : 'ok')
    };
    activeCaps.push(capDetails.daily);
  } else {
    capDetails.daily = { id: 'daily', label: 'Daily cap', enabled: false, limit: null, spent: spentToday, leftToday: null };
  }

  if (budgets.weeklyBudget !== null) {
    const poolStartToday = round2(budgets.weeklyBudget - spentWeekBeforeToday);
    const allowanceToday = round2(poolStartToday / daysLeftWeek);
    const leftToday = round2(allowanceToday - spentToday);
    const totalLeft = round2(budgets.weeklyBudget - spentThisWeek);
    const pct = budgets.weeklyBudget > 0 ? Math.round((spentThisWeek / budgets.weeklyBudget) * 100) : (spentThisWeek > 0 ? 100 : 0);
    const nextDayPace = daysLeftWeek > 1 ? round2(totalLeft / (daysLeftWeek - 1)) : totalLeft;
    capDetails.weekly = {
      id: 'weekly',
      label: 'Weekly cap',
      enabled: true,
      limit: budgets.weeklyBudget,
      spent: spentThisWeek,
      spentBeforeToday: spentWeekBeforeToday,
      remainingTotal: totalLeft,
      allowanceToday,
      leftToday,
      nextDayPace,
      daysLeft: daysLeftWeek,
      pctUsed: pct,
      status: totalLeft < 0 || leftToday < 0 ? 'over' : (pct >= 80 ? 'tight' : 'ok')
    };
    activeCaps.push(capDetails.weekly);
  } else {
    capDetails.weekly = { id: 'weekly', label: 'Weekly cap', enabled: false, limit: null, spent: spentThisWeek, leftToday: null, daysLeft: daysLeftWeek };
  }

  if (budgets.monthlyBudget !== null) {
    const effectivePool = round2(budgets.monthlyBudget - appliedHoldback);
    const poolStartToday = round2(effectivePool - spentMonthBeforeToday);
    const allowanceToday = round2(poolStartToday / daysLeftMonth);
    const leftToday = round2(allowanceToday - spentToday);
    const totalLeft = round2(effectivePool - spentThisMonth);
    const pct = budgets.monthlyBudget > 0 ? Math.round(((spentThisMonth + appliedHoldback) / budgets.monthlyBudget) * 100) : (spentThisMonth > 0 ? 100 : 0);
    const nextDayPace = daysLeftMonth > 1 ? round2(totalLeft / (daysLeftMonth - 1)) : totalLeft;
    capDetails.monthly = {
      id: 'monthly',
      label: 'Monthly cap',
      enabled: true,
      limit: budgets.monthlyBudget,
      spent: spentThisMonth,
      spentBeforeToday: spentMonthBeforeToday,
      holdback: appliedHoldback,
      remainingTotal: totalLeft,
      allowanceToday,
      leftToday,
      nextDayPace,
      daysLeft: daysLeftMonth,
      pctUsed: pct,
      status: totalLeft < 0 || leftToday < 0 ? 'over' : (pct >= 80 ? 'tight' : 'ok')
    };
    activeCaps.push(capDetails.monthly);
  } else {
    capDetails.monthly = { id: 'monthly', label: 'Monthly cap', enabled: false, limit: null, spent: spentThisMonth, holdback: appliedHoldback, leftToday: null, daysLeft: daysLeftMonth };
  }

  if (budgets.currentBudget !== null) {
    const totalPool = round2(budgets.currentBudget + currentTopUpsSinceAnchor);
    const totalLeft = round2(totalPool - currentSpentSinceAnchor - appliedHoldback);
    const pct = totalPool > 0 ? Math.round(((currentSpentSinceAnchor + appliedHoldback) / totalPool) * 100) : (currentSpentSinceAnchor > 0 ? 100 : 0);
    capDetails.current = {
      id: 'current',
      label: 'Current budget',
      enabled: true,
      limit: budgets.currentBudget,
      topUpsAdded: currentTopUpsSinceAnchor,
      anchorDate: budgets.currentAnchorDate,
      spent: currentSpentSinceAnchor,
      holdback: appliedHoldback,
      remainingTotal: totalLeft,
      allowanceToday: round2(totalLeft + spentToday),
      leftToday: totalLeft,
      daysLeft: 1,
      pctUsed: pct,
      status: totalLeft < 0 ? 'over' : (pct >= 80 ? 'tight' : 'ok')
    };
    activeCaps.push(capDetails.current);
  } else {
    capDetails.current = { id: 'current', label: 'Current budget', enabled: false, limit: null, spent: currentSpentSinceAnchor, leftToday: null };
  }

  let controllingCap = 'none';
  let safeToday = null;
  let allowanceStartToday = null;
  let tomorrowPreview = null;

  if (activeCaps.length > 0) {
    const tightest = activeCaps.reduce((best, cur) => (cur.leftToday < best.leftToday ? cur : best), activeCaps[0]);
    controllingCap = tightest.id;
    safeToday = tightest.leftToday;
    allowanceStartToday = tightest.allowanceToday;

    if (tightest.id === 'weekly' && tightest.daysLeft > 1) {
      const rem = tightest.daysLeft - 1;
      tomorrowPreview = {
        horizon: 'week',
        daysAfterToday: rem,
        pacePerDay: tightest.nextDayPace,
        text: safeToday < 0
          ? `${formatPeso(Math.abs(safeToday))} over today's pace. Tomorrow adjusts to ${formatPeso(tightest.nextDayPace)} per day for the next ${rem} ${rem === 1 ? 'day' : 'days'}.`
          : `Stop here today and tomorrow opens at ${formatPeso(tightest.nextDayPace)} per day for the next ${rem} ${rem === 1 ? 'day' : 'days'}.`
      };
    } else if (tightest.id === 'monthly' && tightest.daysLeft > 1) {
      const rem = tightest.daysLeft - 1;
      tomorrowPreview = {
        horizon: 'month',
        daysAfterToday: rem,
        pacePerDay: tightest.nextDayPace,
        text: safeToday < 0
          ? `${formatPeso(Math.abs(safeToday))} over today's pace. Tomorrow adjusts to ${formatPeso(tightest.nextDayPace)} per day for the next ${rem} ${rem === 1 ? 'day' : 'days'}.`
          : `Stop here today and tomorrow opens at ${formatPeso(tightest.nextDayPace)} per day for the next ${rem} ${rem === 1 ? 'day' : 'days'}.`
      };
    } else if (tightest.id === 'daily') {
      tomorrowPreview = {
        horizon: 'day',
        daysAfterToday: 1,
        pacePerDay: budgets.dailyBudget,
        text: safeToday < 0
          ? `${formatPeso(Math.abs(safeToday))} over today's ${formatPeso(budgets.dailyBudget)} daily cap. Resets tomorrow.`
          : `Resets to ${formatPeso(budgets.dailyBudget)} tomorrow regardless of unused balance.`
      };
    } else if (tightest.id === 'current') {
      tomorrowPreview = {
        horizon: 'pool',
        daysAfterToday: 0,
        pacePerDay: Math.max(0, safeToday),
        text: safeToday < 0
          ? `Current budget pool is short by ${formatPeso(Math.abs(safeToday))}. Log a top-up or pause spending.`
          : `${formatPeso(safeToday)} left in your current budget pool${appliedHoldback > 0 ? ` after ${formatPeso(appliedHoldback)} reserved for bills` : ''}.`
      };
    }
  }

  // Attention items
  const attention = [];
  for (const w of walletSummaries) {
    if (w.balance < 0) {
      attention.push({
        tone: 'bad',
        title: `${w.label} balance is short by ${formatPeso(Math.abs(w.balance))}`,
        detail: `Current balance is ${formatPeso(w.balance)}. Update opening balance or log a transfer.`,
        target: 'wallets'
      });
    }
  }
  for (const cap of activeCaps) {
    if (cap.leftToday < 0) {
      const impact = cap.daysLeft > 1
        ? `Next ${cap.daysLeft - 1} ${cap.daysLeft - 1 === 1 ? 'day adjusts' : 'days adjust'} to ${formatPeso(cap.nextDayPace)} per day.`
        : 'Review today or adjust optional caps.';
      attention.push({
        tone: 'bad',
        title: `${cap.label} over pace by ${formatPeso(Math.abs(cap.leftToday))}`,
        detail: `Spent ${formatPeso(cap.spent)} against ${formatPeso(cap.limit)}. ${impact}`,
        target: 'budgets'
      });
    } else if (cap.pctUsed >= 85 && cap.id !== 'daily') {
      attention.push({
        tone: 'warn',
        title: `${cap.label} is ${cap.pctUsed}% used`,
        detail: `${formatPeso(Math.max(0, cap.remainingTotal))} remains across ${cap.daysLeft} ${cap.daysLeft === 1 ? 'day' : 'days'}.`,
        target: 'budgets'
      });
    }
  }
  for (const bill of unpaidBills) {
    if (bill.overdue || bill.daysUntilDue <= 5) {
      const bw = findWallet(activeWallets, bill.wallet);
      attention.push({
        tone: bill.overdue ? 'bad' : 'warn',
        title: `${bill.title}, ${formatPeso(bill.amount)}`,
        detail: bill.overdue
          ? `Overdue by ${Math.abs(bill.daysUntilDue)} ${Math.abs(bill.daysUntilDue) === 1 ? 'day' : 'days'}. Pay via ${bw.shortLabel} and mark paid.`
          : `Due ${bill.daysUntilDue === 0 ? 'today' : `in ${bill.daysUntilDue} ${bill.daysUntilDue === 1 ? 'day' : 'days'}`} (${bill.dueDate})${budgets.reserveBills ? ', held back from budget pace.' : '.'}`,
        target: 'budgets'
      });
    }
  }
  for (const sp of openSplits) {
    const who = sp.splitWith || 'a friend';
    const sw = findWallet(activeWallets, sp.wallet);
    attention.push({
      tone: 'info',
      title: `Split owed by ${who}, ${formatPeso(sp.splitOwed)}`,
      detail: `From ${sp.title} (${sp.date}), paid via ${sw.shortLabel}.`,
      target: 'splits'
    });
  }

  const savedByPausing = round2(skippedItems.reduce((s, item) => s + Math.max(0, round2(item.amount || 0)), 0));
  const sevenDaySeries = [...dailyBuckets.values()];
  const sevenDayTotal = round2(sevenDaySeries.reduce((s, d) => s + d.total, 0));

  const sortedEntries = [...entries].sort((a, b) => {
    const cmp = (b.date || '').localeCompare(a.date || '');
    if (cmp !== 0) return cmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const activeCapSummary = activeCaps.length === 0
    ? 'No budget caps set'
    : `${activeCaps.map((c) => c.label.replace(' cap', '').replace(' budget', '')).join(', ')} ${activeCaps.length === 1 ? 'cap' : 'caps'} active`;

  return {
    today,
    weekStart,
    weekEnd,
    monthStart,
    monthEnd,
    daysLeftWeek,
    daysLeftMonth,
    budgets,
    activeWallets,
    walletSummaries,
    archivedBalanceTotal,
    openingBalances,
    walletBalances,
    walletCounts,
    totalOpening,
    totalCashOnHand,
    totalTopUps,
    totalCollectedSplits,
    totalPersonalSpend,
    totalGrossExpenses,
    totalUncollectedSplits,
    totalTransferFees,
    spentToday,
    spentTodayEssential,
    spentTodayFlexible,
    spentWeekBeforeToday,
    spentThisWeek,
    spentMonthBeforeToday,
    spentThisMonth,
    spentThisMonthEssential,
    spentThisMonthFlexible,
    topUpsThisMonth,
    currentSpentSinceAnchor,
    currentTopUpsSinceAnchor,
    categoryTotalsMonth,
    billsWithStatus,
    unpaidBills,
    reservedBillsAmount,
    appliedHoldback,
    activeCaps,
    activeCapCount: activeCaps.length,
    activeCapSummary,
    hasAnyBudget: activeCaps.length > 0,
    capDetails,
    controllingCap,
    safeToday,
    allowanceStartToday,
    tomorrowPreview,
    sevenDaySeries,
    sevenDayTotal,
    openSplits,
    collectedSplits,
    totalOpenSplits: round2(openSplits.reduce((s, x) => s + x.splitOwed, 0)),
    skippedItems: [...skippedItems].sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    savedByPausing,
    attention,
    sortedEntries
  };
}

export function simulatePurchase(state, draft, todayStr = todayLocalISO()) {
  const activeWallets = getActiveWallets(state);
  const amount = Math.max(0, round2(draft?.amount || 0));
  const preferred = draft?.wallet;
  const wallet = activeWallets.some((w) => w.id === preferred) ? preferred : (activeWallets[0]?.id || 'cash');
  const wMeta = findWallet(activeWallets, wallet);
  const title = String(draft?.title || '').trim() || 'Planned purchase';
  const category = CATEGORIES.includes(draft?.category) ? draft.category : 'Personal & treats';
  const necessity = draft?.necessity === 'essential' ? 'essential' : 'flexible';

  const before = computeSnapshot(state, todayStr);
  if (amount <= 0) {
    return {
      valid: false,
      wallet,
      walletLabel: wMeta.shortLabel,
      walletBefore: before.walletBalances[wallet] ?? 0,
      walletAfter: before.walletBalances[wallet] ?? 0,
      walletShortBy: 0,
      safeBefore: before.safeToday,
      safeAfter: before.safeToday,
      hasAnyBudget: before.hasAnyBudget,
      tomorrowPaceBefore: before.tomorrowPreview?.pacePerDay ?? null,
      tomorrowPaceAfter: before.tomorrowPreview?.pacePerDay ?? null,
      paceDeltaPerDay: 0,
      shareOfTodayPct: null,
      verdictTone: 'info',
      verdictTitle: 'Enter a price to check its impact',
      verdictDetail: 'Type an amount to see wallet balance and daily pace changes.'
    };
  }

  const hypothetical = {
    ...state,
    entries: [
      ...(state.entries || []),
      {
        id: '__sim__',
        kind: 'expense',
        title,
        amount,
        wallet,
        category,
        necessity,
        date: todayStr,
        splitOwed: 0,
        splitWith: '',
        splitCollected: false,
        note: '',
        createdAt: '9999-12-31T23:59:59.000Z'
      }
    ]
  };
  const after = computeSnapshot(hypothetical, todayStr);

  const walletBefore = before.walletBalances[wallet] ?? 0;
  const walletAfter = after.walletBalances[wallet] ?? 0;
  const walletShortBy = walletAfter < 0 ? round2(Math.abs(walletAfter)) : 0;

  const paceBefore = before.tomorrowPreview?.pacePerDay ?? null;
  const paceAfter = after.tomorrowPreview?.pacePerDay ?? null;
  const paceDeltaPerDay = paceBefore !== null && paceAfter !== null ? round2(paceAfter - paceBefore) : null;

  const shareOfTodayPct = before.allowanceStartToday && before.allowanceStartToday > 0
    ? Math.round((amount / before.allowanceStartToday) * 100)
    : null;

  let verdictTone = 'ok';
  let verdictTitle = 'Fits within today';
  let verdictDetail = '';

  if (walletShortBy > 0) {
    verdictTone = 'bad';
    verdictTitle = `${wMeta.shortLabel} is short by ${formatPeso(walletShortBy)}`;
    verdictDetail = `${wMeta.shortLabel} holds ${formatPeso(walletBefore)}. Transfer from another wallet or choose another account.`;
  } else if (!before.hasAnyBudget) {
    verdictTone = 'ok';
    verdictTitle = `Wallet covers ${formatPeso(amount)}`;
    verdictDetail = `${wMeta.shortLabel} drops from ${formatPeso(walletBefore)} to ${formatPeso(walletAfter)}. No budget cap is limiting this spend.`;
  } else if (after.safeToday < 0) {
    verdictTone = 'bad';
    verdictTitle = `Goes ${formatPeso(Math.abs(after.safeToday))} past today's limit`;
    const activeAfter = after.capDetails[after.controllingCap];
    if (activeAfter && activeAfter.daysLeft > 1) {
      verdictDetail = `Tomorrow's ${activeAfter.id === 'weekly' ? 'weekly' : 'monthly'} pace drops to ${formatPeso(activeAfter.nextDayPace)} per day for the next ${activeAfter.daysLeft - 1} ${activeAfter.daysLeft - 1 === 1 ? 'day' : 'days'}.`;
    } else {
      verdictDetail = `Controlled by ${activeAfter ? activeAfter.label.toLowerCase() : 'active cap'}. Skipping keeps ${formatPeso(amount)} available.`;
    }
  } else if (shareOfTodayPct !== null && shareOfTodayPct >= 60) {
    verdictTone = 'warn';
    verdictTitle = `Uses ${shareOfTodayPct}% of today's starting allowance`;
    verdictDetail = `Leaves ${formatPeso(after.safeToday)} safe today${paceDeltaPerDay !== null && paceDeltaPerDay < 0 ? ` and shifts future pace by ${formatPeso(paceDeltaPerDay)} per day.` : '.'}`;
  } else {
    verdictTone = 'ok';
    verdictTitle = `Fits with ${formatPeso(after.safeToday)} still safe today`;
    verdictDetail = `${wMeta.shortLabel} stays at ${formatPeso(walletAfter)}${paceDeltaPerDay !== null && paceDeltaPerDay < 0 ? `. Next days adjust by ${formatPeso(paceDeltaPerDay)} per day.` : '.'}`;
  }

  return {
    valid: true,
    wallet,
    walletLabel: wMeta.shortLabel,
    walletBefore,
    walletAfter,
    walletShortBy,
    safeBefore: before.safeToday,
    safeAfter: after.safeToday,
    hasAnyBudget: before.hasAnyBudget,
    controllingAfter: after.controllingCap,
    tomorrowPaceBefore: paceBefore,
    tomorrowPaceAfter: paceAfter,
    paceDeltaPerDay,
    shareOfTodayPct,
    verdictTone,
    verdictTitle,
    verdictDetail
  };
}

const CATEGORY_KEYWORDS = [
  { category: 'Food & drink', words: ['sisig', 'rice', 'meal', 'lunch', 'dinner', 'breakfast', 'merienda', 'coffee', 'latte', 'milk tea', 'milktea', 'turon', 'buko', 'jollibee', 'snack', 'food', 'ulam', 'silog', 'bread', 'pandesal', 'water', 'drink', 'kape', 'karinderya', 'carinderia', 'eatery', 'tea', 'pancit', 'lumpia', 'bbq', 'pizza'] },
  { category: 'Transport', words: ['tricycle', 'trike', 'jeep', 'jeepney', 'bus', 'fare', 'grab', 'angkas', 'moveit', 'gas', 'fuel', 'diesel', 'parking', 'commute', 'pamasahe', 'van', 'uv'] },
  { category: 'Bills & load', words: ['load', 'data', 'promo', 'wifi', 'wi-fi', 'internet', 'aleco', 'electric', 'water bill', 'rent', 'boarding', 'dorm', 'bill', 'subscription', 'spotify', 'netflix', 'icloud', 'fee', 'sim', 'globe', 'smart', 'dito'] },
  { category: 'School & work', words: ['print', 'printing', 'thesis', 'capstone', 'bind', 'ring bind', 'paper', 'bond paper', 'pen', 'notebook', 'photocopy', 'xerox', 'tuition', 'school', 'book', 'lab', 'module', 'domain', 'hosting', 'folder', 'envelope'] },
  { category: 'Essentials', words: ['soap', 'shampoo', 'laundry', 'detergent', 'grocery', 'groceries', 'market', 'medicine', 'meds', 'vitamins', 'toothpaste', 'tissue', 'haircut', 'barber', 'bath', 'toothbrush', 'hygiene'] },
  { category: 'Personal & treats', words: ['shirt', 'shoes', 'mouse', 'keyboard', 'case', 'earphones', 'game', 'gift', 'cinema', 'movie', 'pasalubong', 'shop', 'shopee', 'lazada', 'treat', 'ukay', 'clothes', 'bag'] }
];

const FLEXIBLE_KEYWORDS = ['milk tea', 'milktea', 'latte', 'coffee', 'iced', 'treat', 'snack', 'merienda', 'pasalubong', 'game', 'movie', 'cinema', 'shopee', 'lazada', 'mouse', 'earphones', 'shirt', 'shoes', 'gift', 'ukay'];

function buildAliasMap(activeWallets) {
  const map = new Map();
  for (const cat of WALLET_CATALOG) {
    for (const a of cat.aliases) map.set(a.toLowerCase(), cat.id);
    map.set(cat.id.toLowerCase(), cat.id);
    map.set(cat.shortLabel.toLowerCase(), cat.id);
  }
  for (const w of activeWallets || []) {
    map.set(w.id.toLowerCase(), w.id);
    map.set(w.shortLabel.toLowerCase().replace(/\s+/g, ''), w.id);
    map.set(w.shortLabel.toLowerCase(), w.id);
    map.set(w.label.toLowerCase().replace(/\s+/g, ''), w.id);
  }
  return map;
}

function detectWalletToken(token, aliasMap) {
  const clean = String(token || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!clean) return null;
  return aliasMap.get(clean) || null;
}

export function inferCategory(text) {
  const lower = String(text || '').toLowerCase();
  for (const group of CATEGORY_KEYWORDS) {
    if (group.words.some((w) => lower.includes(w))) return group.category;
  }
  return 'Essentials';
}

export function parseQuickEntry(raw, todayStr = todayLocalISO(), activeWallets = WALLET_CATALOG) {
  const wallets = Array.isArray(activeWallets) && activeWallets.length > 0 ? activeWallets : WALLET_CATALOG;
  const aliasMap = buildAliasMap(wallets);
  const defaultWallet = wallets[0]?.id || 'cash';
  const defaultToWallet = wallets.find((w) => w.id !== defaultWallet)?.id || 'gcash';

  const original = String(raw || '').trim();
  if (!original) {
    return {
      ok: false,
      kind: 'expense',
      title: '',
      amount: 0,
      wallet: defaultWallet,
      toWallet: defaultToWallet,
      fee: 0,
      category: 'Food & drink',
      necessity: 'essential',
      splitWith: '',
      splitOwed: 0,
      date: todayStr
    };
  }

  let working = original;
  let kind = 'expense';
  let wallet = defaultWallet;
  let toWallet = defaultToWallet;
  let fee = 0;
  let splitWith = '';
  let splitOwed = 0;
  let amount = 0;
  let necessity = null;

  const transferMatch = working.match(/^(?:transfer|move|send|cash[\s-]?in)\s+/i);
  if (transferMatch) {
    kind = 'transfer';
    working = working.slice(transferMatch[0].length);
  } else if (/^\+/.test(working) || /^(?:top[\s-]?up|income|allowance|received|salary|refund)\b/i.test(working)) {
    kind = 'topup';
    working = working.replace(/^\+/, '').replace(/^(?:top[\s-]?up|income|received)\b/i, '').trim();
  }

  const feeMatch = working.match(/\bfee\s*(?:₱|php)?\s*(\d+(?:\.\d{1,2})?)\b/i);
  if (feeMatch) {
    fee = round2(feeMatch[1]);
    working = working.replace(feeMatch[0], ' ');
  }

  const splitNumMatch = working.match(/\bsplit\s*(?:₱|php)?\s*(\d+(?:\.\d{1,2})?)(?:\s+(?:with\s+)?([A-Za-z][A-Za-z.\s'-]{1,22}))?/i);
  if (splitNumMatch) {
    splitOwed = round2(splitNumMatch[1]);
    splitWith = (splitNumMatch[2] || '').trim();
    working = working.replace(splitNumMatch[0], ' ');
  } else {
    const halfMatch = working.match(/\bhalf(?:\s+(?:with\s+)?([A-Za-z][A-Za-z.\s'-]{1,22}))?/i);
    if (halfMatch) {
      splitOwed = -1;
      splitWith = (halfMatch[1] || '').trim();
      working = working.replace(halfMatch[0], ' ');
    }
  }

  if (kind === 'transfer') {
    const routeMatch = working.match(/\b([a-z0-9_]+)\s+(?:to|->)\s+([a-z0-9_]+)\b/i);
    if (routeMatch) {
      const fromHit = detectWalletToken(routeMatch[1], aliasMap);
      const toHit = detectWalletToken(routeMatch[2], aliasMap);
      if (fromHit && toHit && fromHit !== toHit) {
        wallet = fromHit;
        toWallet = toHit;
        working = working.replace(routeMatch[0], ' ');
      }
    }
  }

  if (/\b(?:treat|want|flexible|optional)\b/i.test(working)) {
    necessity = 'flexible';
    working = working.replace(/\b(?:treat|want|flexible|optional)\b/i, ' ');
  } else if (/\b(?:need|essential)\b/i.test(working)) {
    necessity = 'essential';
    working = working.replace(/\b(?:need|essential)\b/i, ' ');
  }

  const numMatches = [...working.matchAll(/(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi)];
  if (numMatches.length > 0) {
    const chosen = numMatches[numMatches.length - 1];
    amount = round2(chosen[1].replace(/,/g, ''));
    const idx = chosen.index;
    working = `${working.slice(0, idx)} ${working.slice(idx + chosen[0].length)}`;
  }

  const words = working.split(/\s+/).filter(Boolean);
  const kept = [];
  let walletFound = false;
  for (const w of words) {
    const clean = w.replace(/^[,.;:()]+|[,.;:()]+$/g, '');
    const hit = kind !== 'transfer' ? detectWalletToken(clean, aliasMap) : null;
    if (hit && !walletFound) {
      wallet = hit;
      walletFound = true;
    } else if (!/^via$/i.test(clean) && !/^with$/i.test(clean)) {
      kept.push(w);
    }
  }

  if (splitOwed === -1 && amount > 0) splitOwed = round2(amount / 2);
  else if (splitOwed === -1) splitOwed = 0;
  if (splitOwed > amount && amount > 0) splitOwed = amount;

  let title = kept.join(' ').replace(/\s{2,}/g, ' ').trim();
  if (!title) {
    if (kind === 'transfer') {
      title = `Transfer ${findWallet(wallets, wallet).shortLabel} to ${findWallet(wallets, toWallet).shortLabel}`;
    } else if (kind === 'topup') {
      title = 'Wallet top-up';
    } else {
      title = 'Quick expense';
    }
  } else {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  const category = kind === 'transfer'
    ? 'Bills & load'
    : (kind === 'topup' ? 'Allowance & income' : inferCategory(title));

  if (necessity === null) {
    const lower = original.toLowerCase();
    necessity = FLEXIBLE_KEYWORDS.some((kw) => lower.includes(kw)) ? 'flexible' : 'essential';
  }

  return {
    ok: amount > 0,
    kind,
    title,
    amount,
    wallet,
    toWallet,
    fee,
    category,
    necessity,
    splitWith,
    splitOwed,
    date: todayStr
  };
}

export function csvEscape(value) {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildCSV(entries, wallets = WALLET_CATALOG) {
  const header = ['Date', 'Kind', 'Title', 'Wallet', 'To wallet', 'Category', 'Necessity', 'Gross amount (PHP)', 'Split friend', 'Split owed (PHP)', 'Split collected', 'Fee (PHP)', 'Personal net spend (PHP)', 'Note'];
  const rows = [header.map(csvEscape).join(',')];
  const sorted = [...(entries || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  for (const e of sorted) {
    const net = entryPersonalSpend(e);
    rows.push([
      e.date,
      e.kind,
      e.title,
      findWallet(wallets, e.wallet).shortLabel,
      e.kind === 'transfer' ? findWallet(wallets, e.toWallet).shortLabel : '',
      e.category,
      e.kind === 'expense' ? e.necessity : '',
      round2(e.amount).toFixed(2),
      e.splitWith || '',
      round2(e.splitOwed || 0).toFixed(2),
      e.splitOwed > 0 ? (e.splitCollected ? 'Yes' : 'No') : '',
      round2(e.fee || 0).toFixed(2),
      net.toFixed(2),
      e.note || ''
    ].map(csvEscape).join(','));
  }
  return rows.join('\r\n') + '\r\n';
}

export function generateId(prefix = 'ent') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
