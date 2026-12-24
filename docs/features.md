# Features

## Flashcards

One deck per map, scheduled with FSRS (`ts-fsrs`). Every card links back to its block.

- **Sources**: automatically from definition, vocabulary, formula, key_fact, and event blocks when a map is created; AI on demand ("make 10 cards from this chapter"); manually from any block.
- **Types**: basic, reversed, vocabulary (de ↔ ar ↔ en), cloze. Image cards come from the covers of a picture on a page.
- **Ratings**: Again / Hard / Good / Easy. Daily limits for new cards and reviews set in Settings.
- **Tied to the map**: "Show on map" flies to the card's block; each block shows a mastery dot (red → amber → green); study a whole map, one chapter, or only due cards.
- **Shared maps**: cards are shared with the map; progress is per user.
- **Study session** (Phase 4.2): `ts-fsrs` 5.x (FSRS-5, 90 % retention, learning steps 1 min / 10 min, fuzz on). Today's queue is learning cards that are due, then reviews (oldest first) with new cards spread among them. Daily limits count per user across all maps for the local day: new cards first seen today, and reviews of cards in review state. Space/Enter or a tap flips, 1–4 or swipe left/right rates, Z undoes the last answer (progress restored, review log deleted). Learning cards come back in the same session (up to 20 minutes early when nothing else is left). The summary shows the answer mix, cards answered Again with "Show on map", the streak, cards due tomorrow, and "Practice the hard ones".
- **Practice** never changes the schedule and writes nothing: from the summary, or "Practice anyway" when nothing is due.
- **Decks** (Phase 4.3): Home shows what is due today across maps; Flashcards lists every deck; each map has a deck page with an overview by chapter and a card browser. Owners and editors edit, add, delete (made cards are hidden so a sync never brings them back) and ask their AI for new cards; anyone on the map can reset their own progress on a card. Daily limits are set in Settings › Study.
- **Study views on the map** (Phase 4.4): mastery dots on blocks (struggling red, learning amber, mastered green, not studied white; toggle remembered per device); **Hide details** covers block titles on the canvas and in the outline until tapped (recall practice, "Show all" ends it); **Focus** keeps the selected block's chapter (book) or section (notes) bright and dims the rest (Esc leaves). The details panel lists a block's cards with their state, adds a quick card, and studies just those (`/maps/:id/study?block=<id>`).
- **Show on map** opens `/maps/:id?node=<block>`, which selects the block and centers the canvas on it.

## Nota, the study companion (`src/features/buddy/`)

Decided 2026-12-24. A cartoon book that stands on the signed-in screens and loads only when it is shown. How it is drawn and placed: `docs/design-system.md`.

- **Menu** (tap, or Tab and Enter; Escape closes): due cards, **Study now**, **Quiz me**, **Focus 25/5**, **What should I study?**, a study tip, the level, Settings, Hide.
- **Quiz me** (`/maps/:id/study?quiz=1`): five cards, due ones first, then the weakest already seen. A normal session, so answers count for FSRS; the daily limits do not apply because the student asked for it.
- **Focus timer**: 25 minutes of work, 5 of break, with pause and stop. It keeps running across screens and reloads. Nota reads its own book beside it.
- **Search**: first names (subjects, maps, pages), then where the words are said inside blocks, pages, cards and source text, with the words marked. Same Arabic normalization as the main search.
- **What should I study?** compares the subjects by the last review or edit in each and suggests the one left longest, once it is three days or more. One tap studies its cards or opens the map; "Later" leaves it alone for a while.
- **Level**: points are the number of reviews plus 5 for each mastered card. Ages at 0, 50, 250, 800 and 2000 points. The age reached is kept on the device and never drops.
- **In a session** Nota sits on its chair while a question is open, cheers for Good and Easy, comforts after Again.
- **Never nags**: at most one bubble of its own every 10 minutes, none during a focus timer.
- Settings, places, timer and age stay on the device (`mynota.buddy.v1`); nothing new is saved to the database.

## Sharing

- **Roles**: owner, editor, viewer.
- **Invites**: by email or username, choosing editor or viewer. Owner can change roles or remove members.
- **Share link** (one per map):
  - Access: `off` / `view` / `edit`.
  - Token ≥ 32 random bytes, URL-safe.
  - "Reset link" rotates the token instantly.
  - Optional expiry date.
  - Anyone can open a view or edit link without an account, read-only.
  - On an edit link, "Sign in to edit"; after sign-in the user is added as an editor automatically.
  - Viewers get "Copy to my library".
- **Report** button on shared maps.
- All sharing actions are recorded in `share_events`.
- As built in Phase 5 (decided 2026-10-31): Postgres `SECURITY DEFINER` functions instead of Edge Functions; invites wait until the invitee accepts (Accept / Decline on Home and in the Library); invites go to existing accounts only (username or the account's email), others get the link; email invites to new people later. Viewers and link visitors can copy a map (blocks, accepted links, source text; flashcards are made again, progress is never copied). Rate limits: invites 30/h, new links 20/h, resets 10/h, copies 20/h, reports 5/day.

## Real-time co-editing (Phase 6)

- Yjs: one document per chapter + one book-level document.
- Sync via **Supabase Realtime** (decided 2026-10-31; no separate sync server): private Broadcast channels checked by RLS policies on `realtime.messages` (owner and editors send changes, everyone on the map receives; presence and cursors on a second channel). Every change is also saved in Postgres, so a map opens with everything even when nobody else is online. A dedicated server (Hocuspocus, Y-Sweet) is only reconsidered if very large books or the Realtime limits (free plan: 200 connections, 100 messages/s for the whole project) become a problem.
- Two people typing in the **same box** at once (decided 2026-10-31): the block shows who is editing it; if both still type there, the last change to that box wins (fields merge one by one, not letter by letter).
- People who open a map through a share link without joining see a **snapshot** and refresh to update (decided 2026-10-31); only people on the map join the live channels.
- Presence: avatars in the top bar, colored cursors, highlight on the block someone is editing.
  Built in Phase 6.4 (`live/presence.ts`, `live/LivePresence.tsx`): presence carries only ids
  (user, block being edited = the block an editor has selected); names and pictures come from
  `map_people()`. Each person has one color (from their user id) for the avatar ring, cursor and
  the dashed "… is editing" ring. Cursors are sent in map coordinates at most ~12×/s, not for
  touch, and hidden after 15 s without moving.
- Offline edits sync on reconnect.
- Per-user undo. Built in Phase 6.4 (`live/undo.ts`): Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y
  and toolbar buttons undo only this person's changes, never someone else's, and never overwrite
  a field someone changed afterwards. Changes within 0.6 s (or until another block is selected)
  are one step; a step can span the book and chapter documents. Text fields keep the browser's
  own undo while typing.
- AI-generated blocks are inserted into the shared document, so collaborators watch the map grow.
  Built in Phase 6.5: AI writes (building, "Add notes", link suggestions) use their own origin,
  so they are saved and sent like any edit but Ctrl+Z never removes them.
- Book maps open with the book document only (Phase 6.5). A chapter's document loads when the
  chapter is on screen at the sections or blocks level, when one of its blocks is selected, or
  before an edit to it is applied; until then it is shown from the readable copy and live changes
  to it are not followed. Opened without a connection, all documents with a device copy are used.
- A snapshot job keeps `nodes` and `relations` in Postgres up to date.

## Pages (notebook view)

- Every map has a second view (**Map | Pages** toggle in the top bar) at `/maps/:mapId/pages` and `/maps/:mapId/pages/:pageId` (lazy-loaded so landing/sign-in/library bundles stay unaffected).
- **Page tree**: nested pages and folders (depth up to 6), drag-and-drop reordering and moving between folders (cycle and depth checked), context menu (rename, new page inside folder, duplicate, confirm delete).
- **Tiptap 3 editor**: paragraphs, headings 1–4 (with optional `pill`, `number`, `brush`, `tab`, `bar`, `flag` decorations), bullet/ordered lists (with custom bullet glyphs & Tab nesting), task lists ("Move done to bottom"), collapsible toggles, code blocks, dates, inline emoji `:`, `[[` references to pages/headings/map blocks, `##` tags, linked references & backlinks, outline rail, in-page find (`Ctrl/Cmd+F`), and per-user Yjs undo.
- **Handwritten study-notes look (`StylePanel`)**: 7 curated Looks (`Mint Binder`, `Cherry Spiral`, `Golden Ledger`, `Lavender Math`, `Rose Biology`, `Navy Cornell`, `Clean Study`), 6 papers (`blank`, `ruled`, `margin`, `grid`, `dot`, `cornell`), 7 palettes (light & dark), 4 handwriting/sans font pairs (`pencil`, `pen`, `script`, `clean`), binder/spiral bindings, A4/Wide/Full widths, 80–140% zoom, Focus mode, print stylesheet, title banners (including Washi tape), borders with optional sketch filter, and `"Apply to all pages"` / `"Use for new pages"` map defaults.
- **Rich study blocks**: 4 highlighter styles (`marker` with subtle random skew, `underline`, `wavy`, `box`), 6 styled horizontal dividers (`line`, `dashed`, `wavy`, `dots`, `stitch`, `stars`), 10 callout variants + tilted sticky notes with editable labels, shape borders, optional Washi tape & paperclip, and a searchable library of 44 inline vector SVG stickers (`/sticker`).
- **Live co-editing per page**: one Yjs document per page (`doc_key = pageId`) synced over the isolated `map:<id>:pages` broadcast channel with Postgres snapshot fallback (`content_json`, `outline`, `body_text`, `word_count` debounced 2 s), per-page settings synced via `Y.Map('meta')` and mirrored to `pages.settings`, safety-net recovery if Yjs loads empty while `content_json` has content, active page avatars in presence, live viewer/editor lock switching, and read-only rendering on `/s/:token` share links.
- **Flow chains & annotation layer**: `/flow` inserts editable horizontal, vertical, or cycle step chains with RTL-aware arrows and optional numbering. Annotations (`arrow`, `note`, `sticker`, `brace`, `circle`, `underline`, `label`) live in the page's `Y.Map('ann')` as per-item nested maps so concurrent field edits merge cleanly across collaborators. Text anchors use Yjs relative positions so arrows follow edits above and inside a span; missing anchors are flagged as `"Not attached"` in the Annotations panel for one-click re-attach or delete. Hand-drawn wobble uses a small deterministic FNV-1a seeded generator (≤ 3 px) instead of `roughjs` for speed and zero extra bundle weight. **Dual-stack undo** (`PageUndoCoordinator`): text edits stay in Tiptap's collaboration undo stack while annotation edits use a dedicated `Y.UndoManager` scoped to `doc.getMap('ann')` with origin `mynota:ann:local`; chronological `undoOrder`/`redoOrder` stacks interleave `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y` in exact action order without undoing other people's work.
- **Map ↔ Page bridge**: Turn any page into a new map section (`SendToMapDialog`) or turn any map chapter/section/block into a structured page (`mapToPage`), linked via `page_node_links` so canvas cards show page chips and pages can embed live map sections (`MapEmbedNode`, card or live mini-canvas mode).
- **Templates & Daily pages**: 13 curated study templates (`Cornell`, `Lecture Notes`, `Summary Sheet`, `Exam Revision`, `Problem Solving`, `Formula Sheet`, `Lab / Experiment`, `Literature Review`, `Comparison Table`, `Essay Outline`, `Vocabulary Sheet`, `Weekly Study Plan`, `Blank Sketch`) localized across EN/AR/DE, plus user-saved custom templates (`page_templates`). Clicking **Today** creates or opens a dated daily note under a `Daily` folder with quick previous/next day navigation. New accounts seed a localized Welcome starter page on their first map during week one.
- **AI note tools (`PageAiPanel`)**: When an AI key is configured in Settings, editors can summarize, expand, simplify, translate (EN/AR/DE), turn notes into a study table, generate comprehension Q&A toggles, or extract formula cards (`aiBlocksToDoc`) directly from the current selection or full page, with an explicit provider consent notice.
- **Live page cursors & scale**: Collaborators on the same page stream lightweight `pcursor` position/selection offsets over `map:<id>:people` (auto-expiring after 10 s idle) rendered with `PageCursorsExtension`; `PageTree` virtualizes trees above 60 visible rows and caches at most 50 offline page Yjs documents via LRU eviction.

- **Library** (decided 2026-12-24): pages are the *lessons* of a subject. The library shows each subject with its lessons and its mind maps, and can show only one of the two. `/pages` leads there. A lesson still belongs to a map, and gets its subject from it (`docs/data-model.md`, view `lessons`).
- **Study button**: always in the top bar of a map or page; opens the cards of what is on the screen.
- **Text size and width**: five text sizes (default large) and full-width pages, in the Style panel. Pages saved as A4 stay A4.

## Search

- Covers map titles, node titles/summaries/details, flashcards, source text, and **pages** (`pages` title and body text, hidden when `features.pages` is off).
- Only maps the user owns or can access (RLS).
- Postgres full-text search (English and German stemming).
- **Arabic normalization** before indexing and querying:
  - أ إ آ → ا
  - strip diacritics (tashkeel)
  - unify ة / ه and ى / ي
  - remove tatweel (ـ)
- UI: search bar + keyboard shortcut (`Ctrl/Cmd+K` command palette). Results show tabs `All` / `Blocks` / `Cards` / `Source text` / `Pages`, highlight matches with the same normalization, and jump straight to `/maps/:id?node=…`, the deck's card browser, or `/maps/:id/pages/:pageId`. Inside a map, typing filters the canvas live.
- Later: search by meaning with embeddings created using the user's own key.

## Export (Phase 4.6 & Pages Export/Import)

- From the map's top bar (download icon) or Pages `⋯` menu. Everything is made in the browser; nothing is uploaded.
- **Study PDF** (`src/features/export/studypdf/`): Perfusense neo-brutalist design (Mint Frost `#F1FCF9` or ink-saving White paper, Surgical Teal `#1D635D` accents, Ink `#121C1B` borders and hard offset shadows, MyNota chapter highlights). Four presets: **Study notes**, **Summary**, **Flashcards**, and **Map only**. Six paper layouts rendered as React components off-screen, captured via `html-to-image` at 2×, and assembled with `jsPDF`. Works in English, Arabic (RTL per document and per block), and German.
- **PNG**: the map (or one chapter/section, or what is on screen) at blocks level, 2× for print, light theme, optional light colors (white regions).
- **Markdown**: map outline for notes apps (`Obsidian` style).
- **Pages Export / Print / Import** (`src/features/pages/export/`): Export current page or all pages as **Markdown** (including clean PNG/SVG drawing assets bundled in a zero-dependency **PKZIP** archive), **JSON backup** (preserving Tiptap doc, settings, and annotations), **PNG/SVG** snapshots (`ExportPagesDialog`), or formatted multi-page **Print / PDF** (`PrintPagesDialog`); import Markdown (`.md`), sanitized HTML (`.html`, blocking external image fetches and reporting skipped images), or MyNota `.json` backups (`pageImport`).
- Pictures leave out the minimap, handles, build buttons, mastery dots and suggested (not yet accepted) links; selection, focus, filter and hidden details are switched off while the picture is taken and restored after.

## Admin dashboard

Separate area at `/admin` with its own layout. Admin role verified in the database; 2FA required.

| Page | Shows | Actions |
|---|---|---|
| Overview | Total and active users, signups over time, maps, reviews, storage | — |
| Users | Search, status, last login, map count, 2FA | Suspend, ban, reactivate |
| User detail | Maps, logins, shares, reports | Same |
| Maps | All maps: owner, type, node/page counts, sharing status | Open content including pages moderation view (writes `audit_log`), take down link |
| Login activity | Time, device, approximate country, failures | Flag accounts |
| Sharing | All shares and public links | Revoke |
| AI jobs | Success/failure by provider, model, prompt version (never keys) | — |
| Reports | Moderation queue | Resolve, take down, suspend |
| Audit log | Every admin action | — |
| System | Rate-limit values, feature switches (`features.pages` etc.) | Edit (logged) |


### Pages V2 Layout & UX Polish (Prompt 11)

- **Zero-overlap layout & unified layer scale**: Shared CSS z-index tokens (`--z-base` through `--z-toast`), collision-aware `PortalPopover` menus, sketch toolbar strictly inside the canvas viewport with persisted dock position (`top`/`bottom`/`start`/`end`), single-row `PageHeader` with priority collapse (`⋯`), and single save/offline indicator in the top bar.
- **Roomier sheet & density presets**: New default `width: 'full'` and `density: 'normal'` (`compact` 26px, `normal` 30px, `relaxed` 36px), scroll-past-end (`pb-[40vh]`), click-below-last-block focusing, floating sticky Zoom pill (`50–200%`, Fit width, Fit page, centered `Ctrl+wheel` / `Ctrl+0`), and `defaultDensity` in Settings › Notes.
- **Sidebar & quick navigation**: Resizable/collapsible Pages sidebar (`240–420px`), `OutlineRail` auto-collapsed below `1700px`, inline tree filter, Favourites & Recent (last 5), unique sequential default titles (`Untitled 2`, `Sketch 2`), `Ctrl+Alt+P` Quick Switcher, and 30-day Trash dialog with Undo toast.


### Page modes, boards and pictures (Pages V2, prompts 14 and 15)

- **Page modes** (Style panel or the page's `⋯` menu): *Sheets* shows where A4 pages end, *Continuous* runs on without an end (default for new pages), *Board* is an endless canvas. Printing makes A4 pages in every mode. Switching keeps all text, arrows and ink; from a board with several cards the others follow below the main text, with Undo.
- **Boards** (`src/features/pages/board/`): text cards that are full editors, pictures, pan and zoom from 10 to 400 %, snapping, aligning, grouping by selection, order, lock, a minimap, ink and arrows in the same space. Only cards near the screen have an editor (at most 40); the others are drawn from their text. Print and PNG: what is visible, everything on one sheet, or split into A4 pages.
- **Pictures** (`src/features/pages/media/`): paste, drop, `/image` or the camera. Crop, rotate, resize, frame, caption, description; labels (pin, arrow, box, numbered with a legend); covers (rectangle, ellipse, lasso) that are tapped to reveal, which is never saved. *Make cards from covers* turns them into flashcards. *Manage pictures* lists what a map stores.
- **Study card context**: a card from a page shows its folder, page, and the headings and bullets above its line. A line can have several cards: its marker, and one per gap. With the cursor in such a line, the button at its end opens *Flashcard Preview*.
- **Tables by hand**: sort, swap rows and columns, move or delete a row or column, split a column at its separator, a chart or flashcards from the table, and lines turned into a table (selection toolbar › more).

### Page builder (`src/features/pages/build/`)

- **New page › From text, PDF or photos**, or **Add from source** on an open page. Up to 40 PDF pages or 20 photos.
- Rule: the page holds the source in full and in its own words. See `docs/ai-pipeline.md`.
- Works with a free key from Google AI Studio, and without any AI: *Organise with AI*, *Text and pictures, no AI*, *Pictures and labels only*. The setup screen shows how many requests a build will take.
- Per picture: cover its labels (test me), add them as text, or leave the bare picture.
- Two steps: source and settings, then a preview with the source beside the page. Clicking either side shows its counterpart. The preview is a real editor: change block types, move, merge, split, undo, reset a block to the AI's version, rebuild a section, cut a figure again, add covers or labels. Side tabs: outline, cards, figures, things to check, left out.
- Drafts are saved on the device. Pictures are uploaded only when the page is created.
- On a board, *Add from source* puts the text in new cards and the figures beside them.
- **Ask AI** on a table, chart or picture (toolbar): change it in words, see the proposal, then *Apply* or *Discard*. Values that are not in the source are refused; estimates are marked *Approximate values* until confirmed. On a board it works in the card that is being edited, not yet for loose pictures.
