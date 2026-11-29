const MASTER_GAIN = 0.18;
const MAX_VOICES = 8;
const SILENCE = 0.0001;

const SOUNDS = Object.freeze({
  key: {
    throttle: 0.018,
    tones: [{ frequency: 1250, endFrequency: 1050, duration: 0.025, peak: 0.085, type: 'triangle', cutoff: 1800 }],
  },
  select: {
    throttle: 0.035,
    tones: [{ frequency: 430, endFrequency: 330, duration: 0.043, peak: 0.12, type: 'sine', cutoff: 950 }],
  },
  success: {
    throttle: 0.12,
    tones: [
      { frequency: 660, duration: 0.12, peak: 0.09, type: 'sine', cutoff: 1800, attack: 0.008 },
      { frequency: 880, duration: 0.13, peak: 0.075, type: 'sine', cutoff: 1800, attack: 0.008, offset: 0.015 },
    ],
  },
  delete: {
    throttle: 0.12,
    tones: [{ frequency: 520, endFrequency: 135, duration: 0.115, peak: 0.09, type: 'triangle', cutoff: 850, endCutoff: 260, attack: 0.006 }],
  },
  warning: {
    throttle: 1.5,
    tones: [{ frequency: 190, endFrequency: 160, duration: 0.13, peak: 0.115, type: 'sine', cutoff: 440, attack: 0.012 }],
  },
});

function disconnect(node) {
  try { node?.disconnect(); } catch { /* Already detached by the audio implementation. */ }
}

function stop(node, when) {
  try { node?.stop(when); } catch { /* A stopped or unavailable source is harmless. */ }
}

/**
 * Quiet procedural audio. Call unlock(event) directly from a trusted pointerdown
 * (or keyboard gesture); no event or sound is queued while Safari blocks audio.
 * AudioContextClass is injectable for graph/lifecycle tests, not a dependency.
 */
export class SoundEngine {
  #AudioContextClass;
  #context = null;
  #master = null;
  #enabled;
  #disposed = false;
  #unlocking = null;
  #primer = null;
  #voices = new Set();
  #lastPlayed = new Map();

  constructor({ enabled = true, AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext } = {}) {
    this.#AudioContextClass = AudioContextClass;
    this.#enabled = Boolean(enabled);
  }

  get enabled() { return this.#enabled; }
  get supported() { return typeof this.#AudioContextClass === 'function'; }
  get ready() { return !this.#disposed && this.#enabled && this.#context?.state === 'running'; }
  get status() {
    if (this.#disposed) return 'disposed';
    if (!this.#enabled) return 'disabled';
    if (!this.supported) return 'unsupported';
    if (!this.#context) return 'locked';
    return this.#context.state === 'running' ? 'ready' : 'suspended';
  }

  unlock(event) {
    if (this.#disposed || !this.#enabled || !this.supported || event?.isTrusted === false) {
      return Promise.resolve(false);
    }
    if (this.#context?.state === 'closed') this.#releaseContext();
    if (this.ready) return Promise.resolve(true);
    if (this.#unlocking) return this.#unlocking;

    let context;
    let resume;
    try {
      if (!this.#context) {
        try {
          this.#context = new this.#AudioContextClass({ latencyHint: 'interactive' });
        } catch {
          // Older prefixed constructors can reject the options dictionary.
          this.#context = new this.#AudioContextClass();
        }
        this.#master = this.#context.createGain();
        this.#master.gain.setValueAtTime(MASTER_GAIN, this.#context.currentTime);
        this.#master.connect(this.#context.destination);
      }
      context = this.#context;
      // Both calls happen before returning to the gesture handler, without await.
      resume = context.state === 'running' ? undefined : context.resume();
      this.#prime(context);
    } catch {
      // Retry only on a later real gesture, never from a timer or a queued sound.
      Promise.resolve(resume).catch(() => {});
      const failedContext = this.#context;
      this.#releaseContext();
      try { Promise.resolve(failedContext?.close()).catch(() => {}); } catch { /* No audio path remains. */ }
      return Promise.resolve(false);
    }

    const pending = Promise.resolve(resume)
      .then(() => !this.#disposed && this.#enabled && this.#context === context && context.state === 'running')
      .catch(() => false)
      .finally(() => {
        if (this.#unlocking === pending) this.#unlocking = null;
      });
    this.#unlocking = pending;
    return pending;
  }

  #prime(context) {
    if (this.#primer || typeof context.createBuffer !== 'function' || typeof context.createBufferSource !== 'function') return;
    const source = context.createBufferSource();
    try {
      source.buffer = context.createBuffer(1, 1, context.sampleRate || 44100);
      source.connect(this.#master);
      source.onended = () => {
        disconnect(source);
        if (this.#primer === source) this.#primer = null;
      };
      this.#primer = source;
      source.start(context.currentTime);
    } catch (error) {
      source.onended = null;
      disconnect(source);
      this.#primer = null;
      throw error;
    }
  }

  play(kind) {
    if (!Object.hasOwn(SOUNDS, kind) || !this.ready) return false;
    const sound = SOUNDS[kind];
    const context = this.#context;
    const now = context.currentTime;
    const previous = this.#lastPlayed.get(kind);
    if (previous !== undefined && now - previous < sound.throttle) return false;
    if (this.#voices.size + sound.tones.length > MAX_VOICES) return false;

    const prepared = [];
    try {
      for (const tone of sound.tones) prepared.push(this.#prepareTone(tone, now));
      for (const voice of prepared) {
        this.#voices.add(voice);
        voice.source.start(voice.startsAt);
        voice.source.stop(voice.endsAt);
      }
      this.#lastPlayed.set(kind, now);
      return true;
    } catch {
      for (const voice of prepared) {
        stop(voice.source, now);
        voice.cleanup();
      }
      return false;
    }
  }

  #prepareTone(tone, now) {
    const context = this.#context;
    const nodes = [];
    let source;
    try {
      source = context.createOscillator();
      nodes.push(source);
      const filter = context.createBiquadFilter();
      nodes.push(filter);
      const gain = context.createGain();
      nodes.push(gain);
      const startsAt = now + (tone.offset || 0);
      const releaseAt = startsAt + tone.duration;
      source.type = tone.type;
      source.frequency.setValueAtTime(tone.frequency, startsAt);
      if (tone.endFrequency) source.frequency.exponentialRampToValueAtTime(tone.endFrequency, releaseAt);
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(0.45, startsAt);
      filter.frequency.setValueAtTime(tone.cutoff, startsAt);
      if (tone.endCutoff) filter.frequency.exponentialRampToValueAtTime(tone.endCutoff, releaseAt);
      gain.gain.setValueAtTime(SILENCE, startsAt);
      gain.gain.linearRampToValueAtTime(tone.peak, startsAt + (tone.attack || 0.003));
      gain.gain.exponentialRampToValueAtTime(SILENCE, releaseAt);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.#master);
      const voice = {
        source,
        startsAt,
        endsAt: releaseAt + 0.005,
        cleanup: () => {
          source.onended = null;
          nodes.forEach(disconnect);
          this.#voices.delete(voice);
        },
      };
      source.onended = voice.cleanup;
      return voice;
    } catch (error) {
      stop(source, now);
      nodes.forEach(disconnect);
      throw error;
    }
  }

  setEnabled(enabled) {
    if (this.#disposed) return false;
    this.#enabled = Boolean(enabled);
    const context = this.#context;
    if (!context || !this.#master) return this.#enabled;
    try {
      const now = context.currentTime;
      const gain = this.#master.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(this.#enabled ? MASTER_GAIN : 0, now + 0.008);
      if (!this.#enabled) {
        for (const voice of this.#voices) stop(voice.source, now + 0.009);
        stop(this.#primer, now + 0.009);
      }
    } catch {
      // In an invalid graph, detached voices are safer than an unresponsive mute.
      if (!this.#enabled) {
        for (const voice of [...this.#voices]) {
          stop(voice.source, context.currentTime);
          voice.cleanup();
        }
        disconnect(this.#master);
      }
    }
    return this.#enabled;
  }

  #releaseContext() {
    for (const voice of [...this.#voices]) {
      stop(voice.source, this.#context?.currentTime || 0);
      voice.cleanup();
    }
    if (this.#primer) {
      this.#primer.onended = null;
      stop(this.#primer, this.#context?.currentTime || 0);
      disconnect(this.#primer);
      this.#primer = null;
    }
    disconnect(this.#master);
    this.#master = null;
    this.#context = null;
    this.#lastPlayed.clear();
    this.#unlocking = null;
  }

  dispose() {
    if (this.#disposed) return Promise.resolve(true);
    this.#disposed = true;
    const context = this.#context;
    this.#releaseContext();
    if (!context || context.state === 'closed') return Promise.resolve(true);
    try {
      return Promise.resolve(context.close()).then(() => true, () => false);
    } catch {
      return Promise.resolve(false);
    }
  }
}

/**
 * Opt-in enhancement only. A true return means an attempt was made, not that
 * haptics were delivered. WebKit may ignore a forwarded click on a hidden switch.
 * The private control is never focusable and no vibrate API is used.
 */
export function createSwitchHaptics({ enabled = false, document: documentRef = globalThis.document } = {}) {
  let input = null;
  let disposed = false;
  let active = Boolean(enabled);
  let lastTriggerAt = -Infinity;
  try {
    const candidate = documentRef?.createElement('input');
    if (candidate && 'switch' in candidate) {
      candidate.type = 'checkbox';
      candidate.setAttribute('switch', '');
      candidate.hidden = true;
      candidate.tabIndex = -1;
      candidate.setAttribute('aria-hidden', 'true');
      documentRef.body?.append(candidate);
      if (candidate.isConnected) input = candidate;
    }
  } catch { /* Unsupported native controls have a silent no-op fallback. */ }

  return {
    get supported() { return Boolean(input) && !disposed; },
    get enabled() { return active && !disposed; },
    setEnabled(value) { active = Boolean(value) && !disposed; },
    trigger(event) {
      if (!active || disposed || !input || event?.isTrusted !== true) return false;
      if (globalThis.navigator?.userActivation?.isActive === false) return false;
      const now = globalThis.performance?.now() ?? Date.now();
      if (now - lastTriggerAt < 45) return false;
      try {
        input.click();
        lastTriggerAt = now;
        return true;
      } catch {
        return false;
      }
    },
    dispose() {
      disposed = true;
      active = false;
      try { input?.remove(); } catch { /* Already removed. */ }
      input = null;
    },
  };
}
