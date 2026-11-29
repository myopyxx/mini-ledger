import test from 'node:test';
import assert from 'node:assert/strict';
import { rubberBand, shouldDismissSheet, resolveGestureAxis, stepSpring, digitSequence } from '../js/motion.js';

test('upward rubber resistance stays bounded and responds continuously to larger drags', () => {
  let previous = 0;
  for (const distance of [0, 1, 12, 100, 680, 2000, 100000]) {
    const resisted = rubberBand(distance, 680);
    assert.ok(Number.isFinite(resisted));
    assert.ok(resisted >= previous);
    assert.ok(resisted <= distance);
    assert.ok(resisted < 680);
    previous = resisted;
  }
});

test('deliberate downward drags and flicks dismiss, tiny fast movements and upward flicks do not', () => {
  assert.equal(shouldDismissSheet({ distance: 220, velocity: 0, height: 680 }), true);
  assert.equal(shouldDismissSheet({ distance: 38, velocity: 0.9, height: 680 }), true);
  assert.equal(shouldDismissSheet({ distance: 8, velocity: 4, height: 680 }), false);
  assert.equal(shouldDismissSheet({ distance: 110, velocity: -1.2, height: 680 }), false);
});

test('axis selection preserves taps, native vertical scroll and initially ambiguous diagonals', () => {
  assert.equal(resolveGestureAxis(3, 4), null);
  assert.equal(resolveGestureAxis(9, 8), null);
  assert.equal(resolveGestureAxis(3, 16), 'y');
  assert.equal(resolveGestureAxis(-18, 3), 'x');
  assert.equal(resolveGestureAxis(-28, 24), 'x');
});

test('the sheet return spring settles from both sides at 30, 60 and 120Hz', () => {
  for (const hz of [30, 60, 120]) {
    for (const start of [-80, 30, 350]) {
      let state = { position: start, velocity: start < 0 ? -600 : 1300 };
      for (let frame = 0; frame < hz * 3; frame += 1) {
        state = stepSpring(state.position, state.velocity, 0, 1 / hz);
        assert.ok(Number.isFinite(state.position) && Number.isFinite(state.velocity));
      }
      assert.ok(Math.abs(state.position) < 0.01, `position ${start} at ${hz}Hz`);
      assert.ok(Math.abs(state.velocity) < 0.01, `velocity ${start} at ${hz}Hz`);
    }
  }
});

test('a suspended animation frame is clamped instead of creating an unbounded spring impulse', () => {
  const resumed = stepSpring(120, 0, 0, 30);
  assert.ok(Math.abs(resumed.position) < 120);
  assert.ok(Math.abs(resumed.velocity) < 2500);
});

test('every digit transition reaches the correct digit in either rolling direction', () => {
  for (let from = 0; from <= 9; from += 1) {
    for (let to = 0; to <= 9; to += 1) {
      for (const direction of [-1, 1]) {
        const sequence = digitSequence(from, to, direction);
        assert.equal(sequence[0], from);
        assert.equal(sequence.at(-1), to);
        assert.ok(sequence.length <= 10);
        assert.ok(sequence.every((digit) => Number.isInteger(digit) && digit >= 0 && digit <= 9));
      }
    }
  }
});
