import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createEmptyState, createFreshOnboardingState, createSampleState } from './seed.mjs';
import { todayLocalISO } from '../public/engine.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = join(__dirname, '..', 'data', 'bulsa.sqlite');

export function openStore(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const read = () => {
    const row = db.prepare('SELECT payload FROM app_state WHERE id = 1').get();
    if (!row) {
      const initial = createFreshOnboardingState(todayLocalISO());
      write(initial);
      return initial;
    }
    return JSON.parse(row.payload);
  };

  const write = (state) => {
    const next = {
      ...state,
      meta: {
        ...(state.meta || {}),
        updatedAt: new Date().toISOString()
      }
    };
    const payload = JSON.stringify(next);
    db.prepare(`
      INSERT INTO app_state (id, payload, updated_at)
      VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    `).run(payload, next.meta.updatedAt);
    return next;
  };

  const resetToOnboarding = (todayStr = todayLocalISO()) => write(createFreshOnboardingState(todayStr));
  const resetToSample = (todayStr = todayLocalISO()) => write(createSampleState(todayStr));
  const resetToEmpty = (todayStr = todayLocalISO(), wallets = null) => write(createEmptyState(todayStr, wallets));
  const close = () => db.close();

  read();

  return { read, write, resetToOnboarding, resetToSample, resetToEmpty, close, dbPath };
}
