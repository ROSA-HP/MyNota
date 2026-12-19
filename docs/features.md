# Features

## Flashcards

One deck per map, scheduled with FSRS (`ts-fsrs`). Every card links back to its block.

- **Sources**: automatically from definition, vocabulary, formula, key_fact, and event blocks when a map is created; AI on demand ("make 10 cards from this chapter"); manually from any block.
- **Types**: basic, reversed, vocabulary (de ↔ ar ↔ en), cloze. Image-occlusion cards later.
- **Ratings**: Again / Hard / Good / Easy. Daily limits for new cards and reviews set in Settings.
- **Tied to the map**: "Show on map" flies to the card's block; each block shows a mastery dot (red → amber → green); study a whole map, one chapter, or only due cards.
- **Shared maps**: cards are shared with the map; progress is per user.
- **Study session** (Phase 4.2): `ts-fsrs` 5.x (FSRS-5, 90 % retention, learning steps 1 min / 10 min, fuzz on). Today's queue is learning cards that are due, then reviews (oldest first) with new cards spread among them. Daily limits count per user across all maps for the local day: new cards first seen today, and reviews of cards in review state. Space/Enter or a tap flips, 1–4 or swipe left/right rates, Z undoes the last answer (progress restored, review log deleted). Learning cards come back in the same session (up to 20 minutes early when nothing else is left). The summary shows the answer mix, cards answered Again with "Show on map", the streak, cards due tomorrow, and "Practice the hard ones".
- **Practice** never changes the schedule and writes nothing: from the summary, or "Practice anyway" when nothing is due.
- **Decks** (Phase 4.3): Home shows what is due today across maps; Flashcards lists every deck; each map has a deck page with an overview by chapter and a card browser. Owners and editors edit, add, delete (made cards are hidden so a sync never brings them back) and ask their AI for new cards; anyone on the map can reset their own progress on a card. Daily limits are set in Settings › Study.
- **Study views on the map** (Phase 4.4): mastery dots on blocks (struggling red, learning amber, mastered green, not studied white; toggle remembered per device); **Hide details** covers block titles on the canvas and in the outline until tapped (recall practice, "Show all" ends it); **Focus** keeps the selected block's chapter (book) or section (notes) bright and dims the rest (Esc leaves). The details panel lists a block's cards with their state, adds a quick card, and studies just those (`/maps/:id/study?block=<id>`).
- **Show on map** opens `/maps/:id?node=<block>`, which selects the block and centers the canvas on it.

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
- **Minimal Tiptap 3 editor**: paragraphs, headings 1–3, bullet and ordered lists (with Tab/Shift+Tab nesting), bold/italic/underline/strike, links, markdown shortcuts, `dir="auto"` per block, and per-user Yjs collaboration undo (`Ctrl/Cmd+Z`).
- **Live co-editing per page**: one Yjs document per page (`doc_key = pageId`) synced over the isolated `map:<id>:pages` broadcast channel with Postgres snapshot fallback (`content_json`, `outline`, `body_text`, `word_count` debounced 2 s), safety-net recovery if Yjs loads empty while `content_json` has content, active page avatars in presence, live viewer/editor lock switching, and read-only rendering on `/s/:token` share links.

## Search

- Covers map titles, node titles/summaries/details, flashcards, and source text.
- Only maps the user owns or can access (RLS).
- Postgres full-text search (English and German stemming).
- **Arabic normalization** before indexing and querying:
  - أ إ آ → ا
  - strip diacritics (tashkeel)
  - unify ة / ه and ى / ي
  - remove tatweel (ـ)
- UI: search bar + keyboard shortcut (command palette, based on MindLex). Results grouped by map. Click opens the map, flies to the node, highlights it. Inside a map, typing filters the canvas live.
- Built in Phase 4.5: `search_all()` (see `docs/data-model.md`); the palette opens with Ctrl/Cmd+K or the search button in the top bar, has tabs All / Blocks / Cards / Source text, highlights matches with the same normalization, and Enter opens `/maps/:id?node=…` (cards open in the deck's card browser). The outline filter in a map dims everything on the canvas that does not match (matches and the path above them stay bright).
- Later: search by meaning with embeddings created using the user's own key.

## Export (Phase 4.6)

- From the map's top bar (download icon). Everything is made in the browser; nothing is uploaded.
- **Study PDF** (`src/features/export/studypdf/`): Perfusense neo-brutalist design (Mint Frost `#F1FCF9` or ink-saving White paper, Surgical Teal `#1D635D` accents, Ink `#121C1B` borders and hard offset shadows, MyNota chapter highlights). Four presets: **Study notes** (cover with stats and chapter tabs, clickable table of contents with PDF bookmarks, map pages, paginated flow with KaTeX formulas, links, sources, AI tags and inline flashcards), **Summary** (core ideas and formulas only), **Flashcards** (printable two-column grid, optional answers-at-end), and **Map only**. Six paper layouts (`a4-mixed` default — upright notes, wide maps — plus `a4-portrait`, `a4-landscape`, `letter-mixed`, `letter-portrait`, `letter-landscape`). Pages are rendered as React components off-screen, captured via `html-to-image` at 2×, and assembled with `jsPDF` (not selectable text). Works in English, Arabic (RTL per document and per block), and German.
- **PNG**: the map (or one chapter/section, or what is on screen) at blocks level, 2× for print, light theme, optional light colors (white regions).
- **Markdown**: the outline for notes apps (Obsidian): headings down to sections, blocks as lists, links as → / ←, cards as `front :: back`; model text is escaped.
- Pictures leave out the minimap, handles, build buttons, mastery dots and suggested (not yet accepted) links; selection, focus, filter and hidden details are switched off while the picture is taken and restored after.

## Admin dashboard

Separate area at `/admin` with its own layout. Admin role verified in the database; 2FA required.

| Page | Shows | Actions |
|---|---|---|
| Overview | Total and active users, signups over time, maps, reviews, storage | — |
| Users | Search, status, last login, map count, 2FA | Suspend, ban, reactivate |
| User detail | Maps, logins, shares, reports | Same |
| Maps | All maps: owner, type, size, sharing status | Open content (writes `audit_log`), take down link |
| Login activity | Time, device, approximate country, failures | Flag accounts |
| Sharing | All shares and public links | Revoke |
| AI jobs | Success/failure by provider, model, prompt version (never keys) | — |
| Reports | Moderation queue | Resolve, take down, suspend |
| Audit log | Every admin action | — |
| System | Rate-limit values, feature switches | Edit (logged) |
