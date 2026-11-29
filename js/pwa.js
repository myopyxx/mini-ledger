const APP_BASE = new URL('../', import.meta.url);
const WORKER_URL = new URL('./sw.js', APP_BASE);
const HINT_KEY = `mini-ledger:${APP_BASE.pathname}:install-hint-dismissed`;

function isIOSBrowser() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(navigator.userAgent)
    && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || navigator.standalone === true;
}

function readHintDismissed() {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function askWorker(worker, message, timeout = 3000) {
  return new Promise((resolve) => {
    if (!worker) {
      resolve(null);
      return;
    }
    const channel = new MessageChannel();
    let completed = false;
    const finish = (value) => {
      if (completed) return;
      completed = true;
      clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeout);
    channel.port1.onmessage = (event) => finish(event.data);
    channel.port1.onmessageerror = () => finish(null);
    try {
      worker.postMessage(message, [channel.port2]);
    } catch {
      finish(null);
    }
  });
}

/** Register the shell and let the application own all visible UI. */
export function initPWA({
  onStatus = () => {},
  onUpdateAvailable = () => {},
  canReload = () => true,
  beforeReload = () => {},
  onInstallHint = () => {}
} = {}) {
  let registration = null;
  let disposed = false;
  let reloadArmed = false;
  let reloadPerformed = false;
  let applyingUpdate = false;
  let hintDismissed = readHintDismissed();
  let hintRequested = false;
  let waitingWorker = null;
  let lastUpdateCheck = 0;
  const cleanups = [];
  const state = {
    supported: 'serviceWorker' in navigator && window.isSecureContext,
    ready: false,
    offline: !navigator.onLine,
    updateAvailable: false,
    message: 'Подготавливаем работу без сети'
  };

  function emitStatus(message) {
    if (disposed) return;
    state.offline = !navigator.onLine;
    if (message) state.message = message;
    else if (state.offline) {
      state.message = state.ready ? 'Без сети · приложение доступно' : 'Нет сети · нужен первый запуск онлайн';
    } else if (state.updateAvailable) state.message = 'Готово обновление';
    else if (state.ready) state.message = 'Готово к работе без сети';
    else if (!state.supported) state.message = 'Для офлайн-режима откройте приложение через HTTPS';
    else state.message = 'Подготавливаем работу без сети';
    onStatus({ ...state });
  }

  function listen(target, event, callback) {
    target.addEventListener(event, callback);
    cleanups.push(() => target.removeEventListener(event, callback));
  }

  async function refreshReady() {
    const worker = registration?.active;
    const result = await askWorker(worker, { type: 'GET_SHELL_STATUS' });
    if (disposed) return;
    state.ready = result?.type === 'SHELL_STATUS' && result.ready === true;
    emitStatus();
  }

  function noticeWaiting() {
    const worker = registration?.waiting;
    if (!worker || worker === waitingWorker || disposed) return;
    waitingWorker = worker;
    state.updateAvailable = true;
    emitStatus();
    onUpdateAvailable({ available: true });
  }

  function watchInstalling(worker) {
    if (!worker) return;
    const changed = () => {
      if (worker.state === 'installed') {
        noticeWaiting();
        if (!navigator.serviceWorker.controller) refreshReady();
      }
      if (worker.state === 'activated') refreshReady();
      if (worker.state === 'redundant' && !state.ready) {
        emitStatus('Не удалось подготовить офлайн-режим. Повторите запуск с интернетом');
      }
    };
    listen(worker, 'statechange', changed);
    changed();
  }

  async function checkForUpdate() {
    if (!registration || !navigator.onLine || disposed) return false;
    const now = Date.now();
    if (now - lastUpdateCheck < 60_000) return false;
    lastUpdateCheck = now;
    try {
      await registration.update();
      noticeWaiting();
      return true;
    } catch {
      // Offline shell use is still valid when an update check cannot reach Pages.
      return false;
    }
  }

  function refreshInstallHint() {
    if (disposed) return;
    onInstallHint({ visible: hintRequested && !hintDismissed && isIOSBrowser() && !isStandalone() });
  }

  function showInstallHint() {
    hintRequested = true;
    refreshInstallHint();
  }

  function dismissInstallHint() {
    hintDismissed = true;
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      // Dismissal still lasts for this visit when browser storage is restricted.
    }
    refreshInstallHint();
  }

  async function applyUpdate() {
    const worker = registration?.waiting;
    if (disposed || applyingUpdate || !worker) return false;
    applyingUpdate = true;
    try {
      if (!(await canReload())) {
        emitStatus('Завершите ввод перед обновлением');
        return false;
      }
      const saved = await beforeReload();
      if (saved === false || !(await canReload())) {
        emitStatus('Обновление подождёт, пока запись будет сохранена');
        return false;
      }
      reloadArmed = true;
      const result = await askWorker(worker, { type: 'ACTIVATE_UPDATE' });
      if (disposed) return false;
      if (result?.accepted !== true) {
        reloadArmed = false;
        emitStatus(result?.reason === 'other-tabs'
          ? 'Закройте другие вкладки Mini Ledger перед обновлением'
          : 'Обновление пока недоступно. Попробуйте ещё раз');
        return false;
      }
      emitStatus('Применяем обновление');
      return true;
    } catch {
      reloadArmed = false;
      emitStatus('Не удалось сохранить сессию перед обновлением');
      return false;
    } finally {
      applyingUpdate = false;
    }
  }

  function controllerChanged() {
    if (reloadArmed && !reloadPerformed && !disposed) {
      reloadPerformed = true;
      window.location.reload();
      return;
    }
    refreshReady();
  }

  const ready = (async () => {
    emitStatus();
    refreshInstallHint();
    if (!state.supported) return false;
    listen(navigator.serviceWorker, 'controllerchange', controllerChanged);
    listen(window, 'online', () => {
      emitStatus();
      refreshReady();
      checkForUpdate();
    });
    listen(window, 'offline', () => emitStatus());
    listen(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        refreshInstallHint();
        refreshReady();
        checkForUpdate();
      }
    });
    listen(window, 'pageshow', () => {
      refreshReady();
      noticeWaiting();
    });
    try {
      registration = await navigator.serviceWorker.register(WORKER_URL, {
        scope: APP_BASE.href,
        updateViaCache: 'none'
      });
      if (disposed) return false;
      listen(registration, 'updatefound', () => watchInstalling(registration.installing));
      watchInstalling(registration.installing);
      noticeWaiting();
      if (registration.active) await refreshReady();
      return true;
    } catch {
      emitStatus('Офлайн-режим недоступен. Проверьте подключение и настройки Safari');
      return false;
    }
  })();

  return {
    ready,
    applyUpdate,
    checkForUpdate,
    showInstallHint,
    dismissInstallHint,
    getStatus: () => ({ ...state }),
    dispose() {
      disposed = true;
      reloadArmed = false;
      cleanups.splice(0).forEach((cleanup) => cleanup());
    }
  };
}
