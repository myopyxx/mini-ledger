import test from 'node:test';
import assert from 'node:assert/strict';
import { SoundEngine, createSwitchHaptics } from '../js/sound.js';

class AudioParamMock {
  value = 0;
  events = [];
  setValueAtTime(value, at) { this.value = value; this.events.push(['set', value, at]); }
  linearRampToValueAtTime(value, at) { this.value = value; this.events.push(['linear', value, at]); }
  exponentialRampToValueAtTime(value, at) {
    assert.ok(value > 0, 'exponential endpoints must be positive');
    this.value = value;
    this.events.push(['exponential', value, at]);
  }
  cancelScheduledValues(at) { this.events.push(['cancel', at]); }
}

class AudioNodeMock {
  connections = [];
  disconnected = false;
  connect(target) { this.connections.push(target); }
  disconnect() { this.disconnected = true; this.connections = []; }
}

class SourceMock extends AudioNodeMock {
  frequency = new AudioParamMock();
  starts = [];
  stops = [];
  onended = null;
  start(at) { this.starts.push(at); }
  stop(at) { this.stops.push(at); }
  finish() { this.onended?.(); }
}

function contextFactory({ initialState = 'suspended', resumeRejects = false, bufferFails = false } = {}) {
  const instances = [];
  class AudioContextMock {
    state = initialState;
    currentTime = 10;
    sampleRate = 48000;
    destination = new AudioNodeMock();
    gains = [];
    filters = [];
    oscillators = [];
    primers = [];
    resumes = 0;
    closes = 0;
    constructor(options) { this.options = options; instances.push(this); }
    createGain() {
      const node = new AudioNodeMock();
      node.gain = new AudioParamMock();
      this.gains.push(node);
      return node;
    }
    createBiquadFilter() {
      const node = new AudioNodeMock();
      node.frequency = new AudioParamMock();
      node.Q = new AudioParamMock();
      this.filters.push(node);
      return node;
    }
    createOscillator() { const node = new SourceMock(); this.oscillators.push(node); return node; }
    createBuffer(channels, frames, rate) {
      if (bufferFails) throw new Error('Audio unavailable');
      assert.equal(channels, 1);
      assert.equal(frames, 1);
      return { channels, frames, rate };
    }
    createBufferSource() { const node = new SourceMock(); this.primers.push(node); return node; }
    resume() {
      this.resumes += 1;
      if (resumeRejects) return Promise.reject(new Error('Gesture required'));
      this.state = 'running';
      return Promise.resolve();
    }
    close() { this.closes += 1; this.state = 'closed'; return Promise.resolve(); }
  }
  return { AudioContextMock, instances };
}

const trusted = { isTrusted: true, type: 'pointerdown' };

test('initialization is lazy, muted and synthetic gestures do not create a context', async () => {
  const { AudioContextMock, instances } = contextFactory();
  const sound = new SoundEngine({ enabled: false, AudioContextClass: AudioContextMock });
  assert.equal(sound.status, 'disabled');
  assert.equal(await sound.unlock(trusted), false);
  assert.equal(sound.play('key'), false);
  sound.setEnabled(true);
  assert.equal(sound.status, 'locked');
  assert.equal(await sound.unlock({ isTrusted: false }), false);
  assert.equal(instances.length, 0);
  assert.equal(await sound.dispose(), true);
});

test('gesture creation, resume and silent priming happen synchronously and never queue a sound', async () => {
  const { AudioContextMock, instances } = contextFactory();
  const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
  assert.equal(sound.play('success'), false);
  const unlocking = sound.unlock(trusted);
  const context = instances[0];
  assert.deepEqual(context.options, { latencyHint: 'interactive' });
  assert.equal(context.resumes, 1);
  assert.equal(context.primers[0].starts.length, 1);
  assert.equal(await unlocking, true);
  assert.equal(context.oscillators.length, 0);
  assert.equal(sound.ready, true);
  assert.equal(await sound.unlock(trusted), true);
  assert.equal(context.primers.length, 1);
  context.primers[0].finish();
  assert.equal(context.primers[0].disconnected, true);
  await sound.dispose();
});

test('all five sounds are synthesized, have finite envelopes and release every graph node', async () => {
  const { AudioContextMock, instances } = contextFactory();
  const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
  await sound.unlock(trusted);
  const context = instances[0];
  for (const kind of ['key', 'select', 'success', 'delete', 'warning']) {
    context.currentTime += 2;
    assert.equal(sound.play(kind), true, kind);
  }
  assert.equal(context.oscillators.length, 6, 'success has two notes');
  for (const source of context.oscillators) {
    assert.equal(source.starts.length, 1);
    assert.equal(source.stops.length, 1);
    assert.ok(source.stops[0] > source.starts[0]);
    assert.ok(source.stops[0] - source.starts[0] < 0.2);
    source.finish();
    assert.equal(source.disconnected, true);
  }
  assert.ok(context.filters.every((node) => node.disconnected));
  assert.ok(context.gains.slice(1).every((node) => node.disconnected));
  assert.equal(sound.play('toString'), false);
  await sound.dispose();
});

test('rapid taps and warning repeats are throttled and the voice limit is bounded', async () => {
  const { AudioContextMock, instances } = contextFactory();
  const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
  await sound.unlock(trusted);
  const context = instances[0];
  assert.equal(sound.play('key'), true);
  assert.equal(sound.play('key'), false);
  assert.equal(sound.play('warning'), true);
  context.currentTime += 0.1;
  assert.equal(sound.play('warning'), false);
  assert.equal(sound.play('success'), true);
  context.currentTime += 0.2;
  assert.equal(sound.play('success'), true);
  context.currentTime += 0.2;
  assert.equal(sound.play('success'), true);
  context.currentTime += 0.2;
  assert.equal(sound.play('key'), false, 'eight live voices are the hard cap');
  context.oscillators.forEach((source) => source.finish());
  assert.equal(sound.play('key'), true, 'released nodes free voice capacity');
  await sound.dispose();
});

test('mute ramps the master down immediately and stops current and future notes', async () => {
  const { AudioContextMock, instances } = contextFactory();
  const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
  await sound.unlock(trusted);
  const context = instances[0];
  sound.play('success');
  assert.equal(sound.setEnabled(false), false);
  assert.equal(sound.play('select'), false);
  assert.deepEqual(context.gains[0].gain.events.at(-1), ['linear', 0, context.currentTime + 0.008]);
  assert.ok(context.oscillators.every((node) => node.stops.at(-1) <= context.currentTime + 0.009));
  assert.equal(await sound.unlock(trusted), false);
  assert.equal(instances.length, 1);
  context.oscillators.forEach((source) => source.finish());
  sound.setEnabled(true);
  assert.equal(sound.play('select'), true);
  await sound.dispose();
});

test('a suspended context resumes on a later gesture without replaying missed events', async () => {
  const { AudioContextMock, instances } = contextFactory();
  const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
  await sound.unlock(trusted);
  const context = instances[0];
  context.state = 'suspended';
  assert.equal(sound.status, 'suspended');
  assert.equal(sound.play('delete'), false);
  assert.equal(await sound.unlock(trusted), true);
  assert.equal(context.resumes, 2);
  assert.equal(context.oscillators.length, 0);
  assert.equal(instances.length, 1);
  await sound.dispose();
});

test('resume rejection and missing APIs are harmless and can retry on gestures', async () => {
  const { AudioContextMock, instances } = contextFactory({ resumeRejects: true });
  const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
  assert.equal(await sound.unlock(trusted), false);
  assert.equal(sound.play('warning'), false);
  assert.equal(await sound.unlock(trusted), false);
  assert.equal(instances[0].resumes, 2);
  await sound.dispose();
  const unsupported = new SoundEngine({ AudioContextClass: null });
  assert.equal(unsupported.status, 'unsupported');
  assert.equal(await unsupported.unlock(trusted), false);
  unsupported.setEnabled(false);
  assert.equal(unsupported.status, 'disabled');
  await unsupported.dispose();
});

test('failed priming closes the graph even if its synchronous resume promise also rejects', async () => {
  for (const resumeRejects of [false, true]) {
    const { AudioContextMock, instances } = contextFactory({ bufferFails: true, resumeRejects });
    const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
    assert.equal(await sound.unlock(trusted), false);
    assert.equal(instances[0].closes, 1);
    assert.equal(instances[0].gains[0].disconnected, true);
    assert.equal(instances[0].primers[0].disconnected, true);
    assert.equal(sound.status, 'locked');
    await sound.dispose();
  }
});

test('dispose stops/disconnects sources, closes once and prevents further output', async () => {
  const { AudioContextMock, instances } = contextFactory();
  const sound = new SoundEngine({ AudioContextClass: AudioContextMock });
  await sound.unlock(trusted);
  sound.play('success');
  const context = instances[0];
  assert.equal(await sound.dispose(), true);
  assert.equal(await sound.dispose(), true);
  assert.equal(context.closes, 1);
  assert.equal(sound.status, 'disposed');
  assert.ok(context.oscillators.every((node) => node.disconnected));
  assert.equal(sound.play('key'), false);
  assert.equal(await sound.unlock(trusted), false);
  assert.equal(sound.setEnabled(true), false);
});

test('native switch haptics are opt-in, require trusted input and degrade silently', () => {
  const unsupported = createSwitchHaptics({ document: null });
  unsupported.setEnabled(true);
  assert.equal(unsupported.supported, false);
  assert.equal(unsupported.trigger(trusted), false);

  const input = {
    switch: false,
    isConnected: false,
    clicks: 0,
    attributes: {},
    setAttribute(key, value) { this.attributes[key] = value; },
    click() { this.clicks += 1; },
    remove() { this.isConnected = false; },
  };
  const document = {
    createElement(type) { assert.equal(type, 'input'); return input; },
    body: { append(node) { node.isConnected = true; } },
  };
  const haptics = createSwitchHaptics({ document });
  assert.equal(haptics.supported, true);
  assert.equal(haptics.enabled, false);
  assert.equal(haptics.trigger(trusted), false);
  haptics.setEnabled(true);
  assert.equal(haptics.trigger({ isTrusted: false }), false);
  assert.equal(haptics.trigger(trusted), true);
  assert.equal(haptics.trigger(trusted), false, 'rapid forwarding is suppressed');
  assert.equal(input.clicks, 1);
  assert.equal(input.hidden, true);
  assert.equal(input.tabIndex, -1);
  haptics.dispose();
  assert.equal(haptics.supported, false);
  assert.equal(input.isConnected, false);
  assert.equal(haptics.trigger(trusted), false);
});
