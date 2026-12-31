# Openboard

**[Download the latest Windows installer](https://github.com/standrew0x/openboard/releases/latest)** · [User guide](docs/START_HERE-1.15.1.md) · [Verification summary](docs/verification-1.12.0.md)

A personal visual board that lives on this Windows computer. Create spaces for notes, images and playable videos, arrange them freely, keep website links alongside them, and share protected view-only snapshots when you choose.

## Browse Burrow beside your board (1.15.0)

Needs Burrow 0.16.0 or newer on the same Windows account. If the two apps are already connected, there is no new code to enter: open the updated Burrow once while Openboard is open.

- **Open the panel:** press **Burrow** in the side panel, or **B**. Search names, notes and sources, choose a Burrow board, and scroll for more.
- **Add a reference:** drag it onto the board and it lands where you drop it. Or press it (Enter works too) to add it near the middle. Ctrl+Z removes it. References already on the board are marked and are not added twice.
- **Linked or copied:** the **When I add files** setting decides, as it does for other files. Linked is the default. Notes and clip ranges come along.
- **Show in Burrow:** right-click a card that came from Burrow, or use its ··· menu. Burrow opens or comes forward on that reference, or says why it can't.

Burrow can be closed while you browse. Openboard reads Burrow's library directly and never changes it. The panel is in your own Openboard window only, never in shared views.

## Live words and clearer zooming out (1.14.0)

- **Speak:** words appear while you talk. Finished sentences are white and the part still being heard is grey. Press **Done** to put them in your note, or **Cancel** to drop them.
- **Zooming out:** notes, images and videos stay visible at every zoom level.
- **Checklists and menus:** ticking a task crosses it out at once, menu shortcuts line up, and buttons in windows follow the light or dark theme.

## New look, audio and voice typing (1.13.0)

- **Look:** a new logo and a cleaner light and dark design. Boards, stored colors and note typefaces are unchanged.
- **Side panel:** New board, Search, your boards and Trash. Everything occasional, such as labels, the web clipper, Connect Burrow, file options, backups, settings and Quit, is under **Tools & settings** at the bottom.
- **Notes:** typing in a note no longer draws a second rectangle inside it.
- **Audio:** drop MP3, WAV, M4A, AAC, OGG, Opus or FLAC files on a board, or use Media. Each card has play, pause and a position slider. Audio follows the same linking, backup, sharing and relinking rules as video.
- **Speak:** press **Speak** in the bottom toolbar, talk, then press **Done**. The words go in at the cursor of the note you are typing in, or into a new note. You can talk for up to 10 minutes. The sound is kept in memory only, never saved as a file.

Voice typing runs on this computer with [faster-whisper](https://github.com/SYSTRAN/faster-whisper). It is not bundled: Openboard uses an existing Python 3 installation in the standard per-user location, the `faster_whisper` package (installed there, or in `.tools/transcription-python` in a folder above the board library) and a Systran faster-whisper model already in the Hugging Face cache. It never downloads a model or uploads audio. With an NVIDIA graphics card and its CUDA 12 libraries (found in a PyTorch installation), small.en writes the live words and medium.en, if present, the finished sentences. Otherwise the processor does both, and words appear several seconds later. To choose others, create `%LOCALAPPDATA%/Openboard/speech.json` with `python`, `packages`, `model` and `cuda` paths. Without that setup, press Windows + H in any note to use Windows dictation.

## First-run experience (1.10.0)

A new, empty library opens optional setup: welcome, Light/Dark/System appearance, then a choice of a blank board, a sample project, or restoring a backup. Existing libraries never trigger first-run setup automatically. From **Tools & settings → Workspace settings → Run tutorial again**, Help & storage or the Ctrl+K command palette, you can open the choices whenever you want. Skipping setup keeps a clean, usable library.

Choose **Try the sample board** to create a real practice board, Field Notes, with original bundled artwork and a four-second playable MP4. Its three managed demo assets total less than 200 KB; no personal media is copied, no sample board is created unless requested, and repeated practice boards reuse the same managed asset bytes. The sample is editable, saveable, exportable and separate from your own boards. Its example website link remains a link; the tutorial itself requires no internet connection.

Nine guided activities teach pan and zoom, note creation/editing, card movement and resizing, playback, grouping, arrangement, minimap, named sections and the Burrow panel. Each task advances on the real action; the coach highlights relevant controls, can find targets, minimize, skip or exit. The current step and partial progress are remembered in this browser profile. Switching to another board pauses the tutor; opening the practice board resumes it. Exiting keeps the practice board. The final screen offers a fresh project or continued practice. Viewers never see editor onboarding tools.
## Workspace appearance and navigation (1.9.0)

Use the **sun/moon button** in the header to choose Light, Dark, or System. System follows Windows or the browser; the choice is remembered on this computer. Default white card surfaces follow the selected theme, while colored notes and original media keep their own colors. Visual PNG/PDF exports use a consistent light print layout; backups preserve original card colors regardless of theme. Viewers can choose their own appearance.

A single header shows the board path, saved status and shared-board controls. The bottom creation dock has Note, Media, Link, Column, Checklist, Board, Connect, Snap and Section. More tools are accessible through the Board options menu on compact screens. Drag the sidebar divider to resize the library; choose Workspace settings for text size. **Ctrl+Shift+L** toggles the library, **Ctrl+Shift+I** toggles properties, and **Ctrl+Shift+F** enters or exits Focus mode (Escape exits). Focus mode preserves the current board and previous layout. The sidebar, pin/order settings and camera are personal preferences, not board edits.

Click the zoom percentage to enter an exact zoom from 8% to 400%, fit a selection or reset to 100%; press **0** for 100%, **F** for all content, and **Shift+F** for the selection. The Overview minimap is clickable and draggable. Collapse it using its header. Back/Forward buttons (Alt+Left/Right) and breadcrumbs navigate among boards. Use Ctrl+K to find boards, saved note/task/link content, named sections, or commands; arrow keys and Enter navigate the results.

Use the Section button with cards selected to create a named area around them, or create an empty area. Sections are spatial frames, not automatic columns. Select a subtle background, drag the move grip or resize the corner, or enter exact coordinates in Edit section. Cards stay in place; collapsing hides cards with centers in that region, keeping columns and freeform groups intact. Overlapping collapsed sections can both hide a card. Expand the relevant sections to reveal it. Use Sections in the header or minimap to jump, collapse, expand or edit. Removing a frame leaves all cards intact; changes are undoable and saved. Sections also appear in shared snapshots, portable ZIPs and visual exports. A viewer's collapse/expand changes only that viewer's copy.

Each library row's ··· lets you pin, rename, move to another parent, reorder among siblings or delete to board trash. Pins, recent boards, fold state and manual order are local presentation preferences. Heading formatting, compact note sizing and Fit text height are available in note properties. The app does not change media files to fit the new design. Large-board media virtualization and batch production workflows remain a later phase.
## Receive references from Burrow

Openboard 1.6.0 adds a local connection for Burrow 0.10.0 on Windows. Both apps need the updated version; the existing installed apps are kept running until you choose to update them.

1. In Openboard, open **Tools & settings** at the bottom of the side panel and choose **Connect Burrow → Generate connection code**.
2. In Burrow, choose **Openboard**, paste the code, and connect. Codes expire after five minutes and work once.
3. Select references in Burrow and choose **Send to Openboard**, or choose **Openboard** in its video/image viewer. Pick a destination board and send up to 100 references at a time.

Local files are linked in place by default. **Keep independent copies of local files** copies them into Openboard, so removing the Burrow file will not break the card. Nothing moves or deletes the original. Titles and notes travel with the reference. Online references remain source links; they are not silently downloaded. Vimeo links have **Play on board** using Vimeo's own player. Source websites may restrict embeds, logins or particular connections; **Open link** remains available.

Virtual video ranges travel with their source links. Local/direct videos and Vimeo's player respect these ranges; YouTube's embed uses whole-second bounds. X and Instagram embeds may show the full post, with the requested range written in the caption. Transfers append below existing content, preserve saved geometry and deduplicate retries. Clean open boards refresh automatically; unsaved edits retain revision-conflict recovery.

Burrow can only list board names, append references and say where its library is. In the other direction, Openboard's own window can read reference names, notes, sources, boards, thumbnails and the media you add; it opens Burrow's library read-only, and never opens Burrow's X session or its other private files. Burrow browsing needs the Openboard owner key and an active connection, and is unavailable to shared viewers and other websites. Shared snapshots do not say which cards came from Burrow. Disconnect in either app to end all of it. Pairing does not expose the owner key or public sharing listener, and no connection credentials enter board backups.

## Install and launch

Run **Openboard-Setup-1.15.1.exe** from the `release` folder, then open **Openboard** from the Start menu or desktop shortcut. This Windows x64 installer includes Electron and Node.js; no separate Node installation or command-line setup is needed. It is an unsigned personal build, so Windows may show an unknown-publisher warning. No paid signing certificate was purchased. The installer is also on the [releases page](https://github.com/standrew0x/openboard/releases/latest).

On this computer, the installed app reuses the existing board library without copying its media. `%LOCALAPPDATA%\Openboard\library-location.json` records that location. On a fresh computer, the default library is `%LOCALAPPDATA%\Openboard\Library`. Board ZIP backups let you transfer selected boards. App removal keeps board data and saved settings; keep a backup separately. Use **Quit Openboard → Save & quit** before replacing or uninstalling the app.

If an update finds an older background service still running after its window was closed, Openboard offers **Restart Openboard** or **Cancel**. Save any browser edits first. Restart keeps the same library and saved content but stops existing sharing links; the dialog shows the active-link count when available. Cancel leaves the earlier service alone. Closing only the app window keeps its local service running; **Quit Openboard → Save & quit** stops it fully.

### Source-folder launch

Double-click **Launch Openboard.vbs** in this folder. It starts the local service without a console window and opens the Openboard desktop window. Once running, you can also open **http://127.0.0.1:47831**.

Node.js 24 or newer is required and is already installed on this computer. Dependencies are installed in this project. On a different computer, install Node.js 24+, copy this project, and run **Setup Openboard.cmd** once (internet needed for that setup). Setup downloads the free Electron desktop runtime once. Local notes and downloaded media need no internet, subscription or account. Web previews and embedded players need the source website to be reachable. No Windows startup entry is installed.

## Create and arrange

**New in 1.8 — direct editing:** select multiple cards with a marquee, Shift-click, or Ctrl+A. Use Space/middle drag to pan. Smart Snap is on by default: edges, centers and equal gaps show guides; hold Ctrl during a drag to bypass or toggle Snap. Drag screen-sized corner/edge handles to resize; images, video and multi-selection scale proportionally by default (Shift switches behavior). The contextual toolbar offers relevant actions; toggle Properties to reveal/hide the detailed inspector. Right-click a card or empty canvas for common actions.

**Groups and clipboard:** Ctrl+G groups unlocked freeform cards. Double-click a member to work inside the group, Escape returns to the group; Ctrl+Shift+G ungroups. Columns remain automatic layouts. Ctrl+C/Ctrl+V copies selections across boards, remapping IDs and retaining original media references. Ctrl+X moves cards into recoverable card trash and lets you paste them elsewhere. Paste plain text to create a note. Align & arrange offers alignment, equal spacing, rows, grid, tidy, match width/height and proportional normalization; set the row/grid gap. The more menu includes all four layer-order commands. Ctrl+Z/Ctrl+Shift+Z undo/redo board edits.

**Media:** contextual controls include Crop / draw, Fit/Fill (non-destructive), caption, source details, relink, and video Play/Pause, Focus and Clip range. Focus selected content with Shift+F; the clip range changes playback without modifying or copying the original video. Pan and zoom are saved as personal per-board preferences without incrementing content revisions.

**New in 1.7:** close the left library with its **×** button, then reopen it from the top-left library icon. This preference is remembered. Hold **Alt**, press a card and drag to duplicate it; dragging a selected group duplicates the group and its internal connectors. Use the card's top edge for media and interactive cards. An Alt-click without dragging does not create a copy. Duplicating a local-media card reuses its existing file reference, without making a media copy.

**Align & distribute:** Shift-click two or more cards, then use the selection panel's Left / Center / Right / Top / Middle / Bottom controls. With three or more, **Space horizontally** and **Space vertically** equalize the gaps between card edges while keeping the outer cards fixed. These actions support undo/redo and autosave. Locked cards are excluded. Cards inside a column retain automatic layout; select the column to arrange the whole group.

**Delete an entire board:** choose **Board options (···) → Delete this board…** beside Share board, then confirm Move to trash. The board, cards, media references and saved history are recoverable through **Board options → Board trash**, or Undo in the confirmation message. Child boards and media remain. Incoming board links disappear until restoration; linking boards changed afterward keep their edits and may need manual relinking. Shares containing the board stop. If it was the last board, the app opens a new empty one.

1. Choose **New board**, name it, and create it. Reopen boards from the left-hand library.
2. Use **Note** in the top toolbar, press **N**, or double-click empty canvas. Click or double-click inside an existing note to place the text cursor and edit it. You can also select its top edge and choose Edit note, or press Enter. Select words and use Bold, Italic, Underline, or Bullets. Text size and note color are in the selected-note panel.
3. Use **Add images or videos**, drag files onto the canvas, or paste an image. The desktop window defaults to **Local files → Link original · no copy**. It stores the file’s address and reads it in place. Original files are never moved, modified or deleted. To deliberately keep an independent copy, select **Copy into Openboard** first. Pasting a clipboard bitmap with no original path saves one explained stored copy; file-backed clipboard imports use the selected storage mode. A normal browser cannot link original file paths; it asks you to use the desktop window or explicitly choose copying.
4. Use **Link** (the chain icon in the bottom dock), press **L**, or paste a website address onto empty canvas. Give it an optional title and description. You can also drag a browser link onto the board. YouTube shows a thumbnail and **Play on board**. Direct image/video URLs display inside the card. Public Instagram, X and Pinterest posts use the source’s embedded post when supported. **Open link** remains available for the original website; double-click the card or select **Edit link** to change it.
5. Drag a card by its top edge; resize from its bottom-right handle or use the width/height fields. Shift-click several cards to move them together. Duplicate, bring forward and remove are in the selection panel. Removing a card does not delete its media from storage.
6. Drag empty space to select cards; Shift-drag adds to the selection. Hold Space or middle mouse to pan; choose legacy blank-space panning in Board options if preferred. use Ctrl + mouse wheel or the zoom buttons to zoom. **F** fits all items. Touch supports two-finger pinch. Press **V** for select, **H** for hand, **Ctrl+D** to duplicate, **Delete** to remove, **Ctrl+Z** to undo and **Ctrl+Shift+Z** to redo. Arrow keys move selected cards; Shift increases the step.

Changes save automatically after a short pause. Wait for **Saved on this computer** before closing. If saving fails, a visible error and a browser recovery draft remain; click the status to retry. Conflicting edits from a second editor window cannot silently overwrite an existing save: save the draft as a new board or choose the saved version. Use one editor window per board for the smoothest experience.

Link cards save, reopen, share, and back up with the board. Viewers can play supported web media independently but cannot edit the cards. Titles and thumbnail addresses are fetched from the source and cached as metadata. The source receives requests for previews and playback; its cookies, login, geographic restrictions and embedding rules apply. Private, deleted, age-restricted or embed-disabled content may require **Open link**. There is no paid preview service or third-party API account requirement. Online media is streamed, not downloaded as a full offline copy; browsers may keep temporary playback/cache data. ZIP backups preserve the web links and metadata, not the remote media files.

Videos have native playback, seeking, volume and fullscreen controls. **H.264 video with AAC audio in MP4 is recommended**, and WebM is supported where the browser supports its codec. MOV, AVIF and less common codecs depend on the browser. The app preserves unsupported originals but does not transcode them. Raster image formats: PNG, JPEG, GIF, WebP and AVIF. SVG is deliberately not imported as active content.

## Organize and develop ideas (1.4.0)

Use the labeled bottom dock for **Note, Media, Link, Column, Checklist, Board and Connect**. The bottom **Organize** button opens all tools. Search, Labels, Card trash and Web clipper also have permanent shortcuts in the sidebar. Nested boards are indented under their parent; expand or collapse a branch beside its name.

- **Column:** rename its heading, drag cards inside, drag vertically to reorder, and drag outside to remove from the column. Moving/resizing the column carries/sizes its cards. Collapse/Expand keeps larger boards manageable. Select a member and use **Move out of column** as an alternative. Columns cannot contain other columns.
- **Nested board:** create a new child board or add a card pointing to an existing board. Choose **Open board**, then use the parent button at the top of the canvas to return. A shared or backed-up parent includes all boards reachable through its nested-board cards, up to 100 boards. Remove an unwanted nested-board card before sharing its parent. Removing the card never deletes the child board from your library.
- **Checklist:** click task text to edit it, tick completion, set a date, and use the small arrows to indent/outdent tasks. Dates are saved locally; this release does not send deadline notifications.
- **Connecting line:** choose two cards (or Shift-select them first), set a label/color, and choose arrow/curve. Lines follow their cards. Reopen Connecting line to edit or remove existing lines.
- **Search content** (also the library button or Ctrl+K): search saved notes, tasks, links, captions, labels and board names, on this board or across the library. Click a result to open and center its card. Trash is excluded.
- **Filter by label:** show matching cards. Clear the label chip to see everything again. Select any card and use **Add labels** to create/reuse colored labels; several selected cards can receive the same labels together.
- **Card trash:** removed cards survive reopening. Restore them here. Removing a column places its contents in trash too; restoring the column restores those contents. Emptying trash removes the recoverable card records, never original files or managed media. Trash is included in backups and excluded from shared snapshots. Up to 2,000 live cards and 2,000 trashed cards per board.
- **Web clipper:** download the extension ZIP and follow the in-app pairing instructions described below.

Select a card to **Lock item**. A locked card cannot be moved, resized, edited or removed until unlocked. Locking a column also protects its contents. Locking is an editing convenience; viewers already have no editing access.

Select a local image and choose **Annotate image**. Draw with a colored pen, drag a crop rectangle, rotate in 90-degree steps, or reset edits. Draw/crop on the original orientation; the saved result includes rotation. Edits are metadata only: original bytes remain untouched, and no additional full image file is created. Undo/redo, backups, viewers and visual exports retain the edits. Annotation is for local image cards, not third-party web embeds.

## Clip from your browser

The included **Openboard Clipper** is a free personal extension for Chrome/Edge. It needs no account or external clipping service. It is not published to a browser extension store, so installation is manual:

1. In Openboard choose **Web clipper** in the sidebar, download its ZIP and extract it to a permanent folder.
2. In Chrome open `chrome://extensions` (Edge: `edge://extensions`), enable **Developer mode**, choose **Load unpacked**, and select the extracted folder. The browser may display a developer-extension warning.
3. In Openboard choose **Generate pairing code**. Open the clipper toolbar button and paste the code; keep the default port 47831. The code expires in five minutes and works once.
4. On a page, click the clipper, choose a board, and save a page link, selected text with its source, image link or video link. A right-click menu is also available. Openboard must be running. New clips appear on an idle open board automatically; an active conflicting edit retains the normal draft-recovery protection.
5. **Disconnect** in the popup or **Revoke** in Openboard to remove the pairing.

The extension has temporary active-tab access when invoked and permission to contact the loopback computer address. The browser keeps a limited token; Openboard stores only its hash. This token can list board names and append clips, not read or modify existing cards. It never contains your ngrok token or the editor key. Clipping saves media URLs, not downloaded media copies; temporary `blob:` URLs and restricted pages are unsupported. Source websites may require login or disallow embedding.

## Export for other apps

Choose **Export** for **PNG**, **PDF**, **Word (.docx)**, **Markdown** or **plain text**. PNG/PDF require the desktop app and save the current board's arrangement, including image edits. Videos and web players become still previews; unavailable external previews are reported. The whole board is exported regardless of a temporary label filter; collapsed columns stay collapsed. Very large boards scale down to fit 6,000 pixels per side and 24 megapixels. PDF is a single large page. Text exports contain readable notes, tasks, labels and URLs, without media binaries or the visual layout. Word export is a genuine DOCX document.

Exports cover the current board; nested boards appear as cards. For an editable archive of a whole nested project, use **Back up**. Backup format 2 includes nested boards, trash and all referenced local media; it intentionally copies linked originals into the ZIP. Restore creates a new set of boards and remaps their internal links, preserving the originals. Openboard 1.4 can restore earlier format-1 backups; older app versions cannot read format-2 archives. Shared snapshots include live nested boards and their media, with no trash or original file paths.

## If an original file moves

A linked card remembers the file’s location, like `Downloads\clip.mp4`. Moving or renaming it changes that address. Select the card and use **Relink file** to choose its new location; the layout stays in place and no media copy is made. Changed originals are also flagged for relinking. Keep linked originals available while viewers are watching. After relinking, create a new sharing snapshot to publish the updated reference.

Existing media imported with earlier Openboard versions remains as stored copies; this update does not delete or migrate it. Removing a card also never deletes your original or a stored copy. Desktop preferences/cache live at `%LOCALAPPDATA%\Openboard\Desktop`, separate from the board data and encrypted ngrok credential.

## Share a board

Choose **Share board**. The published copy is a snapshot of the board at that moment; later edits stay private. Every viewer pans, zooms and plays media independently. Viewers cannot edit the board.

**Local preview** works immediately and opens a separate password-protected viewer on this computer. Its `127.0.0.1` link does not work on other people's computers.

For a link other people can open:

1. Make a free [ngrok account](https://dashboard.ngrok.com/signup) and get its [access token](https://dashboard.ngrok.com/get-started/your-authtoken).
2. In Share board, choose **Internet link — through ngrok**. Read the service explanation and paste the token. Check **Remember on this computer** to save it securely when sharing, or click **Save token** to remember it without publishing a board. Next time, leave the token field blank: Openboard uses your saved token automatically. Leave the box unchecked to use a pasted token for that connection only.
3. Keep the generated board password or use your own (10–128 characters), acknowledge the service information, and choose **Start sharing**.
4. Copy the link. Send the password separately. Visitors may see ngrok's free-service warning page before the board password page.
5. Keep this computer awake, connected to the internet, and Openboard running.

**Service limits, checked 2 November 2026:** ngrok's free plan includes **1 GB of outgoing data and 20,000 HTTP requests per month**. Images and repeated video plays count toward the data limit; viewers also check share status once a minute. Free service can be interrupted or limited. Paid plans are optional and charged by ngrok; this app never upgrades or purchases a plan. Check [current limits](https://ngrok.com/docs/pricing-limits/free-plan-limits/) and [pricing](https://ngrok.com/pricing) before heavy sharing. The app uses the [official ngrok SDK](https://ngrok.github.io/ngrok-javascript/). Traffic passes through ngrok while connected; boards and media remain stored locally, rather than being uploaded to cloud storage. ngrok processes proxied traffic under its own terms and privacy policy.

Internet sharing was verified through a **live public HTTPS ngrok endpoint on 2 November 2026**, using an isolated board with a generated three-second MP4. Password protection, byte-perfect media delivery, seeking, blocked owner/editing APIs, visible Edge playback, two independent viewer tabs, and stop-sharing revocation passed. The user dismissed ngrok's first-visit notice themselves. These tests used the public internet address from this Windows computer; a separate physical device or network was not tested. Both sample shares were stopped afterward. The token used for that earlier test was discarded when the test app closed. Paste it once in the normal app and choose **Remember on this computer** to enable reuse.

### Remember or forget your token

The remembered token is encrypted with [Windows Data Protection for your user account](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata). It is stored at `%LOCALAPPDATA%\Openboard\credentials\ngrok-token.dpapi`, in a folder restricted to your Windows account and the Windows system. It is separate from the app, board database, browser storage, logs and all board/library backups. No plaintext token file is written. Saving uses an atomic replacement; a failed save keeps the previous saved copy.

**Share board → Internet link** shows whether a token is remembered. The actual saved token is never sent back to the browser or revealed in the field. Paste a replacement, check **Remember on this computer**, and click **Save token** to update it. A replacement is used when the next internet connection starts; already-running connections continue until stopped. Saving a token does not validate it with ngrok or start sharing.

**Forget token & stop internet sharing** deletes the saved copy and stops all active internet shares. Local previews remain available. This does not revoke the token in your ngrok account; use the ngrok dashboard if you want to revoke it there as well. Quitting Openboard stops sharing but keeps a remembered token for your next launch.

Windows encryption protects the file at rest; it does not protect against software already running as your Windows user. Treat the saved copy as tied to this Windows profile/computer. After moving to a new computer or reinstalling Windows, paste the token again. If Windows cannot decrypt a saved token, replace it or use **Forget token**; the app never falls back to saving plaintext.

Advanced users may supply `NGROK_AUTHTOKEN` in the launch environment. A freshly pasted token takes priority, followed by the remembered token, then the environment value. Forget removes only the app's saved copy; an environment-provided token remains available until removed from that environment. `OPENBOARD_CREDENTIAL_DIR` overrides the encrypted-file directory for isolated tests; keep it outside board data and backups.

### Stop sharing

Choose **Share board → Stop sharing** for the relevant link. The app revokes its sessions and closes active media responses; if it was the last internet share, the ngrok connection closes too. Links expire after 24 hours. Restarting or quitting Openboard ends every share. Already-open viewers remove their board at their next status check (within about a minute); revocation cannot erase screenshots, files or buffered media someone already received.

Closing the desktop or browser window leaves the local service running. Use **Quit Openboard → Save & quit** in the library to stop the application and every shared link.

## Back up and restore

**One board:** click **Back up** (also available inside Help & storage). The app downloads a `.openboard.zip` containing the board, formatting, layout and every local media file it references, including linked originals. This intentional backup makes a portable copy of those files. Web links remain links. Copy this ZIP to another drive. It contains no sharing password, ngrok token or live sessions.

**Restore a board:** click **Restore a backup** and choose that ZIP. The app checks media hashes and restores a new board with “(restored)” in its name. Existing boards are preserved. **Help & storage → Saved versions** can also recover one of the last 50 saves as a separate board. Undo/redo history is held only in the current browser session.

**Entire library:** first use **Quit Openboard**, then copy this entire folder:

`<project folder>\data`

It contains `boards.sqlite`, any SQLite companion files, and managed copies in `media`. **Linked originals live outside this folder:** also back up their original folders, or use the board ZIP export to include them. Keep the data folder together. To restore the complete library, quit the app, rename the existing `data` folder to preserve it, and copy your backed-up `data` folder into the project. Relaunch. Do not copy a running database by hand. Board ZIP exports are safe while the app is running.

Backups are not encrypted. Store them somewhere appropriate for the material. Do not put the live `data` folder in a sync tool that may copy or lock an open database; sync completed ZIP backups instead.

## Storage and practical limits

- Application/source: this project folder. User data: `data`. Local runtime logs, tests and package download cache: `.cache`.
- SQLite uses WAL transactions with full synchronous writes, revision conflict checks, and 50 recent save versions per board. Linked media records its original path, size and modification time; managed copies are content-addressed. Recovery drafts in this browser supplement the database; they do not replace a backup.
- Imports are limited to **4 GB per file**, and a ZIP restore is limited to **4 GB compressed / 10 GB expanded**. A board may have up to **2,000 cards**. For a larger whole-library backup use the quit-and-copy method above. Media and old unattached files are not automatically deleted; storage can grow over time.
- Zoom is 8%–400%, and positions range to ±10 million canvas units: effectively infinite for personal boards, with finite safety bounds.
- Many high-resolution images or simultaneously playing videos can consume substantial browser memory. Media previews are mounted near the viewport and use a bounded memory-only thumbnail cache; no disk proxies or extra media files are generated. Resize display cards and use reasonable media sizes for smoother large boards.
- Desktop mouse/keyboard use is the primary target. Narrow viewers and touch pinch are supported; mobile editing is secondary.
- Sharing is view-only, password-protected snapshot publishing, not live collaboration or a screen-following presentation. Up to 20 active shares; one tunnel per app process. View-only is not copy protection.
- The owner and viewer services listen only on `127.0.0.1`, ports **47831** and **47832**. Only the viewer is ever forwarded through ngrok. No router changes or Windows inbound firewall rule are required.

## Troubleshooting and development

If launch fails, inspect `.cache/logs` and make sure ports 47831/47832 are free. If packages are missing, run **Setup Openboard.cmd**. If video fails, try a browser-compatible MP4. If a public link fails, check ngrok account limits, token validity, internet access, sleep settings, and that the share has not expired. If saves fail, keep the window open, free disk space, and use the visible retry/recovery control.

Development: install Node.js 24.15.0 (the tested Windows x64 runtime), Chrome and Edge, then run `npm ci` and `node server.mjs`. Build the installer with `npm run build:windows` on Windows; output is in `release`. The build downloads only tools/runtime notices and excludes all board data, media, credentials, browser profiles and test runs. Install test dependencies with `npm ci`. Run `npm test`, `npm run test:browser`, `npm run test:desktop`, `npm run test:audio-voice` and `npm run test:embeds`. `node tests/embeds.mjs --live` checks actual external sources and records availability separately. Browser tests use installed Chrome and Edge and the synthetic `tests/fixtures/playback-test.mp4`. They isolate all data under `.cache/test-*`, never the user library. The optional extension/clipper test requires Playwright Chromium; set `PLAYWRIGHT_BROWSERS_PATH` to `.cache/test-browser-runtime` before running `npx playwright install chromium`. See docs/verification-1.12.0.md for the release verification summary.

The canvas is original DOM/CSS code, not a commercial canvas SDK. Runtime packages have permissive licenses allowing personal use. See THIRD_PARTY_NOTICES.md. The source repository deliberately excludes board data, credentials, caches and generated installers.

## Production workspace (1.11.0)

The third roadmap phase adds batch media placement/review and repair, viewport-aware media loading, production templates, named views, reusable styles, cross-board card transfers, direct connector handles, Burrow destination rules, scoped exports/contact sheets, and explicit snapshot sharing status. See docs/START_HERE-1.11.0.md for instructions.

## Professional refinement (1.12.0)

Format a selected range with the inline note toolbar. The note inspector supports exact type size, four built-in font families, text alignment and line spacing. Custom reusable styles remember typography. Selected cards can use smart grid, row, column and tidy layouts with spacing/alignment controls.

Edit images with live crop, rotation, annotation and brightness/contrast/saturation, stored as reversible card metadata. Save a still from a locally playable video through Review media; this explicit action creates a separate PNG, not a copy of the video. Board history previews earlier saves and restores a previous version without overwriting its newer history. Global search includes result context, board filters and keyboard navigation. Present named sections in a saved sequence or the whole board; presentation is an independent read-only stage, available to protected viewers as well.

See docs/START_HERE-1.12.0.md for details and docs/verification-1.12.0.md for verification.