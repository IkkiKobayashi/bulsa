import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCSV,
  computeSnapshot,
  daysBetweenInclusive,
  endOfMonthISO,
  endOfWeekISO,
  parseQuickEntry,
  simulatePurchase,
  startOfWeekISO,
  walletFromCatalog
} from '../public/engine.mjs';
import { createEmptyState, createFreshOnboardingState, createSampleState } from '../server/seed.mjs';

const TODAY = '2026-12-25';

test('date helpers compute Monday-start weeks and month bounds locally', () => {
  assert.equal(startOfWeekISO('2026-12-25'), '2026-12-21');
  assert.equal(endOfWeekISO('2026-12-25'), '2026-12-27');
  assert.equal(endOfMonthISO('2026-12-25'), '2026-12-31');
  assert.equal(endOfMonthISO('2024-02-10'), '2024-02-29');
  assert.equal(daysBetweenInclusive('2026-12-25', '2026-12-27'), 3);
  assert.equal(daysBetweenInclusive('2026-12-25', '2026-12-31'), 7);
});

test('fresh onboarding state starts un-onboarded with PH digital wallets', () => {
  const s = createFreshOnboardingState(TODAY);
  assert.equal(s.meta.onboarded, false);
  const ids = s.wallets.map((w) => w.id);
  assert.ok(ids.includes('gcash'));
  assert.ok(ids.includes('maya'));
  assert.ok(ids.includes('maribank'));
  assert.ok(ids.includes('gotyme'));
});

test('track-only mode works when all four optional budgets are null', () => {
  const state = createEmptyState(TODAY, [walletFromCatalog('maribank', 1000), walletFromCatalog('gotyme', 500)]);
  state.entries.push({
    id: 'e1',
    kind: 'expense',
    title: 'Sisig meal',
    amount: 85,
    wallet: 'maribank',
    category: 'Food & drink',
    necessity: 'essential',
    date: TODAY,
    splitOwed: 0,
    splitCollected: false
  });
  const snap = computeSnapshot(state, TODAY);
  assert.equal(snap.hasAnyBudget, false);
  assert.equal(snap.safeToday, null);
  assert.equal(snap.controllingCap, 'none');
  assert.equal(snap.spentToday, 85);
  assert.equal(snap.walletBalances.maribank, 915);
  assert.equal(snap.walletBalances.gotyme, 500);
});

test('daily-only, weekly-only, monthly-only, current-only, and combined caps select tightest limit', () => {
  const base = createEmptyState(TODAY, [walletFromCatalog('cash', 2000)]);
  base.entries = [
    { id: 'w1', kind: 'expense', title: 'Earlier lunch', amount: 300, wallet: 'cash', category: 'Food & drink', necessity: 'essential', date: '2026-12-22', splitOwed: 0 },
    { id: 't1', kind: 'expense', title: 'Coffee', amount: 100, wallet: 'cash', category: 'Food & drink', necessity: 'flexible', date: TODAY, splitOwed: 0 }
  ];

  const dailySnap = computeSnapshot({ ...base, budgets: { ...base.budgets, dailyBudget: 250 } }, TODAY);
  assert.equal(dailySnap.controllingCap, 'daily');
  assert.equal(dailySnap.safeToday, 150);

  const weeklySnap = computeSnapshot({ ...base, budgets: { ...base.budgets, weeklyBudget: 1200 } }, TODAY);
  assert.equal(weeklySnap.controllingCap, 'weekly');
  assert.equal(weeklySnap.allowanceStartToday, 300);
  assert.equal(weeklySnap.safeToday, 200);
  assert.equal(weeklySnap.tomorrowPreview.pacePerDay, 400);

  const monthlySnap = computeSnapshot({ ...base, budgets: { ...base.budgets, monthlyBudget: 2500 } }, TODAY);
  assert.equal(monthlySnap.controllingCap, 'monthly');
  assert.equal(monthlySnap.allowanceStartToday, 314.29);
  assert.equal(monthlySnap.safeToday, 214.29);

  const currentSnap = computeSnapshot({ ...base, budgets: { ...base.budgets, currentBudget: 500, currentAnchorDate: '2026-12-01' } }, TODAY);
  assert.equal(currentSnap.controllingCap, 'current');
  assert.equal(currentSnap.safeToday, 100);

  const allSnap = computeSnapshot({
    ...base,
    budgets: {
      currentBudget: 500,
      currentAnchorDate: '2026-12-01',
      dailyBudget: 250,
      weeklyBudget: 1200,
      monthlyBudget: 2500,
      reserveBills: true
    }
  }, TODAY);
  assert.equal(allSnap.controllingCap, 'current');
  assert.equal(allSnap.safeToday, 100);
  assert.equal(allSnap.activeCapCount, 4);
});

test('dynamic wallets support MariBank, GoTyme, custom wallets, transfers, and splits', () => {
  const custom = { id: 'custom_jar', label: 'Jar', shortLabel: 'Jar', kind: 'custom', note: 'Coin jar', color: '#3A4B6B', openingBalance: 200 };
  const state = createEmptyState(TODAY, [
    walletFromCatalog('maribank', 1000),
    walletFromCatalog('gotyme', 500),
    custom
  ]);
  state.entries = [
    { id: 'tr1', kind: 'transfer', title: 'MariBank to GoTyme', amount: 300, fee: 0, wallet: 'maribank', toWallet: 'gotyme', date: TODAY },
    { id: 'sp1', kind: 'expense', title: 'Group print', amount: 140, wallet: 'gotyme', category: 'School & work', necessity: 'essential', date: TODAY, splitWith: 'Jomar', splitOwed: 70, splitCollected: false },
    { id: 'tu1', kind: 'topup', title: 'Coin drop', amount: 50, wallet: 'custom_jar', addToCurrentPool: true, date: TODAY }
  ];
  const snap = computeSnapshot(state, TODAY);
  assert.equal(snap.walletBalances.maribank, 700);
  assert.equal(snap.walletBalances.gotyme, 660);
  assert.equal(snap.walletBalances.custom_jar, 250);
  assert.equal(snap.spentToday, 70);
  assert.equal(snap.totalOpenSplits, 70);

  // Reconciliation identity with archived wallet removed later
  const withoutJar = { ...state, wallets: [walletFromCatalog('maribank', 1000), walletFromCatalog('gotyme', 500)] };
  const snapArch = computeSnapshot(withoutJar, TODAY);
  assert.equal(snapArch.archivedBalanceTotal, 50);
});

test('reconciliation identity holds on sample week with 5 PH wallets', () => {
  const state = createSampleState(TODAY);
  const snap = computeSnapshot(state, TODAY);
  assert.equal(snap.activeWallets.length, 5);
  const reconciled = Number((
    snap.totalOpening
    + snap.totalTopUps
    + snap.totalCollectedSplits
    - snap.totalPersonalSpend
    - snap.totalUncollectedSplits
    - snap.totalTransferFees
  ).toFixed(2));
  assert.equal(snap.totalCashOnHand, reconciled);
});

test('pre-purchase simulator warns on overdraft using dynamic wallets', () => {
  const state = createSampleState(TODAY);
  const sim = simulatePurchase(state, { title: 'Headset', amount: 900, wallet: 'maya' }, TODAY);
  assert.equal(sim.valid, true);
  assert.equal(sim.verdictTone, 'bad');
  assert.ok(sim.walletShortBy > 0);
});

test('quick-entry parser understands MariBank, GoTyme, legacy SeaBank alias, and custom wallets', () => {
  const customWallets = [
    walletFromCatalog('maribank', 0),
    walletFromCatalog('gotyme', 0),
    walletFromCatalog('gcash', 0),
    { id: 'custom_rcbc', label: 'RCBC', shortLabel: 'RCBC', kind: 'custom', note: 'Bank', color: '#3A4B6B', openingBalance: 0 }
  ];

  const m = parseQuickEntry('Coffee 135 maribank', TODAY, customWallets);
  assert.equal(m.amount, 135);
  assert.equal(m.wallet, 'maribank');

  const sb = parseQuickEntry('Snacks 90 seabank', TODAY, customWallets);
  assert.equal(sb.wallet, 'maribank');

  const tr = parseQuickEntry('transfer 500 gotyme to gcash fee 15', TODAY, customWallets);
  assert.equal(tr.kind, 'transfer');
  assert.equal(tr.amount, 500);
  assert.equal(tr.wallet, 'gotyme');
  assert.equal(tr.toWallet, 'gcash');
  assert.equal(tr.fee, 15);

  const cw = parseQuickEntry('Groceries 420 rcbc', TODAY, customWallets);
  assert.equal(cw.wallet, 'custom_rcbc');
  assert.equal(cw.amount, 420);
});

test('CSV export formats dynamic wallet labels cleanly', () => {
  const wallets = [walletFromCatalog('maribank', 0), walletFromCatalog('gotyme', 0)];
  const csv = buildCSV([
    {
      date: TODAY,
      kind: 'transfer',
      title: 'Move to GoTyme',
      wallet: 'maribank',
      toWallet: 'gotyme',
      category: 'Bills & load',
      amount: 500,
      fee: 0,
      note: 'Free'
    }
  ], wallets);
  assert.match(csv, /MariBank/);
  assert.match(csv, /GoTyme/);
});
