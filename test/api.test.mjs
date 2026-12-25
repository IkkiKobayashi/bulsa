import test from 'node:test';
import assert from 'node:assert/strict';
import { createBulsaServer } from '../server/index.mjs';

async function startTestServer() {
  const { server, store } = createBulsaServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const close = () => new Promise((resolve) => {
    server.close(() => {
      store.close();
      resolve();
    });
  });
  return { baseUrl, close };
}

test('API lifecycle: fresh onboarding, onboard wallets, dynamic CRUD, budgets, splits, bills, CSV', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // 1. Fresh DB opens in onboarding mode
    const init = await fetch(`${baseUrl}/api/state?today=2026-12-25`).then((r) => r.json());
    assert.equal(init.state.meta.onboarded, false);

    // 2. Complete onboarding with GCash, MariBank, GoTyme, and custom wallet
    const onboarded = await fetch(`${baseUrl}/api/onboard?today=2026-12-25`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        wallets: [
          { id: 'gcash', label: 'GCash', shortLabel: 'GCash', openingBalance: 1000 },
          { id: 'maribank', label: 'MariBank', shortLabel: 'MariBank', openingBalance: 2500 },
          { id: 'gotyme', label: 'GoTyme', shortLabel: 'GoTyme', openingBalance: 1500 },
          { id: 'custom_jar', label: 'Allowance jar', shortLabel: 'Jar', kind: 'custom', openingBalance: 300 }
        ],
        budgets: { weeklyBudget: 1500, dailyBudget: null, monthlyBudget: null, currentBudget: null }
      })
    }).then((r) => r.json());
    assert.equal(onboarded.state.meta.onboarded, true);
    assert.equal(onboarded.snapshot.activeWallets.length, 4);
    assert.equal(onboarded.snapshot.totalCashOnHand, 5300);
    assert.equal(onboarded.snapshot.controllingCap, 'weekly');

    // 3. Reject empty wallets array
    const badWallets = await fetch(`${baseUrl}/api/wallets?today=2026-12-25`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wallets: [] })
    });
    assert.equal(badWallets.status, 400);

    // 4. Create transfer from MariBank to GoTyme
    const trf = await fetch(`${baseUrl}/api/entries?today=2026-12-25`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'transfer',
        title: 'Save in GoTyme',
        amount: 500,
        wallet: 'maribank',
        toWallet: 'gotyme',
        fee: 0,
        date: '2026-12-25'
      })
    }).then((r) => r.json());
    assert.equal(trf.snapshot.walletBalances.maribank, 2000);
    assert.equal(trf.snapshot.walletBalances.gotyme, 2000);

    // 5. Create split expense on custom wallet & collect into GCash
    const sp = await fetch(`${baseUrl}/api/entries?today=2026-12-25`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'expense',
        title: 'Shared photocopy',
        amount: 100,
        wallet: 'custom_jar',
        category: 'School & work',
        necessity: 'essential',
        date: '2026-12-25',
        splitWith: 'Kat Santos',
        splitOwed: 50
      })
    }).then((r) => r.json());
    assert.equal(sp.snapshot.walletBalances.custom_jar, 200);
    const col = await fetch(`${baseUrl}/api/entries/${sp.entry.id}/collect?today=2026-12-25`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wallet: 'gcash' })
    }).then((r) => r.json());
    assert.equal(col.snapshot.walletBalances.gcash, 1050);

    // 6. Export CSV includes dynamic wallet labels
    const csvRes = await fetch(`${baseUrl}/api/export.csv?today=2026-12-25`);
    const csvText = await csvRes.text();
    assert.match(csvText, /MariBank/);
    assert.match(csvText, /GoTyme/);
    assert.match(csvText, /Jar/);

    // 7. Reset sample & onboarding modes
    const sample = await fetch(`${baseUrl}/api/reset?today=2026-12-25`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'sample' })
    }).then((r) => r.json());
    assert.equal(sample.state.meta.onboarded, true);
    assert.equal(sample.snapshot.activeWallets.length, 5);

    const reopened = await fetch(`${baseUrl}/api/reset?today=2026-12-25`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'onboarding' })
    }).then((r) => r.json());
    assert.equal(reopened.state.meta.onboarded, false);
  } finally {
    await close();
  }
});
