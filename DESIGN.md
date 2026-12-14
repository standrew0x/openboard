# Openboard design direction — 1.5

Brief: a professional, organized personal visual workspace, using the installed frontend-design and emil-design-eng skills. Preserve the freedom of the canvas and the existing media/save/share behavior.

## Pass one: direction

The content is the creative work; the application should feel like the edge of a working desk. A dark library gives the app a stable anchor, a light tool strip exposes creation, and a separate properties panel makes editing predictable. Avoid decorative dashboard statistics, marketing copy, ornamental motion and a generic grid of sample projects.

- Graphite library: `#25313b`.
- Canvas: `#f3f5f7`.
- Working surfaces: `#ffffff`.
- Ink: `#24313d`.
- Action blue: `#315fcb`.
- Quiet edges: `#dce2e8`.
- Type: locally available Segoe UI Variable / Segoe UI for the application; preserve user note typography and sizes. 13px controls, 12px supporting text, 20px board heading. No network fonts.
- Layout: left aligned library and properties; the canvas is the open middle. Keep labels in sentence case. Use several radii by purpose: 6px controls, 9px cards, 12px modal containers.

Option A: keep the bottom icon dock and add more hidden commands. This preserves the familiar layout but leaves the new features hard to discover.

Option B (selected): expose creation in a labeled toolbar, give library functions permanent navigation, and reduce the bottom dock to navigation/history.

```
┌ Library ─────────┬ Board name / saved state ─────── Export / Backup / Share ┐
│ Openboard       ├ Note  Media  Link │ Column  Checklist  Board │ Connect   │
│ Personal space  ├─────────────────────────────────────────────────────────┤
│ New board       │ Parent navigation                         Properties   │
│ Search          │                                                        │
│ Boards          │                Infinite canvas                         │
│   Project       │                                                        │
│     Child       │                                                        │
│ Filter / Trash  │                                                        │
│ Web clipper     │ Select / Pan / Undo / Redo / Organize        Zoom / Fit │
│ Files / Help    └─────────────────────────────────────────────────────────┘
```

## Brief review before implementation

The first direction could become a generic dashboard if the dark sidebar acquired unrelated metrics and cards. Keep it strictly a board library, show real nested relationships, and let the user's notes/images provide visual variety. The top creation row is justified by the eleven new capabilities; do not add a separate welcome dashboard. Keep the established white media/note surfaces, but tighten chrome spacing and replace the large editorial heading with a compact application heading. No animation on pan, zoom, typing, repeated selection or keyboard actions. Use restrained pointer press feedback, visible focus and reduced-motion support.

| Before | After | Why |
| --- | --- | --- |
| Flat board list with large gaps | Compact library with nested rows and a clear active board | Make project structure easier to read |
| New creation types hidden behind a plus | Labeled creation toolbar and direct controls | Make features discoverable |
| Export, trash and clipping scattered across dialogs | Stable top actions and library utilities | Give commands predictable homes |
| Many equal-weight buttons in the inspector | Content, appearance, size and action groups | Clarify the next editing step |
| Pale outlines and oversized serif chrome | Clearer contrast, smaller type scale and measured spacing | Professional working UI without overpowering board content |

Validation: exercise the same saved board data at desktop and narrow widths; check keyboard access, text editing, native media controls, toolbar overflow, search/trash dialogs and the viewer. Preserve the earlier implementation screenshots and installer as versioned evidence.

## Board controls, 1.7 — 26 November 2026

Applied emil-design-eng to focused controls. Sidebar toggles, Alt-drag, alignment and keyboard commands stay instant. Match the existing properties-panel spacing and focus treatment.

| Before | After | Why |
| --- | --- | --- |
| Sidebar close is hidden on desktop; the header toggle is easy to miss | Visible close at the library heading and a persistent header toggle, with remembered state and aria-expanded | Give the canvas more room with a discoverable, reversible control |
| Duplicating requires a button or Ctrl+D | Alt-drag duplicates at the actual pointer delta after the movement threshold | Match the familiar spatial editing gesture without accidental Alt-click copies |
| Whole-board removal is unavailable | Board options opens an explicit deletion confirmation with a backup shortcut | Explain permanent removal and the effect on child boards, links, shares and media |
| Multiple selection has no layout controls | Six alignment buttons and two spacing commands in the selection panel | Keep arrangement close to the selected content; exclude locks and preserve column layout |

Validate with real pointer drags, varied card sizes, column groups, locks, undo, persistence, independent viewing and isolated board deletion. No production board is a test fixture.

## Phase A — direct manipulation (1.8)

Use the existing graphite rail and light canvas, with blue `#315fcb`, ink `#24313d`, white `#ffffff`, canvas `#f3f5f7`, edges `#dce2e8` and muted `#677584`. Segoe UI Variable, 12–13px control text, 11px supporting labels. The first phase keeps the established layout; the broader light-chrome redesign belongs to Phase B.

```
        [3 selected | Align | Group | Duplicate | Properties | …]
        ┌─────────── selection boundary (screen-space) ───────────┐
        │     card              card        card                 │
        └────────────────────────────────────────────────────────┘
        thin snapping guide / marquee; detailed inspector optional
```

Alternatives: make the inspector carry every new command, or position a compact selection toolbar near the actual cards. Choose the latter: it reduces cursor travel without competing with the content. Retain the existing inspector as an optional familiar surface. Keep selection and pointer tracking instant, clamp the contextual surface inside the available workspace, use screen-pixel handles and crisp outlines. Inputs and video controls retain native interaction; freeform groups retain their relative geometry; column layout remains a distinct model. No decorative animation.

| Before | After | Why |
| --- | --- | --- |
| Blank drag always pans | Select marquee; Space/middle pan, optional legacy pan preference | Fast multi-selection while retaining an alternate gesture |
| Tiny transformed grips | Screen-sized handles and group bounds | Consistent targets at different zoom levels |
| Inspector carries mixed single-card controls | Relevant contextual commands and optional detailed properties | Reduce travel and misleading fields |
| Arbitrary drag positions and overlapping spacing | Screen-space snapping, spacing and tidying | Precise production layouts with fewer actions |
| Board camera written as an edit | Personal camera preference, recoverable board trash | Preserve meaningful history and ownership |

## Phase B — professional workspace and themes (1.9)

Direction: preserve the recognizable Openboard mark and blue action color while bringing the canvas into focus. Light palette: canvas #eeefed, quiet rail #f8f8f6, surface #fafaf9, card #ffffff, ink #272c34, accent #315fc4. Dark counterpart: canvas #22252a, quiet rail #272a30, surface #2a2d34, card #30343c, ink #e4e6ea, accent #7da5ff. Semantic colors apply to controls, menus, inspector, dialogs, grid, canvas frames and map. Pastel note colors are content, so keep their original ink and background. Default white cards follow appearance; media pixels never change. Use Segoe UI Variable / Segoe UI, 12–13px controls, 17px board heading, and 1–1.25x local UI text scale. Keep the native video player and existing note content fonts.

Layout: one 64px header with path/save state; light or dark neutral library; compact bottom tools plus creation dock; live minimap outside the editor's creation controls. Inspector remains optional, uses a reserved right-side canvas area at desktop sizes, and stacks with the minimap rather than covering selected cards. Compact settings route keeps Export/Back up accessible. Focus mode hides library, dock and inspector without moving any stored card geometry. Personal layout preferences persist; no writes to board history for theme/pan/zoom/layout.

Named regions are lightweight spatial annotations drawn behind content; their collapse is reversible, preserving groups/columns and card coordinates. Use a direct move grip, resize corner, named jump list and exact-value edit dialog. Unified search exposes commands, board names, content and section names; keyboard input and pointer interactions stay immediate. Board row actions use clear noun/verb labels and existing recoverable deletion. No decorative entrance motion or animation on drag or keyboard commands; reduced motion respected. The overall design is specific to references and production work instead of a generic dashboard. Real source screenshots and tests, not the static concept, are acceptance evidence.
## First-run experience — 1.10

A welcoming, compact split panel introduces Openboard's established palette and Segoe UI typography. Light surfaces use #fafaf9/#eeefed/#272c34 and the existing blue #315fc4; dark surfaces use #2a2d34/#22252a/#e4e6ea with #7da5ff focus. The right preview is a branded composition made from actual local demo assets, never generative stock or production content. An initial restrained entrance is disabled for reduced motion; keyboard actions, choices, task feedback and repositioning are instant.

Welcome → Appearance → Blank / Sample / Restore. Existing libraries are never automatically intercepted. A user explicitly opting into Sample gets an independent editable Field Notes board, not a replacement or migration. Original art and a four-second local motion study support instruction without external services. The coach checks real interactions, avoids the relevant targets and existing controls, and minimizes when the user wants more space. It offers Find target, Skip step and Exit; progress persists separately from board revisions. Completion acknowledges explored vs skipped steps. Replay never repurposes a personal board. Viewer code has no editor coach. No new runtimes, account or service.