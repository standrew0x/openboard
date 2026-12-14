# Openboard 1.12 — Professional refinement

## Install and launch

Close your existing Openboard by choosing Quit Openboard → Save & quit, then run Openboard-Setup-1.12.0.exe. The Windows x64 installer contains Electron and Node; no separate runtime is required. It is an unsigned personal build, so Windows may display a publisher warning. Start Openboard from the Windows Start menu or desktop shortcut. The existing library, original linked files and remembered ngrok token stay in their current locations.

## 1. Write and format

Click a note to edit it. Select text for the floating formatting toolbar: bold, italic, underline, strikethrough, heading, paragraph, bullet and numbered lists, quote or clear inline formatting. The ordinary card toolbar stays out of the way while words are selected. Standard keyboard formatting still works.

Open Properties to choose an exact text size (12–96), four typeface families (System sans, Humanist sans, Editorial serif and Monospace), alignment and compact/normal/relaxed line spacing. These settings are stored with the note and included in visual exports. Fonts use local system choices and fallbacks, not online font downloads. Project → Board & note styles saves these settings in a local reusable style.

## 2. Arrange a group of ideas

Select multiple cards and open Align & arrange. Choose Grid, Row, Column, or Tidy. Set horizontal and vertical gaps independently or link them, choose grid columns, and control alignment. A group is treated as a single unit when arranging; locked cards/groups are not moved. The arrangement is deterministic, uses existing card sizes, and Undo restores the exact previous positions. It moves only eligible selected cards, so nearby unselected content is not pushed out of the way.

Shortcuts: Ctrl+Alt+G (grid), Ctrl+Alt+R (row), Ctrl+Alt+C (column), Ctrl+Alt+T (tidy). Shift-click or marquee select, Ctrl+G groups, Ctrl+Shift+G ungroups. More examples and benchmark details are in CANVAS-PHASE4.md.

## 3. Refine images and video

Select an image and choose Edit image. Crop with the handles or ratio presets; adjust brightness, contrast and saturation live. Preview the result, rotate, mark up, reset, cancel or save. These changes are card metadata; image originals are not modified or copied.

Select a local video, choose Review media, seek to a desired moment and use Save frame to board. That explicit operation creates a new PNG still with the source label and time; the original video stays unchanged. Stills are limited to 4,096 pixels on the long edge. Frames cannot be extracted from third-party provider embeds. Existing linked-file behavior remains no-copy by default.

## 4. Find and recover work

Use Ctrl+K or Search content for library-wide note/card/board/section matches. Filter the results, read their contextual breadcrumb, and use the arrow keys and Enter to jump to a result on another board. Search uses saved current boards and excludes board/card trash.

Open Board options (···) → Version history, or choose the version action on a library board row. Browse up to the 50 recent autosaved versions with miniature canvas previews, card lists and change summaries. Restore a version as a new current revision (the previous current state remains in history), or create a separate board from it. The app refuses stale/conflicting restores rather than replacing newer work. The miniature preview intentionally avoids loading external links and original media. Copies of historical boards retain existing shared media and nested references.

## 5. Present a walkthrough

Open Present in the header. Select and order named sections with their checkboxes and arrows; Save sequence remembers the order, or Start presentation saves it and starts. Present entire board works without section setup.

Use the stage's previous/next arrows, keyboard left/right, Page Up/Down or Space to navigate. F fits the current slide and Esc exits. The presentation removes editing controls, includes only the active section's cards, transiently expands a collapsed section and allows normal local video playback. Leaving the stage restores your original canvas camera and board. Presentations never modify card layout or collapse preferences. A protected share viewer can run the saved sequence independently; the owner does not control the visitor's camera.

## Sharing, backup and limitations

- Share board creates a password-protected view-only snapshot including nested boards. The local preview was tested in a separate browser; this release did not reopen a public ngrok tunnel. Previously configured ngrok remains optional and governed by its account limits. Your computer must remain online for remote sharing.
- Back up creates a portable ZIP with editable current board, nested boards and available media, and preserves typography, annotations, saved views and presentation sequence. Restoring a ZIP creates separate boards. The ZIP is a current-state snapshot, not the entire historical SQLite library; after Save & quit, also back up your library directory and linked originals to protect local version history.
- Linked files must remain reachable. Use Repair missing media to reconnect moved or renamed originals. Explicit Copy into Openboard or Save frame to board creates new managed media; normal linked import and image adjustment do not.
- Performance is improved, but 60 FPS is not guaranteed on huge media-heavy boards. Third-party web embeds remain subject to the provider's permissions and connectivity.
- This installer was built and tested with disposable libraries. It has not been installed over your existing application; earlier installers remain available.
