# NOIR TV design tokens

Single source of truth for the site's visual system (DTCG, three tiers).

## Files

| File | Tier / kind |
| --- | --- |
| `colors.json` | Primitive ramps (neutral, gold, red, green, blue 50–900) + semantic roles (surface, text, action, border, status, overlay) |
| `typography.json` | Vazirmatn family, fluid `clamp()` scale (display ≥ 2.5× body), line-heights, weights |
| `spacing.json` | 4-unit grid + section spacing (outer > inner) |
| `sizing.json` | Component sizes: sidebar, cards, hero, targets (24 min / 48 primary) |
| `breakpoints.json` | 320 / 768 / 1024 / 1440 / 1920 — mirrored in `styles.css` media queries, because CSS custom properties cannot be used in media-query conditions |
| `motion.json` | Durations (fast 120 / base 200 / moderate 300 / slow 500) and easings |
| `effects.json` | Radius, blur (8–20), shadows, border widths, opacity |

## Rules

- Components (`styles.css`, `app.js` markup) consume **semantic/component
  tokens only** — never a primitive ramp directly, never a raw colour,
  length or timing value.
- `tokens.css` is **generated**. Never hand-edit it. Regenerate with:

```bash
python3 tokens/generate.py
```

The generator resolves `{alias}` references and exits non-zero on an
unresolvable alias. Regenerating must produce no diff against the
committed `tokens.css`; if it differs, the committed file is stale —
regenerate, do not hand-fix.

## Contrast (measured, WCAG 2.2)

Measured with the script in `.screenshots/contrast-check.py` against the
page surface `#0B0B0F` / card `#17171F`:

- primary text `#F2F0EA` — 17.24 / 15.63
- muted text `#B3AC9C` — 8.70 / 7.89
- gold accent `#E7C17A` — 11.51 / 10.44 (also the focus ring, 11.51 on page)
- gold button text `#141414` on gold — 10.80
- error text `#FF9A9A` — 9.67 / 8.77
- success `#7ED491` — 10.96, info `#8FB8E8` — 9.53

All above 4.5:1 for text and 3:1 for UI/focus.
