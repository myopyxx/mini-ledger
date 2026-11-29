const IOS_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const interactiveSelector = 'button, a, input, select, textarea, [contenteditable="true"], [data-no-drag]';
const numberAnimations = new WeakMap();
const carrotAnimations = new WeakMap();
const ringAnimations = new WeakMap();
let closeOpenSwipe = null;

export function reducedMotion() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function mediaPreference() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
}

function observePreference(media, listener) {
  if (!media) return () => {};
  if (media.addEventListener) {
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }
  media.addListener(listener);
  return () => media.removeListener(listener);
}

export function rubberBand(distance, dimension, coefficient = 0.55) {
  const size = Math.max(1, Math.abs(dimension));
  const amount = Math.max(0, distance);
  return (amount * coefficient * size) / (size + coefficient * amount);
}

export function shouldDismissSheet({ distance, velocity, height }) {
  return distance > Math.max(1, height) * 0.28 || (distance > 24 && velocity > 0.65);
}

export function resolveGestureAxis(dx, dy, threshold = 8) {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (Math.max(x, y) < threshold) return null;
  if (x > y * 1.25) return 'x';
  if (y > x * 1.25) return 'y';
  if (Math.max(x, y) >= threshold * 2.5) return x > y ? 'x' : 'y';
  return null;
}

export function stepSpring(position, velocity, target, deltaSeconds, stiffness = 500, damping = 42) {
  const dt = Math.max(0, Math.min(deltaSeconds, 1 / 30));
  const nextVelocity = velocity + (-stiffness * (position - target) - damping * velocity) * dt;
  return { position: position + nextVelocity * dt, velocity: nextVelocity };
}

function springTo({ from, to, velocity = 0, update, complete = () => {} }) {
  let frame = 0;
  let stopped = false;
  let lastTime = performance.now();
  let elapsed = 0;
  let position = from;
  let speed = Math.max(-2500, Math.min(2500, velocity));
  const media = mediaPreference();

  function cleanup() {
    cancelAnimationFrame(frame);
    unobserve();
    document.removeEventListener('visibilitychange', onVisibility);
  }

  function finish() {
    if (stopped) return;
    stopped = true;
    cleanup();
    update(to);
    complete();
  }

  function onVisibility() {
    if (document.hidden) finish();
  }

  const unobserve = observePreference(media, (event) => { if (event.matches) finish(); });
  document.addEventListener('visibilitychange', onVisibility);

  function tick(time) {
    if (stopped) return;
    const dt = Math.max(0, (time - lastTime) / 1000);
    lastTime = time;
    elapsed += dt;
    ({ position, velocity: speed } = stepSpring(position, speed, to, dt));
    update(position);
    if ((Math.abs(position - to) < 0.35 && Math.abs(speed) < 4) || elapsed > 0.8) finish();
    else frame = requestAnimationFrame(tick);
  }

  if (media?.matches || document.hidden || Math.abs(from - to) < 0.1) finish();
  else frame = requestAnimationFrame(tick);

  return () => {
    if (stopped) return;
    stopped = true;
    cleanup();
  };
}

function sampleVelocity(samples, axis) {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const recent = samples.filter((sample) => last.time - sample.time <= 100);
  const first = recent[0];
  const duration = last.time - first.time;
  return duration > 4 ? (last[axis] - first[axis]) / duration : 0;
}

function translationY(element) {
  const transform = getComputedStyle(element).transform;
  if (transform === 'none') return 0;
  if (globalThis.DOMMatrixReadOnly) return new DOMMatrixReadOnly(transform).m42;
  const numbers = transform.match(/matrix(?:3d)?\(([^)]+)\)/)?.[1].split(',').map(Number);
  return numbers ? numbers[numbers.length === 16 ? 13 : 5] || 0 : 0;
}

/** Bind direct tracking to a sheet handle/header while leaving its content scrollable. */
export function bindSheetDrag({ panel, onDismiss, isClosing = () => false, onOffset = () => {} }) {
  if (!panel || typeof onDismiss !== 'function') throw new TypeError('A sheet and dismiss callback are required.');
  const original = { transform: panel.style.transform, transition: panel.style.transition, willChange: panel.style.willChange };
  let gesture = null;
  let frame = 0;
  let offset = 0;
  let cancelSpring = null;
  let disposed = false;

  function restore() {
    panel.classList.remove('is-dragging');
    panel.style.transform = original.transform;
    panel.style.transition = original.transition;
    panel.style.willChange = original.willChange;
    onOffset(0, false);
  }

  function draw() {
    frame = 0;
    if (!disposed) { panel.style.transform = `translateY(${offset}px)`; onOffset(offset, true); }
  }

  function queueDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function clearPointer() {
    const current = gesture;
    gesture = null;
    if (current && panel.hasPointerCapture?.(current.id)) panel.releasePointerCapture(current.id);
    return current;
  }

  function settle(velocity = 0) {
    cancelAnimationFrame(frame);
    frame = 0;
    cancelSpring?.();
    cancelSpring = springTo({ from: offset, to: 0, velocity: velocity * 1000,
      update(value) { offset = value; panel.style.transform = `translateY(${value}px)`; onOffset(value, true); },
      complete() { cancelSpring = null; if (!disposed) restore(); },
    });
  }

  function down(event) {
    if (disposed || gesture || isClosing() || !event.isPrimary || event.button !== 0) return;
    if (!(event.target instanceof Element) || event.target.closest(interactiveSelector)) return;
    if (!event.target.closest('.sheet-handle, .sheet-header')) return;
    if (event.clientX < 20 || event.clientX > innerWidth - 20) return;
    cancelSpring?.();
    cancelSpring = null;
    const height = panel.getBoundingClientRect().height;
    offset = translationY(panel);
    gesture = { id: event.pointerId, startY: event.clientY, initial: offset, height,
      distance: 0, samples: [{ y: event.clientY, time: performance.now() }] };
    panel.style.transition = 'none';
    panel.style.willChange = 'transform';
    panel.classList.add('is-dragging');
    panel.style.transform = `translateY(${offset}px)`;
    panel.setPointerCapture?.(event.pointerId);
  }

  function move(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dy = event.clientY - gesture.startY;
    const next = gesture.initial + dy;
    gesture.distance = dy;
    gesture.samples.push({ y: event.clientY, time: performance.now() });
    gesture.samples = gesture.samples.slice(-10);
    offset = next < 0 ? -rubberBand(-next, gesture.height) : next;
    if (Math.abs(dy) > 3 && event.cancelable) event.preventDefault();
    queueDraw();
  }

  function up(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    move(event);
    const current = clearPointer();
    const velocity = sampleVelocity(current.samples, 'y');
    const dismiss = current.distance > 8 && shouldDismissSheet({ distance: offset, velocity, height: current.height });
    if (dismiss) {
      cancelAnimationFrame(frame);
      frame = 0;
      panel.style.transform = `translateY(${offset}px)`;
      panel.getBoundingClientRect();
      restore();
      onDismiss();
    } else settle(velocity);
  }

  function cancel(event) {
    if (!gesture || (event.pointerId !== undefined && event.pointerId !== gesture.id)) return;
    clearPointer();
    settle();
  }

  function visibility() {
    if (document.hidden) cancel({});
  }

  panel.addEventListener('pointerdown', down);
  panel.addEventListener('pointermove', move, { passive: false });
  panel.addEventListener('pointerup', up);
  panel.addEventListener('pointercancel', cancel);
  panel.addEventListener('lostpointercapture', cancel);
  window.addEventListener('blur', cancel);
  window.addEventListener('resize', cancel);
  document.addEventListener('visibilitychange', visibility);

  return () => {
    if (disposed) return;
    disposed = true;
    clearPointer();
    cancelAnimationFrame(frame);
    cancelSpring?.();
    panel.removeEventListener('pointerdown', down);
    panel.removeEventListener('pointermove', move);
    panel.removeEventListener('pointerup', up);
    panel.removeEventListener('pointercancel', cancel);
    panel.removeEventListener('lostpointercapture', cancel);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
    document.removeEventListener('visibilitychange', visibility);
    restore();
  };
}

/** Reveal explicit actions; neither swiping nor a cancelled gesture commits a mutation. */
export function bindSwipeRow(row, { onDelete, onDuplicate, onLongPress, onOpenActions } = {}) {
  if (!row?.parentElement) return () => {};
  const actions = [
    typeof onDuplicate === 'function' && { text: 'Копия', label: 'Дублировать операцию', kind: 'duplicate', run: onDuplicate },
    typeof onDelete === 'function' && { text: 'Удалить', label: 'Удалить операцию', kind: 'delete', run: onDelete },
  ].filter(Boolean);
  if (!actions.length && typeof onOpenActions === 'function') {
    actions.push({ text: 'Действия', label: 'Действия с операцией', kind: 'menu', run: onOpenActions });
  }
  if (!actions.length && typeof onLongPress !== 'function') return () => {};
  const wrapper = document.createElement('div');
  wrapper.className = 'swipe-row';
  const actionLayer = document.createElement('div');
  actionLayer.className = 'swipe-actions';
  actionLayer.style.setProperty('--swipe-action-count', String(actions.length || 1));
  actionLayer.setAttribute('aria-hidden', 'true');
  actionLayer.setAttribute('inert', '');
  const buttons = actions.map((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `swipe-action swipe-action-${action.kind}`;
    button.textContent = action.text;
    button.setAttribute('aria-label', action.label);
    button.tabIndex = -1;
    const click = (event) => {
      event.preventDefault();
      event.stopPropagation();
      close();
      action.run();
    };
    button.addEventListener('click', click);
    actionLayer.append(button);
    return { button, click };
  });
  row.before(wrapper);
  wrapper.append(row, actionLayer);
  const original = { transform: row.style.transform, transition: row.style.transition, willChange: row.style.willChange };
  let gesture = null;
  let offset = 0;
  let open = false;
  let frame = 0;
  let holdTimer = 0;
  let suppressTimer = 0;
  let suppressClick = false;
  let cancelSpring = null;
  let disposed = false;

  function setAccessible(value) {
    actionLayer.setAttribute('aria-hidden', String(!value));
    actionLayer.toggleAttribute('inert', !value);
    buttons.forEach(({ button }) => { button.tabIndex = value ? 0 : -1; });
  }

  function draw() {
    frame = 0;
    row.style.transform = `translateX(${offset}px)`;
    actionLayer.classList.toggle('is-revealed', Math.abs(offset) > 4);
  }

  function release() {
    const current = gesture;
    gesture = null;
    clearTimeout(holdTimer);
    if (current && row.hasPointerCapture?.(current.id)) row.releasePointerCapture(current.id);
    return current;
  }

  function settle(to, velocity = 0) {
    cancelAnimationFrame(frame);
    frame = 0;
    cancelSpring?.();
    row.style.transition = 'none';
    row.style.willChange = 'transform';
    cancelSpring = springTo({ from: offset, to, velocity: velocity * 1000,
      update(value) { offset = value; row.style.transform = `translateX(${value}px)`; actionLayer.classList.toggle('is-revealed', Math.abs(value) > 4); },
      complete() {
        cancelSpring = null;
        if (!disposed) { row.style.transition = original.transition; row.style.willChange = original.willChange; }
      },
    });
  }

  function close() {
    open = false;
    setAccessible(false);
    if (closeOpenSwipe === close) closeOpenSwipe = null;
    if (!disposed) settle(0);
  }

  function down(event) {
    if (disposed || gesture || !event.isPrimary || event.button !== 0) return;
    if (!(event.target instanceof Element) || event.target.closest(interactiveSelector)) return;
    if (event.clientX < 20 || event.clientX > innerWidth - 20) return;
    cancelSpring?.();
    cancelSpring = null;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, initial: offset,
      axis: null, width: actionLayer.getBoundingClientRect().width, rowWidth: row.getBoundingClientRect().width,
      samples: [{ x: event.clientX, time: performance.now() }] };
    if (typeof onLongPress === 'function') holdTimer = window.setTimeout(() => {
      if (!gesture || gesture.axis || !row.isConnected) return;
      suppressClick = true;
      clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => { suppressClick = false; }, 450);
      release();
      close();
      onLongPress();
    }, 500);
  }

  function move(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 6) clearTimeout(holdTimer);
    if (!gesture.axis) gesture.axis = resolveGestureAxis(dx, dy);
    if (gesture.axis === 'y') {
      const current = release();
      settle(open ? -current.width : 0);
      return;
    }
    if (gesture.axis !== 'x' || !actions.length) return;
    row.setPointerCapture?.(event.pointerId);
    if (event.cancelable) event.preventDefault();
    row.style.transition = 'none';
    row.style.willChange = 'transform';
    const next = gesture.initial + dx;
    offset = next > 0 ? rubberBand(next, gesture.rowWidth, 0.12)
      : next < -gesture.width ? -gesture.width - rubberBand(-next - gesture.width, gesture.rowWidth, 0.2) : next;
    gesture.samples.push({ x: event.clientX, time: performance.now() });
    gesture.samples = gesture.samples.slice(-10);
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function up(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    gesture.samples.push({ x: event.clientX, time: performance.now() });
    const current = release();
    if (current.axis !== 'x' || !actions.length) { settle(open ? -current.width : 0); return; }
    const velocity = sampleVelocity(current.samples, 'x');
    open = velocity > 0.35 ? false : offset < -current.width * 0.4
      || (velocity < -0.45 && event.clientX - current.x < -20);
    if (open) {
      if (closeOpenSwipe && closeOpenSwipe !== close) closeOpenSwipe();
      closeOpenSwipe = close;
    } else if (closeOpenSwipe === close) closeOpenSwipe = null;
    setAccessible(open);
    settle(open ? -current.width : 0, velocity);
    suppressClick = true;
    clearTimeout(suppressTimer);
    suppressTimer = window.setTimeout(() => { suppressClick = false; }, 450);
  }

  function cancel(event) {
    if (!gesture || (event.pointerId !== undefined && event.pointerId !== gesture.id)) return;
    release();
    close();
  }

  function visibility() {
    if (!document.hidden || (!gesture && !open && Math.abs(offset) < 0.1)) return;
    release();
    close();
  }

  function click(event) {
    if (!suppressClick) return;
    suppressClick = false;
    if (!(event.target instanceof Element) || !event.target.closest(interactiveSelector)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function context(event) {
    if (typeof onLongPress !== 'function' || !(event.target instanceof Element) || event.target.closest(interactiveSelector)) return;
    event.preventDefault();
    if (event.button === 2) { release(); close(); onLongPress(); }
  }

  function outside(event) {
    if (open && !wrapper.contains(event.target)) close();
  }

  function key(event) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      const focusWasInActions = actionLayer.contains(document.activeElement);
      close();
      if (focusWasInActions) row.querySelector('.row-menu')?.focus({ preventScroll: true });
    }
  }

  row.addEventListener('pointerdown', down);
  row.addEventListener('pointermove', move, { passive: false });
  row.addEventListener('pointerup', up);
  row.addEventListener('pointercancel', cancel);
  row.addEventListener('lostpointercapture', cancel);
  row.addEventListener('click', click, true);
  row.addEventListener('contextmenu', context);
  wrapper.addEventListener('keydown', key);
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('blur', cancel);
  window.addEventListener('resize', cancel);

  return () => {
    if (disposed) return;
    disposed = true;
    release();
    cancelAnimationFrame(frame);
    cancelSpring?.();
    clearTimeout(holdTimer);
    clearTimeout(suppressTimer);
    row.removeEventListener('pointerdown', down);
    row.removeEventListener('pointermove', move);
    row.removeEventListener('pointerup', up);
    row.removeEventListener('pointercancel', cancel);
    row.removeEventListener('lostpointercapture', cancel);
    row.removeEventListener('click', click, true);
    row.removeEventListener('contextmenu', context);
    wrapper.removeEventListener('keydown', key);
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
    buttons.forEach(({ button, click: handler }) => button.removeEventListener('click', handler));
    row.style.transform = original.transform;
    row.style.transition = original.transition;
    row.style.willChange = original.willChange;
    if (closeOpenSwipe === close) closeOpenSwipe = null;
    if (wrapper.parentNode) { wrapper.before(row); wrapper.remove(); }
  };
}

function numericValue(text) {
  return Number(String(text).replaceAll('−', '-').replaceAll(',', '.').replace(/[^\d.\-]/g, ''));
}

export function digitSequence(from, to, direction = 1) {
  const result = [from];
  for (let step = 0, value = from; value !== to && step < 10; step += 1) {
    value = (value + (direction < 0 ? 9 : 1)) % 10;
    result.push(value);
  }
  return result;
}

/** Animate a text-only numeric target; keep one final value available to assistive tools. */
export function animateRollingNumber(element, { previousText = '', text, label, hidden = false }) {
  numberAnimations.get(element)?.();
  const finalText = hidden ? '••••' : String(text ?? '');
  const finalLabel = hidden ? 'Сумма скрыта' : String(label || finalText);
  element.dataset.rollingText = finalText;
  let finished = false;
  const animations = [];
  let unobserve = () => {};

  function final() {
    if (finished) return;
    finished = true;
    unobserve();
    animations.forEach((animation) => animation.cancel());
    const visible = document.createElement('span');
    visible.setAttribute('aria-hidden', 'true');
    visible.textContent = finalText;
    const accessible = document.createElement('span');
    accessible.className = 'sr-only';
    accessible.textContent = finalLabel;
    element.removeAttribute('aria-label');
    element.replaceChildren(visible, accessible);
    if (numberAnimations.get(element) === final) numberAnimations.delete(element);
  }

  numberAnimations.set(element, final);
  if (hidden || reducedMotion() || !previousText || previousText === finalText || typeof element.animate !== 'function') {
    final();
    return final;
  }

  const oldDigits = String(previousText).match(/\d/g) || [];
  const characters = [...finalText];
  let digitIndex = characters.filter((character) => /\d/.test(character)).length;
  const direction = numericValue(finalText) >= numericValue(previousText) ? 1 : -1;
  const visual = document.createElement('span');
  visual.className = 'rolling-visual';
  visual.setAttribute('aria-hidden', 'true');
  const tracking = getComputedStyle(element).letterSpacing;
  visual.style.setProperty('--rolling-tracking', tracking === 'normal' ? '0px' : tracking);

  for (const character of characters) {
    if (!/\d/.test(character)) { visual.append(document.createTextNode(character)); continue; }
    const oldIndex = oldDigits.length - digitIndex;
    digitIndex -= 1;
    const previous = oldIndex >= 0 ? Number(oldDigits[oldIndex]) : Number(character);
    const sequence = digitSequence(previous, Number(character), direction);
    const column = document.createElement('span');
    column.className = 'rolling-digit';
    const strip = document.createElement('span');
    strip.className = 'rolling-strip';
    const steps = direction > 0 ? sequence : [...sequence].reverse();
    for (const value of steps) {
      const step = document.createElement('span');
      step.className = 'rolling-step';
      step.textContent = String(value);
      strip.append(step);
    }
    column.append(strip);
    visual.append(column);
    if (sequence.length > 1) {
      const travel = `translateY(-${(sequence.length - 1) * 1.15}em)`;
      const start = direction > 0 ? 'translateY(0)' : travel;
      const end = direction > 0 ? travel : 'translateY(0)';
      animations.push(strip.animate([{ transform: start }, { transform: end }], {
        duration: 360, easing: IOS_EASE, fill: 'forwards',
      }));
    }
  }
  const accessible = document.createElement('span');
  accessible.className = 'sr-only';
  accessible.textContent = finalLabel;
  element.removeAttribute('aria-label');
  element.replaceChildren(visual, accessible);
  unobserve = observePreference(mediaPreference(), (event) => { if (event.matches) final(); });
  if (!animations.length) final();
  else Promise.all(animations.map((animation) => animation.finished.catch(() => {}))).then(final);
  return final;
}

export function pulseCarrot(element) {
  if (!element) return () => {};
  carrotAnimations.get(element)?.();
  if (reducedMotion()) return () => {};
  const target = element.querySelector('svg') || element;
  if (typeof target.animate !== 'function') return () => {};
  const animation = target.animate([
    { transform: 'scale(1)', opacity: 1 },
    { transform: 'scale(1.14)', opacity: 0.88, offset: 0.38 },
    { transform: 'scale(1)', opacity: 1 },
  ], { duration: 420, easing: IOS_EASE });
  let done = false;
  const unobserve = observePreference(mediaPreference(), (event) => { if (event.matches) dispose(); });
  function dispose() {
    if (done) return;
    done = true;
    unobserve();
    animation.cancel();
    if (carrotAnimations.get(element) === dispose) carrotAnimations.delete(element);
  }
  carrotAnimations.set(element, dispose);
  animation.finished.then(dispose, dispose);
  return dispose;
}

/** Short SVG paint exception; panels and digits continue to use compositor properties. */
export function animateProgressRing(element, { previousOffset, offset, duration = 320 }) {
  if (!element) return () => {};
  ringAnimations.get(element)?.();
  const target = Number(offset);
  if (!Number.isFinite(target)) return () => {};
  const circumference = Number.parseFloat(element.getAttribute('stroke-dasharray'));
  const from = previousOffset === undefined ? circumference : Number(previousOffset);
  const milliseconds = Math.max(0, Math.min(500, Number(duration) || 0));
  element.setAttribute('stroke-dashoffset', String(target));
  if (!Number.isFinite(from) || Math.abs(from - target) < 0.1 || !milliseconds
    || reducedMotion() || document.hidden || typeof element.animate !== 'function') return () => {};

  const animation = element.animate([
    { strokeDashoffset: `${from}px` },
    { strokeDashoffset: `${target}px` },
  ], { duration: milliseconds, easing: IOS_EASE });
  let done = false;
  const unobserve = observePreference(mediaPreference(), (event) => { if (event.matches) dispose(); });

  function onVisibility() {
    if (document.hidden) dispose();
  }

  function dispose() {
    if (done) return;
    done = true;
    unobserve();
    document.removeEventListener('visibilitychange', onVisibility);
    animation.cancel();
    if (ringAnimations.get(element) === dispose) ringAnimations.delete(element);
  }

  ringAnimations.set(element, dispose);
  document.addEventListener('visibilitychange', onVisibility);
  animation.finished.then(dispose, dispose);
  return dispose;
}
