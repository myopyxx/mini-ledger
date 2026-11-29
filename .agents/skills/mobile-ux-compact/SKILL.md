---
name: mobile-ux-compact
description: Design thumb-friendly mobile expense flows for a 375 by 812 CSS pixel iPhone viewport. Use for two-second Quick Add, custom calculator input, 44px targets, bottom navigation, gestures, onboarding, accessibility and compact screen edge cases.
---

# Mobile UX Compact

Act as mobile product designer with the four sibling product skills. Preserve the
approved stage, shared component vocabulary and a single coherent product.

## Workflow

1. Map the shortest expense flow and its recovery path.
2. Reserve the bottom third for tabs, Quick Add and Save.
3. Budget height at 375×812 including safe areas and browser chrome.
4. Pair every gesture with visible, keyboard and assistive alternatives.
5. Review empty, crowded, fractional and long-text states.

## Working rules

- Design portrait first with a centered max-width:390px desktop preview. Keep
  landscape functional; do not promise an orientation lock in Safari.
- Make interactive hit targets at least 44×44px and calculator keys 48–52px.
  Avoid overlapping hit areas. Keep small metadata noninteractive.
- Use four tabs: Сегодня, Аналитика, План, Настройки, with + in the middle.
  Expose the active tab in text and accessibility state.
- Open Quick Add without focusing a text input. Show the amount, template rail,
  account/category, context tag, calculator and clearly labelled Save.
- Let a template tap record its complete preset and offer Undo. Require Save for
  composed or edited input. Guard against double submissions.
- Allow uncategorized expenses and fractional amounts. Use an explicit arithmetic
  parser, never eval or Function. Reject invalid expressions and division by zero.
- Avoid the system keyboard for amount entry. Allow it for notes, search and
  management forms. Keep external keyboard input and native zoom functional.
- Use two onboarding steps: currency/budget, then an explicitly labelled trial
  entry. Do not seed fake real transactions or record trials without clear consent.
- Offer category change on the row, swipe actions and a long-press context menu.
  Expose the same actions through a labelled menu button.
- Distinguish vertical scroll from horizontal swipes. Ignore secondary pointers,
  cancelled gestures and system edge gestures. Do not block document touch events.
- Trap focus in modals, make the background inert, handle Escape, provide Close
  and restore focus. Announce committed actions once, not each numeric frame.
- Search local notes, tags and exact amounts. Distinguish empty data from no match.
  Keep private amounts out of tooltips and accessible names when hidden.
- Provide an eye button and optional balance double tap for reversible privacy.
- Fit seven 44px calendar day targets into 375px with narrow gaps. Keep amount
  metadata compact and open day details instead of squeezing more controls in.
- Provide move-up/down controls for templates as an alternative to drag ordering.

## Acceptance

Measure template and manual entry speed on the target device before claiming a
two-second result. Check VoiceOver, focus, 200% text, zero/negative/large values,
long category names, keyboard input, scrolling and all empty states.

## Sources and provenance

Use an original adaptation of primary guidance, with no third-party package.

- https://developer.apple.com/design/human-interface-guidelines/layout
- https://developer.apple.com/design/human-interface-guidelines/gestures
- https://developer.apple.com/design/human-interface-guidelines/

Report unavailable sources and distinguish product targets from platform guarantees.
