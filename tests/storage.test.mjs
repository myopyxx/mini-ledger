import test from 'node:test';
import assert from 'node:assert/strict';
import { openStorage, normalizeSnapshot, StorageConflictError, StorageReadOnlyError,
  StorageValidationError } from '../js/storage.js';

let IDBFactory;
const idbLocations = process.env.MINI_LEDGER_TEST_IDB ? [process.env.MINI_LEDGER_TEST_IDB] : [
  new URL('../work/testdeps/node_modules/fake-indexeddb/build/esm/index.js', import.meta.url).href,
  new URL('../work/storage-test-deps/node_modules/fake-indexeddb/build/esm/index.js', import.meta.url).href,
];
for (const location of idbLocations) {
  try { ({ IDBFactory } = await import(location)); break; } catch { }
}

class MemoryStorage {
  constructor() { this.values = new Map(); this.deny = false; this.denySnapshots = false; }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) {
    if (this.deny || (this.denySnapshots && key.includes(':snapshot:'))) {
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    }
    this.values.set(key, String(value));
  }
  removeItem(key) { if (this.deny) throw new Error('Denied'); this.values.delete(key); }
}

function makeEnvironment({ indexedDB = null, localStorage = new MemoryStorage(),
  sessionStorage = new MemoryStorage(), locks = true } = {}) {
  const queues = new Map();
  return { indexedDB, localStorage, sessionStorage, crypto: globalThis.crypto,
    navigator: locks ? { locks: { request(name, options, action) {
      const result = (queues.get(name) || Promise.resolve()).then(action);
      queues.set(name, result.catch(() => {}));
      return result;
    } } } : {} };
}

function seed() {
  return {
    schemaVersion: 1,
    settings: { id: 'app', currency: 'RUB', currencyDigits: 2, timeZone: 'Europe/Moscow', theme: 'system' },
    baseBudgetMinor: 500000,
    accounts: [
      { id: 'card', name: 'Ozon Карта', kind: 'card', openingBalanceMinor: 500000, openingDate: '2026-11-01', sortOrder: 0 },
      { id: 'cash', name: 'Наличные', kind: 'cash', openingBalanceMinor: 10000, openingDate: '2026-11-01', sortOrder: 1 },
    ],
    categories: [{ id: 'food', name: 'Еда', kind: 'expense', sortOrder: 0 }],
    templates: [{ id: 'coffee', name: 'Кофе', kind: 'expense', amountMinor: 25000, accountId: 'card', categoryId: 'food', sortOrder: 0 }],
    operations: [{ id: 'op-1', kind: 'expense', amountMinor: 25000, date: '2026-11-28', accountId: 'card', categoryId: 'food', tags: ['Нужное'], note: 'Кофе' }],
    carrotDays: [{ date: '2026-11-27', allowanceMinor: 50000, status: 'earned', spentMinor: 10000 }],
    ozonCheckins: ['2026-11-28'],
    customProperty: { preserved: true },
  };
}

function change(snapshot, note) { const next = structuredClone(snapshot); next.operations[0].note = note; return next; }

test('full reset replaces durable data and removes recovery copy', async () => {
  const environment = makeEnvironment({ indexedDB: IDBFactory ? new IDBFactory() : null });
  const scope = '/storage-tests/full-reset/';
  const storage = await openStorage({ scope, environment });
  const initial = await storage.save(seed(), { expectedRevision: 0 });
  environment.localStorage.setItem(`mini-ledger:${scope}:recovery:v1`, 'old sensitive data');
  const fresh = seed(); fresh.operations = []; fresh.carrotDays = []; fresh.ozonCheckins = [];
  fresh.settings.onboardingComplete = false; fresh.baseBudgetMinor = 0;
  await storage.save(fresh, { expectedRevision: initial.revision, reset: true });
  assert.equal(environment.localStorage.getItem(`mini-ledger:${scope}:recovery:v1`), null);
  storage.close();
  const reopened = await openStorage({ scope, environment });
  const loaded = (await reopened.load()).data;
  assert.equal(loaded.settings.onboardingComplete, false); assert.equal(loaded.operations.length, 0);
  assert.equal(loaded.baseBudgetMinor, 0); reopened.close();
});

test('reset reports an error when durable storage cannot be updated', async () => {
  const environment = makeEnvironment();
  const storage = await openStorage({ scope: '/storage-tests/reset-quota/', environment });
  const initial = await storage.save(seed(), { expectedRevision: 0 });
  const fresh = seed(); fresh.operations = [];
  environment.localStorage.denySnapshots = true;
  await assert.rejects(storage.save(fresh, { expectedRevision: initial.revision, reset: true }), /сброс/);
  assert.equal((await storage.load()).data.operations.length, 1);
  storage.close();
});

test('normalization preserves legacy records, UUIDs, ordering and extension data', () => {
  const source = seed();
  const normalized = normalizeSnapshot(source);
  assert.deepEqual(normalized.operations, source.operations);
  assert.deepEqual(normalized.ozonCheckins, source.ozonCheckins);
  assert.deepEqual(normalized.carrotDays, source.carrotDays);
  assert.equal(normalized.settings.soundEnabled, true);
  assert.deepEqual(normalized.recurringOccurrences, []);
  assert.equal(normalized.customProperty.preserved, true);
  assert.equal(source.dataRevision, undefined);
});

test('session migration commits persistent localStorage before removing legacy data', async () => {
  const environment = makeEnvironment();
  const scope = '/storage-tests/local-migration/';
  const legacyKey = `mini-ledger:session:v1:${scope}`;
  environment.sessionStorage.setItem(legacyKey, JSON.stringify(seed()));
  const storage = await openStorage({ scope, environment });
  const loaded = await storage.load();
  assert.equal(loaded.status.mode, 'localStorage');
  assert.equal(loaded.status.persistent, true);
  assert.equal(loaded.data.operations[0].id, 'op-1');
  assert.deepEqual(loaded.data.ozonCheckins, ['2026-11-28']);
  assert.equal(environment.sessionStorage.getItem(legacyKey), null);
  storage.close();
  const reopened = await openStorage({ scope, environment });
  assert.deepEqual((await reopened.load()).data, loaded.data);
  reopened.close();
});

test('a stale writer cannot replace a newer fallback or its mirror', async () => {
  const environment = makeEnvironment();
  const scope = '/storage-tests/conflict/';
  const first = await openStorage({ scope, environment });
  const initial = await first.save(seed(), { expectedRevision: 0 });
  const second = await openStorage({ scope, environment });
  const old = await second.load();
  const latest = await first.save(change(initial.data, 'Новая запись'), { expectedRevision: initial.revision });
  const key = `mini-ledger:${scope}:snapshot:v1`;
  const durableBefore = environment.localStorage.getItem(key);
  await assert.rejects(second.save(change(old.data, 'Устаревшая запись'), { expectedRevision: old.revision }), StorageConflictError);
  assert.equal(environment.localStorage.getItem(key), durableBefore);
  assert.equal((await second.load()).revision, latest.revision);
  first.close(); second.close();
});

test('quota failure retains the previous durable copy and keeps new data only in explicit memory mode', async () => {
  const environment = makeEnvironment();
  const scope = '/storage-tests/quota/';
  const storage = await openStorage({ scope, environment });
  const initial = await storage.save(seed(), { expectedRevision: 0 });
  const durableKey = `mini-ledger:${scope}:snapshot:v1`;
  const previousRaw = environment.localStorage.getItem(durableKey);
  environment.localStorage.denySnapshots = true;
  const fallback = await storage.save(change(initial.data, 'Сохранено в сессии'), { expectedRevision: initial.revision });
  assert.equal(fallback.mode, 'memory');
  assert.equal(fallback.saved, false);
  assert.equal(fallback.status.persistent, false);
  assert.equal(environment.localStorage.getItem(durableKey), previousRaw);
  assert.equal(environment.sessionStorage.getItem(`mini-ledger:session:v1:${scope}`), null);
  assert.equal((await storage.load()).data.operations[0].note, 'Сохранено в сессии');
  storage.close();
  environment.localStorage.denySnapshots = false;
  const reopened = await openStorage({ scope, environment });
  const recovered = await reopened.load();
  assert.equal(recovered.data.operations[0].note, 'Кофе');
  assert.equal(recovered.status.persistent, true);
  assert.equal(environment.sessionStorage.getItem(`mini-ledger:session:v1:${scope}`), null);
  reopened.close();
});

test('unavailable persistent storage uses memory and never writes sessionStorage', async () => {
  const environment = makeEnvironment();
  environment.localStorage.deny = true;
  environment.sessionStorage.deny = true;
  const storage = await openStorage({ scope: '/storage-tests/memory/', environment });
  const result = await storage.save(seed(), { expectedRevision: 0 });
  assert.equal(result.saved, false);
  assert.equal(result.mode, 'memory');
  assert.equal(result.status.persistent, false);
  assert.equal((await storage.load()).data.operations.length, 1);
  assert.equal(environment.sessionStorage.values.size, 0);
  storage.close();
});

test('failed legacy migration preserves the original session bytes until a durable commit', async () => {
  const environment = makeEnvironment();
  environment.localStorage.denySnapshots = true;
  const scope = '/storage-tests/migration-failure/';
  const key = `mini-ledger:session:v1:${scope}`;
  const legacy = JSON.stringify(seed());
  environment.sessionStorage.setItem(key, legacy);
  const storage = await openStorage({ scope, environment });
  assert.equal(storage.getStatus().mode, 'memory');
  assert.equal(environment.sessionStorage.getItem(key), legacy);
  const loaded = await storage.load();
  assert.equal(loaded.data.operations[0].id, 'op-1');
  const result = await storage.save(change(loaded.data, 'Только в памяти'), { expectedRevision: loaded.revision });
  assert.equal(result.saved, false);
  assert.equal(environment.sessionStorage.getItem(key), legacy);
  storage.close();
});

test('fallback without Web Locks permits only one writer until its lease is released', async () => {
  const environment = makeEnvironment({ locks: false });
  const scope = '/storage-tests/lease/';
  const first = await openStorage({ scope, environment });
  const saved = await first.save(seed(), { expectedRevision: 0 });
  const second = await openStorage({ scope, environment });
  assert.equal(second.getStatus().readOnly, true);
  await assert.rejects(second.save(change(saved.data, 'Нельзя'), { expectedRevision: saved.revision }), StorageReadOnlyError);
  first.close();
  const loaded = await second.load();
  assert.equal(loaded.status.readOnly, false);
  assert.equal((await second.save(change(loaded.data, 'Теперь можно'), { expectedRevision: loaded.revision })).saved, true);
  second.close();
});

test('validation rejects broken references and currency relabeling without mutating durable data', async () => {
  const environment = makeEnvironment();
  const scope = '/storage-tests/validation/';
  const storage = await openStorage({ scope, environment });
  const saved = await storage.save(seed(), { expectedRevision: 0 });
  const broken = change(saved.data, 'Не сохранять'); broken.operations[0].accountId = 'missing';
  await assert.rejects(storage.save(broken, { expectedRevision: saved.revision }), StorageValidationError);
  const currency = structuredClone(saved.data); currency.settings.currency = 'USD';
  await assert.rejects(storage.save(currency, { expectedRevision: saved.revision }), StorageValidationError);
  assert.equal((await storage.load()).revision, saved.revision);
  assert.equal((await storage.load()).data.operations[0].note, 'Кофе');
  storage.close();
});

test('malformed legacy data remains untouched', async () => {
  const environment = makeEnvironment();
  const scope = '/storage-tests/invalid-legacy/';
  const key = `mini-ledger:session:v1:${scope}`;
  environment.sessionStorage.setItem(key, '{broken-json');
  const storage = await openStorage({ scope, environment });
  assert.equal((await storage.load()).data, null);
  assert.equal(environment.sessionStorage.getItem(key), '{broken-json');
  storage.close();
});

test('IndexedDB migrates session once and persists every store across reopening', { skip: !IDBFactory }, async () => {
  const environment = makeEnvironment({ indexedDB: new IDBFactory() });
  const scope = '/storage-tests/idb-migration/';
  const key = `mini-ledger:session:v1:${scope}`;
  environment.sessionStorage.setItem(key, JSON.stringify(seed()));
  const storage = await openStorage({ scope, environment });
  const first = await storage.load();
  assert.equal(first.status.mode, 'indexeddb');
  assert.equal(first.status.backupAvailable, true);
  assert.equal(environment.sessionStorage.getItem(key), null);
  const expected = first.data;
  const opened = await new Promise((resolve, reject) => {
    const request = environment.indexedDB.open(`mini-ledger:${scope}`);
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  for (const name of ['operations', 'accounts', 'categories', 'templates', 'recurringRules', 'goals',
    'goalEntries', 'recurringOccurrences', 'cyclePolicies', 'cycles', 'categoryBudgets', 'dailyRewards', 'ozonCheckins', 'settings', 'meta']) {
    assert.equal(opened.objectStoreNames.contains(name), true, name);
  }
  const transaction = opened.transaction('operations', 'readonly');
  assert.equal(transaction.objectStore('operations').index('occurrenceId').unique, true);
  opened.close(); storage.close();
  const reopened = await openStorage({ scope, environment });
  assert.deepEqual((await reopened.load()).data, expected);
  reopened.close();
});

test('IndexedDB compare-and-swap rejects stale tabs without changing the backup', { skip: !IDBFactory }, async () => {
  const environment = makeEnvironment({ indexedDB: new IDBFactory() });
  const scope = '/storage-tests/idb-conflict/';
  const first = await openStorage({ scope, environment });
  const saved = await first.save(seed(), { expectedRevision: 0 });
  const second = await openStorage({ scope, environment });
  const old = await second.load();
  const latest = await first.save(change(saved.data, 'Современная версия'), { expectedRevision: saved.revision });
  const key = `mini-ledger:${scope}:snapshot:v1`;
  const mirror = environment.localStorage.getItem(key);
  await assert.rejects(second.save(change(old.data, 'Старая версия'), { expectedRevision: old.revision }), StorageConflictError);
  assert.equal(environment.localStorage.getItem(key), mirror);
  assert.equal((await second.load()).revision, latest.revision);
  first.close(); second.close();
});

test('mirror quota does not undo a successful IndexedDB commit', { skip: !IDBFactory }, async () => {
  const environment = makeEnvironment({ indexedDB: new IDBFactory() });
  const storage = await openStorage({ scope: '/storage-tests/idb-mirror-quota/', environment });
  environment.localStorage.denySnapshots = true;
  const saved = await storage.save(seed(), { expectedRevision: 0 });
  assert.equal(saved.saved, true); assert.equal(saved.mode, 'indexeddb');
  assert.equal(saved.status.backupAvailable, false);
  assert.equal((await storage.load()).data.operations[0].id, 'op-1');
  storage.close();
});

test('failed IndexedDB writes use localStorage and recover to IndexedDB on reopen', { skip: !IDBFactory }, async () => {
  const actual = new IDBFactory();
  let failWrites = false;
  const factory = { open(...args) {
    const request = actual.open(...args);
    request.addEventListener('success', () => {
      const db = request.result;
      const transaction = db.transaction.bind(db);
      db.transaction = (names, mode, ...other) => {
        if (mode === 'readwrite' && failWrites) throw new DOMException('Quota', 'QuotaExceededError');
        return transaction(names, mode, ...other);
      };
    });
    return request;
  } };
  const environment = makeEnvironment({ indexedDB: factory });
  const scope = '/storage-tests/idb-write-failure/';
  const storage = await openStorage({ scope, environment });
  const saved = await storage.save(seed(), { expectedRevision: 0 });
  failWrites = true;
  const fallback = await storage.save(change(saved.data, 'После отказа IDB'), { expectedRevision: saved.revision });
  assert.equal(fallback.mode, 'localStorage'); assert.equal(fallback.saved, true);
  storage.close(); failWrites = false;
  const reopened = await openStorage({ scope, environment });
  const recovered = await reopened.load();
  assert.equal(recovered.status.mode, 'indexeddb');
  assert.equal(recovered.data.operations[0].note, 'После отказа IDB');
  reopened.close();
});

test('dependent unique links can be reassigned atomically without a temporary duplicate', { skip: !IDBFactory }, async () => {
  const environment = makeEnvironment({ indexedDB: new IDBFactory() });
  const storage = await openStorage({ scope: '/storage-tests/idb-unique-links/', environment });
  const source = seed();
  source.recurringRules = [{ id: 'bill', name: 'Связь', amountMinor: 25000, accountId: 'card', categoryId: 'food', status: 'active' }];
  source.operations[0].occurrenceId = 'bill-1';
  source.operations.push({ ...source.operations[0], id: 'op-2', occurrenceId: 'bill-2' });
  source.recurringOccurrences = [
    { id: 'bill-1', ruleId: 'bill', dueDate: '2026-11-28', amountMinor: 25000, accountId: 'card', categoryId: 'food', status: 'paid', paidOperationId: 'op-1' },
    { id: 'bill-2', ruleId: 'bill', dueDate: '2026-11-29', amountMinor: 25000, accountId: 'card', categoryId: 'food', status: 'paid', paidOperationId: 'op-2' },
  ];
  const saved = await storage.save(source, { expectedRevision: 0 });
  const changed = structuredClone(saved.data);
  [changed.operations[0].occurrenceId, changed.operations[1].occurrenceId] = ['bill-2', 'bill-1'];
  [changed.recurringOccurrences[0].paidOperationId, changed.recurringOccurrences[1].paidOperationId] = ['op-2', 'op-1'];
  const updated = await storage.save(changed, { expectedRevision: saved.revision });
  assert.equal(updated.mode, 'indexeddb');
  assert.equal((await storage.load()).data.operations[0].occurrenceId, 'bill-2');
  storage.close();
});
