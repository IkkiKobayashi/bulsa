import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCSV,
  CATEGORIES,
  computeSnapshot,
  generateId,
  getActiveWallets,
  isValidISODate,
  monthKeyOf,
  normalizeBudgets,
  normalizeWallets,
  round2,
  todayLocalISO
} from '../public/engine.mjs';
import { openStore } from './db.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, limit = 1_000_000) {
  return new Promise((resolveBody, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(Object.assign(new Error('Request body too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function cleanWalletId(raw, fallback) {
  const s = String(raw || '').trim().toLowerCase();
  if (s && /^[a-z0-9_-]{1,40}$/.test(s)) return s;
  return fallback;
}

function validateEntry(input, fallbackDate, activeWallets) {
  const fallbackWallet = activeWallets[0]?.id || 'cash';
  const kind = ['expense', 'topup', 'transfer'].includes(input.kind) ? input.kind : 'expense';
  const amount = round2(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Object.assign(new Error('Amount must be greater than zero.'), { status: 400 });
  }
  const title = String(input.title || '').trim();
  if (!title) {
    throw Object.assign(new Error('Enter a short description.'), { status: 400 });
  }
  const wallet = cleanWalletId(input.wallet, fallbackWallet);
  const date = isValidISODate(input.date) ? input.date : fallbackDate;

  let toWallet = '';
  let fee = 0;
  let category = CATEGORIES.includes(input.category) ? input.category : 'Essentials';
  let necessity = input.necessity === 'flexible' ? 'flexible' : 'essential';
  let splitWith = '';
  let splitOwed = 0;
  let splitCollected = false;
  let splitCollectedWallet = '';
  let splitCollectedDate = '';
  let addToCurrentPool = true;

  if (kind === 'transfer') {
    const defaultTo = activeWallets.find((w) => w.id !== wallet)?.id || (wallet === 'cash' ? 'gcash' : 'cash');
    toWallet = cleanWalletId(input.toWallet, defaultTo);
    if (toWallet === wallet) {
      throw Object.assign(new Error('Choose two different wallets for a transfer.'), { status: 400 });
    }
    fee = Math.max(0, round2(input.fee || 0));
    category = 'Bills & load';
    necessity = 'essential';
  } else if (kind === 'topup') {
    category = 'Allowance & income';
    necessity = 'essential';
    addToCurrentPool = input.addToCurrentPool !== false;
  } else {
    splitOwed = Math.min(amount, Math.max(0, round2(input.splitOwed || 0)));
    splitWith = splitOwed > 0 ? String(input.splitWith || '').trim() : '';
    splitCollected = splitOwed > 0 && Boolean(input.splitCollected);
    splitCollectedWallet = splitCollected ? cleanWalletId(input.splitCollectedWallet, wallet) : '';
    splitCollectedDate = splitCollected && isValidISODate(input.splitCollectedDate) ? input.splitCollectedDate : (splitCollected ? fallbackDate : '');
  }

  return {
    id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : generateId('ent'),
    kind,
    title: title.slice(0, 120),
    amount,
    wallet,
    toWallet,
    fee,
    category,
    necessity,
    date,
    splitWith: splitWith.slice(0, 60),
    splitOwed,
    splitCollected,
    splitCollectedWallet,
    splitCollectedDate,
    addToCurrentPool,
    note: String(input.note || '').trim().slice(0, 240),
    createdAt: typeof input.createdAt === 'string' && input.createdAt ? input.createdAt : new Date().toISOString()
  };
}

export function createBulsaServer({ dbPath } = {}) {
  const store = openStore(dbPath);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(url.pathname);
      const method = req.method || 'GET';
      const todayParam = url.searchParams.get('today');
      const today = isValidISODate(todayParam) ? todayParam : todayLocalISO();

      const replyState = (status = 200, extra = {}) => {
        const state = store.read();
        sendJSON(res, status, {
          state,
          snapshot: computeSnapshot(state, today),
          ...extra
        });
      };

      if (pathname === '/api/health' && method === 'GET') {
        sendJSON(res, 200, { ok: true, app: 'Bulsa', time: new Date().toISOString() });
        return;
      }

      if (pathname === '/api/state' && method === 'GET') {
        replyState(200);
        return;
      }

      if (pathname === '/api/onboard' && method === 'POST') {
        const body = await readBody(req);
        if (!Array.isArray(body.wallets) || body.wallets.length === 0) {
          sendJSON(res, 400, { error: 'Pick at least one wallet to get started.' });
          return;
        }
        const wallets = normalizeWallets(body.wallets);
        const budgets = normalizeBudgets(body.budgets || {}, today);
        const ownerName = String(body.ownerName || 'MJ').trim().slice(0, 40) || 'MJ';
        store.write({
          meta: {
            ownerName,
            town: 'Polangui, Albay',
            mode: 'personal',
            onboarded: true
          },
          wallets,
          budgets,
          entries: [],
          recurringBills: [],
          skippedItems: []
        });
        replyState(200);
        return;
      }

      if (pathname === '/api/export.csv' && method === 'GET') {
        const state = store.read();
        const csv = buildCSV(state.entries, getActiveWallets(state));
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="bulsa-ledger-${today}.csv"`,
          'Cache-Control': 'no-store'
        });
        res.end(csv);
        return;
      }

      if (pathname === '/api/export.json' && method === 'GET') {
        const state = store.read();
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="bulsa-backup-${today}.json"`,
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify(state, null, 2));
        return;
      }

      if (pathname === '/api/import' && method === 'POST') {
        const body = await readBody(req);
        if (!body || !Array.isArray(body.entries)) {
          sendJSON(res, 400, { error: 'Backup JSON must include an entries array.' });
          return;
        }
        const wallets = normalizeWallets(body.wallets, body.openingBalances);
        const entries = body.entries.map((e) => validateEntry(e, today, wallets));
        const recurringBills = Array.isArray(body.recurringBills)
          ? body.recurringBills.map((b) => ({
            id: typeof b.id === 'string' && b.id ? b.id : generateId('bill'),
            title: String(b.title || 'Recurring bill').trim().slice(0, 100),
            amount: Math.max(0, round2(b.amount || 0)),
            wallet: cleanWalletId(b.wallet, wallets[0]?.id || 'cash'),
            category: CATEGORIES.includes(b.category) ? b.category : 'Bills & load',
            dueDay: Math.max(1, Math.min(31, Number(b.dueDay) || 1)),
            lastPaidMonth: typeof b.lastPaidMonth === 'string' ? b.lastPaidMonth : ''
          }))
          : [];
        const skippedItems = Array.isArray(body.skippedItems)
          ? body.skippedItems.map((s) => ({
            id: typeof s.id === 'string' && s.id ? s.id : generateId('skip'),
            title: String(s.title || 'Skipped item').trim().slice(0, 100),
            amount: Math.max(0, round2(s.amount || 0)),
            wallet: cleanWalletId(s.wallet, wallets[0]?.id || 'cash'),
            category: CATEGORIES.includes(s.category) ? s.category : 'Personal & treats',
            date: isValidISODate(s.date) ? s.date : today,
            note: String(s.note || '').trim().slice(0, 200)
          }))
          : [];
        store.write({
          meta: {
            ownerName: String(body.meta?.ownerName || 'MJ').trim().slice(0, 40) || 'MJ',
            town: String(body.meta?.town || 'Polangui, Albay').trim().slice(0, 60) || 'Polangui, Albay',
            mode: 'personal',
            onboarded: true
          },
          wallets,
          budgets: normalizeBudgets(body.budgets, today),
          entries,
          recurringBills,
          skippedItems
        });
        replyState(200);
        return;
      }

      if (pathname === '/api/reset' && method === 'POST') {
        const body = await readBody(req);
        const current = store.read();
        if (body.mode === 'onboarding') store.resetToOnboarding(today);
        else if (body.mode === 'empty') store.resetToEmpty(today, body.keepWallets ? getActiveWallets(current) : null);
        else store.resetToSample(today);
        replyState(200);
        return;
      }

      if (pathname === '/api/budgets' && method === 'PUT') {
        const body = await readBody(req);
        const state = store.read();
        const nextBudgets = normalizeBudgets({ ...state.budgets, ...body }, today);
        store.write({ ...state, budgets: nextBudgets });
        replyState(200);
        return;
      }

      if (pathname === '/api/wallets' && method === 'PUT') {
        const body = await readBody(req);
        const state = store.read();
        if (Array.isArray(body.wallets)) {
          if (body.wallets.length === 0) {
            sendJSON(res, 400, { error: 'Keep at least one active wallet.' });
            return;
          }
          const wallets = normalizeWallets(body.wallets);
          store.write({ ...state, wallets });
          replyState(200);
          return;
        }
        // Legacy fallback object `{ openingBalances: { cash: ... } }`
        const map = body.openingBalances || body;
        const wallets = getActiveWallets(state).map((w) => ({
          ...w,
          openingBalance: Number.isFinite(Number(map[w.id])) ? round2(map[w.id]) : w.openingBalance
        }));
        store.write({ ...state, wallets });
        replyState(200);
        return;
      }

      if (pathname === '/api/entries' && method === 'POST') {
        const body = await readBody(req);
        const state = store.read();
        const entry = validateEntry(body, today, getActiveWallets(state));
        store.write({
          ...state,
          meta: { ...state.meta, onboarded: true },
          entries: [entry, ...state.entries]
        });
        replyState(201, { entry });
        return;
      }

      const entryMatch = pathname.match(/^\/api\/entries\/([^/]+)$/);
      if (entryMatch) {
        const entryId = entryMatch[1];
        const state = store.read();
        const idx = state.entries.findIndex((e) => e.id === entryId);
        if (idx === -1) {
          sendJSON(res, 404, { error: 'Entry not found.' });
          return;
        }
        if (method === 'PUT') {
          const body = await readBody(req);
          const merged = validateEntry({ ...state.entries[idx], ...body, id: entryId, createdAt: state.entries[idx].createdAt }, today, getActiveWallets(state));
          const nextEntries = [...state.entries];
          nextEntries[idx] = merged;
          store.write({ ...state, entries: nextEntries });
          replyState(200, { entry: merged });
          return;
        }
        if (method === 'DELETE') {
          const removed = state.entries[idx];
          store.write({ ...state, entries: state.entries.filter((e) => e.id !== entryId) });
          replyState(200, { removed });
          return;
        }
      }

      const collectMatch = pathname.match(/^\/api\/entries\/([^/]+)\/collect$/);
      if (collectMatch && method === 'POST') {
        const entryId = collectMatch[1];
        const body = await readBody(req);
        const state = store.read();
        const idx = state.entries.findIndex((e) => e.id === entryId);
        if (idx === -1) {
          sendJSON(res, 404, { error: 'Entry not found.' });
          return;
        }
        const entry = state.entries[idx];
        const nextEntries = [...state.entries];
        nextEntries[idx] = {
          ...entry,
          splitCollected: true,
          splitCollectedWallet: cleanWalletId(body.wallet, entry.wallet),
          splitCollectedDate: today
        };
        store.write({ ...state, entries: nextEntries });
        replyState(200, { entry: nextEntries[idx] });
        return;
      }

      if (pathname === '/api/bills' && method === 'POST') {
        const body = await readBody(req);
        const title = String(body.title || '').trim();
        const amount = round2(body.amount);
        if (!title || !Number.isFinite(amount) || amount <= 0) {
          sendJSON(res, 400, { error: 'Enter a bill name and positive amount.' });
          return;
        }
        const state = store.read();
        const wallets = getActiveWallets(state);
        const bill = {
          id: generateId('bill'),
          title: title.slice(0, 100),
          amount,
          wallet: cleanWalletId(body.wallet, wallets[0]?.id || 'cash'),
          category: CATEGORIES.includes(body.category) ? body.category : 'Bills & load',
          dueDay: Math.max(1, Math.min(31, Number(body.dueDay) || 1)),
          lastPaidMonth: ''
        };
        store.write({ ...state, recurringBills: [...state.recurringBills, bill] });
        replyState(201, { bill });
        return;
      }

      const billPayMatch = pathname.match(/^\/api\/bills\/([^/]+)\/pay$/);
      if (billPayMatch && method === 'POST') {
        const billId = billPayMatch[1];
        const body = await readBody(req);
        const state = store.read();
        const idx = state.recurringBills.findIndex((b) => b.id === billId);
        if (idx === -1) {
          sendJSON(res, 404, { error: 'Bill not found.' });
          return;
        }
        const bill = state.recurringBills[idx];
        const currentMonth = monthKeyOf(today);
        const payWallet = cleanWalletId(body.wallet, bill.wallet);
        const nextBills = [...state.recurringBills];
        nextBills[idx] = { ...bill, lastPaidMonth: currentMonth };
        const entry = validateEntry({
          kind: 'expense',
          title: bill.title,
          amount: bill.amount,
          wallet: payWallet,
          category: bill.category || 'Bills & load',
          necessity: 'essential',
          date: today,
          note: `Recurring bill paid for ${currentMonth}`
        }, today, getActiveWallets(state));
        store.write({
          ...state,
          recurringBills: nextBills,
          entries: [entry, ...state.entries]
        });
        replyState(200, { bill: nextBills[idx], entry });
        return;
      }

      const billDeleteMatch = pathname.match(/^\/api\/bills\/([^/]+)$/);
      if (billDeleteMatch && method === 'DELETE') {
        const billId = billDeleteMatch[1];
        const state = store.read();
        store.write({
          ...state,
          recurringBills: state.recurringBills.filter((b) => b.id !== billId)
        });
        replyState(200);
        return;
      }

      if (pathname === '/api/skipped' && method === 'POST') {
        const body = await readBody(req);
        const title = String(body.title || '').trim() || 'Paused purchase';
        const amount = round2(body.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          sendJSON(res, 400, { error: 'Enter a price above zero to save a paused purchase.' });
          return;
        }
        const state = store.read();
        const wallets = getActiveWallets(state);
        const item = {
          id: generateId('skip'),
          title: title.slice(0, 100),
          amount,
          wallet: cleanWalletId(body.wallet, wallets[0]?.id || 'cash'),
          category: CATEGORIES.includes(body.category) ? body.category : 'Personal & treats',
          date: isValidISODate(body.date) ? body.date : today,
          note: String(body.note || 'Paused after checking budget impact').trim().slice(0, 200)
        };
        store.write({ ...state, skippedItems: [item, ...state.skippedItems] });
        replyState(201, { item });
        return;
      }

      const skipBuyMatch = pathname.match(/^\/api\/skipped\/([^/]+)\/buy$/);
      if (skipBuyMatch && method === 'POST') {
        const skipId = skipBuyMatch[1];
        const state = store.read();
        const item = state.skippedItems.find((s) => s.id === skipId);
        if (!item) {
          sendJSON(res, 404, { error: 'Paused item not found.' });
          return;
        }
        const entry = validateEntry({
          kind: 'expense',
          title: item.title,
          amount: item.amount,
          wallet: item.wallet,
          category: item.category,
          necessity: 'flexible',
          date: today,
          note: 'Bought later from paused list'
        }, today, getActiveWallets(state));
        store.write({
          ...state,
          skippedItems: state.skippedItems.filter((s) => s.id !== skipId),
          entries: [entry, ...state.entries]
        });
        replyState(200, { entry });
        return;
      }

      const skipDeleteMatch = pathname.match(/^\/api\/skipped\/([^/]+)$/);
      if (skipDeleteMatch && method === 'DELETE') {
        const skipId = skipDeleteMatch[1];
        const state = store.read();
        store.write({
          ...state,
          skippedItems: state.skippedItems.filter((s) => s.id !== skipId)
        });
        replyState(200);
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJSON(res, 404, { error: 'Unknown endpoint.' });
        return;
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const fullPath = resolve(PUBLIC_DIR, relPath);
      if (!fullPath.startsWith(resolve(PUBLIC_DIR))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      try {
        const content = await readFile(fullPath);
        const type = MIME[extname(fullPath).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
        res.end(content);
      } catch {
        const fallback = await readFile(join(PUBLIC_DIR, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(fallback);
      }
    } catch (err) {
      const status = err?.status || 500;
      sendJSON(res, status, { error: err?.message || 'Unexpected server error.' });
    }
  });

  return { server, store };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 4175;
  const { server } = createBulsaServer();
  server.listen(port, () => {
    console.log(`Bulsa running at http://localhost:${port}`);
  });
}
