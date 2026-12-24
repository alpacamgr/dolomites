# 0009 - The story is told in beats over a full-bleed stage

Date: 2026-12-24 - Status: accepted

## Context

Three audits in December 2026 ([desktop](../ux/2026-12-desktop-audit.md), [mobile](../ux/2026-12-mobile-audit.md), [performance](../ux/2026-12-performance-audit.md)) found a map squeezed into 62 % of the screen, panels over 31 % of it, 3,689 words, one camera per chapter, and facts published while their check was pending.

## Decision

1. **Full-bleed stage on every size.** Text cards scroll over it. The pixel cap of 1.5 and a lighter first screen pay for the larger canvas.
2. **Beats.** A chapter is a title card and a few beats. A beat is at most 45 English words, one claim, at least one source and one change on the map. The state lives in the timeline YAML, the text in the narrative files, joined by beat id (docs/04 section 5.2).
3. **What a beat leaves out keeps the state of the beat before.** Authors write only what changes. The build resolves the full state of every beat, so a jump never depends on the way there.
4. **The build enforces the honesty rules:** missing language, missing source, unknown source, too many words or a pending fact stop it. One switch, `content/timeline/_checks.yaml`, extends this to the whole site.
5. **One sheet** replaces legend, geology key, credits and the rock popup on touch.
6. **Interface strings** are split by owner into four files per language, with fixed prefixes.

7. **One motion clock** (owner feedback, brief section 14). The shell eases scroll into time and camera and hands every frame to the engine; engines start no flight of their own. Between two beats the camera moves with the scroll, not on a timer.

## Consequences

- `scene.emphasis` (an age interval) gives way to `highlight` (a list of units), because the interval also caught lavas and basin beds. It stays until the new shell and engine are merged.
- Chapter summaries go. Facts move into the Source control of their beat.
- Heights in the elevation tiles are rounded to 1 m up to z9 and 0.5 m at z10-11. This replaces point 3 of ADR 0006 for those levels only; from z12 on the 0.1 m steps stay, because coarser steps show as terraces on gentle slopes.
