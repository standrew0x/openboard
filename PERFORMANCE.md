# Openboard Phase 3 — large-board performance

## Implementation

- Board geometry, article IDs, hit-test calculations, board data, and the minimap remain intact. A bounded screen-space pass (at most the supported 2,000 cards) runs at most once per animation frame during camera motion.
- Media elements and link previews mount only within 240 CSS pixels of the viewport at readable projected dimensions (100 × 72 CSS pixels or larger). A 390-pixel retention margin avoids edge churn. Far cards keep lightweight geometry; their descendants skip painting/layout; tiny cards use compact summaries.
- Selected mounted cards, the single selected card if explicitly chosen, active text editing and playing local/direct videos retain their state during ordinary panning. Explicitly opened provider frames are retained until closed or the board is switched. When possible, focus entering an initially automatic social embed also pins it; actual cross-origin player playback state is not available.
- Offscreen/low-zoom unpinned players are paused, their source detached, and the decoder element removed. Panning back or zooming in restores the player from the same authorized source. Paused unselected videos may restart from the saved clip range rather than the old transient playhead, since transient playback position is deliberately not board data.
- Link metadata fetch starts only for visible/readable link cards, with up to three requests in flight; manual Refresh preview remains available.
- A tiny memory-only image thumbnail cache uses a 64-entry, estimated 8 MiB limit and at most 160 × 100 pixels per unannotated still. It derives only from already decoded images on zoom-out. Evicted image styles are removed, and switching boards or Workspace settings → Clear media previews clears the cache. The browser may independently retain normal HTTP/decoder resources. No thumbnails, converted media or full copies are stored by this feature.
- Pointer movement is coalesced to animation frames; the final move is flushed before a successful pointer release. Selection-only updates no longer rebuild every card, section and connection. Unchanged label badges and SVG connection markup are reused, an accidental quadratic lock check was removed for freeform cards, and minimap color lookup was removed from its per-card loop.

## Reproducible test

From the project folder, run `node tests/performance.mjs` with Chrome installed. The test starts an isolated server and data/credential directories under `.cache/test-performance-*`, builds three seeded boards, verifies three independent real decoders of the built-in 640-pixel motion-study MP4, exercises actual mouse pan gestures, checks active playback survives Fit/low-zoom, verifies paused playback releases, and tests caret/edit autosave, selected image retention and cache clearing. It never reads a live board library, token or personal file. The card mix includes repeated built-in still/video fixtures, plain notes and preseeded link metadata; it does not test 2,000 unique UHD originals. Baseline option `OPENBOARD_PERF_BASELINE=1` uses the existing unpacked package and must only be run before that package is replaced by the new build. `OPENBOARD_TEST_PACKAGED=1` tests the newly unpacked version instead.

## Measurements this machine, 2026-12-10

Headless Chrome, 1440 × 900, 1× scale. The probe sends 170 mouse moves across repeated pan gestures and samples requestAnimationFrame intervals and input-to-next-frame latency; browser process summed Windows WorkingSet64 is sampled before playback. It excludes the Openboard server and unrelated applications and shared load can vary between runs. No fixed frame-rate guarantee.

| Cards | Baseline mounted images / videos | Optimized mounted images / videos | Baseline / optimized P95 frame interval, ms | Baseline / optimized P95 input-to-next-frame, ms | Baseline / optimized Chrome working set, MiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 48 / 5 | 9 / 3 | 27.8 / 20.9 | 21.8 / 17.6 | 642 / 668 |
| 500 | 242 / 16 | 9 / 3 | 55.5 / 21.0 | 55.9 / 21.8 | 707 / 679 |
| 2,000 | 972 / 57 | 9 / 3 | 159.6 / 41.7 | 160.7 / 39.8 | 834 / 748 |

Baseline versus optimized: long frames over 50 ms at 2,000 cards fell from 186 of 210 frames to 2 of 202. Low zoom retained only the explicitly playing video; after pause it was released. Exact opening time varied with other local jobs; one optimized run measured 449/454/1287 ms for 100/500/2,000, but another observed 2240/2605/936 ms, so opening time is not used as a guarantee.

The 2,000-card P95 remains above the 16.7 ms target; this implementation substantially reduces expensive descendants and stalls without claiming constant 60 FPS, including future larger/denser unique media, in every environment.

Evidence:
- Baseline: `.cache/test-performance-baseline-1796863046679/report.json`
- Optimized: `.cache/test-performance-1796863129714/report.json`
- Earlier optimized run (also passed): `.cache/test-performance-1796862988864/report.json`

