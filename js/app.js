import { tileMode, tileCount, recentPrices, configureTiles, addNotesTiles } from './quick-tiles.js';
import { parseNotes } from './notes-import.js';
import { parseBankScreenshotText } from './ozon-ocr.js';
import { initialFilters, updateFilters, countRules, selectOperations, sortLabels, kindLabels } from './filters.js';
import { createScreens } from './screens.js';
import { bindChrome, installPressFeedback, fitAmount, animate, captureRows, settleRows, carrotFlash } from './micro.js';
import { clearHistory, applyCurrentBudget, validateEntryDate, refreshCarrot } from './ledger-actions.js';
import { currencyDigits, currencySymbol, evaluateExpression, formatMoney, formatNumber, inputAmount } from './money.js';
import { openStorage } from './storage.js';
import { calculateBudget, accountBalance as calculateAccountBalance } from './budget.js';
import { todayMoscow, cycleForDate, addDays, daysBetween } from './dates.js';
import { reconcileRecurringOccurrences } from './recurrence.js';
import { openSheet } from './sheet.js';
import { initPWA } from './pwa.js';
import { SoundEngine } from './sound.js';
import { bindSwipeRow, animateRollingNumber, pulseCarrot, reducedMotion } from './motion.js';

const app = document.querySelector('#app');
const view = document.querySelector('#app-view');
const modalRoot = document.querySelector('#modal-root');
const toastRoot = document.querySelector('#toast-root');
const TIME_ZONE = 'Europe/Moscow';
const CONTEXTS = ['Нужное', 'Импульс', 'Подарок', 'Работа'];
const CURRENCIES = ['RUB', 'USD', 'EUR', 'GBP', 'JPY'];
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
let data = createData();
let storage = null;
let dataRevision = 0;
let storageReady = false;
let storageStatus = { mode: 'memory', persistent: false, message: 'Открываем локальную базу', readOnly: false };
let pendingWrites = 0;
const pendingControls = new Map();
let writeQueue = Promise.resolve();
const sound = new SoundEngine({ enabled: false });
let viewDisposers = [];
const rollingValues = new Map();
let renderedCarrotCount = 0;
let sheetController = null;
let sheetKind = null;
let draft = null;
let filters = initialFilters();
let filterDraft = null;
let showAllTemplates = false;
let templateSort = "manual";
let onboardingStep = data.settings.budgetConfigured ? 2 : 1;
let toastTimer = null;
let undoAction = null;
let lastQuickOperation=null;
let heldTile=null;
let notesPreview=null;
let saveInProgress = false;
let lastTemplateCommitAt = -Infinity;
let dayChangedWhileSheetOpen = false;
let lastDate = today();
let pwa = null;
let pwaState = { ready: false, offline: !navigator.onLine, message: 'Подготавливаем офлайн-доступ', updateAvailable: false };
let installHintVisible = false;

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return [...bytes].map((byte, index) => `${[4, 6, 8, 10].includes(index) ? '-' : ''}${byte.toString(16).padStart(2, '0')}`).join('');
}

function stamp(fields) {
  const now = new Date().toISOString();
  return { id: uid(), createdAt: now, updatedAt: now, revision: 1, ...fields };
}

function today() { return todayMoscow(); }

function dateObject(value) {
  return new Date(`${value}T12:00:00Z`);
}

function createData() {
  const accounts = [
    ['Ozon Карта', 'card', 'indigo'], ['Наличные', 'cash', 'mint'], ['Накопления', 'savings', 'amber'],
  ].map(([name, kind, colorToken], sortOrder) => stamp({
    name, kind, colorToken, iconKey: kind, openingBalanceMinor: 0,
    openingDate: today(), sortOrder, archivedAt: null,
  }));
  const categories = [
    ['Заказ Ozon', 'expense', 'bag', 'indigo'], ['Продукты', 'expense', 'basket', 'mint'],
    ['Кофе', 'expense', 'coffee', 'amber'], ['Такси / Проезд', 'expense', 'transport', 'blue'],
    ['Доставка', 'expense', 'food', 'coral'], ['Аптека', 'expense', 'heart', 'mint'],
    ['Подписки', 'expense', 'card', 'blue'],
    ['Зарплата', 'income', 'income', 'mint'], ['Подарок', 'income', 'gift', 'coral'],
    ['Другой доход', 'income', 'income', 'blue'],
  ].map(([name, kind, iconKey, colorToken], sortOrder) => stamp({ name, kind, iconKey, colorToken, sortOrder, archivedAt: null }));
  const templates = [
    ['Заказ Ozon', 150000, categories[0].id, 'bag'],
    ['Продукты', 120000, categories[1].id, 'basket'],
    ['Кофе', 25000, categories[2].id, 'coffee'],
    ['Такси / Проезд', 35000, categories[3].id, 'transport'],
    ['Доставка', 70000, categories[4].id, 'food'],
    ['Аптека', 50000, categories[5].id, 'heart'],
    ['Подписки', 39900, categories[6].id, 'card'],
  ].map(([name, amountMinor, categoryId, iconKey], sortOrder) => stamp({
    name, kind: 'expense', amountMinor, accountId: accounts[0].id, categoryId,
    contextTag: 'Нужное', note: name, sortOrder, iconKey,
  }));
  const fresh = {
    schemaVersion: 1,
    settings: { id: 'app', currency: 'RUB', currencyDigits: 2, timeZone: TIME_ZONE,
      theme: 'system', privacyEnabled: false, onboardingComplete: false, budgetConfigured: false,
      ozonCheckinEnabled: true, soundEnabled: true,
      cycle: { kind: 'monthly', monthDay: 1, anchorDate: today(), lengthDays: 14, rolloverEnabled: false } },
    baseBudgetMinor: 0,
    accounts, categories, templates, operations: [], carrotDays: [], ozonCheckins: [],
    cyclePolicies: [], recurringRules: [], recurringOccurrences: [], goals: [], goalEntries: [], categoryBudgets: [],
  };
  configureTiles(fresh, stamp);
  fresh.settings.notesTilesAdded = true;
  return fresh;
}

function total(values) {
  const result = values.reduce((sum, value) => sum + BigInt(value), 0n);
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error('Общий итог превышает допустимый предел');
  }
  return Number(result);
}

function realExpenses(date = null, snapshot = data) {
  return snapshot.operations.filter((operation) => operation.kind === 'expense' && !operation.isTrial
    && (!date || operation.date === date));
}

function metrics(date = today()) {
  return calculateBudget(data, date);
}

function money(amount, options = {}) {
  return formatMoney(amount, data.settings.currency, { hidden: data.settings.privacyEnabled, ...options });
}

function safeNumber(amount) {
  return formatNumber(amount, data.settings.currency, { hidden: data.settings.privacyEnabled });
}

function accountBalance(id, operations = data.operations, snapshot = data) {
  return calculateAccountBalance({ ...snapshot, operations }, id);
}

function validateOperationTotals(operations, snapshot = data) {
  total(operations.filter((operation) => operation.kind === 'expense' && !operation.isTrial).map((operation) => operation.amountMinor));
  for (const account of snapshot.accounts) accountBalance(account.id, operations, snapshot);
}

function normalizeData(snapshot) {
  snapshot.settings.soundEnabled ??= true;
  snapshot.settings.timeZone = TIME_ZONE;
  snapshot.settings.ozonCheckinEnabled ??= true;
  snapshot.settings.cycle ||= { kind: 'monthly', monthDay: 1, anchorDate: today(), lengthDays: 14, rolloverEnabled: false };
  for (const key of ['cyclePolicies', 'recurringRules', 'recurringOccurrences', 'goals', 'goalEntries', 'categoryBudgets', 'carrotDays', 'ozonCheckins']) snapshot[key] ||= [];
  if (!snapshot.cyclePolicies.length && snapshot.settings.budgetConfigured) {
    const earliest = [today(), ...snapshot.operations.filter((operation) => !operation.isTrial).map((operation) => operation.date),
      ...snapshot.goalEntries.map((entry) => entry.date)].filter(Boolean).sort()[0];
    snapshot.cyclePolicies.push(stamp({ ...snapshot.settings.cycle,
      effectiveFrom: cycleForDate(earliest, snapshot.settings.cycle).start, baseBudgetMinor: snapshot.baseBudgetMinor }));
  }
  const active = [...snapshot.cyclePolicies].filter((policy) => policy.effectiveFrom <= today())
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  if (active) {
    snapshot.baseBudgetMinor = active.baseBudgetMinor;
    snapshot.settings.cycle = { kind: active.kind, monthDay: active.monthDay,
      anchorDate: active.anchorDate, lengthDays: active.lengthDays, rolloverEnabled: active.rolloverEnabled };
  }
  return snapshot;
}

async function commitChange(mutator, options = {}) {
  if (!storageReady || !storage) throw new Error('Локальная база ещё открывается');
  pendingWrites += 1;
  app.setAttribute('aria-busy', 'true');
  for (const control of document.querySelectorAll('#app-view form input, #app-view form select, #app-view form button, #modal-root form input, #modal-root form select, #modal-root form button')) {
    if (!pendingControls.has(control)) pendingControls.set(control, control.disabled);
    control.disabled = true;
  }
  modalRoot.querySelector('.quick-sheet')?.setAttribute('inert', '');
  const pending = writeQueue.then(async () => {
    if (storageStatus.readOnly) throw new Error(storageStatus.message || 'Эта вкладка доступна только для чтения');
    const candidate = structuredClone(data);
    normalizeData(candidate);
    if (!options.skipReconcile) reconcileRecurringOccurrences(candidate, today());
    mutator(candidate);
    normalizeData(candidate);
    if (!options.skipReconcile) reconcileRecurringOccurrences(candidate, today());
    validateOperationTotals(candidate.operations, candidate);
    calculateBudget(candidate, today());
    const saved = await storage.save(candidate, { expectedRevision: dataRevision, recoveryBackup: !!options.restoringBackup, restoringBackup: !!options.restoringBackup, reset: !!options.fullReset });
    data = saved.data || candidate;
    dataRevision = saved.revision;
    storageStatus = saved.status || storage.getStatus();
    sound.setEnabled(data.settings.soundEnabled !== false);
    updateStorageStatus();
    return data;
  });
  writeQueue = pending.catch(() => {});
  try { return await pending; }
  catch (error) {
    if (error.name === 'StorageConflictError') {
      const latest = await storage.load();
      if (latest.data) { data = latest.data; dataRevision = latest.revision; storageStatus = latest.status; }
      if (!sheetController) render();
      throw new Error('Данные изменились в другой вкладке. Проверьте запись и повторите сохранение.');
    }
    throw error;
  } finally {
    pendingWrites -= 1;
    if (!pendingWrites) {
      app.removeAttribute('aria-busy');
      modalRoot.querySelector('.quick-sheet')?.removeAttribute('inert');
      for (const [control, disabled] of pendingControls) if (control.isConnected) control.disabled = disabled;
      pendingControls.clear();
    }
  }
}

function updateStorageStatus() {
  const status = document.getElementById('storage-status');
  if (status) status.textContent = storageLabel();
}

function storageLabel() {
  if (storageStatus.readOnly) return 'Эта вкладка только для чтения. Используйте основную вкладку для изменений.';
  if (storageStatus.mode === 'indexeddb') return storageStatus.backupAvailable ? 'Сохранено на устройстве · локальная копия обновлена' : 'Сохранено на устройстве';
  if (storageStatus.mode === 'localStorage') return 'Локальная копия на устройстве';
  return 'Данные только в памяти. Перезагрузка удалит записи.';
}

function checkedInOzon(date, snapshot = data) {
  return snapshot.ozonCheckins.some((record) => (typeof record === 'string' ? record : record.date) === date);
}

function settleCarrots(snapshot) {
  let changed = false;
  const date = today();
  for (const record of snapshot.carrotDays) {
    if (record.date >= date || record.status !== 'pending') continue;
    const spentMinor = total(realExpenses(record.date, snapshot).filter((operation) => operation.amountMinor > 0 && !operation.excludeFromDailyLimit)
      .map((operation) => operation.amountMinor));
    record.status = record.allowanceMinor > 0 && spentMinor > 0 && spentMinor <= record.allowanceMinor ? 'earned' : 'missed';
    record.spentMinor = spentMinor;
    record.settledAt = new Date().toISOString();
    changed = true;
  }
  return changed;
}

function icon(name, className = '') {
  const paths = {
    plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    eye: '<path d="M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
    eyeOff: '<path d="m3 3 18 18M10.6 6.1 12 6c6.3 0 10 6 10 6a18 18 0 0 1-3.3 3.8M6.2 7.2A19 19 0 0 0 2 12s3.7 6 10 6c1.7 0 3.2-.4 4.6-1"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>',
    savings: '<path d="M4 10a6 6 0 0 1 6-5h5l3-2v4l3 3v5h-3l-1 4h-3v-2H9v2H6l-1-4-2-1v-4Z"/><path d="M10 8h4M17 10h.01"/>',
    coffee: '<path d="M5 8h12v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4ZM17 9h1a3 3 0 0 1 0 6h-1M8 3v2M12 3v2M3 22h16"/>',
    food: '<path d="M5 3v7a3 3 0 0 0 6 0V3M8 3v19M18 3v19M18 3c-4 3-4 10 0 10"/>',
    transport: '<rect x="5" y="3" width="14" height="16" rx="4"/><path d="M5 11h14M8 15h.01M16 15h.01M8 19l-2 3M16 19l2 3M9 6h6"/>',
    basket: '<path d="m3 9 2 11h14l2-11ZM8 9l4-7 4 7M9 13v4M15 13v4"/>',
    home: '<path d="m3 11 9-8 9 8M5 10v11h14V10M9 21v-8h6v8"/>',
    heart: '<path d="M20.6 5.8a5 5 0 0 0-7.1 0L12 7.3l-1.5-1.5a5 5 0 0 0-7.1 7.1L12 21l8.6-8.1a5 5 0 0 0 0-7.1Z"/>',
    bag: '<path d="M5 7h14l2 14H3ZM8 8V6a4 4 0 0 1 8 0v2"/>',
    income: '<path d="M12 3v14m-5-5 5 5 5-5M4 19v3h16v-3"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8H8a3 3 0 1 1 3-3l1 3Zm0 0h4a3 3 0 1 0-3-3l-1 3Z"/>',
    category: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    carrot: '<path d="M13 5c1-1 5 1 5 3 0 1-1 3-2 4L5 20c-1 1-2 0-1-1L13 5Z M14 4V1M17 4l3-3M19 6h3M10 10l3 2M7 14l3 2"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    sliders: '<path d="M4 7h16M4 17h16M8 4v6M16 14v6"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    chevronLeft: '<path d="m15 5-7 7 7 7"/>',
    chevronRight: '<path d="m9 5 7 7-7 7"/>',
    arrowUp: '<path d="M12 20V4m-6 6 6-6 6 6"/>',
    theme: '<path d="M20.6 14.5A9 9 0 0 1 9.5 3.4a9 9 0 1 0 11.1 11.1Z"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    receipt: '<path d="M6 3v18l3-2 3 2 3-2 3 2V3l-3 2-3-2-3 2-3-2ZM9 9h6M9 13h6"/>',
  };
  return `<svg class="${escapeHTML(className)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.category}</svg>`;
}

function applyTheme() {
  const theme = data.settings.theme;
  const dark = theme === 'dark' || (theme === 'system' && systemTheme.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#F2F2F7');
}

function render() {
  for (const dispose of viewDisposers) dispose?.();
  viewDisposers = [];
  applyTheme();
  app.classList.toggle('is-onboarding', !data.settings.onboardingComplete);
  document.querySelectorAll('[data-tab]').forEach((button) => {
    const current = button.dataset.tab === activeTab();
    button.classList.toggle('is-active', current);
    button.setAttribute('aria-current', current ? 'page' : 'false');
  });
  if (!data.settings.onboardingComplete) renderOnboarding();
  else if (activeTab() === 'today') { renderToday(); bindViewMotion(); }
  else { view.innerHTML = `<section class="screen final-screen">${screens[activeTab()]()}</section>`; }
  view.classList.toggle('amounts-hidden', !!data.settings.privacyEnabled);
  if (data.settings.onboardingComplete) viewDisposers.push(bindChrome(view,sound));
}

function bindViewMotion() {
  const ring = view.querySelector('.ring-progress');
  if (ring) {
    const animation = animate(ring,[{opacity:.45},{opacity:1}],220);
    if (animation) viewDisposers.push(()=>animation.cancel());
  }
  for (const element of view.querySelectorAll('[data-rolling-key]')) {
    const key = element.dataset.rollingKey;
    const text = element.dataset.rollingText ?? element.textContent;
    const previousText = rollingValues.get(key) ?? text;
    const dispose = animateRollingNumber(element, {
      previousText, text, label: element.dataset.rollingLabel || text, hidden: data.settings.privacyEnabled,
    });
    if (typeof dispose === 'function') viewDisposers.push(dispose);
    rollingValues.set(key, text);
  }
  for (const row of view.querySelectorAll('.transaction-row')) {
    const id = row.dataset.operationId;
    const dispose = bindSwipeRow(row, {
      onDelete: () => { deleteOperation(id).catch((error) => showToast(error.message)); },
      onDuplicate: () => {
        const operation = data.operations.find((item) => item.id === id);
        if (operation) openQuickAdd({ operation, duplicate: true });
      },
      onLongPress: () => operationMenu(id), onOpenActions: () => operationMenu(id),
    });
    if (typeof dispose === 'function') viewDisposers.push(dispose);
  }
  const count = data.carrotDays.filter((record) => record.status === 'earned').length;
  if (count > renderedCarrotCount) {
    const element = view.querySelector('.header-carrot');
    if (element) {
      const dispose = pulseCarrot(element);
      if (typeof dispose === 'function') viewDisposers.push(dispose);
    }
  }
  renderedCarrotCount = count;
}

function shortDate(date) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(dateObject(date));
}

function renderOnboarding() {
  if (onboardingStep === 1) {
    view.innerHTML = `<section class="screen onboarding-screen"><div class="onboarding-panel">
      <div class="brand-mark">${icon('card')}</div><div class="step-dots" aria-label="Шаг 1 из 2"><i class="is-active"></i><i></i></div>
      <h1 class="onboarding-title">Деньги.<br>Под вашим<br>контролем.</h1>
      <p class="onboarding-copy">Ваш бюджет, спокойный темп и немного заботы о завтрашнем дне.</p>
      <form id="onboarding-budget-form" data-base-revision="${dataRevision}" novalidate>
        <div class="field-group"><label class="field-label" for="onboarding-currency">Валюта учёта</label>
        <select class="text-input" id="onboarding-currency" name="currency">${CURRENCIES.map((currency) => `<option value="${currency}" ${currency === data.settings.currency ? 'selected' : ''}>${currencySymbol(currency)} · ${currency}</option>`).join('')}</select></div>
        <div class="field-group"><label class="field-label" for="onboarding-budget">Бюджет на месяц</label>
        <input class="text-input budget-input" id="onboarding-budget" name="budget" inputmode="decimal" autocomplete="off" placeholder="Например, 60 000" value="${data.baseBudgetMinor ? inputAmount(data.baseBudgetMinor, data.settings.currency) : ''}" aria-describedby="budget-help"></div>
        <p class="field-hint" id="budget-help">Сколько готовы потратить с первого до последнего дня месяца. Можно начать с нуля.</p>
        <p class="error-message" id="onboarding-error" role="alert" hidden></p>
        <button class="button-primary" type="submit">Продолжить</button>
      </form>
      <p class="privacy-note">${icon('lock')} Данные хранятся только на этом устройстве.</p>
      <p class="session-note">${escapeHTML(storageLabel())}</p>
    </div></section>`;
  } else {
    view.innerHTML = `<section class="screen onboarding-screen"><div class="onboarding-panel">
      <div class="brand-mark">${icon('receipt')}</div><div class="step-dots" aria-label="Шаг 2 из 2"><i></i><i class="is-active"></i></div>
      <h1 class="onboarding-title">Начнём<br>с&nbsp;маленького.</h1>
      <p class="onboarding-copy">Попробуйте записать первую трату. Всё получится без клавиатуры.</p>
      <div class="onboarding-preview"><span>Ваш бюджет на месяц</span><strong>${escapeHTML(formatMoney(data.baseBudgetMinor, data.settings.currency))}</strong></div>
      <p class="field-hint">Пробная запись будет помечена отдельно. Она не изменит баланс, бюджет и морковки.</p>
      <button class="button-primary" data-action="open-trial">Попробовать записать</button>
      <button class="button-secondary" data-action="skip-trial">Начать без пробной</button>
      <button class="button-tertiary" data-action="onboarding-back">Изменить бюджет</button>
      <p class="privacy-note">${icon('lock')} Только вы и ваши деньги</p>
    </div></section>`;
  }
}

function renderToday() {
  const budget = metrics();
  const hasVariableBudget = budget.variableBudget > 0;
  const dateLabel = new Intl.DateTimeFormat('ru-RU', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const risk = budget.available < 0 ? 'is-over-budget' : budget.progress > budget.pace ? 'is-at-risk' : '';
  const circumference = 2 * Math.PI * 43;
  const progress = data.settings.privacyEnabled ? 0 : Math.min(1, Math.max(0, budget.progress));
  const markerAngle = budget.pace * Math.PI * 2 - Math.PI / 2;
  const markerX = 52 + Math.cos(markerAngle) * 43;
  const markerY = 52 + Math.sin(markerAngle) * 43;
  const carrots = data.carrotDays.filter((record) => record.status === 'earned').length;
  const pending = data.carrotDays.find((record) => record.date === today());
  view.innerHTML = `<section class="screen today-screen">
    <header class="page-header"><div><p class="date-label">${escapeHTML(dateLabel)}</p><h1>Сегодня</h1></div>
      <div class="header-actions"><button class="header-carrot" data-action="show-carrots" aria-label="Морковок: ${carrots}. Открыть статистику">${icon('carrot')}<span>${carrots}</span></button><button class="icon-button" data-action="cycle-theme" aria-label="Тема: ${data.settings.theme === 'system' ? 'системная' : data.settings.theme === 'dark' ? 'тёмная' : 'светлая'}. Переключить">${icon('theme')}</button>
      <button class="icon-button" data-action="toggle-privacy" aria-label="${data.settings.privacyEnabled ? 'Показать суммы' : 'Скрыть суммы'}" aria-pressed="${data.settings.privacyEnabled}">${icon(data.settings.privacyEnabled ? 'eyeOff' : 'eye')}</button></div></header>
    <section class="hero-card ${risk}" aria-label="Безопасный остаток на сегодня">
      <div class="hero-topline"><div class="hero-copy"><p class="hero-caption">Можно сегодня</p>
        <div class="hero-value" data-private-balance><span data-rolling-key="safe" data-rolling-label="${escapeHTML(money(budget.safe))}">${escapeHTML(safeNumber(budget.safe))}</span><span class="hero-currency" aria-hidden="true">${data.settings.privacyEnabled ? '' : '&nbsp;'+escapeHTML(currencySymbol(data.settings.currency))}</span></div>
        <p class="hero-note">${budget.baseBudget === 0 ? 'Укажите бюджет цикла, чтобы появился дневной ориентир' : budget.available < 0 ? 'Бюджет превышен. Можно скорректировать темп.' : 'На маленькие радости и большие планы'}</p></div>
        <div class="pace-ring" role="img" aria-label="${data.settings.privacyEnabled ? 'Темп расходов скрыт' : !hasVariableBudget ? 'Свободный бюджет для переменных расходов отсутствует' : `Потрачено ${Math.round(budget.progress * 100)} процентов свободного бюджета. Ориентир к концу дня — ${Math.round(budget.pace * 100)} процентов`} ">
          <svg viewBox="0 0 104 104"><circle class="ring-track" cx="52" cy="52" r="43"/><circle class="ring-progress" cx="52" cy="52" r="43" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * (1 - progress)}" transform="rotate(-90 52 52)"/>${!data.settings.privacyEnabled ? `<circle class="ring-marker" cx="${markerX}" cy="${markerY}" r="3.4"/>` : ''}</svg>
          <span class="ring-label">${data.settings.privacyEnabled ? '••' : !hasVariableBudget ? 'Нет<br>лимита' : budget.progress > 9.99 ? '999%+' : `${Math.round(budget.progress * 100)}%`}</span></div>
      </div>
      <div class="hero-bottom"><span>${budget.baseBudget === 0 ? 'Бюджет ещё не задан' : budget.available < 0 ? 'Перерасход' : !hasVariableBudget ? 'Свободный бюджет исчерпан' : budget.progress > budget.pace ? 'Чуть быстрее плана' : 'В своём темпе'}</span><button class="button-tertiary" data-action="show-breakdown">Как считается</button></div>
    </section>
    <section class="templates-section"><div class="section-heading"><h2>Одним касанием</h2><button class="button-tertiary" data-action="manage-templates">Настроить</button></div>
      ${renderTemplates(false)}</section>
    <section class="accounts-section"><div class="section-heading"><h2>Мои счета</h2><button class="button-tertiary" data-action="edit-balances">Остатки</button></div>
      <div class="account-rail">${data.accounts.map((account) => `<button class="account-card tint-${account.colorToken} ${filters.accountId === account.id ? 'is-selected' : ''}" data-action="account-filter" data-id="${account.id}" aria-pressed="${filters.accountId === account.id}"><span class="account-icon">${icon(account.iconKey)}</span><span class="account-name">${escapeHTML(account.name)}</span><strong class="account-value" data-rolling-key="account:${account.id}">${escapeHTML(money(accountBalance(account.id)))}</strong></button>`).join('')}</div>
    </section>
    <div class="dashboard-tools"><button class="button-tertiary" data-action="edit-cycle">Бюджет и цикл</button><button class="button-tertiary" data-action="toggle-sound" aria-pressed="${data.settings.soundEnabled !== false}">Звук ${data.settings.soundEnabled !== false ? 'включён' : 'выключен'}</button></div>
    <p class="cycle-caption">${escapeHTML(shortDate(budget.start))} — ${escapeHTML(shortDate(addDays(budget.end, -1)))}${budget.carryIn ? ` · Перенос ${escapeHTML(money(budget.carryIn))}` : ''}</p>
    <button class="carrot-card" data-action="show-carrots"><span class="carrot-icon">${icon('carrot')}</span><span class="carrot-copy"><span class="carrot-title">${carrots ? 'Спокойный темп приносит плоды' : 'День за днём — с заботой о&nbsp;себе'}</span><span>${pending ? 'Сегодняшняя морковка созреет завтра' : 'Морковка за день в пределах лимита'}</span></span><strong class="carrot-count">${carrots}</strong></button>
    <section class="transactions-section"><div class="section-heading"><h2>Операции</h2><span class="section-meta"><span data-rolling-key="spent">${escapeHTML(money(budget.spent))}</span> за период</span></div>
      <div class="search-controls"><label class="search-field">${icon('search')}<input id="transaction-search" type="search" inputmode="search" placeholder="Заметка, тег или сумма" value="${escapeHTML(filters.query)}" aria-label="Поиск операций" autocomplete="off"></label><button type="button" class="filter-open ${countRules(filters)?'is-active':''}" data-action="open-filters" aria-label="Фильтры и сортировка">${icon('sliders')}${countRules(filters)?`<span class="filter-count">${countRules(filters)}</span>`:''}</button></div>
      ${renderFilterChips()}
      <div id="transaction-list">${renderTransactions()}</div>
    </section>
    ${data.settings.ozonCheckinEnabled && !checkedInOzon(today()) ? `<button class="ozon-capsule" data-action="ozon-checkin" aria-label="Забрать морковки в Ozon. Отметить выполненным за сегодня"><span class="ozon-check" aria-hidden="true"></span><span>Забрать морковки в Ozon</span>${icon('carrot')}</button>` : ''}
    <div id="install-hint">${renderInstallHint()}</div>
    <footer class="app-footer"><p class="storage-status" id="storage-status">${escapeHTML(storageLabel())}</p><p id="pwa-status">${escapeHTML(pwaState.message)}</p><button class="button-tertiary" data-action="apply-update" ${pwaState.updateAvailable ? '' : 'hidden'}>Обновить приложение</button></footer>
  </section>`;
}

function renderTemplates(inSheet) {
  const templates = [...data.templates].sort((a,b) => {
    if(templateSort==='name') return a.name.localeCompare(b.name,'ru');
    if(templateSort==='price') return (b.amountMinor||0)-(a.amountMinor||0) || a.name.localeCompare(b.name,'ru');
    if(templateSort==='frequency') { const count=t=>data.operations.filter(o=>!o.isTrial&&o.templateId===t.id).length; return count(b)-count(a) || a.sortOrder-b.sortOrder; }
    return a.sortOrder-b.sortOrder;
  });
  if (!templates.length) return `<button class="template-chip template-create" data-action="create-template">${icon('plus')} Создать шаблон</button>`;
  return `<label class="quick-sort">Порядок <select aria-label="Сортировка быстрых трат" data-action="sort-templates"><option value="manual" ${templateSort==='manual'?'selected':''}>Свой</option><option value="name" ${templateSort==='name'?'selected':''}>По названию</option><option value="price" ${templateSort==='price'?'selected':''}>По цене ↓</option><option value="frequency" ${templateSort==='frequency'?'selected':''}>По частоте</option></select></label><div class="quick-grid">${(showAllTemplates?templates:templates.slice(0,6)).map(template=>`<button class="quick-tile" data-action="use-template" data-id="${template.id}" aria-label="${escapeHTML(template.name)}"><span class="template-icon">${icon(template.iconKey||'category')}</span><span>${escapeHTML(template.name)}</span><small>${tileMode(template)==='ask-amount'?'+':escapeHTML(money(template.amountMinor))}</small>${tileCount(data,template,today())?`<b>×${tileCount(data,template,today())}</b>`:''}</button>`).join('')}</div>${templates.length>6?`<button type="button" class="button-tertiary quick-more" data-action="toggle-templates" aria-expanded="${showAllTemplates}">${showAllTemplates?'Свернуть':`Показать все траты (${templates.length})`}</button>`:''}`;
}

function renderFilterChips() {
  const chips=[];
  if(filters.accountId) chips.push(['accountId',data.accounts.find(a=>a.id===filters.accountId)?.name||'Счёт']);
  if(filters.kind!=='all') chips.push(['kind',kindLabels[filters.kind]]);
  if(filters.categoryId) chips.push(['categoryId',filters.categoryId==='uncategorized'?'Без категории':data.categories.find(c=>c.id===filters.categoryId)?.name||'Категория']);
  if(filters.sort!=='date-desc') chips.push(['sort',sortLabels[filters.sort]]);
  return `<div id="active-filters-bar" class="active-filters-bar" ${chips.length?'':'hidden'}>${chips.map(([key,label])=>`<button type="button" class="filter-chip" data-action="filter-remove" data-id="${key}" aria-label="Убрать фильтр: ${escapeHTML(label)}">${escapeHTML(label)} <span aria-hidden="true">×</span></button>`).join('')}${chips.length?'<button type="button" class="button-tertiary" data-action="reset-search">Сбросить</button>':''}</div>`;
}

function filterSheetContents() {
  const chip=(field,value,label)=>`<button type="button" class="filter-choice ${filterDraft[field]===value?'is-selected':''}" aria-pressed="${filterDraft[field]===value}" data-action="filter-draft" data-field="${field}" data-id="${escapeHTML(value===null?'all-null':value)}">${escapeHTML(label)}</button>`;
  const accounts=data.accounts.filter(a=>!a.archivedAt), categories=data.categories.filter(c=>!c.archivedAt&&(filterDraft.kind==='all'||c.kind===filterDraft.kind));
  return `<div class="filter-sections"><section><h3>Сортировка</h3><div class="filter-grid">${Object.entries(sortLabels).map(([v,l])=>chip('sort',v,l)).join('')}</div></section><section><h3>Тип операции</h3><div class="filter-kinds">${Object.entries(kindLabels).map(([v,l])=>chip('kind',v,l)).join('')}</div></section><section><h3>Счёт</h3><div class="filter-choices">${chip('accountId',null,'Все счета')}${accounts.map(a=>chip('accountId',a.id,a.name)).join('')}</div></section><section><h3>Категория</h3>${filterDraft.kind==='transfer'?'<p class="filter-hint">У переводов нет категории</p>':`<div class="filter-choices">${chip('categoryId',null,'Все')}${chip('categoryId','uncategorized','Без категории')}${categories.map(c=>chip('categoryId',c.id,c.name)).join('')}</div>`}</section></div>`;
}
function refreshFilterSheet() {
  const container=modalRoot.querySelector('#filter-content');if(!container)return;
  container.innerHTML=filterSheetContents();
  modalRoot.querySelector('#filter-apply').textContent=`Показать ${selectOperations(data,filterDraft).rows.length}`;
}
function openFilters() {
  filterDraft={...filters};
  openModal(`${sheetHeader('Фильтры и сортировка')}<div class="sheet-body filter-sheet-body" id="filter-content">${filterSheetContents()}</div><div class="sheet-actions filter-footer"><button type="button" class="button-secondary" data-action="filter-reset-draft">Сбросить</button><button type="button" class="button-primary" id="filter-apply" data-action="filter-apply">Показать ${selectOperations(data,filterDraft).rows.length}</button></div>`,'filters');
}

function renderTransactions() {
  const result = selectOperations(data, filters), filtered=result.rows;
  const active = !!filters.query.trim() || countRules(filters)>0;
  const summary = active ? `<p class="filter-summary">${result.realCount} записей · сумма <span class="private-money">${result.amount===null?'Слишком большая сумма':escapeHTML(money(result.amount))}</span></p>` : '';
  if (!filtered.length) return summary + `<div class="empty-state"><span class="empty-icon">${icon(active ? 'search' : 'receipt')}</span><h3>${active ? 'По этим фильтрам операций нет' : 'Здесь начнётся ваша история'}</h3><button class="button-primary" data-action="${active ? 'reset-search' : 'open-quick-add'}">${active ? 'Сбросить фильтры' : 'Записать расход'}</button></div>`;
  const groups = new Map();
  for (const operation of filtered) {
    const groupKey = result.grouped ? operation.date : 'flat';
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(operation);
  }
  return summary + [...groups].map(([date, operations]) => {
    const spent = total(operations.filter((operation) => operation.kind === 'expense' && !operation.isTrial).map((operation) => operation.amountMinor));
    const dayLabel = date === 'flat' ? '' : date === today() ? 'Сегодня' : new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(dateObject(date));
    return `<div class="${result.grouped?'transaction-group':'transaction-list-flat'}">${result.grouped ? `<div class="group-heading"><h3>${escapeHTML(dayLabel)}</h3><span>${escapeHTML(money(spent))}</span></div>` : ''}${operations.map((operation) => {
      const category = data.categories.find((item) => item.id === operation.categoryId);
      const account = data.accounts.find((item) => item.id === operation.accountId);
      const transfer = operation.kind === 'transfer';
      const destination = data.accounts.find((item) => item.id === operation.toAccountId);
      const label = operation.note || (transfer ? 'Перевод' : category?.name || (operation.kind === 'income' ? 'Доход' : 'Без категории'));
      return `<article class="transaction-row${operation.isTrial ? ' is-trial' : ''}" data-operation-id="${operation.id}"><span class="transaction-icon tint-${category?.colorToken || 'blue'}">${icon(transfer ? 'card' : operation.kind === 'income' ? 'income' : category?.iconKey || 'category')}</span><div class="transaction-body"><p class="transaction-title">${escapeHTML(label)}${transfer ? '<span class="transfer-badge" aria-label="Внутренний перевод">T</span>' : ''}${operation.isTrial ? '<span class="trial-badge">Пробная</span>' : ''}</p>${transfer ? '<span class="transaction-category">Внутренний перевод</span>' : `<button class="transaction-category" data-action="change-category" data-id="${operation.id}" aria-label="Изменить категорию: ${escapeHTML(category?.name || 'Без категории')}">${escapeHTML(category?.name || 'Без категории')}</button>`}<span class="transaction-meta">${!result.grouped ? escapeHTML(shortDate(operation.date))+' · ' : ''}${escapeHTML(account?.name || 'Счёт')}${transfer ? ` → ${escapeHTML(destination?.name || 'Счёт')}` : operation.contextTag ? ` · ${escapeHTML(operation.contextTag)}` : ''}</span></div><div class="transaction-end"><strong class="transaction-amount${operation.kind === 'income' ? ' is-income' : ''}">${data.settings.privacyEnabled ? '••••' : transfer ? '' : operation.kind === 'income' ? '+' : '−'}${data.settings.privacyEnabled ? '' : escapeHTML(formatNumber(operation.amountMinor, data.settings.currency))}<small>${data.settings.privacyEnabled ? '<span class="sr-only">Сумма скрыта</span>' : escapeHTML(currencySymbol(data.settings.currency))}</small></strong><button class="row-menu icon-button" data-action="operation-menu" data-id="${operation.id}" aria-label="Действия с операцией ${escapeHTML(label)}">${icon('more')}</button></div></article>`;
    }).join('')}</div>`;
  }).join('');
}

function renderInstallHint() {
  return installHintVisible ? `<aside class="install-hint"><div><strong>Пусть будет под рукой</strong><p>В Safari нажмите «Поделиться», затем «На экран “Домой”».</p></div><button class="icon-button" data-action="dismiss-install" aria-label="Закрыть подсказку">${icon('close')}</button></aside>` : '';
}

function openModal(content, kind, opener = document.activeElement) {
  clearTimeout(toastTimer); toastRoot.textContent = ''; undoAction = null;
  if (sheetController) sheetController.dispose();
  sheetKind = kind;
  sheetController = openSheet({ root: modalRoot, content, opener,
    onClose: () => {
      sheetController = null; sheetKind = null; draft = null;
      if (dayChangedWhileSheetOpen) { dayChangedWhileSheetOpen = false; render(); }
    },
  });
  modalRoot.querySelector('.quick-sheet')?.setAttribute('data-kind', kind);
  modalRoot.querySelectorAll('form').forEach((form) => { form.dataset.baseRevision = String(dataRevision); });
}

function closeModal() {
  sheetController?.close();
}

function sheetHeader(title) {
  return `<div class="sheet-handle" aria-hidden="true"></div><header class="sheet-header"><h2 class="sheet-title" id="sheet-title">${escapeHTML(title)}</h2><button class="icon-button" data-action="close-sheet" aria-label="Закрыть">${icon('close')}</button></header>`;
}

function openQuickAdd({ operation = null, duplicate = false, trial = false } = {}) {
  const kind = operation?.kind || 'expense';
  draft = {
    id: duplicate ? null : operation?.id || null, kind,
    currency: data.settings.currency, operationRevision: duplicate ? null : operation?.revision,
    expression: operation ? inputAmount(operation.amountMinor, data.settings.currency) : '',
    accountId: operation?.accountId || filters.accountId || data.accounts[0].id,
    toAccountId: operation?.toAccountId || data.accounts.find((account) => account.id !== (operation?.accountId || filters.accountId || data.accounts[0].id))?.id,
    categoryId: operation?.categoryId || null, contextTag: operation?.contextTag || 'Нужное',
    templateId: operation?.templateId || null, excludeFromDailyLimit: !!operation?.excludeFromDailyLimit, note: operation?.note || '', date: duplicate ? today() : operation?.date || today(), isTrial: trial || (!duplicate && !!operation?.isTrial),
  };
  openModal(renderQuickAdd(), 'quick');
  updateAmount();
}

function applyReceiptText(text) {
  if(data.settings.currency!=='RUB') { showToast('Чек в рублях: выберите RUB в настройках'); return false; }
  const parsed=parseBankScreenshotText(text,{accounts:data.accounts,categories:data.categories,nowDate:today()});
  if(!parsed)return false;
  if(!draft)openQuickAdd();
  Object.assign(draft,{kind:parsed.kind,expression:inputAmount(parsed.amountMinor,'RUB'),accountId:parsed.accountId||draft.accountId,categoryId:parsed.categoryId,date:parsed.date,note:parsed.note,templateId:null,replaceAmount:true});
  if(draft.toAccountId===draft.accountId)draft.toAccountId=data.accounts.find(a=>a.id!==draft.accountId)?.id;
  openModal(renderQuickAdd(),'quick'); updateAmount(); sound.play('select');
  showToast(parsed.kind==='transfer'?'Чек распознан, проверьте сумму и счёт получателя':'Чек распознан, проверьте сумму');
  return true;
}
function manualReceipt() {
  openModal(`${sheetHeader('Из чека')}<div class="sheet-form"><p>Скопируйте распознанный текст со скриншота. Всё обрабатывается на устройстве.</p><textarea id="receipt-text" class="text-input" rows="6" placeholder="Вставьте текст чека" aria-label="Текст чека"></textarea><p id="receipt-error" class="error-message" hidden role="alert"></p><button type="button" class="button-primary" data-action="parse-receipt">Разобрать</button></div>`,'receipt');
}
function renderQuickAdd() {
  const keys = [['7', '7'], ['8', '8'], ['9', '9'], ['÷', '/'], ['4', '4'], ['5', '5'], ['6', '6'], ['×', '*'], ['1', '1'], ['2', '2'], ['3', '3'], ['−', '-'], [',', '.'], ['0', '0'], ['⌫', 'backspace'], ['+', '+']];
  return `${sheetHeader(draft.id ? 'Изменить запись' : draft.isTrial ? 'Пробная запись' : 'Новая запись')}
    <div class="sheet-body"><div class="entry-kind" role="group" aria-label="Тип операции">${[['expense', 'Расход'], ['income', 'Доход'], ['transfer', 'Перевод']].map(([kind, label]) => `<button data-action="entry-kind" data-kind="${kind}" class="${draft.kind === kind ? 'is-selected' : ''}" aria-pressed="${draft.kind === kind}">${label}</button>`).join('')}</div>
    <div class="amount-display"><p class="amount-expression" id="entry-expression" hidden>0</p><p class="amount-value" id="entry-value" aria-live="off">0 <span>${escapeHTML(currencySymbol(data.settings.currency))}</span></p><button class="button-tertiary" data-action="clear-amount" hidden>Очистить</button></div>
    <div class="entry-selectors"><label class="select-field"><span id="entry-account-label">${draft.kind === 'transfer' ? 'Со счёта' : 'Счёт'}</span><select id="entry-account" aria-label="Счёт списания">${accountOptions(draft.accountId)}</select></label><label class="select-field" id="entry-category-field" ${draft.kind === 'transfer' ? 'hidden' : ''}><span>Категория</span><select id="entry-category" aria-label="Категория">${categoryOptions(draft.kind, draft.categoryId)}</select></label><label class="select-field" id="entry-transfer-field" ${draft.kind === 'transfer' ? '' : 'hidden'}><span>На счёт</span><select id="entry-destination" aria-label="Счёт зачисления">${accountOptions(draft.toAccountId)}</select></label></div>
    <div class="entry-date"><button type="button" data-action="entry-date" data-id="today">Сегодня</button><button type="button" data-action="entry-date" data-id="yesterday">Вчера</button><label><span class="sr-only">Дата операции</span><input id="entry-date" type="date" max="${today()}" value="${escapeHTML(draft.date)}"></label></div>
    <div class="entry-meta"><button type="button" class="entry-context" id="entry-contexts" data-action="cycle-context" aria-label="Контекст: ${escapeHTML(draft.contextTag || 'Нужное')}. Изменить" ${draft.kind === 'transfer' ? 'hidden' : ''}>${escapeHTML(draft.contextTag || 'Нужное')}</button><button type="button" class="entry-note-toggle" data-action="read-receipt">Из чека</button><button type="button" class="entry-note-toggle" data-action="toggle-entry-note" aria-expanded="${!!draft.note}" aria-controls="entry-note-field">${draft.note ? 'Заметка' : '+ Заметка'}</button></div>
    <label class="entry-note" id="entry-note-field" ${draft.note ? '' : 'hidden'}><span class="sr-only">Заметка</span><input class="text-input" id="entry-note" type="text" maxlength="140" placeholder="Заметка, если хочется" value="${escapeHTML(draft.note)}" autocomplete="off"></label>
    <p class="error-message" id="entry-error" role="alert" hidden></p>${draft.isTrial ? '<p class="field-hint trial-note">Пробная: не влияет на деньги и морковки.</p>' : ''}
    <label class="large-toggle"><input type="checkbox" id="entry-large" ${draft.excludeFromDailyLimit?'checked':''}> Разовая крупная · вне дневного лимита</label>
    ${draft.templateId?`<div class="recent-prices">${recentPrices(data,draft.categoryId).map(value=>`<button type="button" data-action="recent-price" data-id="${value}">${escapeHTML(money(value))}</button>`).join('')}</div>`:''}
    <div class="sheet-keyboard"><div class="keypad" role="group" aria-label="Калькулятор суммы">${keys.map(([label, key]) => `<button class="key ${['/', '*', '-', '+'].includes(key) ? 'key-operator' : key === 'backspace' ? 'key-delete' : ''}" data-action="calculator-key" data-key="${key}" aria-label="${escapeHTML(({ '/': 'Разделить', '*': 'Умножить', '-': 'Вычесть', '+': 'Сложить', '.': 'Десятичная запятая', backspace: 'Удалить последнюю цифру' })[key] || label)}">${label}</button>`).join('')}</div>
    <button class="button-primary sheet-save" data-action="save-entry" id="entry-save">${draft.isTrial ? 'Сохранить пробную' : draft.id ? 'Сохранить изменения' : 'Записать расход'}</button></div></div>`;
}

function accountOptions(selected) {
  return data.accounts.map((account) => `<option value="${account.id}" ${account.id === selected ? 'selected' : ''}>${escapeHTML(account.name)}</option>`).join('');
}

function categoryOptions(kind, selected) {
  return `<option value="">Без категории</option>${data.categories.filter((category) => category.kind === kind).map((category) => `<option value="${category.id}" ${category.id === selected ? 'selected' : ''}>${escapeHTML(category.name)}</option>`).join('')}`;
}

function updateAmount() {
  if (!draft || sheetKind !== 'quick') return;
  const expression = modalRoot.querySelector('#entry-expression');
  const value = modalRoot.querySelector('#entry-value');
  if (!expression || !value) return;
  expression.textContent = (draft.expression || '0').replaceAll('*', '×').replaceAll('/', '÷').replaceAll('.', ',');
  let showExpression = /[+*/-]/.test(draft.expression);
  try {
    const amount = evaluateExpression(draft.expression || '0', data.settings.currency);
    showExpression ||= amount > 0;
    value.textContent = `${formatNumber(amount, data.settings.currency)}\u00a0${currencySymbol(data.settings.currency)}`;
  } catch {
    value.textContent = `— ${currencySymbol(data.settings.currency)}`;
  }
  expression.hidden = !showExpression;
  fitAmount(value);
  modalRoot.querySelector('[data-action="clear-amount"]').hidden = !showExpression;
  const save = modalRoot.querySelector('#entry-save');
  save.textContent = draft.isTrial ? 'Сохранить пробную' : draft.id ? 'Сохранить изменения' : draft.kind === 'transfer' ? 'Перевести' : draft.kind === 'income' ? 'Записать доход' : 'Записать расход';
  hideError('entry-error');
}

function calculatorKey(key) {
  if (!draft) return;
  sound.play('key');
  if(draft.replaceAmount){if(/^[0-9.]$/.test(key))draft.expression='';draft.replaceAmount=false;}
  if (key === 'backspace') draft.expression = draft.expression.slice(0, -1);
  else if (draft.expression.length < 96) {
    if (draft.expression === '0' && /\d/.test(key)) draft.expression = key;
    else draft.expression += key;
  }
  updateAmount();
}

function setOccurrencePayment(snapshot, operation, paid) {
  if (!operation?.occurrenceId) return;
  const occurrence = snapshot.recurringOccurrences.find((item) => item.id === operation.occurrenceId);
  if (!occurrence) return;
  if (paid) { occurrence.status = 'paid'; occurrence.paidOperationId = operation.id; }
  else if (occurrence.paidOperationId === operation.id) { occurrence.status = 'reserved'; delete occurrence.paidOperationId; }
}

async function saveEntry() {
  if (!draft || saveInProgress || pendingWrites) return;
  saveInProgress = true;
  const entry = { ...draft };
  try {
    if (entry.currency && entry.currency !== data.settings.currency) throw new Error('Валюта учёта изменилась. Откройте запись заново.');
    const amountMinor = evaluateExpression(entry.expression, data.settings.currency);
    if (amountMinor <= 0) throw new Error('Введите сумму больше нуля');
    if (entry.kind === 'transfer' && amountMinor === 0) throw new Error('Перевод должен быть больше нуля');
    if (entry.kind === 'transfer' && entry.accountId === entry.toAccountId) throw new Error('Выберите разные счета');
    if (entry.kind === 'transfer' && !data.accounts.some((account) => account.id === entry.toAccountId)) throw new Error('Выберите счёт зачисления');
    const existing = entry.id ? structuredClone(data.operations.find((operation) => operation.id === entry.id)) : null;
    if (entry.id && !existing) throw new Error('Эта запись уже удалена в другой вкладке');
    if (existing && entry.operationRevision !== undefined && existing.revision !== entry.operationRevision) throw new Error('Запись изменилась в другой вкладке. Откройте её заново.');
    const date = validateEntryDate(entry.date || today(), today());
    const operation = existing ? { ...existing, updatedAt: new Date().toISOString(), revision: existing.revision + 1 } : stamp({ date, tags: [] });
    Object.assign(operation, { kind: entry.kind, amountMinor, accountId: entry.accountId,
      categoryId: entry.kind === 'transfer' ? null : entry.categoryId,
      contextTag: entry.kind === 'transfer' ? null : entry.contextTag, note: entry.note.trim(), isTrial: entry.isTrial, date, templateId:entry.templateId||null, excludeFromDailyLimit:!!entry.excludeFromDailyLimit });
    if (entry.kind === 'transfer') operation.toAccountId = entry.toAccountId;
    else delete operation.toAccountId;
    if (entry.kind !== 'expense') delete operation.occurrenceId;
    if (entry.kind !== 'transfer') delete operation.goalEntryId;
    if (!data.accounts.some((account) => account.id === operation.accountId)) throw new Error('Выберите счёт');
    const before = metrics();
    await commitChange((candidate) => {
      if (existing && existing.occurrenceId !== operation.occurrenceId) setOccurrencePayment(candidate, existing, false);
      candidate.operations = existing ? candidate.operations.map((item) => item.id === operation.id ? operation : item) : [...candidate.operations, operation];
      refreshCarrot(candidate, operation.date, today());
      if (existing && existing.date !== operation.date) refreshCarrot(candidate, existing.date, today());
      setOccurrencePayment(candidate, operation, true);
      for(const template of candidate.templates) if(template.categoryId===operation.categoryId) template.recentAmounts=recentPrices(candidate,operation.categoryId);
      candidate.settings.onboardingComplete = true;
    });
    draft = null;
    closeModal();
    render();
    const after = metrics();
    const warning = !operation.isTrial && operation.kind === 'expense'
      && ((before.safe >= 0 && after.safe < 0) || (before.progress <= before.pace && after.progress > after.pace));
    sound.play(warning ? 'warning' : 'success');
    showToast(operation.isTrial ? 'Пробная запись сохранена' : existing ? 'Изменения сохранены' : operation.kind === 'transfer' ? 'Перевод выполнен' : operation.kind === 'income' ? 'Доход записан' : 'Расход записан', async () => {
      await commitChange((candidate) => {
        setOccurrencePayment(candidate, operation, false);
        candidate.operations = existing ? candidate.operations.map((item) => item.id === operation.id ? existing : item)
          : candidate.operations.filter((item) => item.id !== operation.id);
        if (existing) setOccurrencePayment(candidate, existing, true);
      });
      render(); showToast('Запись отменена');
    });
    if(entry.templateId&&!entry.id){const template=data.templates.find(t=>t.id===entry.templateId);toastRoot.querySelector('.undo-toast').insertAdjacentHTML('beforeend','<button data-action="other-price">Другая цена</button>');lastQuickOperation=operation.id;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toastRoot.textContent='';undoAction=null;},4000);}
    if (!operation.isTrial) pwa?.showInstallHint();
  } catch (error) {
    sound.play('warning');
    animate(document.getElementById('entry-value'),[{transform:'translateX(0)'},{transform:'translateX(-7px)'},{transform:'translateX(6px)'},{transform:'translateX(-3px)'},{transform:'translateX(0)'}],280);
    if (document.getElementById('entry-error')) showError('entry-error', error.message);
    else showToast(error.message);
  } finally {
    saveInProgress = false;
  }
}

function openTemplateAmount(template, operation = null) {
  openQuickAdd({operation});
  Object.assign(draft,{templateId:template.id,kind:template.kind,accountId:template.accountId,categoryId:template.categoryId,contextTag:template.contextTag,note:template.note||template.name,expression:operation?inputAmount(operation.amountMinor,data.settings.currency):tileMode(template)==='instant'?inputAmount(template.amountMinor,data.settings.currency):'',replaceAmount:true});
  openModal(renderQuickAdd(),'quick'); updateAmount();
}
async function useTemplate(id) {
  const template=data.templates.find(t=>t.id===id);if(!template||saveInProgress)return;
  if(tileMode(template)==='ask-amount'||template.amountMinor<=0){openTemplateAmount(template);return;}
  if(performance.now()-lastTemplateCommitAt<350)return;lastTemplateCommitAt=performance.now();
  draft={templateId:id,kind:template.kind,expression:inputAmount(template.amountMinor,data.settings.currency),accountId:template.accountId,categoryId:template.categoryId,contextTag:template.contextTag,currency:data.settings.currency,note:template.note||template.name,date:today(),isTrial:false};
  await saveEntry();
}

function showBreakdown() {
  const budget = metrics();
  openModal(`${sheetHeader('Можно сегодня')}<div class="sheet-form"><p class="sheet-intro">Остаток бюджета распределён на дни до ${escapeHTML(shortDate(addDays(budget.end, -1)))}, включая сегодня.</p><dl class="breakdown-list"><div><dt>Бюджет периода</dt><dd>${escapeHTML(money(budget.baseBudget))}</dd></div><div><dt>Перенос прошлого периода</dt><dd>${escapeHTML(money(budget.carryIn))}</dd></div><div><dt>Потрачено</dt><dd>− ${escapeHTML(money(budget.spent))}</dd></div><div><dt>Разовые вне дневного лимита</dt><dd>+ ${escapeHTML(money(budget.excluded))}</dd></div><div><dt>Отложено в копилки</dt><dd>− ${escapeHTML(money(budget.goals))}</dd></div><div><dt>Зарезервировано на платежи</dt><dd>− ${escapeHTML(money(budget.reserved))}</dd></div><div><dt>Осталось дней</dt><dd>${budget.remaining}</dd></div><div><dt>Можно сегодня</dt><dd>${escapeHTML(money(budget.safe))}</dd></div></dl><p class="field-hint">Кольцо сравнивает переменные расходы со свободным бюджетом после обязательств и копилок. Переводы и пробные записи не входят в расходы. Доход пополняет счёт, но не увеличивает бюджет автоматически.</p><button class="button-secondary" data-action="edit-cycle">Бюджет и цикл</button></div>`, 'breakdown');
}

function openCycleSettings() {
  const budget = metrics();
  const pending = [...data.cyclePolicies].filter((policy) => policy.effectiveFrom > today())
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];
  const policy = pending || budget.policy;
  openModal(`${sheetHeader('Бюджет и цикл')}<form id="cycle-form" class="sheet-form cycle-form" novalidate><p class="sheet-intro">Текущий период: ${escapeHTML(shortDate(budget.start))} — ${escapeHTML(shortDate(addDays(budget.end, -1)))}. Обычный цикл изменится со следующего периода, свои даты применятся сразу.</p>${pending ? '<p class="field-hint">На следующий период уже есть план. Его можно изменить здесь.</p>' : ''}<div class="field-group"><label class="field-label" for="cycle-budget">Бюджет периода, ${escapeHTML(currencySymbol(data.settings.currency))}</label><input class="text-input" id="cycle-budget" name="budget" inputmode="decimal" autocomplete="off" value="${inputAmount(policy.baseBudgetMinor, data.settings.currency)}"></div><div class="field-group"><label class="field-label" for="cycle-kind">Расчётный цикл</label><select class="text-input" id="cycle-kind" name="kind"><option value="monthly" ${policy.kind !== 'fixedDays' ? 'selected' : ''}>Месяц с выбранного числа</option><option value="fixedDays" ${policy.kind === 'fixedDays' ? 'selected' : ''}>Определённое число дней</option></select></div><div class="field-group" id="cycle-monthly-field"><label class="field-label" for="cycle-month-day">День начала периода</label><input class="text-input" id="cycle-month-day" name="monthDay" type="number" inputmode="numeric" min="1" max="31" value="${policy.monthDay || 1}"><p class="field-hint">Для 29–31 числа в коротком месяце используем последний день.</p></div><div class="field-group" id="cycle-fixed-field"><label class="field-label" for="cycle-length">Дней в периоде</label><input class="text-input" id="cycle-length" name="lengthDays" type="number" inputmode="numeric" min="1" max="366" value="${policy.lengthDays || 14}"><p class="field-hint">Первый цикл начнётся ${escapeHTML(shortDate(budget.end))}.</p></div><label class="toggle-row"><span><strong>Переносить остаток и перерасход</strong><small>Экономия добавится к следующему бюджету, перерасход уменьшит его.</small></span><input type="checkbox" name="rolloverEnabled" ${policy.rolloverEnabled ? 'checked' : ''}></label><p class="cycle-preview" id="cycle-preview" role="status"></p><p class="error-message" id="cycle-error" role="alert" hidden></p><button class="button-primary" type="submit">Сохранить план</button></form>`, 'cycle');
  const kindSelect=document.getElementById('cycle-kind');
  kindSelect.insertAdjacentHTML('beforeend', '<option value="dateRange">Свои даты</option>');
  document.getElementById('cycle-fixed-field').insertAdjacentHTML('afterend', `<div id="cycle-range-field" class="cycle-range" hidden><label class="field-group date-field">С какого числа<input class="text-input" type="date" name="rangeStart" value="${budget.start}"></label><label class="field-group date-field">По какое число включительно<input class="text-input" type="date" name="rangeEnd" value="${addDays(budget.end,-1)}"></label><p class="field-hint">Период должен включать сегодня. Затем повторится с той же длиной.</p></div>`);
  document.querySelector('#cycle-form .cycle-preview').insertAdjacentHTML('beforebegin', `<label class="toggle-row"><span><strong>Применить бюджет к текущему периоду</strong><small>Для своих дат бюджет применяется к выбранному периоду сразу.</small></span><input type="checkbox" name="applyCurrent" ${budget.baseBudget === 0 ? 'checked' : ''}></label>`);
  updateCyclePreview();
}

function readCycleForm(form) {
  const fields = new FormData(form);
  const kind = String(fields.get('kind'));
  if (!['monthly', 'fixedDays', 'dateRange'].includes(kind)) throw new Error('Выберите тип цикла');
  const monthDay = Number(fields.get('monthDay'));
  const lengthDays = Number(fields.get('lengthDays'));
  if (kind === 'monthly' && (!Number.isInteger(monthDay) || monthDay < 1 || monthDay > 31)) throw new Error('Укажите число от 1 до 31');
  if (kind === 'fixedDays' && (!Number.isInteger(lengthDays) || lengthDays < 1 || lengthDays > 366)) throw new Error('Укажите от 1 до 366 дней');
  if (kind === 'dateRange') {
    const start=String(fields.get('rangeStart')||''), end=String(fields.get('rangeEnd')||'');
    let length; try { length=daysBetween(start,end)+1; } catch { throw new Error('Выберите обе даты'); }
    if(length<1 || length>366) throw new Error('Период должен составлять от 1 до 366 дней');
    if(start>today() || end<today()) throw new Error('Выберите период, включающий сегодня');
    return {kind:'fixedDays',monthDay:1,lengthDays:length,anchorDate:start,effectiveFrom:start,rolloverEnabled:fields.has('rolloverEnabled')};
  }
  const effectiveFrom = metrics().end;
  return { kind, monthDay: kind === 'monthly' ? monthDay : 1,
    lengthDays: kind === 'fixedDays' ? lengthDays : 14,
    anchorDate: effectiveFrom, effectiveFrom, rolloverEnabled: fields.has('rolloverEnabled') };
}

function updateCyclePreview() {
  const form = document.getElementById('cycle-form');
  if (!form) return;
  const fixed = form.elements.kind.value === 'fixedDays';
  const range = form.elements.kind.value === 'dateRange';
  document.getElementById('cycle-monthly-field').hidden = fixed || range;
  document.getElementById('cycle-fixed-field').hidden = !fixed;
  document.getElementById('cycle-range-field').hidden = !range;
  const preview = document.getElementById('cycle-preview');
  try {
    const policy = readCycleForm(form);
    const first = cycleForDate(policy.effectiveFrom, policy);
    const text = `Первый период: ${shortDate(policy.effectiveFrom)} — ${shortDate(addDays(first.end, -1))} ${range ? 'Затем повторяется с той же длиной.' : fixed ? '' : 'Затем — каждый месяц с выбранного числа.'}`;
    if (preview.textContent !== text) preview.textContent = text;
  } catch (error) { preview.textContent = error.message; }
}

async function deleteOperation(id) {
  if (pendingWrites) throw new Error('Дождитесь сохранения текущего изменения');
  const operation = structuredClone(data.operations.find((item) => item.id === id));
  if (!operation) return;
  await commitChange((candidate) => {
    setOccurrencePayment(candidate, operation, false);
    candidate.operations = candidate.operations.filter((item) => item.id !== id);
  });
  const previousRows = captureRows(view);
  closeModal(); render(); settleRows(view,previousRows); sound.play('delete');
  showToast('Запись удалена', async () => {
    await commitChange((candidate) => {
      if (!candidate.operations.some((item) => item.id === operation.id)) candidate.operations.push(operation);
      setOccurrencePayment(candidate, operation, true);
    });
    render(); sound.play('success'); showToast('Запись восстановлена');
  });
}

function showCarrots() {
  const earned = data.carrotDays.filter((record) => record.status === 'earned').length;
  const current = data.carrotDays.find((record) => record.date === today());
  openModal(`${sheetHeader('Ваши морковки')}<div class="sheet-form carrot-explainer"><span class="carrot-icon">${icon('carrot')}</span><h3>${earned} ${earned === 1 ? 'морковка' : 'морковок'}</h3><p>Маленькая награда за спокойный темп.</p><p>Перед первой настоящей тратой дня мы запоминаем, сколько можно потратить. Если к концу дня положительные расходы не превысили этот лимит и он был больше нуля, на следующий день появляется морковка.</p><p class="field-hint">День заканчивается в полночь по Москве. Нужна хотя бы одна настоящая положительная трата. Доходы и пробные записи не участвуют. За один день начисляется только одна морковка.</p>${current ? `<p class="carrot-status">Сегодняшний ориентир: ${escapeHTML(money(current.allowanceMinor))}. Результат узнаем завтра.</p>` : '<p class="carrot-status">Первая обычная трата начнёт сегодняшний день.</p>'}<p class="carrot-status">Ozon: ${data.ozonCheckins.length} ${data.ozonCheckins.length === 1 ? 'отметка' : 'отметок'} за всё время. Это отдельный ручной чек-ин.</p><p class="storage-status">${escapeHTML(storageLabel())}</p><button class="button-secondary" data-action="close-sheet">Буду в своём темпе</button></div>`, 'carrots');
}

function openBalances() {
  openModal(`${sheetHeader('Начальные остатки')}<form id="balances-form" class="sheet-form" novalidate><p class="sheet-intro">Укажите деньги, которые были на счетах до ваших записей. Это не доход и не увеличивает бюджет.</p>${data.accounts.map((account) => `<div class="field-group"><label class="field-label" for="balance-${account.id}">${escapeHTML(account.name)}</label><input class="text-input" id="balance-${account.id}" name="${account.id}" value="${inputAmount(account.openingBalanceMinor, data.settings.currency)}" inputmode="decimal" autocomplete="off"></div>`).join('')}<p class="error-message" id="balances-error" role="alert" hidden></p><button class="button-primary" type="submit">Сохранить остатки</button></form>`, 'balances');
}

function operationMenu(id) {
  const operation = data.operations.find((item) => item.id === id);
  if (!operation) return;
  openModal(`${sheetHeader(operation.note || 'Действия с записью')}<div class="sheet-form operation-actions"><p class="operation-detail">${escapeHTML(money(operation.amountMinor))}${operation.isTrial ? ' · Пробная' : ''}</p><button class="button-secondary" data-action="edit-operation" data-id="${id}">Изменить запись</button><button class="button-secondary" data-action="add-to-operation" data-id="${id}">Докинуть сумму</button><button class="button-secondary" data-action="duplicate-operation" data-id="${id}">${operation.isTrial ? 'Записать похожую обычную трату' : 'Дублировать'}</button><button class="button-destructive" data-action="delete-operation" data-id="${id}">Удалить запись</button></div>`, 'operation');
}

function categoryPicker(id) {
  const operation = data.operations.find((item) => item.id === id);
  if (!operation) return;
  const categories = [null, ...data.categories.filter((category) => category.kind === operation.kind)];
  openModal(`${sheetHeader('Категория')}<div class="sheet-form category-picker">${categories.map((category) => `<button class="category-option ${operation.categoryId === (category?.id || null) ? 'is-selected' : ''}" data-action="set-operation-category" data-id="${id}" data-category="${category?.id || ''}"><span class="transaction-icon tint-${category?.colorToken || 'blue'}">${icon(category?.iconKey || 'category')}</span><span>${escapeHTML(category?.name || 'Без категории')}</span>${operation.categoryId === (category?.id || null) ? icon('check') : ''}</button>`).join('')}</div>`, 'category');
}

function manageTemplates() {
  const templates = [...data.templates].sort((a, b) => a.sortOrder - b.sortOrder);
  openModal(`${sheetHeader('Быстрые шаблоны')}<div class="sheet-form"><p class="sheet-intro">Частые траты сохраняются сразу, для остальных откроется сумма. Порядок можно менять.</p><div class="template-manager">${templates.map((template, index) => `<div class="template-editor-row"><button class="template-edit-button" data-action="edit-template" data-id="${template.id}"><strong>${escapeHTML(template.name)}</strong><span>${template.amountMinor?escapeHTML(money(template.amountMinor)):'Указать сумму'}</span></button><div class="template-order"><button class="icon-button" data-action="move-template" data-id="${template.id}" data-direction="-1" aria-label="Переместить ${escapeHTML(template.name)} выше" ${index === 0 ? 'disabled' : ''}>↑</button><button class="icon-button" data-action="move-template" data-id="${template.id}" data-direction="1" aria-label="Переместить ${escapeHTML(template.name)} ниже" ${index === templates.length - 1 ? 'disabled' : ''}>↓</button></div></div>`).join('')}</div><button type="button" class="button-secondary" data-action="configure-tiles">Восстановить набор из Заметок</button><button class="button-primary" data-action="create-template">${icon('plus')} Новый шаблон</button></div>`, 'templates');
}

function editTemplate(id = null) {
  const template = id ? data.templates.find((item) => item.id === id) : null;
  openModal(`${sheetHeader(template ? 'Изменить шаблон' : 'Новый шаблон')}<form id="template-form" class="sheet-form" data-id="${id || ''}" novalidate><div class="field-group"><label class="field-label" for="template-name">Название</label><input class="text-input" id="template-name" name="name" maxlength="40" required autocomplete="off" placeholder="Например, кофе" value="${escapeHTML(template?.name || '')}"></div><div class="field-group"><label class="field-label">Режим</label><select class="text-input" name="mode"><option value="instant" ${tileMode(template||{})==='instant'?'selected':''}>Записывать сразу</option><option value="ask-amount" ${tileMode(template||{})==='ask-amount'?'selected':''}>Спрашивать сумму</option></select></div><div class="field-group"><label class="field-label" for="template-amount">Сумма, ${escapeHTML(currencySymbol(data.settings.currency))}</label><input class="text-input" id="template-amount" name="amount" inputmode="decimal" autocomplete="off" placeholder="250" value="${template ? inputAmount(template.amountMinor, data.settings.currency) : ''}"></div><div class="field-group"><label class="field-label" for="template-account">Счёт</label><select class="text-input" id="template-account" name="accountId">${accountOptions(template?.accountId || data.accounts[0].id)}</select></div><div class="field-group"><label class="field-label" for="template-category">Категория</label><select class="text-input" id="template-category" name="categoryId">${categoryOptions('expense', template?.categoryId)}</select></div><div class="field-group"><label class="field-label" for="template-context">Контекст</label><select class="text-input" id="template-context" name="contextTag">${CONTEXTS.map((tag) => `<option ${tag === (template?.contextTag || 'Нужное') ? 'selected' : ''}>${tag}</option>`).join('')}</select></div><p class="error-message" id="template-error" role="alert" hidden></p><button class="button-primary" type="submit">Сохранить шаблон</button>${template ? `<button class="button-destructive" type="button" data-action="delete-template" data-id="${id}">Удалить шаблон</button>` : ''}</form>`, 'template-editor');
}

function showError(id, message) {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = message;
  element.hidden = false;
}

function hideError(id) {
  const element = document.getElementById(id);
  if (element) element.hidden = true;
}

function showToast(message, undo = null) {
  clearTimeout(toastTimer);
  undoAction = undo;
  toastRoot.innerHTML = `<div class="undo-toast"><span>${escapeHTML(message)}</span>${undo ? '<button data-action="undo">Отменить</button>' : ''}</div>`;
  const panel = modalRoot.querySelector('.quick-sheet');
  if (panel) {
    let status = panel.querySelector('[data-sheet-status]');
    if (!status) {
      status = document.createElement('p'); status.className = 'sr-only';
      status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
      status.setAttribute('data-sheet-status', ''); panel.append(status);
    }
    status.textContent = message;
  }
  toastTimer = setTimeout(() => { toastRoot.textContent = ''; undoAction = null; }, undo ? 8000 : 4500);
}

function updateTransactionList() {
  const list = document.getElementById('transaction-list');
  if (list) {
    for (const dispose of viewDisposers) dispose?.();
    viewDisposers = [];
    list.innerHTML = renderTransactions();
    bindViewMotion();
    viewDisposers.push(bindChrome(view,sound));
  }
}


function activeTab() { const tab = location.hash.slice(1); return ['today','analytics','plan','settings'].includes(tab) ? tab : 'today'; }
const screens = createScreens({get:()=>data, commit:commitChange, render, money, icon, esc:escapeHTML,
  stamp, today, budget:metrics, cycle:cycleForDate, modal:openModal, close:closeModal,
  toast:showToast, editTemplate, budgetAt:date=>calculateBudget(data,date), amount:value=>evaluateExpression(value,data.settings.currency),
  input:value=>inputAmount(value,data.settings.currency), header:sheetHeader,
  storageLabel, success:()=>sound.play('success'), reset: async mode => {
    if (!['history','full'].includes(mode)) throw new Error('Неизвестный режим сброса');
    await commitChange(candidate => {
      if (mode === 'history') clearHistory(candidate, today());
      else { const fresh = createData(); for (const key of Object.keys(candidate)) delete candidate[key]; Object.assign(candidate, fresh); }
    }, { skipReconcile: true, fullReset: true });
    if (mode === 'full') { onboardingStep = 1; filters = initialFilters(); location.hash = 'today'; }
  }
});
document.addEventListener('change',event=>{void screens.file(event.target);});

document.addEventListener('pointerdown', (event) => { void sound.unlock(event); }, { capture: true, passive: true });
let tileHoldTimer=null;
const cancelTileHold=()=>{clearTimeout(tileHoldTimer);tileHoldTimer=null;};
document.addEventListener('pointerdown',event=>{const tile=event.target.closest('.quick-tile');if(!tile)return;heldTile=null;tileHoldTimer=setTimeout(()=>{const template=data.templates.find(t=>t.id===tile.dataset.id);if(template){heldTile=template.id;openTemplateAmount(template);}},300);},{passive:true});
document.addEventListener('pointerup',cancelTileHold);document.addEventListener('pointercancel',cancelTileHold);document.addEventListener('pointermove',event=>{if(event.movementX||event.movementY)cancelTileHold();},{passive:true});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const { action, id } = button.dataset;
  if (action === 'retry-start') { location.reload(); return; }
  if (!storageReady) return;
  if (pendingWrites && action !== 'close-sheet') { showToast('Сохраняем изменение…'); return; }
  try {
    if (!['calculator-key', 'save-entry', 'use-template', 'delete-operation', 'toggle-sound', 'undo', 'close-sheet'].includes(action)) sound.play('select');
    if (await screens.click(action, id || '')) return;
    if (action === 'open-quick-add') {
      if (data.settings.onboardingComplete) openQuickAdd();
    } else if (action === 'open-trial') openQuickAdd({ trial: true });
    else if (action === 'skip-trial') {
      await commitChange((candidate) => { candidate.settings.onboardingComplete = true; }); render();
    } else if (action === 'onboarding-back') { onboardingStep = 1; render(); }
    else if (action === 'toggle-privacy') {
      await commitChange((candidate) => { candidate.settings.privacyEnabled = !candidate.settings.privacyEnabled; }); render();
      view.querySelector('[data-action="toggle-privacy"]')?.focus({ preventScroll: true });
    } else if (action === 'cycle-theme') {
      const modes = ['system', 'dark', 'light'];
      await commitChange((candidate) => { candidate.settings.theme = modes[(modes.indexOf(candidate.settings.theme) + 1) % modes.length]; });
      render(); view.querySelector('[data-action="cycle-theme"]')?.focus({ preventScroll: true });
      showToast(`Тема: ${data.settings.theme === 'system' ? 'как в системе' : data.settings.theme === 'dark' ? 'тёмная' : 'светлая'}`);
    } else if (action === 'toggle-sound') {
      const enabled = data.settings.soundEnabled === false;
      sound.setEnabled(enabled);
      if (enabled) void sound.unlock(event);
      try { await commitChange((candidate) => { candidate.settings.soundEnabled = enabled; }); }
      catch (error) { sound.setEnabled(data.settings.soundEnabled !== false); throw error; }
      render(); view.querySelector('[data-action="toggle-sound"]')?.focus({ preventScroll: true });
      if (enabled) sound.play('select');
    } else if (action === 'entry-date' && draft) { draft.date = id === 'yesterday' ? addDays(today(), -1) : today(); document.getElementById('entry-date').value = draft.date; }
    else if (action === 'calculator-key') calculatorKey(button.dataset.key);
    else if (action === 'read-receipt') { let text=''; try { text=await navigator.clipboard?.readText(); } catch {} if(!applyReceiptText(text||''))manualReceipt(); }
    else if (action === 'parse-receipt') { if(!applyReceiptText(document.getElementById('receipt-text').value))showError('receipt-error','Сумма не найдена. Вставьте текст операции с суммой в рублях.'); }
    else if (action === 'clear-amount' && draft) { draft.expression = ''; updateAmount(); }
    else if (action === 'entry-kind' && draft) {
      draft.kind = button.dataset.kind; draft.categoryId = null;
      if (draft.kind === 'transfer') draft.contextTag = null;
      modalRoot.querySelectorAll('[data-action="entry-kind"]').forEach((item) => {
        const selected = item.dataset.kind === draft.kind;
        item.classList.toggle('is-selected', selected); item.setAttribute('aria-pressed', selected);
      });
      document.getElementById('entry-category-field').hidden = draft.kind === 'transfer';
      document.getElementById('entry-transfer-field').hidden = draft.kind !== 'transfer';
      document.getElementById('entry-contexts').hidden = draft.kind === 'transfer';
      if (draft.kind !== 'transfer' && !draft.contextTag) draft.contextTag = 'Нужное';
      if (draft.kind !== 'transfer') { const context = document.getElementById('entry-contexts'); context.textContent = draft.contextTag; context.setAttribute('aria-label', `Контекст: ${draft.contextTag}. Изменить`); }
      document.getElementById('entry-account-label').textContent = draft.kind === 'transfer' ? 'Со счёта' : 'Счёт';
      modalRoot.querySelector('#entry-category').innerHTML = categoryOptions(draft.kind, null);
      updateAmount();
    } else if (action === 'cycle-context' && draft) {
      draft.contextTag = CONTEXTS[(CONTEXTS.indexOf(draft.contextTag) + 1) % CONTEXTS.length];
      button.textContent = draft.contextTag;
      button.setAttribute('aria-label', `Контекст: ${draft.contextTag}. Изменить`);
    } else if (action === 'toggle-entry-note' && draft) {
      const field = document.getElementById('entry-note-field');
      field.hidden = !field.hidden;
      button.setAttribute('aria-expanded', String(!field.hidden));
      button.textContent = field.hidden ? '+ Заметка' : 'Заметка';
      if (!field.hidden) document.getElementById('entry-note').focus({ preventScroll: true });
    } else if (action === 'save-entry') await saveEntry();
    else if (action === 'use-template') { if(heldTile===id){heldTile=null;return;} await useTemplate(id); }
    else if (action === 'other-price') {const operation=data.operations.find(o=>o.id===lastQuickOperation),template=data.templates.find(t=>t.id===operation?.templateId);if(template)openTemplateAmount(template,operation);}
    else if (action === 'recent-price'&&draft) {draft.expression=inputAmount(Number(id),data.settings.currency);await saveEntry();}
    else if (action === 'add-to-operation') {const operation=data.operations.find(o=>o.id===id);if(operation){openQuickAdd({operation});draft.expression=inputAmount(operation.amountMinor,data.settings.currency)+'+';updateAmount();}}
    else if (action === 'configure-tiles') {await commitChange(c=>configureTiles(c,stamp));render();closeModal();}
    else if (action === 'toggle-templates') {showAllTemplates=!showAllTemplates;render();}

    else if (action === 'show-breakdown') showBreakdown();
    else if (action === 'edit-cycle') openCycleSettings();
    else if (action === 'show-carrots') showCarrots();
    else if (action === 'ozon-checkin') {
      const date = today();
      if (!checkedInOzon(date)) {
        await commitChange((candidate) => { if (!checkedInOzon(date, candidate)) candidate.ozonCheckins.push(date); });
        carrotFlash(button);
        button.classList.add('is-completed'); button.disabled = true;
        sound.play('success'); showToast('Ozon: отметка за сегодня сохранена');
        setTimeout(() => button.remove(), reducedMotion() ? 0 : 260);
      }
    } else if (action === 'edit-balances') openBalances();
    else if (action === 'account-filter') { filters.accountId = filters.accountId === id ? null : id; render(); }
    else if (action === 'clear-account-filter') { filters.accountId = null; render(); }
    else if (action === 'reset-search') { filters = initialFilters(); render(); }
    else if (action === 'notes-import') {notesPreview=null;openModal(`${sheetHeader('Импорт из Заметок')}<div class="sheet-form"><p>Вставьте записи с датами и суммами. История добавится к существующей базе в ${escapeHTML(data.settings.currency)}.</p><textarea class="text-input" id="notes-text" rows="8" aria-label="Текст заметок"></textarea><button type="button" class="button-primary" data-action="notes-preview">Проверить записи</button></div>`,'notes');}
    else if (action === 'notes-preview') {notesPreview=parseNotes(document.getElementById('notes-text').value,{today:today(),currency:data.settings.currency});openModal(`${sheetHeader('Проверить импорт')}<div class="sheet-form"><p>${notesPreview.rows.length} операций · ${escapeHTML(money(notesPreview.totalMinor))}</p><p>Счёт: ${escapeHTML(data.accounts[0].name)}. Строки без известной категории останутся без категории.</p><div class="notes-preview">${notesPreview.rows.map(r=>`<p>${escapeHTML(r.date)} · ${escapeHTML(r.note)} · ${escapeHTML(money(r.amountMinor))}</p>`).join('')}</div><p>Не распознано: ${notesPreview.unknown.length}</p>${notesPreview.unknown.map(r=>`<p>${r.line}: ${escapeHTML(r.text)}</p>`).join('')}<button type="button" class="button-primary" data-action="notes-confirm" ${notesPreview.rows.length?'':'disabled'}>Добавить историю</button></div>`,'notes-preview');}
    else if (action === 'notes-confirm') {if(!notesPreview)throw Error('Вставьте заметки снова');const preview=notesPreview;await commitChange(c=>{for(const row of preview.rows){let category=c.categories.find(x=>x.name===row.categoryName&&x.kind==='expense');if(row.categoryName&&!category){category=stamp({name:row.categoryName,kind:'expense',iconKey:'category',colorToken:'blue',sortOrder:c.categories.length});c.categories.push(category);}c.operations.push(stamp({date:row.date,note:row.note,amountMinor:row.amountMinor,accountId:c.accounts[0].id,categoryId:category?.id||null,kind:'expense',tags:[],contextTag:'Нужное',isTrial:false}));}for(const date of new Set(preview.rows.map(r=>r.date)))refreshCarrot(c,date,today());});notesPreview=null;closeModal();render();showToast('История добавлена');}
    else if (action === 'open-filters') openFilters();
    else if (action === 'filter-draft') { filterDraft = updateFilters(filterDraft,{[button.dataset.field]:id === 'all-null' ? null : id},data.categories); refreshFilterSheet(); }
    else if (action === 'filter-reset-draft') { filterDraft = {...initialFilters(),query:filters.query}; refreshFilterSheet(); }
    else if (action === 'filter-apply') { filters = {...filterDraft}; closeModal(); render(); sound.play('success'); }
    else if (action === 'filter-remove') { filters = updateFilters(filters,{[id]:id==='kind'?'all':id==='sort'?'date-desc':null},data.categories); render(); }
    else if (action === 'operation-menu') operationMenu(id);
    else if (action === 'change-category') categoryPicker(id);
    else if (action === 'set-operation-category') {
      await commitChange((candidate) => {
        const operation = candidate.operations.find((item) => item.id === id);
        if (!operation) throw new Error('Запись уже удалена');
        operation.categoryId = button.dataset.category || null; operation.revision += 1;
        operation.updatedAt = new Date().toISOString();
      });
      closeModal(); render(); showToast('Категория изменена');
    } else if (action === 'edit-operation' || action === 'duplicate-operation') {
      const operation = data.operations.find((item) => item.id === id);
      if (operation) openQuickAdd({ operation, duplicate: action === 'duplicate-operation' });
    } else if (action === 'delete-operation') await deleteOperation(id);
    else if (action === 'manage-templates') manageTemplates();
    else if (action === 'create-template') editTemplate();
    else if (action === 'edit-template') editTemplate(id);
    else if (action === 'delete-template') {
      const template = structuredClone(data.templates.find((item) => item.id === id));
      await commitChange((candidate) => { candidate.templates = candidate.templates.filter((item) => item.id !== id); });
      manageTemplates(); render(); sound.play('delete');
      showToast('Шаблон удалён', async () => {
        await commitChange((candidate) => { if (template && !candidate.templates.some((item) => item.id === id)) candidate.templates.push(template); });
        render(); if (sheetKind === 'templates') manageTemplates(); showToast('Шаблон восстановлен');
      });
    } else if (action === 'move-template') {
      await commitChange((candidate) => {
        const templates = [...candidate.templates].sort((a, b) => a.sortOrder - b.sortOrder);
        const index = templates.findIndex((item) => item.id === id);
        const next = index + Number(button.dataset.direction);
        if (index >= 0 && next >= 0 && next < templates.length) {
          [templates[index], templates[next]] = [templates[next], templates[index]];
          templates.forEach((template, order) => { template.sortOrder = order; }); candidate.templates = templates;
        }
      });
      manageTemplates(); render();
    } else if (action === 'undo') {
      const undo = undoAction; undoAction = null; clearTimeout(toastTimer); toastRoot.textContent = ''; await undo?.();
    } else if (action === 'dismiss-install') {
      pwa?.dismissInstallHint(); installHintVisible = false;
      const hint = document.getElementById('install-hint'); if (hint) hint.innerHTML = '';
    } else if (action === 'apply-update') {
      const applied = await pwa?.applyUpdate();
      if (!applied) showToast(sheetController ? 'Сначала завершите или закройте запись' : 'Обновление пока недоступно');
    }
  } catch (error) { showToast(error.message || 'Изменение не удалось сохранить'); }
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !['onboarding-budget-form', 'balances-form', 'template-form', 'cycle-form', 'entity-editor', 'goal-fund'].includes(form.id)) return;
  event.preventDefault();
  if (await screens.submit(event.target)) return;
  if (!storageReady || pendingWrites) return;
  const errorId = ({ 'onboarding-budget-form': 'onboarding-error', 'balances-form': 'balances-error', 'template-form': 'template-error', 'cycle-form': 'cycle-error' })[form.id];
  try {
    if (Number(form.dataset.baseRevision) !== dataRevision) throw new Error('Учёт изменился в другой вкладке. Откройте форму заново, чтобы сохранить новые данные.');
    const fields = new FormData(form);
    if (form.id === 'onboarding-budget-form') {
      const currency = String(fields.get('currency'));
      if (!CURRENCIES.includes(currency)) throw new Error('Выберите валюту');
      const budgetMinor = evaluateExpression(String(fields.get('budget')), currency);
      if (budgetMinor < 0) throw new Error('Бюджет не может быть отрицательным');
      await commitChange((candidate) => {
        const oldCurrency = candidate.settings.currency;
        if (oldCurrency !== currency && candidate.operations.some((operation) => !operation.isTrial)) throw new Error('Валюту нельзя менять у существующих записей');
        candidate.settings.currency = currency; candidate.settings.currencyDigits = currencyDigits(currency);
        candidate.settings.budgetConfigured = true; candidate.baseBudgetMinor = budgetMinor;
        const config = candidate.settings.cycle;
        candidate.cyclePolicies = [stamp({ ...config, effectiveFrom: cycleForDate(today(), config).start, baseBudgetMinor: budgetMinor })];
        if (oldCurrency !== currency) {
          const units = currency === 'RUB' ? [1500, 1200, 250, 350, 700, 500, 399]
            : currency === 'JPY' ? [2500, 2000, 400, 700, 1200, 800, 600] : [25, 20, 4, 6, 12, 8, 5];
          candidate.templates.forEach((template, index) => { template.amountMinor = units[index % units.length] * (10 ** currencyDigits(currency)); });
        }
      });
      onboardingStep = 2; render(); view.focus(); sound.play('select');
    } else if (form.id === 'balances-form') {
      const balances = data.accounts.map((account) => evaluateExpression(String(fields.get(account.id)), data.settings.currency));
      await commitChange((candidate) => {
        candidate.accounts.forEach((account, index) => { account.openingBalanceMinor = balances[index]; account.updatedAt = new Date().toISOString(); account.revision += 1; });
      });
      closeModal(); render(); sound.play('success'); showToast('Остатки сохранены');
    } else if (form.id === 'template-form') {
      const name = String(fields.get('name')).trim();
      if (!name) throw new Error('Назовите шаблон');
      const amountMinor = evaluateExpression(String(fields.get('amount')), data.settings.currency);
      if (amountMinor < 0) throw new Error('Сумма не может быть отрицательной');
      await commitChange((candidate) => {
        const existing = candidate.templates.find((template) => template.id === form.dataset.id);
        if (form.dataset.id && !existing) throw new Error('Этот шаблон уже удалён');
        const template = existing || stamp({ sortOrder: candidate.templates.length, kind: 'expense' });
        Object.assign(template, { name, amountMinor, accountId: String(fields.get('accountId')),
          categoryId: String(fields.get('categoryId')) || null, contextTag: String(fields.get('contextTag')),
          mode:String(fields.get('mode')||'instant'), note: name, updatedAt: new Date().toISOString(), revision: template.revision + (existing ? 1 : 0) });
        if (!existing) candidate.templates.push(template);
      });
      manageTemplates(); render(); sound.play('success'); showToast('Шаблон сохранён');
    } else if (form.id === 'cycle-form') {
      const policy = readCycleForm(form);
      const baseBudgetMinor = evaluateExpression(String(fields.get('budget')), data.settings.currency);
      if (baseBudgetMinor < 0) throw new Error('Бюджет не может быть отрицательным');
      await commitChange((candidate) => {
        if (fields.has('applyCurrent') && fields.get('kind') !== 'dateRange') applyCurrentBudget(candidate, today(), baseBudgetMinor);
        const existing = candidate.cyclePolicies.find((item) => item.effectiveFrom === policy.effectiveFrom);
        const next = existing ? { ...existing, updatedAt: new Date().toISOString(), revision: existing.revision + 1 } : stamp({});
        Object.assign(next, policy, { baseBudgetMinor });
        candidate.cyclePolicies = candidate.cyclePolicies.filter((item) => item.effectiveFrom < policy.effectiveFrom);
        const previousPolicy = calculateBudget(candidate, today()).policy;
        const sourceLimits = candidate.categoryBudgets.filter(limit => limit.policyId === previousPolicy.id);
        const retainedPolicyIds = new Set([...candidate.cyclePolicies.map(item => item.id), next.id]);
        candidate.categoryBudgets = candidate.categoryBudgets.filter(limit => retainedPolicyIds.has(limit.policyId));
        if (!existing) for (const limit of sourceLimits) candidate.categoryBudgets.push(stamp({policyId:next.id, categoryId:limit.categoryId, limitMinor:limit.limitMinor}));
        candidate.cyclePolicies.push(next);
      });
      closeModal(); render(); sound.play('success'); showToast(`Новый план начнётся ${shortDate(policy.effectiveFrom)}`);
    }
  } catch (error) { showError(errorId, error.message || 'Не удалось сохранить'); }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'onboarding-budget') { hideError('onboarding-error'); event.target.removeAttribute('aria-invalid'); }
  if (event.target.id === 'transaction-search') { filters.query = event.target.value; updateTransactionList(); }
  else if (event.target.id === 'entry-note' && draft) draft.note = event.target.value;
  else if (event.target.closest('#cycle-form')) updateCyclePreview();
});

document.addEventListener('change', (event) => {
  if (event.target.matches('[data-action=sort-templates]')) { templateSort=event.target.value; render(); return; }
  if (event.target.id === 'reset-ack') { const confirm = document.querySelector('[data-action="s4-reset-confirm"]'); if (confirm) confirm.disabled = !event.target.checked; }
  if (event.target.closest('#cycle-form')) updateCyclePreview();
  if (!draft) return;
  if (event.target.id === 'entry-large') draft.excludeFromDailyLimit=event.target.checked;
  if (event.target.id === 'entry-date') draft.date = event.target.value;
  if (event.target.id === 'entry-account') {
    draft.accountId = event.target.value;
    if (draft.kind === 'transfer' && draft.accountId === draft.toAccountId) {
      draft.toAccountId = data.accounts.find((account) => account.id !== draft.accountId)?.id;
      const destination = document.getElementById('entry-destination');
      if (destination) destination.value = draft.toAccountId || '';
    }
  }
  if (event.target.id === 'entry-destination') draft.toAccountId = event.target.value;
  if (event.target.id === 'entry-category') draft.categoryId = event.target.value || null;
});

document.addEventListener('keydown', (event) => {
  if (event.isTrusted) void sound.unlock(event);
  if (pendingWrites || sheetKind !== 'quick' || !draft || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target instanceof Element && target.closest('input,textarea,select,[contenteditable="true"]')) return;
  if (/^[0-9.+\-*/]$/.test(event.key)) { event.preventDefault(); calculatorKey(event.key); }
  else if (event.key === ',') { event.preventDefault(); calculatorKey('.'); }
  else if (event.key === 'Backspace') { event.preventDefault(); calculatorKey('backspace'); }
  else if (event.key === 'Enter' && target instanceof Element && !target.closest('button')) { event.preventDefault(); void saveEntry(); }
});

document.addEventListener('dblclick', async (event) => {
  if (!event.target.closest('[data-private-balance]') || pendingWrites || !storageReady) return;
  try { await commitChange((candidate) => { candidate.settings.privacyEnabled = !candidate.settings.privacyEnabled; }); render(); }
  catch (error) { showToast(error.message); }
});

document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
  if (activeTab() !== button.dataset.tab) { sound.play('select'); location.hash = button.dataset.tab; }
  view.scrollTo({top:0});
}));
window.addEventListener('hashchange', () => render());

async function checkDayBoundary() {
  if (!storageReady || pendingWrites) return;
  const nextDate = today();
  if (storageStatus.readOnly) {
    if (nextDate !== lastDate) { lastDate = nextDate; if (!sheetController) render(); else dayChangedWhileSheetOpen = true; }
    return;
  }
  const earnedBefore = data.carrotDays.filter((record) => record.status === 'earned').length;
  const preview = structuredClone(data);
  normalizeData(preview);
  const changed = settleCarrots(preview) || false;
  const recurringChanged = reconcileRecurringOccurrences(preview, nextDate);
  const policyChanged = preview.baseBudgetMinor !== data.baseBudgetMinor
    || JSON.stringify(preview.settings.cycle) !== JSON.stringify(data.settings.cycle);
  try {
    if (changed || recurringChanged || policyChanged) {
      await commitChange((candidate) => { settleCarrots(candidate); });
      if (storageStatus.persistent && data.carrotDays.filter((record) => record.status === 'earned').length > earnedBefore) sound.play('success');
    }
    if (nextDate !== lastDate || changed || recurringChanged || policyChanged) {
      lastDate = nextDate;
      if (!sheetController) render(); else dayChangedWhileSheetOpen = true;
    }
  } catch (error) { showToast(error.message); }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkDayBoundary(); });
window.addEventListener('pageshow', () => { void checkDayBoundary(); });
systemTheme.addEventListener('change', () => { if (data.settings.theme === 'system') applyTheme(); });
setInterval(() => { void checkDayBoundary(); }, 60000);

async function bootstrap() {
  app.setAttribute('aria-busy', 'true');
  app.setAttribute('inert', '');
  view.innerHTML = '<section class="screen"><div class="empty-state"><h1>Открываем ваш учёт</h1><p>Проверяем сохранённые записи.</p></div></section>';
  try {
    storage = await openStorage();
    const restored = await storage.load();
    data = restored.data || createData(); dataRevision = restored.revision || 0;
    const original = JSON.stringify(data);
    if (restored.data && !restored.status?.readOnly) addNotesTiles(data,stamp);
    const earnedBefore = data.carrotDays.filter((record) => record.status === 'earned').length;
    storageStatus = restored.status || storage.getStatus();
    normalizeData(data);
    if (!storageStatus.readOnly) { reconcileRecurringOccurrences(data, today()); settleCarrots(data); }
    validateOperationTotals(data.operations, data);
    calculateBudget(data, today());
    if ((!restored.data || original !== JSON.stringify(data)) && !storageStatus.readOnly) {
      const saved = await storage.save(data, { expectedRevision: dataRevision });
      data = saved.data || data; dataRevision = saved.revision; storageStatus = saved.status;
    }
    storageReady = true;
    onboardingStep = data.settings.budgetConfigured ? 2 : 1;
    renderedCarrotCount = earnedBefore;
    sound.setEnabled(data.settings.soundEnabled !== false);
    if (!storageStatus.readOnly && storageStatus.persistent && data.carrotDays.filter((record) => record.status === 'earned').length > earnedBefore) sound.play('success');
    storage.subscribe((change) => {
      if (change.status) { storageStatus = change.status; updateStorageStatus(); }
      if (change.type !== 'external-change' || change.revision <= dataRevision) return;
      writeQueue.then(async () => {
        const latest = await storage.load();
        if (!latest.data || latest.revision <= dataRevision) return;
        data = latest.data; dataRevision = latest.revision; storageStatus = latest.status;
        sound.setEnabled(data.settings.soundEnabled !== false);
        applyTheme();
        const editing = document.activeElement?.closest('form');
        if (!sheetController && !editing) render(); else dayChangedWhileSheetOpen = true;
        showToast('Учёт обновлён в другой вкладке');
      }).catch((error) => showToast(error.message));
    });
    app.removeAttribute('inert'); app.removeAttribute('aria-busy');
    if (!location.hash || location.hash !== '#today') location.replace('#today');
    render();
    startPWA();
    const query = new URLSearchParams(location.search);
    if(query.has('ocr') && data.settings.onboardingComplete) {
      const text=query.get('ocr'); history.replaceState(history.state,'',location.pathname+location.hash);
      if(!applyReceiptText(text)) { manualReceipt(); document.getElementById('receipt-text').value=(text||'').slice(0,100000); }
    } else if (query.get('quick') === '1' && data.settings.onboardingComplete) {
      const value = query.get('amount'), note = query.get('note');
      openQuickAdd();
      if (value && value.length <= 96) { try { if (evaluateExpression(value, data.settings.currency) >= 0) draft.expression = value; } catch { } }
      if (note) draft.note = note.slice(0, 140);
      document.getElementById('entry-note').value = draft.note;
      if (draft.note) { document.getElementById('entry-note-field').hidden = false; const toggle = document.querySelector('[data-action="toggle-entry-note"]'); toggle.setAttribute('aria-expanded', 'true'); toggle.textContent = 'Заметка'; }
      updateAmount();
      history.replaceState(history.state, '', location.pathname + location.hash);
    }
  } catch (error) {
    app.removeAttribute('inert'); app.removeAttribute('aria-busy');
    view.innerHTML = `<section class="screen"><div class="empty-state"><h1>Учёт не удалось открыть</h1><p>${escapeHTML(error.message || 'Попробуйте открыть приложение ещё раз.')}</p><button class="button-primary" data-action="retry-start">Попробовать снова</button></div></section>`;
  }
}

function startPWA() {
  pwa = initPWA({
    onStatus(status) {
      pwaState = status;
      const element = document.getElementById('pwa-status');
      if (element) element.textContent = status.message;
      const update = document.querySelector('[data-action="apply-update"]');
      if (update) update.hidden = !status.updateAvailable;
    },
    onUpdateAvailable() {
      pwaState.updateAvailable = true;
      const update = document.querySelector('[data-action="apply-update"]');
      if (update) update.hidden = false;
    },
    canReload: () => !sheetController && !pendingWrites && (data.settings.onboardingComplete || onboardingStep !== 1),
    beforeReload: async () => {
      await writeQueue;
      return storageReady && ['indexeddb', 'localStorage'].includes(storage.getStatus().mode);
    },
    onInstallHint({ visible }) {
      installHintVisible = visible;
      const element = document.getElementById('install-hint');
      if (element) element.innerHTML = renderInstallHint();
    },
  });
}

installPressFeedback();
void bootstrap();

