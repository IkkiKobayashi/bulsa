import {
  CUSTOM_WALLET_COLORS,
  DEFAULT_ONBOARDING_WALLET_IDS,
  entryPersonalSpend,
  findWallet,
  formatPeso,
  formatPesoShort,
  monogramFor,
  parseLocalDate,
  parseQuickEntry,
  round2,
  simulatePurchase,
  slugifyWalletId,
  todayLocalISO,
  WALLET_CATALOG,
  walletFromCatalog
} from './engine.mjs';

const VIEW_IDS = ['today', 'ledger', 'budgets', 'splits', 'wallets'];

const ui = {
  view: 'today',
  logMode: 'quick',
  entryKind: 'expense',
  chartMode: 'chart',
  mathMode: 'pace',
  ledgerKind: 'all',
  ledgerWallet: 'all',
  ledgerCategory: 'all',
  ledgerSearch: '',
  state: null,
  snapshot: null,
  undoPayload: null,
  toastTimer: null,
  onboardWallets: DEFAULT_ONBOARDING_WALLET_IDS.map((id) => walletFromCatalog(id, 0)),
  draftWallets: []
};

const el = (id) => document.getElementById(id);

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function make(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== false && v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function todayStr() {
  return todayLocalISO();
}

function formatLongDate(dateStr) {
  return parseLocalDate(dateStr).toLocaleDateString('en-PH', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
}

function formatShortDate(dateStr) {
  return parseLocalDate(dateStr).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric'
  });
}

function formatShortWeekday(dateStr) {
  return parseLocalDate(dateStr).toLocaleDateString('en-PH', { weekday: 'short' });
}

function showToast(message, { undoAction = null, duration = 4200 } = {}) {
  const toast = el('toast');
  const text = el('toastText');
  const undoBtn = el('toastUndoBtn');
  clearTimeout(ui.toastTimer);
  text.textContent = message;
  ui.undoPayload = undoAction;
  undoBtn.hidden = !undoAction;
  toast.hidden = false;
  ui.toastTimer = setTimeout(() => {
    toast.hidden = true;
    ui.undoPayload = null;
  }, duration);
}

async function api(path, options = {}) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${path}${sep}today=${encodeURIComponent(todayStr())}`;
  const res = await fetch(url, {
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  if (data.state && data.snapshot) {
    ui.state = data.state;
    ui.snapshot = data.snapshot;
    ui.draftWallets = ui.snapshot.activeWallets.map((w) => ({ ...w }));
    renderAll();
  }
  return data;
}

function setView(viewName, { scrollTop = true } = {}) {
  const target = VIEW_IDS.includes(viewName) ? viewName : 'today';
  ui.view = target;
  for (const id of VIEW_IDS) {
    el(`view-${id}`).hidden = id !== target;
  }
  document.querySelectorAll('[data-nav]').forEach((link) => {
    if (link.dataset.nav === target) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (target === 'wallets' && ui.snapshot) {
    ui.draftWallets = ui.snapshot.activeWallets.map((w) => ({ ...w }));
    renderWalletsView();
  }
  if (scrollTop) window.scrollTo({ top: 0, behavior: 'auto' });
}

function syncWalletSelects() {
  const wallets = ui.snapshot?.activeWallets || [];
  const fill = (selectId, { includeAll = false, preferIdx = 0 } = {}) => {
    const sel = el(selectId);
    if (!sel) return;
    const prev = sel.value;
    clearNode(sel);
    if (includeAll) sel.appendChild(make('option', { value: 'all', textContent: 'All wallets' }));
    for (const w of wallets) {
      sel.appendChild(make('option', { value: w.id, textContent: w.label }));
    }
    if (includeAll && (prev === 'all' || !prev)) sel.value = 'all';
    else if (wallets.some((w) => w.id === prev)) sel.value = prev;
    else if (wallets[preferIdx]) sel.value = wallets[preferIdx].id;
    else if (wallets[0]) sel.value = wallets[0].id;
  };

  fill('fullWallet', { preferIdx: 0 });
  fill('fullToWallet', { preferIdx: Math.min(1, Math.max(0, wallets.length - 1)) });
  fill('simWallet', { preferIdx: Math.min(1, Math.max(0, wallets.length - 1)) });
  fill('billWallet', { preferIdx: Math.min(1, Math.max(0, wallets.length - 1)) });
  fill('editWallet', { preferIdx: 0 });
  fill('editToWallet', { preferIdx: Math.min(1, Math.max(0, wallets.length - 1)) });
  fill('ledgerWalletFilter', { includeAll: true });
}

/* ---------- First-open Onboarding ---------- */
function renderOnboarding() {
  const grid = el('onboardPickerGrid');
  const balGrid = el('onboardBalancesGrid');
  clearNode(grid);
  clearNode(balGrid);

  const selectedIds = new Set(ui.onboardWallets.map((w) => w.id));
  el('onboardSelectedCount').textContent = `${ui.onboardWallets.length} selected`;

  // Catalog wallets + any user-added custom wallets
  const displayList = [
    ...WALLET_CATALOG.map((c) => walletFromCatalog(c.id, 0)),
    ...ui.onboardWallets.filter((w) => !WALLET_CATALOG.some((c) => c.id === w.id))
  ];

  for (const w of displayList) {
    const isOn = selectedIds.has(w.id);
    const tile = make('button', {
      type: 'button',
      className: 'wallet-choice',
      'aria-pressed': String(isOn),
      onClick: () => {
        if (isOn) {
          if (ui.onboardWallets.length === 1) {
            el('onboardError').textContent = 'Keep at least one wallet selected.';
            return;
          }
          ui.onboardWallets = ui.onboardWallets.filter((x) => x.id !== w.id);
        } else {
          ui.onboardWallets.push({ ...w, openingBalance: 0 });
        }
        el('onboardError').textContent = '';
        renderOnboarding();
      }
    }, [
      make('span', { className: 'wallet-mono', style: `--wc: ${w.color}`, textContent: monogramFor(w.shortLabel) }),
      make('span', { className: 'wallet-choice-copy' }, [
        make('b', { textContent: w.label }),
        make('span', { textContent: w.note })
      ]),
      isOn ? make('span', { className: 'wallet-check-state', textContent: 'Selected' }) : null
    ]);
    grid.appendChild(tile);
  }

  for (const w of ui.onboardWallets) {
    const inp = make('input', {
      type: 'number',
      className: 'money-field',
      step: '0.01',
      placeholder: '0.00',
      value: w.openingBalance ? String(w.openingBalance) : '',
      onInput: (ev) => {
        const val = ev.target.value;
        w.openingBalance = val === '' ? 0 : round2(Number(val));
      }
    });
    balGrid.appendChild(make('label', { className: 'field' }, [
      make('span', { textContent: `${w.label} (₱)` }),
      inp
    ]));
  }
}

/* ---------- Today ---------- */
function renderTodayHero() {
  const snap = ui.snapshot;
  el('todayDateLine').textContent = `${formatLongDate(snap.today)} — ${snap.activeCapSummary}`;

  const tag = el('heroStateTag');
  tag.className = 'state-tag';

  if (!snap.hasAnyBudget) {
    el('heroTitle').textContent = 'Spent today';
    el('heroFigure').textContent = formatPeso(snap.spentToday);
    tag.textContent = 'Track-only';
    el('heroContext').textContent = `${formatPeso(snap.spentThisMonth)} spent this month across ${snap.activeWallets.length} active ${snap.activeWallets.length === 1 ? 'wallet' : 'wallets'}.`;
    el('heroRebalance').textContent = 'No budget cap set. Open Budgets anytime to turn on current, daily, weekly, or monthly limits.';
  } else {
    const cap = snap.capDetails[snap.controllingCap];
    el('heroTitle').textContent = snap.safeToday < 0 ? 'Over today\'s pace' : 'Safe to spend today';
    el('heroFigure').textContent = formatPeso(snap.safeToday);
    if (snap.safeToday < 0) {
      tag.textContent = 'Over pace';
      tag.classList.add('bad');
    } else if (cap && cap.pctUsed >= 80) {
      tag.textContent = 'Tight';
      tag.classList.add('warn');
    } else {
      tag.textContent = 'On pace';
      tag.classList.add('ok');
    }
    el('heroContext').textContent = `Controlled by ${cap.label.toLowerCase()} of ${formatPeso(cap.limit)}. Spent ${formatPeso(snap.spentToday)} today.`;
    el('heroRebalance').textContent = snap.tomorrowPreview ? snap.tomorrowPreview.text : '';
  }

  // Dynamic quick samples using the user's active wallets
  const samplesWrap = el('quickSamples');
  clearNode(samplesWrap);
  const wA = snap.activeWallets[0];
  const wB = snap.activeWallets[1] || wA;
  const presets = [
    { label: `Sisig 85 ${wA.shortLabel.toLowerCase()}`, val: `Sisig meal 85 ${wA.shortLabel.toLowerCase()}` },
    { label: `Load 99 ${wB.shortLabel.toLowerCase()}`, val: `Mobile load 99 ${wB.shortLabel.toLowerCase()}` },
    { label: `+500 allowance ${wB.shortLabel.toLowerCase()}`, val: `+500 allowance ${wB.shortLabel.toLowerCase()}` }
  ];
  if (wA.id !== wB.id) {
    presets.push({
      label: `Transfer 300 ${wB.shortLabel.toLowerCase()} to ${wA.shortLabel.toLowerCase()}`,
      val: `transfer 300 ${wB.shortLabel.toLowerCase()} to ${wA.shortLabel.toLowerCase()}`
    });
  }
  for (const p of presets) {
    samplesWrap.appendChild(make('button', {
      type: 'button',
      className: 'text-preset',
      textContent: p.label,
      onClick: () => {
        el('quickInput').value = p.val;
        renderQuickPreview();
        el('quickInput').focus();
      }
    }));
  }

  // Account balances ruled column
  const acctWrap = el('accountRows');
  clearNode(acctWrap);
  for (const w of snap.walletSummaries) {
    acctWrap.appendChild(make('div', { className: 'acct-row' }, [
      make('span', { className: 'wallet-mono', style: `--wc: ${w.color}`, textContent: monogramFor(w.shortLabel) }),
      make('div', { className: 'acct-row-copy' }, [
        make('b', { textContent: w.label }),
        make('span', { textContent: `${w.count} ${w.count === 1 ? 'entry' : 'entries'}` })
      ]),
      make('span', { className: `num${w.balance < 0 ? ' is-neg' : ''}`, textContent: formatPeso(w.balance) })
    ]));
  }
  if (snap.archivedBalanceTotal !== 0) {
    acctWrap.appendChild(make('div', { className: 'acct-row' }, [
      make('div', { className: 'acct-row-copy' }, [
        make('b', { textContent: 'Archived accounts' }),
        make('span', { textContent: 'Past entries from hidden wallets' })
      ]),
      make('span', { className: 'num', textContent: formatPeso(snap.archivedBalanceTotal) })
    ]));
  }
  acctWrap.appendChild(make('div', { className: 'acct-total-row' }, [
    make('span', { textContent: 'Total across wallets' }),
    make('span', { className: 'num', textContent: formatPeso(snap.totalCashOnHand) })
  ]));
}

function renderQuickPreview() {
  const preview = el('quickPreview');
  const raw = el('quickInput').value;
  clearNode(preview);
  if (!raw.trim()) {
    preview.appendChild(make('span', { className: 'muted-text', textContent: 'Parsed details appear here as you type.' }));
    return;
  }
  const active = ui.snapshot?.activeWallets || WALLET_CATALOG;
  const p = parseQuickEntry(raw, todayStr(), active);
  const kindLabel = p.kind === 'topup' ? 'Top-up' : (p.kind === 'transfer' ? 'Transfer' : 'Expense');
  preview.appendChild(make('span', { className: 'parse-token accent', textContent: kindLabel }));
  preview.appendChild(make('span', { className: 'parse-token', textContent: p.title }));
  preview.appendChild(make('span', { className: 'parse-token', textContent: p.ok ? formatPeso(p.amount) : 'Add amount' }));
  if (p.kind === 'transfer') {
    preview.appendChild(make('span', { className: 'parse-token', textContent: `${findWallet(active, p.wallet).shortLabel} to ${findWallet(active, p.toWallet).shortLabel}` }));
    if (p.fee > 0) preview.appendChild(make('span', { className: 'parse-token', textContent: `Fee ${formatPeso(p.fee)}` }));
  } else {
    preview.appendChild(make('span', { className: 'parse-token', textContent: findWallet(active, p.wallet).shortLabel }));
    if (p.kind === 'expense') {
      preview.appendChild(make('span', { className: 'parse-token', textContent: p.category }));
      if (p.splitOwed > 0) {
        preview.appendChild(make('span', { className: 'parse-token accent', textContent: `Split ${formatPeso(p.splitOwed)}${p.splitWith ? ` (${p.splitWith})` : ''}` }));
      }
    }
  }
}

function renderSimulator() {
  if (!ui.state || !ui.snapshot) return;
  const title = el('simTitle').value.trim();
  const amount = Number(el('simAmount').value) || 0;
  const wallet = el('simWallet').value;

  const sim = simulatePurchase(ui.state, { title, amount, wallet }, todayStr());
  const box = el('simVerdictBox');
  box.className = `verdict-box ${sim.verdictTone}`;
  el('simVerdictTitle').textContent = sim.verdictTitle;
  el('simVerdictDetail').textContent = sim.verdictDetail;

  el('simSafeAfter').textContent = sim.hasAnyBudget ? formatPeso(sim.safeAfter) : 'No cap';
  el('simPaceAfter').textContent = sim.tomorrowPaceAfter !== null ? `${formatPeso(sim.tomorrowPaceAfter)}/d` : '—';
  el('simWalletAfter').textContent = formatPeso(sim.walletAfter);

  const skipBtn = el('simSkipBtn');
  const buyBtn = el('simBuyBtn');
  if (sim.valid) {
    skipBtn.disabled = false;
    buyBtn.disabled = false;
    skipBtn.textContent = `Skip and keep ${formatPeso(amount)}`;
    buyBtn.textContent = `Buy and log ${formatPeso(amount)}`;
  } else {
    skipBtn.disabled = true;
    buyBtn.disabled = true;
    skipBtn.textContent = 'Skip and keep ₱0.00';
    buyBtn.textContent = 'Buy and log';
  }
}

function renderChart() {
  const snap = ui.snapshot;
  el('sevenDayTotal').textContent = formatPeso(snap.sevenDayTotal);
  const chartView = el('chartView');
  const tableView = el('chartTableView');
  chartView.hidden = ui.chartMode !== 'chart';
  tableView.hidden = ui.chartMode !== 'table';
  document.querySelectorAll('[data-chart-mode]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.chartMode === ui.chartMode));
  });

  clearNode(chartView);
  const series = snap.sevenDaySeries;
  const maxVal = Math.max(100, ...series.map((d) => d.total));
  const niceMax = Math.ceil(maxVal / 50) * 50;

  const svgNS = 'http://www.w3.org/2000/svg';
  const W = 620;
  const H = 228;
  const padL = 56;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Personal spending over the last 7 days');

  const cssVars = getComputedStyle(document.documentElement);
  const cEss = cssVars.getPropertyValue('--color-chart-essential').trim();
  const cFlex = cssVars.getPropertyValue('--color-chart-flexible').trim();
  const cGrid = cssVars.getPropertyValue('--color-chart-grid').trim();
  const cInk = cssVars.getPropertyValue('--color-ink').trim();
  const cMuted = cssVars.getPropertyValue('--color-muted').trim();

  const makeSvg = (tag, attrs) => {
    const node = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  for (let i = 0; i <= 4; i++) {
    const val = (niceMax / 4) * i;
    const y = padT + plotH - (val / niceMax) * plotH;
    svg.appendChild(makeSvg('line', {
      x1: padL, x2: W - padR, y1: y, y2: y,
      stroke: i === 0 ? cInk : cGrid, 'stroke-width': i === 0 ? 1.5 : 1
    }));
    const lbl = makeSvg('text', {
      x: padL - 8, y: y + 4, 'text-anchor': 'end',
      fill: cMuted, 'font-size': 11, 'font-family': 'IBM Plex Mono, monospace'
    });
    lbl.textContent = formatPesoShort(val);
    svg.appendChild(lbl);
  }

  const slotW = plotW / series.length;
  const barW = Math.min(38, Math.max(20, slotW * 0.56));

  series.forEach((d, idx) => {
    const cx = padL + idx * slotW + slotW / 2;
    const x = cx - barW / 2;
    const essH = d.essential > 0 ? Math.max(2, (d.essential / niceMax) * plotH) : 0;
    const flexH = d.flexible > 0 ? Math.max(2, (d.flexible / niceMax) * plotH) : 0;
    const gap = essH > 0 && flexH > 0 ? 2 : 0;

    if (essH > 0) {
      const rect = makeSvg('rect', { x, y: padT + plotH - essH, width: barW, height: essH, fill: cEss });
      const tip = makeSvg('title', {});
      tip.textContent = `${d.date}: Essential ${formatPeso(d.essential)}`;
      rect.appendChild(tip);
      svg.appendChild(rect);
    }
    if (flexH > 0) {
      const rect = makeSvg('rect', { x, y: padT + plotH - essH - gap - flexH, width: barW, height: flexH, fill: cFlex });
      const tip = makeSvg('title', {});
      tip.textContent = `${d.date}: Flexible ${formatPeso(d.flexible)}`;
      rect.appendChild(tip);
      svg.appendChild(rect);
    }
    if (d.total > 0) {
      const top = makeSvg('text', {
        x: cx, y: Math.max(12, padT + plotH - essH - gap - flexH - 6),
        'text-anchor': 'middle', fill: cInk, 'font-size': 10.5, 'font-family': 'IBM Plex Mono, monospace'
      });
      top.textContent = formatPesoShort(d.total);
      svg.appendChild(top);
    }
    const day = makeSvg('text', {
      x: cx, y: H - 12, 'text-anchor': 'middle',
      fill: d.date === snap.today ? cInk : cMuted,
      'font-size': 11.5, 'font-weight': d.date === snap.today ? 600 : 400,
      'font-family': 'Hanken Grotesk, sans-serif'
    });
    day.textContent = d.date === snap.today ? 'Today' : `${formatShortWeekday(d.date)} ${Number(d.date.slice(8, 10))}`;
    svg.appendChild(day);
  });

  chartView.appendChild(svg);

  // Table view
  clearNode(tableView);
  const essSum = round2(series.reduce((s, d) => s + d.essential, 0));
  const flexSum = round2(series.reduce((s, d) => s + d.flexible, 0));
  tableView.appendChild(make('div', { className: 'table-scroll' }, [
    make('table', { className: 'table' }, [
      make('thead', {}, [
        make('tr', {}, [
          make('th', { textContent: 'Date' }),
          make('th', { className: 'r', textContent: 'Essential' }),
          make('th', { className: 'r', textContent: 'Flexible' }),
          make('th', { className: 'r', textContent: 'Total' })
        ])
      ]),
      make('tbody', {}, [
        ...series.map((d) => make('tr', {}, [
          make('td', { textContent: d.date === snap.today ? `${d.date} (today)` : d.date }),
          make('td', { className: 'r num', textContent: formatPeso(d.essential) }),
          make('td', { className: 'r num', textContent: formatPeso(d.flexible) }),
          make('td', { className: 'r num', textContent: formatPeso(d.total) })
        ])),
        make('tr', { className: 'total' }, [
          make('td', { textContent: '7-day total' }),
          make('td', { className: 'r num', textContent: formatPeso(essSum) }),
          make('td', { className: 'r num', textContent: formatPeso(flexSum) }),
          make('td', { className: 'r num', textContent: formatPeso(snap.sevenDayTotal) })
        ])
      ])
    ])
  ]));
}

function renderHowItAddsUp() {
  const snap = ui.snapshot;
  const container = el('howItAddsUpBody');
  clearNode(container);
  document.querySelectorAll('[data-math-mode]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.mathMode === ui.mathMode));
  });

  const list = make('div', { className: 'math-list' });
  const row = (label, value, cls = '') => make('div', { className: `math-row ${cls}` }, [
    make('span', { textContent: label }),
    make('span', { className: 'num', textContent: value })
  ]);

  if (ui.mathMode === 'wallets') {
    list.appendChild(row('Opening balances', formatPeso(snap.totalOpening)));
    list.appendChild(row('Top-ups and allowance', formatPeso(snap.totalTopUps, { showSign: true }), snap.totalTopUps > 0 ? 'math-pos' : ''));
    list.appendChild(row('Collected splits', formatPeso(snap.totalCollectedSplits, { showSign: true }), snap.totalCollectedSplits > 0 ? 'math-pos' : ''));
    list.appendChild(row('Personal net spend', formatPeso(-snap.totalPersonalSpend), snap.totalPersonalSpend > 0 ? 'math-neg' : ''));
    list.appendChild(row('Uncollected splits fronted', formatPeso(-snap.totalUncollectedSplits), snap.totalUncollectedSplits > 0 ? 'math-neg' : ''));
    list.appendChild(row('Transfer fees', formatPeso(-snap.totalTransferFees), snap.totalTransferFees > 0 ? 'math-neg' : ''));
    list.appendChild(row('Cash across all wallets', formatPeso(snap.totalCashOnHand), 'total'));
  } else if (!snap.hasAnyBudget) {
    list.appendChild(row('Active budget caps', 'None'));
    list.appendChild(row('Spent today (net)', formatPeso(snap.spentToday)));
    list.appendChild(row('Spent this month (net)', formatPeso(snap.spentThisMonth)));
    list.appendChild(row('Unpaid monthly bills', formatPeso(snap.reservedBillsAmount)));
    list.appendChild(row('Total across wallets', formatPeso(snap.totalCashOnHand), 'total'));
  } else {
    const cap = snap.capDetails[snap.controllingCap];
    if (cap.id === 'daily') {
      list.appendChild(row('Daily cap set', formatPeso(cap.limit)));
      list.appendChild(row('Spent today (net)', formatPeso(-snap.spentToday), snap.spentToday > 0 ? 'math-neg' : ''));
      list.appendChild(row('Safe to spend today', formatPeso(cap.leftToday), 'total'));
    } else if (cap.id === 'current') {
      list.appendChild(row('Current budget pool', formatPeso(cap.limit)));
      list.appendChild(row('Top-ups added since start', formatPeso(cap.topUpsAdded, { showSign: true }), cap.topUpsAdded > 0 ? 'math-pos' : ''));
      list.appendChild(row('Holdback for unpaid bills', formatPeso(-cap.holdback), cap.holdback > 0 ? 'math-neg' : ''));
      list.appendChild(row('Spent since start date', formatPeso(-cap.spent), cap.spent > 0 ? 'math-neg' : ''));
      list.appendChild(row('Remaining current pool', formatPeso(cap.leftToday), 'total'));
    } else {
      const hold = cap.id === 'monthly' ? (cap.holdback || 0) : 0;
      const entering = round2(cap.limit - hold - cap.spentBeforeToday);
      list.appendChild(row(`${cap.label} limit`, formatPeso(cap.limit)));
      if (hold > 0) list.appendChild(row('Unpaid bills held back', formatPeso(-hold), 'math-neg'));
      list.appendChild(row('Spent earlier in period', formatPeso(-cap.spentBeforeToday), cap.spentBeforeToday > 0 ? 'math-neg' : ''));
      list.appendChild(row('Left entering today', formatPeso(entering), 'subtotal'));
      list.appendChild(row(`Today's pace (${cap.daysLeft}d remaining)`, formatPeso(cap.allowanceToday)));
      list.appendChild(row('Spent today (net)', formatPeso(-snap.spentToday), snap.spentToday > 0 ? 'math-neg' : ''));
      list.appendChild(row('Safe to spend today', formatPeso(cap.leftToday), 'total'));
    }
  }
  container.appendChild(list);
}

function renderAttentionAndRecent() {
  const snap = ui.snapshot;
  const countTag = el('attentionCount');
  countTag.textContent = String(snap.attention.length);
  countTag.className = `state-tag${snap.attention.length === 0 ? ' ok' : ' bad'}`;

  const attWrap = el('attentionList');
  clearNode(attWrap);
  if (snap.attention.length === 0) {
    attWrap.appendChild(make('div', { className: 'all-clear', textContent: 'Everything matches. Nothing needs attention right now.' }));
  } else {
    for (const item of snap.attention) {
      attWrap.appendChild(make('button', {
        type: 'button',
        className: `alert-row ${item.tone}`,
        onClick: () => setView(item.target)
      }, [
        make('b', { textContent: item.title }),
        make('span', { textContent: item.detail })
      ]));
    }
  }

  const recentWrap = el('recentEntriesList');
  clearNode(recentWrap);
  const recent = snap.sortedEntries.slice(0, 6);
  if (recent.length === 0) {
    recentWrap.appendChild(make('div', { className: 'empty-note', textContent: 'No entries yet. Use the quick line above to log your first expense or top-up.' }));
    return;
  }

  const rows = recent.map((e) => {
    const net = entryPersonalSpend(e);
    const w = findWallet(snap.activeWallets, e.wallet);
    let walletText = w.shortLabel;
    let amtText = formatPeso(-net);
    let sub = e.category;
    if (e.kind === 'topup') {
      amtText = formatPeso(e.amount, { showSign: true });
      sub = 'Top-up';
    } else if (e.kind === 'transfer') {
      const toW = findWallet(snap.activeWallets, e.toWallet);
      walletText = `${w.shortLabel} to ${toW.shortLabel}`;
      amtText = formatPeso(e.amount);
      sub = e.fee > 0 ? `Transfer, fee ${formatPeso(e.fee)}` : 'Transfer';
    } else if (e.splitOwed > 0) {
      sub += `, split ${formatPeso(e.splitOwed)} ${e.splitCollected ? 'collected' : 'owed'}`;
    }

    return make('tr', {}, [
      make('td', { dataset: { label: 'Date' }, textContent: e.date === snap.today ? 'Today' : formatShortDate(e.date) }),
      make('td', { className: 'cell-desc', dataset: { label: 'Entry' } }, [
        make('div', {}, [
          make('strong', { textContent: e.title }),
          make('div', { className: 'entry-sub', textContent: `${sub} (${walletText})` })
        ])
      ]),
      make('td', { className: `r num ${e.kind === 'topup' ? 'math-pos' : ''}`, dataset: { label: 'Amount' }, textContent: amtText }),
      make('td', { className: 'r', dataset: { label: 'Actions' } }, [
        make('div', { className: 'entry-actions' }, [
          make('button', { type: 'button', className: 'inline-link', textContent: 'Edit', onClick: () => openEditModal(e) }),
          make('button', { type: 'button', className: 'inline-danger', textContent: 'Delete', onClick: () => deleteEntry(e) })
        ])
      ])
    ]);
  });

  recentWrap.appendChild(make('div', { className: 'table-scroll' }, [
    make('table', { className: 'table' }, [
      make('thead', {}, [
        make('tr', {}, [
          make('th', { textContent: 'Date' }),
          make('th', { textContent: 'Description' }),
          make('th', { className: 'r', textContent: 'Amount' }),
          make('th', { className: 'r', textContent: 'Actions' })
        ])
      ]),
      make('tbody', {}, rows)
    ])
  ]));
}

/* ---------- Ledger ---------- */
function renderLedger() {
  const snap = ui.snapshot;
  const search = ui.ledgerSearch.trim().toLowerCase();
  const filtered = snap.sortedEntries.filter((e) => {
    if (ui.ledgerKind !== 'all' && e.kind !== ui.ledgerKind) return false;
    if (ui.ledgerWallet !== 'all' && e.wallet !== ui.ledgerWallet && e.toWallet !== ui.ledgerWallet) return false;
    if (ui.ledgerCategory !== 'all' && e.category !== ui.ledgerCategory) return false;
    if (search) {
      const wLabel = findWallet(snap.activeWallets, e.wallet).label;
      const hay = `${e.title} ${e.category} ${e.note || ''} ${e.splitWith || ''} ${wLabel}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const netSum = round2(filtered.reduce((s, e) => s + entryPersonalSpend(e), 0));
  const grossSum = round2(filtered.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0));
  const topupSum = round2(filtered.filter((e) => e.kind === 'topup').reduce((s, e) => s + e.amount, 0));

  el('ledgerSubtitle').textContent = `${snap.sortedEntries.length} recorded ${snap.sortedEntries.length === 1 ? 'entry' : 'entries'} across ${snap.activeWallets.length} active ${snap.activeWallets.length === 1 ? 'wallet' : 'wallets'}.`;
  el('ledgerStatNet').textContent = formatPeso(netSum);
  el('ledgerStatGross').textContent = formatPeso(grossSum);
  el('ledgerStatTopups').textContent = formatPeso(topupSum);
  el('ledgerStatCount').textContent = String(filtered.length);

  document.querySelectorAll('[data-ledger-kind]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.ledgerKind === ui.ledgerKind));
  });

  const wrap = el('ledgerTableWrap');
  clearNode(wrap);
  if (filtered.length === 0) {
    wrap.appendChild(make('div', { className: 'empty-note', textContent: 'No entries match your current filters.' }));
    return;
  }

  const tbody = make('tbody', {}, filtered.map((e) => {
    const net = entryPersonalSpend(e);
    const w = findWallet(snap.activeWallets, e.wallet);
    const walletLabel = e.kind === 'transfer'
      ? `${w.shortLabel} to ${findWallet(snap.activeWallets, e.toWallet).shortLabel}`
      : w.shortLabel;
    const typeLabel = e.kind === 'topup' ? 'Top-up' : (e.kind === 'transfer' ? 'Transfer' : (e.necessity === 'flexible' ? 'Flexible' : 'Essential'));
    const tone = e.kind === 'topup' ? 'ok' : (e.kind === 'transfer' ? 'info' : (e.necessity === 'flexible' ? 'warn' : ''));

    const sub = [];
    if (e.splitOwed > 0) sub.push(`Split ${formatPeso(e.splitOwed)} ${e.splitWith || ''} (${e.splitCollected ? 'collected' : 'owed'})`);
    if (e.kind === 'transfer' && e.fee > 0) sub.push(`Fee ${formatPeso(e.fee)}`);
    if (e.note) sub.push(e.note);

    return make('tr', {}, [
      make('td', { dataset: { label: 'Date' }, textContent: e.date }),
      make('td', { className: 'cell-desc', dataset: { label: 'Entry' } }, [
        make('div', {}, [
          make('strong', { textContent: e.title }),
          sub.length ? make('div', { className: 'entry-sub', textContent: sub.join(', ') }) : null
        ])
      ]),
      make('td', { dataset: { label: 'Wallet' }, textContent: walletLabel }),
      make('td', { dataset: { label: 'Category' }, textContent: e.category }),
      make('td', { dataset: { label: 'Type' } }, [make('span', { className: `state-tag ${tone}`, textContent: typeLabel })]),
      make('td', { className: 'r num', dataset: { label: 'Gross' }, textContent: e.kind === 'topup' ? formatPeso(e.amount, { showSign: true }) : formatPeso(e.amount) }),
      make('td', { className: 'r num', dataset: { label: 'Net spend' }, textContent: e.kind === 'topup' ? '—' : formatPeso(net) }),
      make('td', { className: 'r', dataset: { label: 'Actions' } }, [
        make('div', { className: 'entry-actions' }, [
          make('button', { type: 'button', className: 'inline-link', textContent: 'Edit', onClick: () => openEditModal(e) }),
          make('button', { type: 'button', className: 'inline-danger', textContent: 'Delete', onClick: () => deleteEntry(e) })
        ])
      ])
    ]);
  }));

  tbody.appendChild(make('tr', { className: 'total' }, [
    make('td', { colspan: '5', textContent: `Filtered total (${filtered.length} shown)` }),
    make('td', { className: 'r num', textContent: formatPeso(grossSum) }),
    make('td', { className: 'r num', textContent: formatPeso(netSum) }),
    make('td', {})
  ]));

  wrap.appendChild(make('div', { className: 'table-scroll' }, [
    make('table', { className: 'table ledger-table' }, [
      make('thead', {}, [
        make('tr', {}, [
          make('th', { textContent: 'Date' }),
          make('th', { textContent: 'Description' }),
          make('th', { textContent: 'Wallet' }),
          make('th', { textContent: 'Category' }),
          make('th', { textContent: 'Type' }),
          make('th', { className: 'r', textContent: 'Gross' }),
          make('th', { className: 'r', textContent: 'Net spend' }),
          make('th', { className: 'r', textContent: 'Actions' })
        ])
      ]),
      tbody
    ])
  ]));
}

/* ---------- Budgets ---------- */
function renderBudgetsView() {
  const snap = ui.snapshot;
  const form = el('budgetsForm');
  clearNode(form);

  const configs = [
    { id: 'currentBudget', toggleId: 'capToggleCurrent', label: 'Current budget pool', desc: 'Total pool set aside from an anchor date. Grows with top-ups.', detail: snap.capDetails.current },
    { id: 'dailyBudget', toggleId: 'capToggleDaily', label: 'Daily cap', desc: 'Fixed daily target. Resets every morning.', detail: snap.capDetails.daily },
    { id: 'weeklyBudget', toggleId: 'capToggleWeekly', label: 'Weekly cap', desc: 'Spreads remaining budget across Monday through Sunday.', detail: snap.capDetails.weekly },
    { id: 'monthlyBudget', toggleId: 'capToggleMonthly', label: 'Monthly cap', desc: 'Adapts daily allowance across remaining days of this month.', detail: snap.capDetails.monthly }
  ];

  for (const cfg of configs) {
    const enabled = cfg.detail.enabled;
    const pct = enabled ? Math.min(100, Math.max(0, cfg.detail.pctUsed || 0)) : 0;
    const barCls = !enabled ? '' : (cfg.detail.status === 'over' ? 'bad' : (cfg.detail.status === 'tight' ? 'warn' : ''));
    const statusLabel = !enabled ? 'Off' : (cfg.detail.status === 'over' ? 'Over' : (cfg.detail.status === 'tight' ? 'Tight' : 'On pace'));
    const tone = !enabled ? '' : (cfg.detail.status === 'over' ? 'bad' : (cfg.detail.status === 'tight' ? 'warn' : 'ok'));

    const amountInput = make('input', {
      type: 'number',
      id: `input_${cfg.id}`,
      className: 'money-field',
      min: '0',
      step: '0.01',
      value: enabled ? String(cfg.detail.limit) : '',
      placeholder: 'Optional amount',
      disabled: !enabled
    });

    const toggle = make('input', {
      type: 'checkbox',
      id: cfg.toggleId,
      checked: enabled,
      onChange: (ev) => {
        amountInput.disabled = !ev.target.checked;
        cell.classList.toggle('is-on', ev.target.checked);
        ev.target.nextElementSibling.textContent = ev.target.checked ? 'Active' : 'Off';
        if (ev.target.checked && !amountInput.value) amountInput.focus();
      }
    });

    const metaText = enabled
      ? `${formatPeso(cfg.detail.spent)} of ${formatPeso(cfg.detail.limit)} (${cfg.detail.pctUsed}%)${(cfg.id === 'weeklyBudget' || cfg.id === 'monthlyBudget') ? `, ${formatPeso(cfg.detail.allowanceToday)}/d (${cfg.detail.daysLeft}d left)` : ''}`
      : `${formatPeso(cfg.detail.spent)} spent so far. Not limiting pace.`;

    const cell = make('div', { className: `cap-cell${enabled ? ' is-on' : ''}` }, [
      make('div', { className: 'cap-head' }, [
        make('div', {}, [
          make('h3', { textContent: cfg.label }),
          make('p', { textContent: cfg.desc })
        ]),
        make('label', { className: 'check-row' }, [
          toggle,
          make('span', { textContent: enabled ? 'Active' : 'Off' })
        ])
      ]),
      make('label', { className: 'field' }, [
        make('span', { textContent: 'Budget amount (₱)' }),
        amountInput
      ]),
      cfg.id === 'currentBudget'
        ? make('label', { className: 'field' }, [
            make('span', { textContent: 'Count from date' }),
            make('input', { type: 'date', id: 'input_currentAnchorDate', value: snap.budgets.currentAnchorDate })
          ])
        : null,
      make('div', { className: 'cap-track' }, [make('i', { className: barCls, style: `width:${pct}%` })]),
      make('div', { className: 'cap-meta' }, [
        make('span', { textContent: metaText }),
        make('span', { className: `state-tag ${tone}`, textContent: statusLabel })
      ])
    ]);
    form.appendChild(cell);
  }

  el('reserveBillsToggle').checked = Boolean(snap.budgets.reserveBills);

  const billsWrap = el('billsList');
  clearNode(billsWrap);
  if (snap.billsWithStatus.length === 0) {
    billsWrap.appendChild(make('div', { className: 'empty-note', textContent: 'No recurring bills yet. Add rent, Wi-Fi, or mobile load below to reserve cash.' }));
    return;
  }

  for (const bill of snap.billsWithStatus) {
    const bw = findWallet(snap.activeWallets, bill.wallet);
    const statusText = bill.paid
      ? 'Paid this month'
      : (bill.overdue ? `Overdue by ${Math.abs(bill.daysUntilDue)}d` : `Due ${bill.dueDate}`);
    const tone = bill.paid ? 'ok' : (bill.overdue ? 'bad' : 'warn');

    billsWrap.appendChild(make('div', { className: 'ruled-row' }, [
      make('div', { className: 'ruled-copy' }, [
        make('b', { textContent: bill.title }),
        make('span', { textContent: `Day ${bill.dueDay} via ${bw.shortLabel}` })
      ]),
      make('div', { className: 'ruled-right' }, [
        make('span', { className: `state-tag ${tone}`, textContent: statusText }),
        make('strong', { className: 'num', textContent: formatPeso(bill.amount) }),
        !bill.paid
          ? make('button', {
              type: 'button',
              className: 'btn btn-outline btn-sm',
              textContent: 'Mark paid',
              onClick: async () => {
                try {
                  await api(`/api/bills/${encodeURIComponent(bill.id)}/pay`, { method: 'POST', body: { wallet: bill.wallet } });
                  showToast(`Paid ${bill.title} (${formatPeso(bill.amount)})`);
                } catch (err) {
                  showToast(err.message);
                }
              }
            })
          : null,
        make('button', {
          type: 'button',
          className: 'inline-danger',
          textContent: 'Remove',
          onClick: async () => {
            try {
              await api(`/api/bills/${encodeURIComponent(bill.id)}`, { method: 'DELETE' });
              showToast(`Removed ${bill.title}`);
            } catch (err) {
              showToast(err.message);
            }
          }
        })
      ])
    ]));
  }
}

/* ---------- Splits & Paused ---------- */
function renderSplitsView() {
  const snap = ui.snapshot;
  el('openSplitsTotal').textContent = formatPeso(snap.totalOpenSplits);
  el('pausedTotal').textContent = formatPeso(snap.savedByPausing);

  const splitsWrap = el('splitsList');
  clearNode(splitsWrap);
  if (snap.openSplits.length === 0 && snap.collectedSplits.length === 0) {
    splitsWrap.appendChild(make('div', { className: 'empty-note', textContent: 'No shared bills yet. Log one using "split 65 Jomar" or in All fields.' }));
  } else {
    for (const sp of snap.openSplits) {
      const sw = findWallet(snap.activeWallets, sp.wallet);
      splitsWrap.appendChild(make('div', { className: 'ruled-row' }, [
        make('div', { className: 'ruled-copy' }, [
          make('b', { textContent: `${sp.splitWith || 'Friend'} owes ${formatPeso(sp.splitOwed)}` }),
          make('span', { textContent: `${sp.title} (${sp.date}), paid via ${sw.shortLabel}` })
        ]),
        make('button', {
          type: 'button',
          className: 'btn btn-accent btn-sm',
          textContent: `Mark collected (${sw.shortLabel})`,
          onClick: async () => {
            try {
              await api(`/api/entries/${encodeURIComponent(sp.id)}/collect`, { method: 'POST', body: { wallet: sp.wallet } });
              showToast(`Collected ${formatPeso(sp.splitOwed)} into ${sw.shortLabel}`);
            } catch (err) {
              showToast(err.message);
            }
          }
        })
      ]));
    }
    for (const sp of snap.collectedSplits) {
      const cw = findWallet(snap.activeWallets, sp.splitCollectedWallet || sp.wallet);
      splitsWrap.appendChild(make('div', { className: 'ruled-row' }, [
        make('div', { className: 'ruled-copy' }, [
          make('b', { textContent: `${sp.splitWith || 'Friend'} paid ${formatPeso(sp.splitOwed)}` }),
          make('span', { textContent: `${sp.title} (${sp.date}), returned to ${cw.shortLabel}` })
        ]),
        make('span', { className: 'state-tag ok', textContent: 'Collected' })
      ]));
    }
  }

  const skippedWrap = el('skippedList');
  clearNode(skippedWrap);
  if (snap.skippedItems.length === 0) {
    skippedWrap.appendChild(make('div', { className: 'empty-note', textContent: 'No paused purchases yet. Check an item in Test a purchase and click Skip.' }));
  } else {
    for (const item of snap.skippedItems) {
      const iw = findWallet(snap.activeWallets, item.wallet);
      skippedWrap.appendChild(make('div', { className: 'ruled-row' }, [
        make('div', { className: 'ruled-copy' }, [
          make('b', { textContent: item.title }),
          make('span', { textContent: `${item.date}, ${iw.shortLabel}. ${item.note}` })
        ]),
        make('div', { className: 'ruled-right' }, [
          make('strong', { className: 'num', textContent: formatPeso(item.amount) }),
          make('button', {
            type: 'button',
            className: 'btn btn-outline btn-sm',
            textContent: 'Buy and log',
            onClick: async () => {
              try {
                await api(`/api/skipped/${encodeURIComponent(item.id)}/buy`, { method: 'POST' });
                showToast(`Logged ${item.title} (${formatPeso(item.amount)})`);
              } catch (err) {
                showToast(err.message);
              }
            }
          }),
          make('button', {
            type: 'button',
            className: 'inline-danger',
            textContent: 'Remove',
            onClick: async () => {
              try {
                await api(`/api/skipped/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
                showToast(`Removed ${item.title}`);
              } catch (err) {
                showToast(err.message);
              }
            }
          })
        ])
      ]));
    }
  }
}

/* ---------- Wallets Management ---------- */
function renderWalletsView() {
  const catGrid = el('manageCatalogGrid');
  const openGrid = el('manageOpeningGrid');
  clearNode(catGrid);
  clearNode(openGrid);

  const selectedIds = new Set(ui.draftWallets.map((w) => w.id));
  const combined = [
    ...WALLET_CATALOG.map((c) => walletFromCatalog(c.id, 0)),
    ...ui.draftWallets.filter((w) => !WALLET_CATALOG.some((c) => c.id === w.id))
  ];

  for (const w of combined) {
    const isOn = selectedIds.has(w.id);
    catGrid.appendChild(make('button', {
      type: 'button',
      className: 'wallet-choice',
      'aria-pressed': String(isOn),
      onClick: () => {
        if (isOn) {
          if (ui.draftWallets.length === 1) {
            showToast('Keep at least one active wallet.');
            return;
          }
          ui.draftWallets = ui.draftWallets.filter((x) => x.id !== w.id);
        } else {
          ui.draftWallets.push({ ...w, openingBalance: 0 });
        }
        renderWalletsView();
      }
    }, [
      make('span', { className: 'wallet-mono', style: `--wc: ${w.color}`, textContent: monogramFor(w.shortLabel) }),
      make('span', { className: 'wallet-choice-copy' }, [
        make('b', { textContent: w.label }),
        make('span', { textContent: w.note })
      ]),
      isOn ? make('span', { className: 'wallet-check-state', textContent: 'Active' }) : null
    ]));
  }

  for (const w of ui.draftWallets) {
    const inp = make('input', {
      type: 'number',
      className: 'money-field',
      step: '0.01',
      value: String(w.openingBalance ?? 0),
      onInput: (ev) => {
        w.openingBalance = ev.target.value === '' ? 0 : round2(Number(ev.target.value));
      }
    });
    openGrid.appendChild(make('label', { className: 'field' }, [
      make('span', { textContent: `${w.label} opening balance (₱)` }),
      inp
    ]));
  }

  const isSample = ui.state?.meta?.mode === 'sample';
  el('datasetStatusCopy').textContent = isSample
    ? 'Sample Polangui week loaded. Saved locally in SQLite (₱ PHP).'
    : 'Personal ledger active. Saved locally in SQLite (₱ PHP).';
}

/* ---------- Master Render ---------- */
function renderAll() {
  if (!ui.state || !ui.snapshot) return;
  const onboarded = Boolean(ui.state.meta?.onboarded);
  el('view-onboarding').hidden = onboarded;
  el('appShell').hidden = !onboarded;

  if (!onboarded) {
    renderOnboarding();
    return;
  }

  syncWalletSelects();
  renderTodayHero();
  renderQuickPreview();
  renderSimulator();
  renderChart();
  renderHowItAddsUp();
  renderAttentionAndRecent();
  renderLedger();
  renderBudgetsView();
  renderSplitsView();
  renderWalletsView();
}

function syncFullFormKind() {
  const k = ui.entryKind;
  document.querySelectorAll('[data-entry-kind]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.entryKind === k));
  });
  el('fullWalletLabel').textContent = k === 'topup' ? 'Deposit to' : (k === 'transfer' ? 'From wallet' : 'Paid from');
  el('fullToWalletField').hidden = k !== 'transfer';
  el('fullFeeField').hidden = k !== 'transfer';
  el('fullCategoryField').hidden = k !== 'expense';
  el('fullNecessityField').hidden = k !== 'expense';
  el('fullSplitWithField').hidden = k !== 'expense';
  el('fullSplitOwedField').hidden = k !== 'expense';
  el('fullPoolCheckField').hidden = k !== 'topup';
}

function openEditModal(entry) {
  el('editId').value = entry.id;
  el('editKind').value = entry.kind;
  el('editTitle').value = entry.title;
  el('editAmount').value = String(entry.amount);
  el('editWallet').value = entry.wallet;
  el('editToWallet').value = entry.toWallet || ui.snapshot.activeWallets.find((w) => w.id !== entry.wallet)?.id || entry.wallet;
  el('editFee').value = String(entry.fee || 0);
  el('editCategory').value = entry.category || 'Essentials';
  el('editDate').value = entry.date;
  el('editNecessity').value = entry.necessity || 'essential';
  el('editSplitWith').value = entry.splitWith || '';
  el('editSplitOwed').value = String(entry.splitOwed || 0);
  el('editNote').value = entry.note || '';

  const isExp = entry.kind === 'expense';
  const isTrf = entry.kind === 'transfer';
  el('editToWalletField').hidden = !isTrf;
  el('editFeeField').hidden = !isTrf;
  el('editCategoryField').hidden = !isExp;
  el('editNecessityField').hidden = !isExp;
  el('editSplitWithField').hidden = !isExp;
  el('editSplitOwedField').hidden = !isExp;

  el('editModal').hidden = false;
  el('editTitle').focus();
}

function closeEditModal() {
  el('editModal').hidden = true;
}

async function deleteEntry(entry) {
  try {
    await api(`/api/entries/${encodeURIComponent(entry.id)}`, { method: 'DELETE' });
    showToast(`Deleted "${entry.title}"`, {
      duration: 5000,
      undoAction: async () => {
        try {
          await api('/api/entries', { method: 'POST', body: entry });
          showToast(`Restored "${entry.title}"`);
        } catch (err) {
          showToast(err.message);
        }
      }
    });
  } catch (err) {
    showToast(err.message);
  }
}

function readOptionalInput(id) {
  const val = el(id)?.value;
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? round2(n) : null;
}

function wireEvents() {
  // Onboarding events
  el('onboardCustomForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = el('onboardCustomInput').value.trim();
    if (!name) return;
    const id = slugifyWalletId(name);
    if (ui.onboardWallets.some((w) => w.id === id)) {
      el('onboardError').textContent = `"${name}" is already in your list.`;
      return;
    }
    const color = CUSTOM_WALLET_COLORS[ui.onboardWallets.length % CUSTOM_WALLET_COLORS.length];
    ui.onboardWallets.push({
      id,
      label: name,
      shortLabel: name.slice(0, 22),
      kind: 'custom',
      note: 'Custom wallet',
      color,
      openingBalance: 0
    });
    el('onboardCustomInput').value = '';
    el('onboardError').textContent = '';
    renderOnboarding();
  });

  const completeOnboarding = async (includeBalances = true) => {
    if (ui.onboardWallets.length === 0) {
      el('onboardError').textContent = 'Pick at least one wallet to get started.';
      return;
    }
    const wallets = ui.onboardWallets.map((w) => ({
      ...w,
      openingBalance: includeBalances ? round2(w.openingBalance || 0) : 0
    }));
    const budgets = {
      currentBudget: readOptionalInput('onboardCurrentCap'),
      dailyBudget: readOptionalInput('onboardDailyCap'),
      weeklyBudget: readOptionalInput('onboardWeeklyCap'),
      monthlyBudget: readOptionalInput('onboardMonthlyCap'),
      reserveBills: true
    };
    try {
      el('budgetSavedNote').textContent = '';
      await api('/api/onboard', { method: 'POST', body: { wallets, budgets } });
      setView('today');
      showToast(`Started with ${wallets.length} ${wallets.length === 1 ? 'wallet' : 'wallets'}`);
    } catch (err) {
      el('onboardError').textContent = err.message;
    }
  };

  el('onboardFinishBtn').addEventListener('click', () => completeOnboarding(true));
  el('onboardSkipBalancesBtn').addEventListener('click', () => completeOnboarding(false));

  el('onboardSampleBtn').addEventListener('click', async () => {
    try {
      el('budgetSavedNote').textContent = '';
      await api('/api/reset', { method: 'POST', body: { mode: 'sample' } });
      setView('today');
      showToast('Loaded sample Polangui week');
    } catch (err) {
      el('onboardError').textContent = err.message;
    }
  });

  // Main navigation
  document.querySelectorAll('[data-nav]').forEach((link) => {
    link.addEventListener('click', (ev) => {
      ev.preventDefault();
      setView(link.dataset.nav);
    });
  });

  el('manageWalletsLink').addEventListener('click', () => setView('wallets'));
  el('seeAllLedgerBtn').addEventListener('click', () => setView('ledger'));

  el('openLogFocusBtn').addEventListener('click', () => {
    setView('today', { scrollTop: false });
    el('quickLogCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => (ui.logMode === 'quick' ? el('quickInput').focus() : el('fullTitle').focus()), 160);
  });

  el('jumpSimBtn').addEventListener('click', () => {
    setView('today', { scrollTop: false });
    el('simulatorCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => el('simAmount').focus(), 160);
  });

  // Log mode switch
  document.querySelectorAll('[data-log-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.logMode = btn.dataset.logMode;
      document.querySelectorAll('[data-log-mode]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.logMode === ui.logMode));
      });
      el('quickLogForm').hidden = ui.logMode !== 'quick';
      el('fullLogForm').hidden = ui.logMode !== 'full';
      if (ui.logMode === 'full' && !el('fullDate').value) el('fullDate').value = todayStr();
    });
  });

  document.querySelectorAll('[data-entry-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.entryKind = btn.dataset.entryKind;
      syncFullFormKind();
    });
  });

  // Quick parser
  el('quickInput').addEventListener('input', renderQuickPreview);
  el('quickLogForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const raw = el('quickInput').value;
    const parsed = parseQuickEntry(raw, todayStr(), ui.snapshot?.activeWallets || WALLET_CATALOG);
    if (!parsed.ok) {
      showToast('Include an amount, for example "Sisig 85 gcash"');
      el('quickInput').focus();
      return;
    }
    try {
      await api('/api/entries', { method: 'POST', body: parsed });
      el('quickInput').value = '';
      renderQuickPreview();
      showToast(`Logged ${parsed.title} (${formatPeso(parsed.amount)})`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Full entry form
  el('fullLogForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const payload = {
      kind: ui.entryKind,
      title: el('fullTitle').value.trim(),
      amount: Number(el('fullAmount').value),
      wallet: el('fullWallet').value,
      toWallet: el('fullToWallet').value,
      fee: Number(el('fullFee').value) || 0,
      category: el('fullCategory').value,
      date: el('fullDate').value || todayStr(),
      necessity: el('fullNecessity').value,
      splitWith: el('fullSplitWith').value.trim(),
      splitOwed: Number(el('fullSplitOwed').value) || 0,
      addToCurrentPool: el('fullAddToPool').checked,
      note: el('fullNote').value.trim()
    };
    try {
      await api('/api/entries', { method: 'POST', body: payload });
      el('fullLogForm').reset();
      el('fullDate').value = todayStr();
      el('fullAddToPool').checked = true;
      syncFullFormKind();
      syncWalletSelects();
      showToast(`Saved ${payload.title} (${formatPeso(payload.amount)})`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Simulator
  ['simTitle', 'simAmount', 'simWallet'].forEach((id) => {
    el(id).addEventListener('input', renderSimulator);
    el(id).addEventListener('change', renderSimulator);
  });
  document.querySelectorAll('[data-sim-price]').forEach((btn) => {
    btn.addEventListener('click', () => {
      el('simAmount').value = btn.dataset.simPrice;
      renderSimulator();
    });
  });

  el('simSkipBtn').addEventListener('click', async () => {
    const amount = Number(el('simAmount').value) || 0;
    if (amount <= 0) return;
    const title = el('simTitle').value.trim() || 'Paused purchase';
    const wallet = el('simWallet').value;
    try {
      await api('/api/skipped', { method: 'POST', body: { title, amount, wallet, date: todayStr() } });
      el('simTitle').value = '';
      el('simAmount').value = '';
      renderSimulator();
      showToast(`Paused "${title}" and kept ${formatPeso(amount)}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  el('simBuyBtn').addEventListener('click', async () => {
    const amount = Number(el('simAmount').value) || 0;
    if (amount <= 0) return;
    const title = el('simTitle').value.trim() || 'Planned purchase';
    const wallet = el('simWallet').value;
    try {
      await api('/api/entries', {
        method: 'POST',
        body: { kind: 'expense', title, amount, wallet, category: 'Personal & treats', necessity: 'flexible', date: todayStr() }
      });
      el('simTitle').value = '';
      el('simAmount').value = '';
      renderSimulator();
      showToast(`Logged ${title} (${formatPeso(amount)})`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Chart and math toggles
  document.querySelectorAll('[data-chart-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.chartMode = btn.dataset.chartMode;
      renderChart();
    });
  });
  document.querySelectorAll('[data-math-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.mathMode = btn.dataset.mathMode;
      renderHowItAddsUp();
    });
  });

  // Ledger filters & exports
  el('ledgerSearch').addEventListener('input', (ev) => {
    ui.ledgerSearch = ev.target.value;
    renderLedger();
  });
  el('ledgerWalletFilter').addEventListener('change', (ev) => {
    ui.ledgerWallet = ev.target.value;
    renderLedger();
  });
  el('ledgerCategoryFilter').addEventListener('change', (ev) => {
    ui.ledgerCategory = ev.target.value;
    renderLedger();
  });
  document.querySelectorAll('[data-ledger-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.ledgerKind = btn.dataset.ledgerKind;
      renderLedger();
    });
  });

  el('ledgerCsvBtn').addEventListener('click', () => {
    window.location.href = `/api/export.csv?today=${encodeURIComponent(todayStr())}`;
  });
  el('exportJsonBtn').addEventListener('click', () => {
    window.location.href = `/api/export.json?today=${encodeURIComponent(todayStr())}`;
  });
  el('importJsonInput').addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      el('budgetSavedNote').textContent = '';
      await api('/api/import', { method: 'POST', body: parsed });
      showToast(`Imported ${parsed.entries?.length || 0} entries`);
    } catch (err) {
      showToast(err.message || 'Could not import JSON file.');
    } finally {
      ev.target.value = '';
    }
  });

  // Budgets save & clear
  const readCap = (toggleId, inputId) => {
    if (!el(toggleId)?.checked) return null;
    return readOptionalInput(inputId);
  };

  el('saveBudgetsBtn').addEventListener('click', async () => {
    const payload = {
      currentBudget: readCap('capToggleCurrent', 'input_currentBudget'),
      currentAnchorDate: el('input_currentAnchorDate')?.value || ui.snapshot.budgets.currentAnchorDate,
      dailyBudget: readCap('capToggleDaily', 'input_dailyBudget'),
      weeklyBudget: readCap('capToggleWeekly', 'input_weeklyBudget'),
      monthlyBudget: readCap('capToggleMonthly', 'input_monthlyBudget'),
      reserveBills: el('reserveBillsToggle').checked
    };
    try {
      await api('/api/budgets', { method: 'PUT', body: payload });
      el('budgetSavedNote').textContent = 'Budget caps saved.';
      showToast('Saved optional budget caps');
    } catch (err) {
      showToast(err.message);
    }
  });

  el('clearAllCapsBtn').addEventListener('click', async () => {
    try {
      await api('/api/budgets', {
        method: 'PUT',
        body: { currentBudget: null, dailyBudget: null, weeklyBudget: null, monthlyBudget: null }
      });
      el('budgetSavedNote').textContent = 'All caps cleared. Track-only mode active.';
      showToast('Cleared all budget caps');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Recurring bills
  el('addBillForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const payload = {
      title: el('billTitle').value.trim(),
      amount: Number(el('billAmount').value),
      dueDay: Number(el('billDueDay').value) || 1,
      wallet: el('billWallet').value
    };
    try {
      await api('/api/bills', { method: 'POST', body: payload });
      el('addBillForm').reset();
      el('billDueDay').value = '15';
      showToast(`Added bill ${payload.title}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Wallets management
  el('manageCustomWalletForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = el('manageCustomWalletInput').value.trim();
    if (!name) return;
    const id = slugifyWalletId(name);
    if (ui.draftWallets.some((w) => w.id === id)) {
      showToast(`"${name}" is already active.`);
      return;
    }
    const color = CUSTOM_WALLET_COLORS[ui.draftWallets.length % CUSTOM_WALLET_COLORS.length];
    ui.draftWallets.push({
      id,
      label: name,
      shortLabel: name.slice(0, 22),
      kind: 'custom',
      note: 'Custom wallet',
      color,
      openingBalance: 0
    });
    el('manageCustomWalletInput').value = '';
    renderWalletsView();
  });

  el('saveWalletsBtn').addEventListener('click', async () => {
    try {
      await api('/api/wallets', { method: 'PUT', body: { wallets: ui.draftWallets } });
      showToast(`Saved ${ui.draftWallets.length} active ${ui.draftWallets.length === 1 ? 'wallet' : 'wallets'}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  el('loadSampleBtn').addEventListener('click', async () => {
    try {
      el('budgetSavedNote').textContent = '';
      await api('/api/reset', { method: 'POST', body: { mode: 'sample' } });
      setView('today');
      showToast('Loaded sample Polangui week');
    } catch (err) {
      showToast(err.message);
    }
  });

  el('startEmptyBtn').addEventListener('click', async () => {
    try {
      el('budgetSavedNote').textContent = '';
      await api('/api/reset', { method: 'POST', body: { mode: 'empty', keepWallets: true } });
      setView('today');
      showToast('Started empty ledger with current wallets');
    } catch (err) {
      showToast(err.message);
    }
  });

  el('reopenOnboardBtn').addEventListener('click', async () => {
    try {
      el('budgetSavedNote').textContent = '';
      ui.onboardWallets = ui.snapshot.activeWallets.map((w) => ({ ...w }));
      await api('/api/reset', { method: 'POST', body: { mode: 'onboarding' } });
    } catch (err) {
      showToast(err.message);
    }
  });

  // Edit modal
  el('closeEditBtn').addEventListener('click', closeEditModal);
  el('cancelEditBtn').addEventListener('click', closeEditModal);
  el('editEntryForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const id = el('editId').value;
    const payload = {
      kind: el('editKind').value,
      title: el('editTitle').value.trim(),
      amount: Number(el('editAmount').value),
      wallet: el('editWallet').value,
      toWallet: el('editToWallet').value,
      fee: Number(el('editFee').value) || 0,
      category: el('editCategory').value,
      date: el('editDate').value,
      necessity: el('editNecessity').value,
      splitWith: el('editSplitWith').value.trim(),
      splitOwed: Number(el('editSplitOwed').value) || 0,
      note: el('editNote').value.trim()
    };
    try {
      await api(`/api/entries/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
      closeEditModal();
      showToast(`Updated "${payload.title}"`);
    } catch (err) {
      showToast(err.message);
    }
  });

  el('toastUndoBtn').addEventListener('click', async () => {
    const fn = ui.undoPayload;
    ui.undoPayload = null;
    el('toast').hidden = true;
    clearTimeout(ui.toastTimer);
    if (fn) await fn();
  });
}

async function init() {
  el('fullDate').value = todayStr();
  syncFullFormKind();
  wireEvents();
  try {
    await api('/api/state');
  } catch (err) {
    el('onboardError').textContent = `Could not reach local server: ${err.message}`;
  }
}

init();
