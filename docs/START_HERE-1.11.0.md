# Openboard 1.11 — Production workspace

## Install and launch

Run Openboard-Setup-1.11.0.exe from this folder. Before replacing an existing installation, choose Quit Openboard → Save & quit so active sharing stops and the board service releases its ports. The unsigned Windows x64 installer keeps the existing library location, stored ngrok credentials, and original linked media. Choose Openboard from the Start menu or desktop shortcut.

## A. Canvas and media workflow

- New board opens four optional production templates: Moodboard, Storyboard, Script & References, and Creative Brief. Use the sections checkbox for a more structured start or choose a blank board.
- Add or drag a batch of media. Choose Grid or Stack placement. A placement preview shows the destination and avoids existing cards. Pause/cancel the queue when needed, then retry or resume just the file that needs attention.
- Link original remains the default in the desktop app: no new full media copies are written. Choose Copy into Openboard only when you explicitly want managed copies. Linked originals must remain available; use the repair list to relink files you have moved or renamed. The desktop can reveal an available original in Explorer.
- Double-click an image or video preview, or use Review media, to open the focused viewer. Move between media with Previous/Next or left/right arrows. Local videos play with native controls. Third-party embeds are subject to provider availability and restrictions; Open source remains available.
- On large canvases, distant/small cards use lightweight media summaries; zoom in to see and play them. Active playback and editing stay mounted. The small thumbnail cache is memory-only and does not create more files on your disk.

## B. Production organization

- In Project, use the templates to insert starter content in an existing board, save reusable note appearances, create named views of locations on your canvas and set the Burrow arrival destination.
- Named views are saved with the board; use them to jump to a particular area. Shared viewers can use the named views independently.
- Select cards and drag the transfer handle to another board in the library to move them; hold Ctrl as you drop to copy. Alternatively, use Project → Move / copy cards. Groups and connections within the selection are preserved. Use Undo last transfer during the session if neither board was subsequently changed. Transfers reuse the same existing media asset references.
- Select a card and drag the connection handle to another card. Click a connection to edit its label. Drag its endpoint to reconnect. Use standard Undo to reverse a connector edit.
- Burrow's paired connection can deliver incoming cards to an Inbox or a selected section. No extra Burrow integration setup is required if already paired.

## C. Delivery and sharing

- Export allows Entire board, Selected cards and named Section. For PNG/PDF, the Media contact sheet option arranges photos, video stills and supported web previews in a grid. Text formats omit cards outside the selected scope. Large visual exports are bounded in size.
- Open Share board to review how many cards/media and nested boards will be included. Start a local preview or an internet link through ngrok, protect it with a password, and send the password separately. Existing remembered tokens remain usable.
- A header indicator shows an active snapshot and warns when your newer edits are private. Use its controls to copy or stop the active link; at narrower widths open the status chip or Share board. An old snapshot never mirrors your editing or camera.
- Internet sharing needs your computer online and the ngrok service active. Its account/usage limits are governed by ngrok. Remote sharing was previously verified in 1.9; this release's protected playback was tested locally in a separate browser. View-only is not DRM.
- Back up saves a portable ZIP containing editable content and available media for a board and its nested boards; restoration creates new boards, never replaces originals. Keep a separate backup of linked originals and the library directory when backing up the entire library. Credentials are separate and are not exported.

This release retains the Phase 1 selection and arrangement tools, Phase 2 light/dark workspace, and optional Phase 1.10 onboarding. The editor is designed to work locally without an account; internet providers and remote sharing are optional.

The installer is a local personal build, not an automatic update. The installed app and personal library were not replaced during development.
