# Phase 4 canvas and selection refinement

## User workflow

Select two or more unlocked freeform cards (Shift-click, drag a marquee, or Ctrl+A). Open **Align & arrange**. Choose a row, column, grid or tidy layout. Set horizontal and vertical gaps in board pixels independently, or link the two gaps. Grid columns are Auto (derived from the selection aspect and typical card sizes) or manually chosen. Choose Start, Center or End alignment. Preferences are local to the computer, not board edits.

- **Row** orders the selection left-to-right, gives equal horizontal gaps, and aligns the vertical cross-axis.
- **Column** orders top-to-bottom, gives equal vertical gaps, and aligns the horizontal cross-axis.
- **Grid** uses fixed variable-size row and column tracks, so alignment is consistent even with mixed card dimensions.
- **Tidy up** reads approximate existing rows and packs their actual widths, keeping the existing reading order rather than forcing a rigid grid.
- Layout operates only on eligible selected cards, does not resize them, and is one undo step. An already-correct layout does not create another revision. Existing explicit width/height/normalize commands remain separate. Unselected cards and section frames are not moved out of the way; layout may overlap nearby unselected material.
- Complete freeform groups are atomic layout units, retaining internal geometry and connectors. A group with a locked or hidden member is excluded. A column with a locked child is excluded. A group can be merged with other complete unlocked groups or loose cards; nesting groups is not supported. Shift-clicking outside an editing group expands the group selection before adding other cards.

Commands (when focus is on the canvas, not an editor/modal): Ctrl+Alt+R (Row), Ctrl+Alt+C (Column), Ctrl+Alt+G (Grid), Ctrl+Alt+T (Tidy); Ctrl+G (Group), Ctrl+Shift+G (Ungroup), Ctrl+Z (Undo).

## Performance and evidence

Ctrl+A no longer redraws all card contents, sections and connection graphics; it uses the existing selection-only path. Group expansion and transform eligibility now use a one-pass card/group/column index instead of repeated scans or cloned objects. Bounds are calculated in one pass. Snap candidates reuse lightweight rectangle bounds and select equal-gap neighbors without sorting full lists. Large selections do not force every offscreen lightweight card's contents to be painted; active editing and already-mounted selected/playing media remain protected.

Measured on this Windows machine with headless Chrome at 1440×900, on boards of 100, 500 and 2,000 text cards including two-card groups. The isolated test captures Ctrl+A keydown to the next animation frame after all requested cards have been selected, reports three samples and median. Other local background work can affect timings; medians are observations, not latency guarantees.

| Cards | Previous 1.11 package median (ms) | Final Phase 4 source median (ms) |
| ---: | ---: | ---: |
| 100 | 21.3 | 17.4 |
| 500 | 61.2 | 17.6 |
| 2,000 | 249.3 | 40.2 |

An earlier optimized run measured 4.6 / 14.7 / 30.0 ms; another concurrent run measured 7.3 / 18.6 / 78.2 ms. A separate pure-geometry execution-time guarantee is not asserted.

Verification:
- `node --test tests/smart-layout.test.mjs tests/geometry.test.mjs`: 11 pure geometry/layout checks.
- `node tests/canvas-phase-four.mjs`: 5 browser checks, including mixed sizes and independent gaps, exact undo, no-op revision preservation, direct column shortcut, group and lock semantics, narrow overlay bounds.
- `node tests/interaction.mjs`: 13 existing canvas checks, including 20%/200% resize handles, grouping, Snap, resize, clipboard, video range and persistence, board restore.
- New suite report: `.cache/test-canvas-phase-four-1796885163111/report.json`
- Previous package baseline: `.cache/test-canvas-phase-four-baseline-1796884949845/report.json`
- Interaction report: `.cache/test-interaction-1796885142582/report.json`

The benchmark uses disposable local boards only. To repeat it on source use `node tests/canvas-phase-four.mjs`; for the prior-release baseline use `OPENBOARD_CANVAS_BASELINE=1` only while release/win-unpacked truly contains that prior release; for newly packaged payload use `OPENBOARD_TEST_PACKAGED=1`.

