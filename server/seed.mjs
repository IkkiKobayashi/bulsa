import {
  addDaysISO,
  DEFAULT_ONBOARDING_WALLET_IDS,
  monthKeyOf,
  normalizeWallets,
  startOfMonthISO,
  todayLocalISO,
  walletFromCatalog
} from '../public/engine.mjs';

export function createFreshOnboardingState(todayStr = todayLocalISO()) {
  return {
    meta: {
      ownerName: 'MJ',
      town: 'Polangui, Albay',
      mode: 'onboarding',
      onboarded: false,
      updatedAt: new Date().toISOString()
    },
    wallets: DEFAULT_ONBOARDING_WALLET_IDS.map((id) => walletFromCatalog(id, 0)),
    budgets: {
      currentBudget: null,
      currentAnchorDate: startOfMonthISO(todayStr),
      dailyBudget: null,
      weeklyBudget: null,
      monthlyBudget: null,
      reserveBills: true
    },
    entries: [],
    recurringBills: [],
    skippedItems: []
  };
}

export function createEmptyState(todayStr = todayLocalISO(), selectedWallets = null) {
  const wallets = selectedWallets
    ? normalizeWallets(selectedWallets)
    : DEFAULT_ONBOARDING_WALLET_IDS.map((id) => walletFromCatalog(id, 0));

  return {
    meta: {
      ownerName: 'MJ',
      town: 'Polangui, Albay',
      mode: 'personal',
      onboarded: true,
      updatedAt: new Date().toISOString()
    },
    wallets,
    budgets: {
      currentBudget: null,
      currentAnchorDate: startOfMonthISO(todayStr),
      dailyBudget: null,
      weeklyBudget: null,
      monthlyBudget: null,
      reserveBills: true
    },
    entries: [],
    recurringBills: [],
    skippedItems: []
  };
}

export function createSampleState(todayStr = todayLocalISO()) {
  const currentMonth = monthKeyOf(todayStr);
  const dayOfMonth = Number(todayStr.slice(8, 10));
  const wifiDueDay = Math.min(28, dayOfMonth + 2);
  const loadDueDay = Math.min(28, Math.max(1, dayOfMonth - 3));
  const dormDueDay = 28;
  const nowIso = new Date().toISOString();

  return {
    meta: {
      ownerName: 'MJ',
      town: 'Polangui, Albay',
      mode: 'sample',
      onboarded: true,
      updatedAt: nowIso
    },
    wallets: [
      walletFromCatalog('cash', 980),
      walletFromCatalog('gcash', 1450),
      walletFromCatalog('maya', 480),
      walletFromCatalog('maribank', 2100),
      walletFromCatalog('gotyme', 1650)
    ],
    budgets: {
      currentBudget: 5200,
      currentAnchorDate: addDaysISO(todayStr, -6),
      dailyBudget: null,
      weeklyBudget: 1600,
      monthlyBudget: 6200,
      reserveBills: true
    },
    entries: [
      {
        id: 'smp_01',
        kind: 'topup',
        title: 'Weekly allowance transfer',
        amount: 1500,
        wallet: 'maribank',
        toWallet: '',
        fee: 0,
        category: 'Allowance & income',
        necessity: 'essential',
        date: addDaysISO(todayStr, -6),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        splitCollectedWallet: '',
        splitCollectedDate: '',
        addToCurrentPool: true,
        note: 'Sent to MariBank savings',
        createdAt: `${addDaysISO(todayStr, -6)}T07:40:00.000Z`
      },
      {
        id: 'smp_02',
        kind: 'expense',
        title: 'Carinderia lunch and rice',
        amount: 85,
        wallet: 'cash',
        toWallet: '',
        fee: 0,
        category: 'Food & drink',
        necessity: 'essential',
        date: addDaysISO(todayStr, -6),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Near Polangui public market',
        createdAt: `${addDaysISO(todayStr, -6)}T12:15:00.000Z`
      },
      {
        id: 'smp_03',
        kind: 'expense',
        title: 'Tricycle to campus and back',
        amount: 40,
        wallet: 'cash',
        toWallet: '',
        fee: 0,
        category: 'Transport',
        necessity: 'essential',
        date: addDaysISO(todayStr, -5),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Brgy. Tuburan route',
        createdAt: `${addDaysISO(todayStr, -5)}T08:05:00.000Z`
      },
      {
        id: 'smp_04',
        kind: 'expense',
        title: 'Mobile data promo (7 days)',
        amount: 99,
        wallet: 'maya',
        toWallet: '',
        fee: 0,
        category: 'Bills & load',
        necessity: 'essential',
        date: addDaysISO(todayStr, -5),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Prepaid load',
        createdAt: `${addDaysISO(todayStr, -5)}T18:20:00.000Z`
      },
      {
        id: 'smp_05',
        kind: 'expense',
        title: 'Iced coffee with classmates',
        amount: 135,
        wallet: 'gcash',
        toWallet: '',
        fee: 0,
        category: 'Food & drink',
        necessity: 'flexible',
        date: addDaysISO(todayStr, -4),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Study session after lab',
        createdAt: `${addDaysISO(todayStr, -4)}T15:30:00.000Z`
      },
      {
        id: 'smp_06',
        kind: 'transfer',
        title: 'Move from GoTyme to GCash',
        amount: 500,
        wallet: 'gotyme',
        toWallet: 'gcash',
        fee: 0,
        category: 'Bills & load',
        necessity: 'essential',
        date: addDaysISO(todayStr, -3),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Free InstaPay transfer',
        createdAt: `${addDaysISO(todayStr, -3)}T10:00:00.000Z`
      },
      {
        id: 'smp_07',
        kind: 'expense',
        title: 'Laundry drop-off (3 kg)',
        amount: 120,
        wallet: 'cash',
        toWallet: '',
        fee: 0,
        category: 'Essentials',
        necessity: 'essential',
        date: addDaysISO(todayStr, -3),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Across the plaza',
        createdAt: `${addDaysISO(todayStr, -3)}T16:40:00.000Z`
      },
      {
        id: 'smp_08',
        kind: 'expense',
        title: 'Thesis printing and ring bind',
        amount: 130,
        wallet: 'gcash',
        toWallet: '',
        fee: 0,
        category: 'School & work',
        necessity: 'essential',
        date: addDaysISO(todayStr, -2),
        splitWith: 'Jomar Reyes',
        splitOwed: 65,
        splitCollected: false,
        splitCollectedWallet: '',
        splitCollectedDate: '',
        note: 'Half share owed by groupmate',
        createdAt: `${addDaysISO(todayStr, -2)}T14:10:00.000Z`
      },
      {
        id: 'smp_09',
        kind: 'expense',
        title: 'Sisig rice meal and egg',
        amount: 75,
        wallet: 'cash',
        toWallet: '',
        fee: 0,
        category: 'Food & drink',
        necessity: 'essential',
        date: addDaysISO(todayStr, -1),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Evening meal',
        createdAt: `${addDaysISO(todayStr, -1)}T18:50:00.000Z`
      },
      {
        id: 'smp_10',
        kind: 'expense',
        title: 'Wintermelon milk tea',
        amount: 109,
        wallet: 'maribank',
        toWallet: '',
        fee: 0,
        category: 'Food & drink',
        necessity: 'flexible',
        date: addDaysISO(todayStr, -1),
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'QR Ph checkout',
        createdAt: `${addDaysISO(todayStr, -1)}T15:05:00.000Z`
      },
      {
        id: 'smp_11',
        kind: 'expense',
        title: 'Tricycle to CIT Building',
        amount: 20,
        wallet: 'cash',
        toWallet: '',
        fee: 0,
        category: 'Transport',
        necessity: 'essential',
        date: todayStr,
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Morning class',
        createdAt: `${todayStr}T07:55:00.000Z`
      },
      {
        id: 'smp_12',
        kind: 'expense',
        title: 'Merienda pandesal and kape',
        amount: 55,
        wallet: 'cash',
        toWallet: '',
        fee: 0,
        category: 'Food & drink',
        necessity: 'flexible',
        date: todayStr,
        splitWith: '',
        splitOwed: 0,
        splitCollected: false,
        note: 'Break between lectures',
        createdAt: `${todayStr}T10:20:00.000Z`
      }
    ],
    recurringBills: [
      {
        id: 'bill_wifi',
        title: 'Boarding house Wi-Fi share',
        amount: 450,
        wallet: 'gcash',
        category: 'Bills & load',
        dueDay: wifiDueDay,
        lastPaidMonth: ''
      },
      {
        id: 'bill_load',
        title: 'Monthly mobile data reserve',
        amount: 299,
        wallet: 'maya',
        category: 'Bills & load',
        dueDay: loadDueDay,
        lastPaidMonth: currentMonth
      },
      {
        id: 'bill_aleco',
        title: 'ALECO share (boarders)',
        amount: 320,
        wallet: 'maribank',
        category: 'Bills & load',
        dueDay: dormDueDay,
        lastPaidMonth: ''
      }
    ],
    skippedItems: [
      {
        id: 'skip_01',
        title: 'Mechanical keycap set',
        amount: 420,
        wallet: 'gcash',
        category: 'Personal & treats',
        date: addDaysISO(todayStr, -2),
        note: 'Checked against weekly pace and waited'
      }
    ]
  };
}
