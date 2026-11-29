---
name: ios-motion-physics
description: Engineer restrained iOS-like motion for a Vanilla JS PWA. Use for spring feedback, rolling monetary digits, draggable bottom sheets, swipe velocity, SVG progress reveals, animation performance and prefers-reduced-motion on iPhone Safari.
---

# iOS Motion Physics

Act as motion engineer with the other four product roles. Prioritize input latency,
legibility and accurate financial state over animation.

## Workflow

1. Define settled states and cancellation behavior before animation.
2. Move interface surfaces using transform and opacity.
3. Separate layout reads from writes; batch pointer updates into one rAF.
4. Define reduced-motion behavior for every interaction.
5. Verify interruptibility, scroll coexistence and performance evidence.

## Working rules

- Use cubic-bezier(0.32, 0.72, 0, 1), 280–360ms sheets, 160–220ms transitions and
  100–140ms press feedback at scale(0.96) as initial product values.
- Use a damped spring only where useful. Integrate in seconds with rAF timestamps,
  clamp long frame deltas and cancel old animations. Never defer a data commit
  until animation completes.
- Drag sheets from the handle/non-scrollable header. Track pointer ID, distance
  and recent velocity using performance.now(). Handle pointercancel and lost capture.
- Apply upward rubber-band resistance. Start downward dismissal near 28% of sheet
  height or a deliberate 0.65px/ms flick with minimum travel. Tune on real hardware.
- Preserve native vertical scrolling in content and system edge navigation. Scope
  touch-action to the handle rather than the whole document.
- Reveal row actions with horizontal translation. Require an unambiguous action
  before deletion and offer Undo plus an accessible menu alternative.
- Roll tabular digit columns with translateY, exposing one final accessible value.
  Handle sign, separators, currency precision, changing digit counts and new updates.
  Snap immediately when amounts are hidden; do not announce intermediate frames.
- Animate progress bars with scaleX and a stable transform origin. Restrict
  stroke-dashoffset to short, small SVG reveals: it may require painting and is
  not guaranteed GPU-only. Freeze SVG reveals in reduced-motion mode and profile.
- Do not animate blur, shadows, width, height, top or left. Use static materials
  on stable parents. Apply will-change only during active interaction.
- Observe prefers-reduced-motion initially and on changes. Remove rolling,
  spring overshoot and decorative reveals. Preserve direct pointer tracking and
  settle instantly or with a brief fade.
- Dispose rAF loops, listeners and timers when views close. Reconcile on resume
  instead of accumulating animation frames while the document is hidden.

## Acceptance

Check fast open/close/reopen, interrupted rolling values, pointer cancellation,
scroll, focus and reduced-motion changes. Profile paints and long tasks against
the 16.7ms frame target; claim 60fps only after measurement.

## Sources and provenance

- https://developer.apple.com/design/human-interface-guidelines/motion
- https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_animations
- https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion

Treat spring parameters as product choices, not Apple's private physics constants.
