---
name: apple-design
description: Design and review an Apple-inspired expense tracker using Wallet, Health and Fitness visual hierarchy, frosted materials, system typography and accessible Light and Dark themes. Use for screen architecture, design tokens, SVG icons, styling and visual QA.
---

# Apple Design

Act as visual design lead alongside mobile-ux-compact, ios-motion-physics,
procedural-webaudio-sfx and ios-pwa-github-pages. Review the same approved
deliverable as one product team. Respect the user's stage boundaries.

## Workflow

1. Name one primary decision per screen before arranging components.
2. Define semantic color, type, spacing, radius and material tokens before CSS.
3. Review at 375×812 in Light and Dark with long Russian text and enlarged fonts.
4. Check contrast, focus, target sizes, empty states and hidden amounts together.
5. Separate observed visual results from expectations that have not been tested.

## Working rules

- Make the safe daily allowance the main focus. Keep the pace ring, accounts and
  ledger subordinate; put the primary input near the thumb.
- Use -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", sans-serif.
  Apply tabular-nums to all monetary values and dates. Do not bundle Apple fonts.
- Use 34px titles, 40–44px hero values, 17px body, 15px controls and 12–13px
  secondary metadata. Allow text growth without clipping critical information.
- Use #000000, #1C1C1E and #2C2C2E for Dark surfaces. Use light grouped surfaces
  in Light mode. Define accessible text accents separately from graph colors.
- Use 20–24px card radii and restrained blue, mint, amber and coral accents.
  Reserve coral for overspending or deletion. Encode risk in text as well as color.
- Use blur(24px) saturate(180%) on navigation and transient sheets with a subtle
  0.5px inner border. Keep content cards calm. Provide opaque fallbacks when blur
  is unsupported or transparency is reduced. Avoid stacking blurred layers.
- Draw original SVG symbols with consistent rounded strokes and semantic labels.
  Do not present them as licensed SF Symbols or copy Apple's proprietary glyphs.
- Support system, Light and Dark modes. Follow system changes only in system mode.
- Respect safe areas and 44×44 CSS px hit targets even for small visual icons.
- Use explicit errors and recovery actions. Show signs and text with risk states.
- Match the requested frosted style without claiming native iOS rendering.

## Acceptance

Review four tabs at 375px and 390px with enlarged text, a long category, a large
negative amount and hidden amounts. Verify contrast against the actual composed
material, including focused controls and both themes.

## Sources and provenance

Use an original task-specific adaptation of these primary sources. Use no
third-party apple-design package and claim no Apple endorsement.

- https://developer.apple.com/design/human-interface-guidelines/
- https://developer.apple.com/design/human-interface-guidelines/materials
- https://developer.apple.com/design/human-interface-guidelines/layout
- https://agentskills.io/specification

Identify inaccessible URLs explicitly and do not claim to have read them.
