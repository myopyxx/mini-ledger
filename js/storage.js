export const DB_VERSION = 1;
export const SCHEMA_VERSION = 1;

const DEFAULT_SCOPE = new URL('../', import.meta.url).pathname;
const ENTITY_STORES = [
  ['operations', 'operations', 'id'],
  ['accounts', 'accounts', 'id'],
  ['categories', 'categories', 'id'],
  ['templates', 'templates', 'id'],
  ['recurringRules', 'recurringRules', 'id'],
  ['goals', 'goals', 'id'],
  ['goalEntries', 'goalEntries', 'id'],
  ['recurringOccurrences', 'recurringOccurrences', 'id'],
  ['cyclePolicies', 'cyclePolicies', 'id'],
  ['cycles', 'cycles', 'id'],
  ['categoryBudgets', 'categoryBudgets', 'id'],
  ['dailyRewards', 'carrotDays', 'date'],
  ['ozonCheckins', 'ozonCheckins', 'date'],
];
const STORE_NAMES = [...ENTITY_STORES.map(([store]) => store), 'settings', 'meta'];
const INDEXES = {
  operations: [['date', 'date'], ['kindDate', ['kind', 'date']], ['accountId', 'accountId'],
    ['toAccountId', 'toAccountId'], ['categoryId', 'categoryId'], ['cycleId', 'cycleId'],
    ['tags', 'tags', { multiEntry: true }], ['occurrenceId', 'occurrenceId', { unique: true }]],
  accounts: [['sortOrder', 'sortOrder'], ['kind', 'kind']],
  categories: [['kindSortOrder', ['kind', 'sortOrder']]],
  templates: [['sortOrder', 'sortOrder'], ['categoryId', 'categoryId']],
  recurringRules: [['status', 'status'], ['accountId', 'accountId'], ['categoryId', 'categoryId']],
  goals: [['sortOrder', 'sortOrder'], ['targetDate', 'targetDate'], ['accountId', 'accountId']],
  goalEntries: [['goalId', 'goalId'], ['accountId', 'accountId'], ['cycleId', 'cycleId'], ['date', 'date']],
  recurringOccurrences: [['ruleDate', ['ruleId', 'dueDate'], { unique: true }],
    ['statusDate', ['status', 'dueDate']], ['paidOperationId', 'paidOperationId', { unique: true }]],
  cyclePolicies: [['effectiveFrom', 'effectiveFrom', { unique: true }]],
  cycles: [['startDate', 'startDate', { unique: true }],
    ['policyStart', ['policyId', 'startDate'], { unique: true }], ['endExclusive', 'endExclusive']],
  categoryBudgets: [['policyCategory', ['policyId', 'categoryId'], { unique: true }]],
};
const DATE_FIELDS = new Set(['date', 'dueDate', 'openingDate', 'anchorDate', 'startDate',
  'endDate', 'endExclusive', 'targetDate', 'effectiveFrom']);

export class StorageConflictError extends Error {
  constructor(actualRevision) {
    super('Данные изменились в другой вкладке. Перечитайте их перед сохранением.');
    this.name = 'StorageConflictError';
    this.actualRevision = actualRevision;
  }
}

export class StorageValidationError extends Error {
  constructor(message) { super(message); this.name = 'StorageValidationError'; }
}

export class StorageReadOnlyError extends Error {
  constructor(message) { super(message); this.name = 'StorageReadOnlyError'; }
}

function copy(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  const [year, month, day] = value.split('-').map(Number);
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() === year
    && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
}

function assert(condition, message) {
  if (!condition) throw new StorageValidationError(message);
}

function inspectValues(value, path = 'data') {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (key.endsWith('Minor') && child !== null && child !== undefined) {
      assert(Number.isSafeInteger(child), `${path}.${key}: сумма должна быть безопасным целым числом.`);
    }
    if (DATE_FIELDS.has(key) && child !== null && child !== undefined) {
      assert(validDate(child), `${path}.${key}: неверная календарная дата.`);
    }
    if (child && typeof child === 'object') inspectValues(child, `${path}.${key}`);
  }
}

function unique(records, field, label) {
  const values = new Set();
  for (const record of records) {
    const value = typeof record === 'string' ? record : record[field];
    assert(typeof value === 'string' && value.length > 0, `${label}: отсутствует ${field}.`);
    assert(!values.has(value), `${label}: повторяется ${field} ${value}.`);
    values.add(value);
  }
  return values;
}

function requireReference(value, ids, label, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return;
  assert(typeof value === 'string' && ids.has(value), `${label}: ссылка не найдена.`);
}

function checkUniqueIndexes(name, records) {
  for (const [, fields, options] of INDEXES[name] || []) {
    if (!options?.unique) continue;
    const keys = new Set();
    for (const record of records) {
      const parts = (Array.isArray(fields) ? fields : [fields]).map((field) => record[field]);
      if (parts.some((value) => value === null || value === undefined)) continue;
      const key = JSON.stringify(parts);
      assert(!keys.has(key), `${name}: повторяется уникальная связь ${fields}.`);
      keys.add(key);
    }
  }
}

/** Preserve the Stage 2 snapshot shape while adding every persistent entity. */
export function normalizeSnapshot(input) {
  assert(input && typeof input === 'object' && !Array.isArray(input), 'Неверный формат базы.');
  let data;
  try { data = copy(input); } catch { throw new StorageValidationError('База должна содержать только JSON-данные.'); }
  assert(data.schemaVersion === undefined || data.schemaVersion === SCHEMA_VERSION,
    'Этот формат базы пока не поддерживается. Обновите приложение.');
  data.schemaVersion = SCHEMA_VERSION;
  assert(data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings), 'Нет настроек базы.');
  data.settings.id = 'app';
  assert(/^[A-Z]{3}$/.test(data.settings.currency || ''), 'Неверная валюта базы.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: data.settings.timeZone || 'Europe/Moscow' }).format();
  } catch { throw new StorageValidationError('Неверный часовой пояс.'); }
  if (!data.settings.timeZone) data.settings.timeZone = 'Europe/Moscow';
  if (typeof data.settings.ozonCheckinEnabled !== 'boolean') data.settings.ozonCheckinEnabled = true;
  if (typeof data.settings.soundEnabled !== 'boolean') data.settings.soundEnabled = true;
  data.baseBudgetMinor ??= 0;
  assert(Number.isSafeInteger(data.baseBudgetMinor) && data.baseBudgetMinor >= 0, 'Неверный бюджет.');
  data.dataRevision ??= 0;
  assert(Number.isSafeInteger(data.dataRevision) && data.dataRevision >= 0, 'Неверная версия данных.');
  if (!data.carrotDays && Array.isArray(data.dailyRewards)) {
    data.carrotDays = data.dailyRewards;
    delete data.dailyRewards;
  }
  for (const [, property] of ENTITY_STORES) {
    data[property] ??= [];
    assert(Array.isArray(data[property]), `${property}: ожидается список.`);
  }
  data.meta ??= {};
  assert(data.meta && typeof data.meta === 'object' && !Array.isArray(data.meta), 'Неверные метаданные.');
  inspectValues(data);
  const ids = new Map();
  for (const [store, property, key] of ENTITY_STORES) {
    for (const record of data[property]) {
      assert(record && (typeof record === 'object' || (store === 'ozonCheckins' && typeof record === 'string')),
        `${property}: неверная запись.`);
      if (store === 'ozonCheckins') assert(validDate(typeof record === 'string' ? record : record.date), 'Неверная дата Ozon check-in.');
      if (key === 'date') assert(validDate(typeof record === 'string' ? record : record.date), `${property}: неверная дата.`);
    }
    ids.set(store, unique(data[property], key, property));
    checkUniqueIndexes(store, data[property]);
  }
  const accountIds = ids.get('accounts');
  const categoryIds = ids.get('categories');
  const operationIds = ids.get('operations');
  const occurrenceIds = ids.get('recurringOccurrences');
  const goalEntryIds = ids.get('goalEntries');
  const usedOccurrences = new Set();
  const paidOperations = new Set();
  for (const account of data.accounts) {
    assert(Number.isSafeInteger(account.openingBalanceMinor), 'Неверный начальный остаток счёта.');
    assert(validDate(account.openingDate), 'Неверная начальная дата счёта.');
  }
  for (const operation of data.operations) {
    assert(operation.excludeFromDailyLimit===undefined || typeof operation.excludeFromDailyLimit==='boolean', 'Неверный флаг дневного лимита.');
    assert(['expense', 'income', 'transfer'].includes(operation.kind), 'Неверный тип операции.');
    assert(Number.isSafeInteger(operation.amountMinor) && operation.amountMinor >= 0, 'Неверная сумма операции.');
    assert(validDate(operation.date), 'Операции нужна корректная дата.');
    requireReference(operation.accountId, accountIds, 'Счёт операции');
    requireReference(operation.categoryId, categoryIds, 'Категория операции', true);
    if (operation.kind === 'transfer') {
      requireReference(operation.toAccountId, accountIds, 'Счёт назначения');
      assert(operation.toAccountId !== operation.accountId && operation.amountMinor > 0,
        'Перевод требует разные счета и положительную сумму.');
    }
    for (const key of ['occurrenceId', 'goalEntryId']) {
      if (operation[key] === null || operation[key] === '') delete operation[key];
    }
    if (operation.occurrenceId) {
      requireReference(operation.occurrenceId, occurrenceIds, 'Регулярный платёж');
      assert(operation.kind === 'expense' && !usedOccurrences.has(operation.occurrenceId), 'Регулярный платёж оплачен повторно.');
      usedOccurrences.add(operation.occurrenceId);
      const occurrence = data.recurringOccurrences.find((row) => row.id === operation.occurrenceId);
      assert(occurrence.status === 'paid' && occurrence.paidOperationId === operation.id,
        'Оплата и резерв регулярного платежа должны сохраняться вместе.');
    }
    if (operation.goalEntryId) requireReference(operation.goalEntryId, goalEntryIds, 'Взнос в цель');
    if (operation.cycleId) requireReference(operation.cycleId, ids.get('cycles'), 'Цикл операции');
  }
  for (const template of data.templates) {
    assert(template.mode===undefined || ['instant','ask-amount'].includes(template.mode), 'Неверный режим шаблона.');
    assert(template.recentAmounts===undefined || (Array.isArray(template.recentAmounts)&&template.recentAmounts.length<=4&&template.recentAmounts.every(v=>Number.isSafeInteger(v)&&v>0)), 'Неверные последние цены.');
    assert(['expense', 'income', 'transfer'].includes(template.kind), 'Неверный тип шаблона.');
    requireReference(template.accountId, accountIds, 'Счёт шаблона');
    requireReference(template.categoryId, categoryIds, 'Категория шаблона', true);
    assert(Number.isSafeInteger(template.amountMinor) && template.amountMinor >= 0, 'Неверная сумма шаблона.');
    if (template.kind === 'transfer') {
      requireReference(template.toAccountId, accountIds, 'Назначение шаблона');
      assert(template.toAccountId !== template.accountId && template.amountMinor > 0, 'Неверный шаблон перевода.');
    }
  }
  for (const rule of data.recurringRules) {
    requireReference(rule.accountId, accountIds, 'Счёт регулярного платежа');
    requireReference(rule.categoryId, categoryIds, 'Категория регулярного платежа', true);
    assert(Number.isSafeInteger(rule.amountMinor) && rule.amountMinor >= 0, 'Неверная сумма регулярного платежа.');
  }
  for (const occurrence of data.recurringOccurrences) {
    requireReference(occurrence.ruleId, ids.get('recurringRules'), 'Правило регулярного платежа');
    requireReference(occurrence.accountId, accountIds, 'Счёт списания');
    requireReference(occurrence.categoryId, categoryIds, 'Категория списания', true);
    if (occurrence.paidOperationId === null || occurrence.paidOperationId === '') delete occurrence.paidOperationId;
    if (occurrence.status === 'paid') {
      requireReference(occurrence.paidOperationId, operationIds, 'Оплата регулярного платежа');
      assert(!paidOperations.has(occurrence.paidOperationId), 'Одна операция не может оплачивать два регулярных платежа.');
      paidOperations.add(occurrence.paidOperationId);
      const operation = data.operations.find((row) => row.id === occurrence.paidOperationId);
      assert(operation.kind === 'expense' && operation.occurrenceId === occurrence.id,
        'Нет обратной связи оплаты регулярного платежа.');
    }
  }
  for (const goal of data.goals) {
    requireReference(goal.accountId, accountIds, 'Счёт цели');
    assert(Number.isSafeInteger(goal.targetMinor) && goal.targetMinor > 0, 'Неверная сумма цели.');
    assert(Number.isSafeInteger(goal.initialSavedMinor ?? 0) && (goal.initialSavedMinor ?? 0) >= 0,
      'Неверное исходное накопление цели.');
  }
  for (const entry of data.goalEntries) {
    requireReference(entry.goalId, ids.get('goals'), 'Цель взноса');
    requireReference(entry.accountId, accountIds, 'Счёт взноса');
    if (entry.cycleId) requireReference(entry.cycleId, ids.get('cycles'), 'Цикл взноса');
    assert(Number.isSafeInteger(entry.amountMinor) && entry.amountMinor > 0, 'Взнос должен быть положительным.');
  }
  for (const cycle of data.cycles) requireReference(cycle.policyId, ids.get('cyclePolicies'), 'Политика цикла');
  for (const budget of data.categoryBudgets) {
    requireReference(budget.policyId, ids.get('cyclePolicies'), 'Политика лимита');
    requireReference(budget.categoryId, categoryIds, 'Категория лимита');
    assert(Number.isSafeInteger(budget.limitMinor) && budget.limitMinor >= 0, 'Неверный лимит категории.');
  }
  return data;
}

function encodeStores(data) {
  const stores = {};
  const order = {};
  const root = copy(data);
  for (const [store, property, key] of ENTITY_STORES) {
    stores[store] = data[property].map((row) => store === 'ozonCheckins'
      ? { date: typeof row === 'string' ? row : row.date, _snapshotValue: copy(row) } : copy(row));
    order[store] = stores[store].map((row) => row[key]);
    delete root[property];
  }
  delete root.settings;
  delete root.meta;
  stores.settings = [copy(data.settings)];
  stores.meta = Object.entries(data.meta).filter(([key]) => !['_root', '_order', '_userMeta'].includes(key))
    .map(([key, value]) => ({ key, value: copy(value) }));
  stores.meta.push({ key: '_root', value: root }, { key: '_order', value: order }, { key: '_userMeta', value: copy(data.meta) },
    { key: 'schemaVersion', value: SCHEMA_VERSION }, { key: 'dataRevision', value: data.dataRevision });
  return stores;
}

function decodeStores(stores) {
  const meta = Object.fromEntries((stores.meta || []).map(({ key, value }) => [key, value]));
  const settings = stores.settings?.find((row) => row.id === 'app');
  if (!settings) return null;
  const data = { ...(meta._root || {}), settings, meta: copy(meta._userMeta || {}) };
  for (const [key, value] of Object.entries(meta)) {
    if (!key.startsWith('_')) data.meta[key] = value;
  }
  for (const [store, property, key] of ENTITY_STORES) {
    const rows = stores[store] || [];
    const remaining = new Map(rows.map((row) => [row[key], row]));
    const ordered = [];
    for (const id of meta._order?.[store] || []) {
      if (remaining.has(id)) { ordered.push(remaining.get(id)); remaining.delete(id); }
    }
    ordered.push(...remaining.values());
    data[property] = ordered.map((row) => store === 'ozonCheckins' && '_snapshotValue' in row
      ? row._snapshotValue : row._snapshotString ? row.date : row);
  }
  data.schemaVersion ??= meta.schemaVersion || SCHEMA_VERSION;
  data.dataRevision = meta.dataRevision || 0;
  return normalizeSnapshot(data);
}

function upgradeDatabase(db, transaction) {
  for (const [name, , keyPath] of ENTITY_STORES) {
    const store = db.objectStoreNames.contains(name)
      ? transaction.objectStore(name) : db.createObjectStore(name, { keyPath });
    for (const [index, path, options] of INDEXES[name] || []) {
      if (!store.indexNames.contains(index)) store.createIndex(index, path, options);
    }
  }
  if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
}

function openDatabase(factory, name) {
  return new Promise((resolve, reject) => {
    if (!factory) { reject(new Error('IndexedDB unavailable')); return; }
    let settled = false;
    const request = factory.open(name, DB_VERSION);
    const finish = (value, error) => {
      if (settled) { value?.close(); return; }
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(value);
    };
    const timer = setTimeout(() => {
      const error = new Error('IndexedDB open timeout'); error.name = 'StorageBlockedError';
      finish(null, error);
    }, 2500);
    request.onupgradeneeded = () => {
      if (settled) request.transaction.abort();
      else upgradeDatabase(request.result, request.transaction);
    };
    request.onsuccess = () => finish(request.result);
    request.onerror = () => finish(null, request.error || new Error('IndexedDB open failed'));
    request.onblocked = () => {
      const error = new Error('IndexedDB upgrade blocked'); error.name = 'StorageBlockedError';
      finish(null, error);
    };
  });
}

function readDatabase(db) {
  return new Promise((resolve, reject) => {
    let result = {};
    let transaction;
    try {
      transaction = db.transaction(STORE_NAMES, 'readonly');
      for (const name of STORE_NAMES) {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => { result[name] = request.result; };
      }
    } catch (error) { reject(error); return; }
    transaction.oncomplete = () => {
      try { resolve(decodeStores(result)); } catch (error) { reject(error); }
      result = {};
    };
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB read failed'));
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB read aborted'));
  });
}

function writeDatabase(db, data, expectedRevision, previous) {
  const nextStores = encodeStores(data);
  const previousStores = previous ? encodeStores(previous) : {};
  return new Promise((resolve, reject) => {
    let conflict = null;
    let transaction;
    try {
      transaction = db.transaction(STORE_NAMES, 'readwrite');
      const request = transaction.objectStore('meta').get('dataRevision');
      request.onsuccess = () => {
        const actual = request.result?.value || 0;
        if (actual !== expectedRevision) {
          conflict = new StorageConflictError(actual);
          transaction.abort();
          return;
        }
        try {
          for (const name of STORE_NAMES) {
            const store = transaction.objectStore(name);
            const key = name === 'meta' ? 'key' : name === 'settings' ? 'id'
              : ENTITY_STORES.find(([storeName]) => storeName === name)[2];
            const oldRows = new Map((previousStores[name] || []).map((row) => [row[key], row]));
            const newRows = new Map(nextStores[name].map((row) => [row[key], row]));
            if (!previous) store.clear();
            for (const id of oldRows.keys()) if (!newRows.has(id)) store.delete(id);
            const changed = [...newRows].filter(([id, row]) => JSON.stringify(row) !== JSON.stringify(oldRows.get(id)));
            // Release old unique references before assigning them to another row.
            if ((INDEXES[name] || []).some(([, , options]) => options?.unique)) {
              for (const [id] of changed) if (oldRows.has(id)) store.delete(id);
            }
            for (const [, row] of changed) store.put(row);
          }
        } catch (error) { conflict = error; transaction.abort(); }
      };
    } catch (error) { reject(error); return; }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(conflict || transaction.error || new Error('IndexedDB write failed'));
    transaction.onabort = () => reject(conflict || transaction.error || new Error('IndexedDB write aborted'));
  });
}

function getCapability(environment, name) {
  try { return environment[name]; } catch { return null; }
}

function parseEnvelope(raw) {
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (value.format !== 'mini-ledger-snapshot' || value.schemaVersion !== SCHEMA_VERSION) {
    throw new StorageValidationError('Неподдерживаемый формат локальной копии.');
  }
  const data = normalizeSnapshot(value.data);
  assert(value.revision === data.dataRevision, 'Повреждена версия локальной копии.');
  return { ...value, data };
}

export function hasMoney(data) {
  return data && (data.operations.length > 0 || data.goalEntries.length > 0
    || data.goals.some((goal) => goal.initialSavedMinor > 0)
    || data.accounts.some((account) => account.openingBalanceMinor !== 0));
}

class LedgerStorage {
  constructor(options) {
    this.environment = options.environment || globalThis;
    this.scope = options.scope || DEFAULT_SCOPE;
    this.namespace = `mini-ledger:${this.scope}`;
    this.dbName = this.namespace;
    this.snapshotKey = `${this.namespace}:snapshot:v1`;
    this.recoveryKey = `${this.namespace}:recovery:v1`;
    this.leaseKey = `${this.namespace}:writer`;
    this.legacyKey = `mini-ledger:session:v1:${this.scope}`;
    this.lockName = `${this.namespace}:write`;
    this.local = getCapability(this.environment, 'localStorage');
    this.session = getCapability(this.environment, 'sessionStorage');
    this.factory = getCapability(this.environment, 'indexedDB');
    this.navigator = getCapability(this.environment, 'navigator') || {};
    this.clock = options.clock || Date.now;
    this.writerId = this.environment.crypto?.randomUUID?.() || `${this.clock()}-${Math.random()}`;
    this.db = null;
    this.snapshot = null;
    this.revision = 0;
    this.mode = 'memory';
    this.readOnly = false;
    this.hardReadOnly = false;
    this.backupAvailable = false;
    this.lastBackupAt = null;
    this.lastSavedAt = null;
    this.issue = null;
    this.listeners = new Set();
    this.cleanups = [];
    this.queue = Promise.resolve();
    this.closed = false;
    this.remoteRevision = 0;
    this.legacyPending = false;
    if (typeof options.onChange === 'function') this.listeners.add(options.onChange);
  }

  async initialize() {
    let primary = null;
    let mirror = null;
    try {
      this.db = await openDatabase(this.factory, this.dbName);
      this.db.onversionchange = () => {
        this.db?.close(); this.db = null; this.readOnly = true;
        this.hardReadOnly = true;
        this.issue = 'База обновлена в другой вкладке. Перезагрузите приложение.';
        this.emit('status');
      };
      primary = await readDatabase(this.db);
      this.mode = 'indexeddb';
    } catch (error) {
      this.db?.close(); this.db = null;
      if (error.name === 'VersionError' || error.name === 'StorageBlockedError') {
        this.readOnly = true;
        this.hardReadOnly = true;
        this.issue = 'База занята или создана более новой версией. Закройте другие вкладки и обновите приложение.';
      } else if (error instanceof StorageValidationError) {
        this.readOnly = true;
        this.hardReadOnly = true;
        this.issue = 'Обнаружена проблема в базе. Исходные данные сохранены; доступна локальная копия.';
      }
    }
    try { mirror = parseEnvelope(this.local?.getItem(this.snapshotKey)); }
    catch { this.issue ||= 'Локальная копия повреждена и не была перезаписана.'; }
    this.backupAvailable = Boolean(mirror);
    this.lastBackupAt = mirror?.updatedAt || null;
    if (!this.db) this.mode = this.canUse(this.local) ? 'localStorage' : 'memory';
    this.snapshot = primary;
    this.revision = primary?.dataRevision || 0;
    if (mirror && (!primary || mirror.revision > this.revision)) {
      this.snapshot = mirror.data;
      this.revision = mirror.revision;
      if (this.db && !this.readOnly) {
        try { await writeDatabase(this.db, this.snapshot, primary?.dataRevision || 0, primary); }
        catch (error) {
          if (error instanceof StorageConflictError) {
            this.snapshot = await readDatabase(this.db);
            this.revision = this.snapshot?.dataRevision || 0;
          } else { this.db.close(); this.db = null; this.mode = 'localStorage'; }
        }
      }
    }
    this.setupNotifications();
    {
      const migrated = this.readLegacy();
      if (migrated && (!this.snapshot || migrated.dataRevision > this.revision)) {
        this.legacyPending = true;
        if (!this.readOnly) {
          try { await this.commit(migrated, this.revision, { minimumRevision: migrated.dataRevision }); }
          catch (error) {
            if (error instanceof StorageConflictError && this.db) {
              this.snapshot = await readDatabase(this.db);
              this.revision = this.snapshot?.dataRevision || 0;
            } else { this.snapshot = migrated; this.revision = migrated.dataRevision; }
          }
        } else { this.snapshot = migrated; this.revision = migrated.dataRevision; }
      }
    }
    if (this.mode === 'localStorage' && !this.readOnly && !this.navigator.locks?.request) await this.claimLease();
    if (this.snapshot && this.db && (!mirror || mirror.revision < this.revision)) this.writeMirror(this.snapshot);
    return this;
  }

  canUse(storage) {
    if (!storage) return false;
    const key = `${this.namespace}:availability:${this.writerId}`;
    try { storage.setItem(key, '1'); storage.removeItem(key); return true; } catch { return false; }
  }

  readLegacy() {
    try {
      const raw = this.session?.getItem(this.legacyKey);
      if (!raw) return null;
      return normalizeSnapshot(JSON.parse(raw));
    } catch {
      this.issue ||= 'Старая сессия не прочитана. Она сохранена без изменений.';
      return null;
    }
  }

  setupNotifications() {
    const receive = (message) => {
      if (message?.writerId === this.writerId || !Number.isSafeInteger(message?.revision)) return;
      if (message.revision > this.revision && message.revision > this.remoteRevision) {
        this.remoteRevision = message.revision;
        this.emit('external-change', { revision: message.revision });
      }
    };
    const Channel = getCapability(this.environment, 'BroadcastChannel');
    if (Channel) {
      try {
        this.channel = new Channel(`${this.namespace}:changes`);
        this.channel.onmessage = (event) => receive(event.data);
        this.cleanups.push(() => this.channel.close());
      } catch { this.channel = null; }
    }
    const target = this.environment.window || this.environment;
    if (typeof target.addEventListener === 'function') {
      const handler = (event) => {
        if (event.key === this.snapshotKey && event.newValue) {
          try { const value = parseEnvelope(event.newValue); receive(value); } catch { }
        }
        if (event.key === this.leaseKey && this.mode === 'localStorage' && !this.hardReadOnly && !this.navigator.locks?.request) {
          const lease = this.readLease();
          const changed = this.readOnly;
          this.readOnly = Boolean(lease && lease.owner !== this.writerId && lease.expiresAt > this.clock());
          if (changed !== this.readOnly) this.emit('status');
        }
      };
      target.addEventListener('storage', handler);
      this.cleanups.push(() => target.removeEventListener('storage', handler));
    }
  }

  readLease() {
    try { return JSON.parse(this.local?.getItem(this.leaseKey) || 'null'); } catch { return null; }
  }

  async claimLease() {
    if (this.hardReadOnly) return false;
    if (this.navigator.locks?.request) return true;
    const lease = this.readLease();
    if (lease && lease.owner !== this.writerId && lease.expiresAt > this.clock()) {
      this.readOnly = true;
      this.emit('status');
      return false;
    }
    try {
      this.local.setItem(this.leaseKey, JSON.stringify({ owner: this.writerId, expiresAt: this.clock() + 15_000 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      this.readOnly = this.readLease()?.owner !== this.writerId;
      if (!this.readOnly && !this.leaseTimer) {
        this.leaseTimer = setInterval(() => {
          if (this.closed || this.mode !== 'localStorage') return;
          const current = this.readLease();
          if (current?.owner === this.writerId) {
            try { this.local.setItem(this.leaseKey, JSON.stringify({ owner: this.writerId, expiresAt: this.clock() + 15_000 })); }
            catch { this.readOnly = true; this.emit('status'); }
          } else if (current && current.expiresAt > this.clock()) { this.readOnly = true; this.emit('status'); }
        }, 5000);
        this.leaseTimer.unref?.();
      }
      return !this.readOnly;
    } catch { return false; }
  }

  envelope(data) {
    return { format: 'mini-ledger-snapshot', schemaVersion: SCHEMA_VERSION,
      revision: data.dataRevision, updatedAt: new Date(this.clock()).toISOString(), writerId: this.writerId, data };
  }

  writeMirror(data) {
    try {
      const existing = parseEnvelope(this.local?.getItem(this.snapshotKey));
      if (existing && existing.revision > data.dataRevision) {
        this.backupAvailable = false;
        return false;
      }
      if (!this.local) throw new Error('Local storage unavailable');
      const envelope = this.envelope(data);
      this.local.setItem(this.snapshotKey, JSON.stringify(envelope));
      this.backupAvailable = true;
      this.lastBackupAt = envelope.updatedAt;
      return true;
    } catch {
      this.backupAvailable = false;
      return false;
    }
  }

  async withWriteLock(action) {
    if (this.navigator.locks?.request) return this.navigator.locks.request(this.lockName, { mode: 'exclusive' }, action);
    return action();
  }

  async commit(input, expectedRevision, options = {}) {
    if (this.closed) throw new StorageReadOnlyError('Хранилище закрыто.');
    if (this.readOnly) throw new StorageReadOnlyError(this.getStatus().message);
    const next = normalizeSnapshot(input);
    assert(Number.isSafeInteger(expectedRevision) && expectedRevision >= 0, 'Для записи нужна версия прочитанных данных.');
    if (expectedRevision !== this.revision) throw new StorageConflictError(this.revision);
    if (this.snapshot && this.snapshot.settings.currency !== next.settings.currency && hasMoney(this.snapshot) && !options.restoringBackup && !options.reset) {
      throw new StorageValidationError('Для смены валюты сохраните экспорт и начните новый пустой учёт.');
    }
    return this.withWriteLock(async () => {
      if (this.closed || this.readOnly) throw new StorageReadOnlyError(this.getStatus().message);
      const nextRevision = Math.max(expectedRevision + 1, options.minimumRevision || 0);
      assert(Number.isSafeInteger(nextRevision), 'Версия базы превысила допустимый предел.');
      next.dataRevision = nextRevision;
      next.meta.dataRevision = nextRevision;
      next.meta.schemaVersion = SCHEMA_VERSION;
      if (options.recoveryBackup && this.snapshot) {
        next.meta.recoverySnapshot = copy(this.snapshot);
        delete next.meta.recoverySnapshot.meta.recoverySnapshot;
      }
      let saved = false;
      if (this.mode === 'indexeddb' && this.db) {
        try {
          const previous = this.snapshot;
          await writeDatabase(this.db, next, expectedRevision, previous);
          saved = true;
        } catch (error) {
          if (error instanceof StorageConflictError || error instanceof StorageValidationError) throw error;
          if (['ConstraintError', 'DataError'].includes(error.name)) {
            throw new StorageValidationError('Не удалось сохранить связи записей. Исходная база не изменена.');
          }
          if (this.readOnly) throw new StorageReadOnlyError(this.getStatus().message);
          this.db.close(); this.db = null;
          this.mode = this.canUse(this.local) ? 'localStorage' : 'memory';
          this.issue = 'IndexedDB недоступен; включён резервный режим хранения.';
        }
      }
      if (!saved && this.mode === 'localStorage') {
        if (!(await this.claimLease())) throw new StorageReadOnlyError(this.getStatus().message);
        let existing;
        try { existing = parseEnvelope(this.local.getItem(this.snapshotKey)); }
        catch { throw new StorageValidationError('Локальная копия повреждена. Она не была перезаписана.'); }
        const actual = existing?.revision ?? this.revision;
        if (actual !== expectedRevision) throw new StorageConflictError(actual);
        try {
          if (options.recoveryBackup && existing) this.local.setItem(this.recoveryKey, JSON.stringify(existing));
          const envelope = this.envelope(next);
          this.local.setItem(this.snapshotKey, JSON.stringify(envelope));
          this.backupAvailable = true; this.lastBackupAt = envelope.updatedAt; saved = true;
        } catch {
          // The older durable snapshot remains intact if the new write exceeds quota.
          this.mode = 'memory';
          this.issue = 'Не хватает места для постоянного хранения. Новые данные только в памяти до перезагрузки.';
        }
      }
      if (!saved && this.mode === 'memory') {
        if (this.revision !== expectedRevision) throw new StorageConflictError(this.revision);
        if (options.reset) throw new StorageValidationError('Не удалось сохранить сброс на устройстве. Данные не удалены из постоянного хранилища.');
      }
      this.snapshot = next;
      this.revision = nextRevision;
      this.lastSavedAt = new Date(this.clock()).toISOString();
      if (this.mode === 'indexeddb' && !this.writeMirror(next) && options.reset) {
        try { this.local?.removeItem(this.snapshotKey); } catch { this.issue = 'Не удалось удалить старую локальную копию.'; }
      }
      if (options.reset) {
        try { this.local?.removeItem(this.recoveryKey); } catch { this.issue = 'Не удалось удалить старую резервную копию.'; }
        try { this.session?.removeItem(this.legacyKey); this.legacyPending = false; } catch { }
      }
      if (this.legacyPending && (this.mode === 'indexeddb' || this.mode === 'localStorage')) {
        try { this.session?.removeItem(this.legacyKey); this.legacyPending = false; } catch { }
      }
      try { this.channel?.postMessage({ type: 'changed', revision: nextRevision, writerId: this.writerId }); } catch { }
      const result = { saved, data: copy(next), revision: nextRevision, mode: this.mode, status: this.getStatus() };
      this.emit('change', { data: copy(next), revision: nextRevision });
      return result;
    });
  }

  enqueue(action) {
    const operation = this.queue.then(action);
    this.queue = operation.catch(() => {});
    return operation;
  }

  load() {
    return this.enqueue(async () => {
      if (this.closed) throw new StorageReadOnlyError('Хранилище закрыто.');
      if (this.mode === 'indexeddb' && this.db) {
        this.snapshot = await readDatabase(this.db);
      } else if (this.mode === 'localStorage') {
        const value = parseEnvelope(this.local?.getItem(this.snapshotKey));
        if (value && value.revision >= this.revision) this.snapshot = value.data;
        if (!this.hardReadOnly && !this.navigator.locks?.request) await this.claimLease();
      }
      this.revision = this.snapshot?.dataRevision || 0;
      return { data: copy(this.snapshot), revision: this.revision, status: this.getStatus() };
    });
  }

  async save(snapshot, { expectedRevision = snapshot?.dataRevision ?? this.revision, recoveryBackup = false, restoringBackup = false, reset = false } = {}) {
    // Clone immediately: callers may continue editing their draft while this queues.
    const prepared = normalizeSnapshot(snapshot);
    return this.enqueue(() => this.commit(prepared, expectedRevision, { recoveryBackup, restoringBackup, reset }));
  }

  mutate(updater, { expectedRevision = this.revision } = {}) {
    return this.enqueue(async () => {
      const draft = copy(this.snapshot);
      const value = await updater(draft);
      return this.commit(value === undefined ? draft : value, expectedRevision);
    });
  }

  exportSnapshot() {
    return this.load().then(({ data }) => data && ({ ...data, exportedAt: new Date(this.clock()).toISOString() }));
  }

  getStatus() {
    const persistent = this.mode === 'indexeddb' || this.mode === 'localStorage';
    let message = this.mode === 'indexeddb' ? 'Данные сохранены на устройстве'
      : this.mode === 'localStorage' ? 'Локальное хранилище · резервный режим'
      : 'Данные только до перезагрузки страницы';
    if (this.readOnly) message = this.issue || 'Резервный режим уже открыт в другой вкладке. Здесь доступен просмотр.';
    return { mode: this.mode, persistent, backupAvailable: this.backupAvailable,
      lastBackupAt: this.lastBackupAt, lastSavedAt: this.lastSavedAt,
      readOnly: this.readOnly, message, issue: this.issue, revision: this.revision };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, extra = {}) {
    const event = { type, revision: this.revision, status: this.getStatus(), ...extra };
    for (const listener of this.listeners) {
      try { listener(event); } catch { }
    }
  }

  async requestPersistence() {
    try { return Boolean(await this.navigator.storage?.persist?.()); } catch { return false; }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.leaseTimer);
    this.db?.close(); this.db = null;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    if (this.readLease()?.owner === this.writerId) {
      try { this.local?.removeItem(this.leaseKey); } catch { }
    }
    this.listeners.clear();
  }
}

/** Open the repository-scoped ledger, recovering persistent or legacy data. */
export async function openStorage(options = {}) {
  const storage = new LedgerStorage(options);
  return storage.initialize();
}
