import { bindSheetDrag } from './motion.js';
import { bindPills } from './micro.js';

const activeSheets = new WeakMap();
const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
  'summary',
].join(',');

function visibleFocusableElements(container) {
  return [...container.querySelectorAll(focusableSelector)].filter((element) => {
    if (element.tabIndex < 0 || element.matches(':disabled')) return false;
    if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const style = getComputedStyle(element);
    return style.visibility !== 'hidden' && element.getClientRects().length > 0;
  });
}

function focusWithoutScrolling(element) {
  if (!element?.isConnected || typeof element.focus !== 'function') return;
  try {
    element.focus({ preventScroll: true });
  } catch {
    element.focus();
  }
}

function backgroundElements(root) {
  const elements = [];
  let branch = root;
  while (branch.parentElement && branch !== document.body) {
    for (const sibling of branch.parentElement.children) {
      if (sibling !== branch && !['SCRIPT', 'STYLE', 'LINK'].includes(sibling.tagName)) {
        elements.push(sibling);
      }
    }
    branch = branch.parentElement;
  }
  return elements;
}

/**
 * Open one modal sheet in a dedicated root outside the application shell.
 * String content must be trusted, escaped application markup; this is not a sanitizer.
 * The content supplies #sheet-title and a [data-action="close-sheet"] button.
 * close() calls onClose once after settling; dispose() removes it without a callback.
 */
export function openSheet({
  root,
  content,
  onClose = () => {},
  opener = document.activeElement,
  closeOnBackdrop = true,
}) {
  if (!(root instanceof HTMLElement) || !root.isConnected) {
    throw new TypeError('A connected modal root is required.');
  }
  if (typeof content !== 'string' && !(content instanceof HTMLElement)) {
    throw new TypeError('Sheet content must be application markup or an element.');
  }

  activeSheets.get(root)?.dispose();

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop sheet-backdrop';
  const panel = document.createElement('section');
  panel.className = 'quick-sheet sheet';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'sheet-title');
  panel.tabIndex = -1;

  if (typeof content === 'string') {
    const template = document.createElement('template');
    template.innerHTML = content;
    panel.append(template.content);
  } else {
    panel.append(content);
  }
  // Group the final action buttons while preserving their containing form.
  for (const form of panel.querySelectorAll('.sheet-form')) {
    const actions = [];
    let child = form.lastElementChild;
    while (child?.matches('button')) { actions.unshift(child); child = child.previousElementSibling; }
    if (actions.length) {
      const wrapper = document.createElement('div');
      wrapper.className = 'sheet-actions';
      actions[0].before(wrapper);
      wrapper.append(...actions);
    }
  }
  const form = panel.querySelector(':scope > .sheet-form');
  if (form) { const body = document.createElement('div'); body.className = 'sheet-body'; form.before(body); body.append(form); }
  if (!panel.querySelector('#sheet-title')) {
    throw new TypeError('Sheet content must include a heading with id="sheet-title".');
  }

  backdrop.append(panel);
  root.replaceChildren(backdrop);
  const disposePills = bindPills(panel);
  const appView = document.querySelector('#app-view');
  function depth(offset = 0, direct = false) {
    if (!appView) return;
    appView.classList.toggle('sheet-depth-direct',direct);
    appView.style.setProperty('--sheet-scale',String(reducedMotion.matches ? 1 : .94 + .06*Math.min(1,Math.max(0,offset)/Math.max(1,panel.clientHeight))));
  }

  const backgroundState = backgroundElements(root).map((element) => ({
    element,
    inert: element.hasAttribute('inert'),
    ariaHidden: element.getAttribute('aria-hidden'),
  }));
  const previousBodyOverflow = document.body.style.overflow;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let openFrame = 0;
  let closeTimer = 0;
  let closing = false;
  let finished = false;
  let closeReason = 'programmatic';
  let pointerStartedOnBackdrop = false;
  let disposeDrag = () => {};

  const controller = { close: () => requestClose('programmatic'), dispose };
  activeSheets.set(root, controller);

  function initialFocus() {
    const preferred = panel.querySelector('[data-sheet-initial-focus]');
    const closeButton = panel.querySelector('[data-action="close-sheet"]');
    const candidates = visibleFocusableElements(panel);
    const target = candidates.includes(preferred)
      ? preferred
      : candidates.includes(closeButton) ? closeButton : candidates[0] || panel;
    focusWithoutScrolling(target);
  }

  function finish(notify) {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(openFrame);
    clearTimeout(closeTimer);
    disposeDrag();
    disposePills();
    if (appView) { appView.classList.remove('sheet-depth','sheet-depth-direct'); appView.style.removeProperty('--sheet-scale'); }
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('focusin', onFocusIn, true);
    backdrop.removeEventListener('click', onClick);
    backdrop.removeEventListener('pointerdown', onPointerDown);
    backdrop.removeEventListener('pointercancel', onPointerCancel);
    backdrop.removeEventListener('touchmove', onBackdropTouchMove);
    panel.removeEventListener('transitionend', onTransitionEnd);
    reducedMotion.removeEventListener('change', onMotionChange);
    backdrop.remove();

    for (const { element, inert, ariaHidden } of backgroundState) {
      if (!inert) element.removeAttribute('inert');
      if (ariaHidden === null) element.removeAttribute('aria-hidden');
      else element.setAttribute('aria-hidden', ariaHidden);
    }
    document.body.style.overflow = previousBodyOverflow;
    if (activeSheets.get(root) === controller) activeSheets.delete(root);

    if (opener?.isConnected && !opener.closest('[inert], [hidden]')) {
      focusWithoutScrolling(opener);
    } else {
      const fallback = document.querySelector('#app [data-action="open-quick-add"], #app button:not([disabled])');
      focusWithoutScrolling(fallback);
    }
    if (notify) onClose({ reason: closeReason });
  }

  function requestClose(reason) {
    if (finished || closing) return;
    closing = true;
    closeReason = reason;
    cancelAnimationFrame(openFrame);
    disposeDrag();
    appView?.classList.remove('sheet-depth','sheet-depth-direct');
    appView?.style.removeProperty('--sheet-scale');
    backdrop.classList.remove('is-open');
    if (reducedMotion.matches) {
      finish(true);
      return;
    }
    closeTimer = window.setTimeout(() => finish(true), 400);
  }

  function dispose() {
    finish(false);
  }

  function onClick(event) {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('[data-action="close-sheet"]')) {
      event.preventDefault();
      requestClose('button');
    } else if (closeOnBackdrop && pointerStartedOnBackdrop && event.target === backdrop) {
      requestClose('backdrop');
    }
    pointerStartedOnBackdrop = false;
  }

  function onPointerDown(event) {
    pointerStartedOnBackdrop = event.isPrimary && event.target === backdrop;
  }

  function onPointerCancel() {
    pointerStartedOnBackdrop = false;
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      requestClose('escape');
      return;
    }
    if (event.key !== 'Tab') return;
    const candidates = visibleFocusableElements(panel);
    if (!candidates.length) {
      event.preventDefault();
      focusWithoutScrolling(panel);
      return;
    }
    const first = candidates[0];
    const last = candidates[candidates.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !candidates.includes(active))) {
      event.preventDefault();
      focusWithoutScrolling(last);
    } else if (!event.shiftKey && (active === last || !candidates.includes(active))) {
      event.preventDefault();
      focusWithoutScrolling(first);
    }
  }

  function onFocusIn(event) {
    if (!finished && !panel.contains(event.target)) initialFocus();
  }

  function onBackdropTouchMove(event) {
    if (event.target === backdrop) event.preventDefault();
  }

  function onTransitionEnd(event) {
    if (closing && event.target === panel && event.propertyName === 'transform') {
      finish(true);
    }
  }

  function onMotionChange(event) {
    if (event.matches && closing) finish(true);
    else depth();
  }

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('focusin', onFocusIn, true);
  backdrop.addEventListener('click', onClick);
  backdrop.addEventListener('pointerdown', onPointerDown);
  backdrop.addEventListener('pointercancel', onPointerCancel);
  backdrop.addEventListener('touchmove', onBackdropTouchMove, { passive: false });
  panel.addEventListener('transitionend', onTransitionEnd);
  reducedMotion.addEventListener('change', onMotionChange);
  disposeDrag = bindSheetDrag({
    panel,
    onDismiss: () => requestClose('gesture'),
    isClosing: () => closing || finished,
    onOffset: depth,
  });
  document.body.style.overflow = 'hidden';

  initialFocus();
  for (const { element } of backgroundState) {
    element.setAttribute('inert', '');
    element.setAttribute('aria-hidden', 'true');
  }
  backdrop.getBoundingClientRect();
  openFrame = requestAnimationFrame(() => {
    if (!finished && !closing) { backdrop.classList.add('is-open'); appView?.classList.add('sheet-depth'); depth(); }
  });

  return controller;
}
