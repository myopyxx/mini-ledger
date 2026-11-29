---
name: procedural-webaudio-sfx
description: Build quiet procedural UI sound with a compact Web Audio SoundEngine and no audio files. Use for iOS Safari gesture unlock, keypad ticks, selection clicks, confirmation chords, deletion swooshes, budget warnings, mute and optional switch haptics.
---

# Procedural Web Audio SFX

Act as sound designer alongside the other four product roles. Make audio optional
and supplementary to visible feedback and accessible status messages.

## Workflow

1. Use one lazy AudioContext, master gain and small synthesis helpers.
2. Create/resume the context directly inside a trusted user gesture.
3. Implement five quiet sound families with oscillators, filters and envelopes.
4. Wire semantic events, then verify mute, interruptions and cleanup.

## Working rules

- Export unlock, play(kind), setEnabled and dispose. Feature-detect AudioContext
  and a webkitAudioContext fallback; catch failures without breaking interaction.
- Create/resume synchronously in pointerdown or touchstart. Deduplicate listeners.
  Retry after suspension/restoration on later gestures; never wait for network first.
- Do not produce an audible unlock sound. A silent short buffer may prime audio.
  Remove one-time listeners after success while retaining a safe resume path.
- Schedule with currentTime and short attack/release ramps. Use positive endpoints
  for exponential ramps. Stop and disconnect completed oscillators, gains and filters.
- Make key a filtered sine/triangle tick near 900–1400Hz lasting 20–30ms.
- Make select a muted 350–650Hz click lasting around 35–50ms.
- Make success a quiet consonant 660/880Hz two-note chord with a 100–150ms envelope.
- Make delete a soft downward oscillator/filter sweep around 90–140ms.
- Make warning a low, restrained 150–220Hz tone around 100–140ms, fired only on
  threshold crossings rather than each render.
- Keep gain conservative, throttle rapid events and cap concurrent voices. Request
  low latency but never claim zero physical audio latency.
- Respect stored mute before initialization. Silence scheduled output promptly
  when disabled and keep the setting easy to find.
- Do not fetch, embed or decode audio files. Use no sound library or paid service.
- Do not use navigator.vibrate(). Treat an iOS checkbox switch as an optional
  enhancement; programmatically clicking a hidden input does not guarantee haptics.
  Require trusted input, avoid invisible focusable controls and degrade silently.
- Offer an optional haptic path only after checking the implementation on supported
  devices. Never make haptics essential or promise them on all iOS versions.

## Acceptance

Check first tap, resume, unsupported APIs, mute before initialization, repeated taps,
voice limits and teardown. Separate desktop graph checks from actual iOS audio and
haptic verification.

## Sources and provenance

- https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
- https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices
- https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay
- https://webkit.org/blog/15054/an-html-switch-control/

Use original frequencies and envelopes, not copies of Apple system sound assets.
