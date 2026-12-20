# Pages & Notebook QA Checklist

Manual verification checklist covering Prompts 1–10 across English (`en`), Arabic (`ar`, RTL), and German (`de`), light and dark themes, desktop (`1440×900`), tablet (`820×1180`), and phone (`390×844`).

## 1. Navigation, Tree & Offline Cache (6)
- [ ] Switch cleanly between **Map** and **Pages** in `/maps/:id` and `/maps/:id/pages/:pageId`; verify lazy chunk split keeps landing/sign-in bundles free of Tiptap/KaTeX/ink code.
- [ ] Create nested folders and pages up to depth 6; confirm depth > 6 drops and ancestor-into-descendant cycles are rejected.
- [ ] Drag/reorder sibling pages and move pages between folders; verify order survives page reload.
- [ ] Use tree context menu (`⋯`): rename inline, create child page in folder, duplicate page, two-step confirm delete.
- [ ] Populate > 60 visible tree rows and verify smooth virtualized scroll without clipping open rename inputs or row menus.
- [ ] Edit offline (network disabled): verify IndexedDB LRU cache holds up to 50 pages and syncs queued Yjs updates cleanly on reconnect.

## 2. Core Editor, Slash Menu & References (8)
- [ ] Type `/` inside English, German, and Arabic paragraphs to open `SlashMenu`; filter with keyboard and mouse, insert headings, lists, to-do, toggle, code block, callout, divider, sticker, math, drawing, flow chain, and map embed.
- [ ] Drag blocks with the left/right drag handle across paragraphs, lists, and callouts without losing block formatting.
- [ ] Select inline text to trigger `SelectionToolbar`; toggle bold, italic, underline, code, text color, highlight styles (`marker`, `underline`, `wavy`, `box`), or link.
- [ ] Type `[[` to search pages, headings, and map blocks (including Arabic normalized text) and insert inline chips; verify click navigation and backlinks under **Linked references**.
- [ ] Type `##tag` (English/German/Arabic); click the tag chip to inspect all pages carrying that tag in `TagViewDialog`.
- [ ] Press `Tab` / `Shift+Tab` inside bullet lists, ordered lists, and task lists; verify completed task items sort to bottom when `"Move done to bottom"` is toggled.
- [ ] Open Outline Rail on desktop/drawer; click headings H1–H4 to smooth-scroll and highlight target heading.
- [ ] Press `Ctrl/Cmd+F` (`FindBar`) to jump next/previous across matches and clear highlights cleanly on `Esc`.

## 3. Handwritten Look & Feel (`/dev/notebook` & StylePanel) (8)
- [ ] Open `/dev/notebook` in dev build and verify all 7 curated Looks render legibly in Light + Dark modes and English + Arabic (`dir="rtl"`).
- [ ] Switch paper styles (`blank`, `ruled`, `margin`, `grid`, `dot`, `cornell`) and verify margin rule mirrors cleanly in RTL.
- [ ] Toggle font pairs (`pencil`, `pen`, `script`, `clean`) and verify German umlauts (`ä ö ü ß`) and Arabic glyphs render via `.woff2` subsets.
- [ ] Toggle binding style (`none`, `binder`, `spiral`), width (`a4`, `wide`, `full`), zoom (`80%–140%`), and Focus mode.
- [ ] Insert **Callout** variants (`10` styles) and tilted **Sticky Note** with custom label; verify readable contrast in both themes.
- [ ] Insert **Divider** variants (`6` styles), **Washi tape**, **Paperclip**, and search/insert inline vector **Stickers** (`44` SVG designs).
- [ ] Click `"Use for new pages"` and verify new pages inherit the saved map default look.
- [ ] Click `"Apply to all pages"` and confirm settings propagate across existing pages in the map.

## 4. Equations, Chemistry & Smart Arrows (6)
- [ ] Type `$$` or pick Math Block to render KaTeX block equations taking the sheet's active ink palette color.
- [ ] Type inline `$...$` expressions and verify cursor navigation + click-to-edit popover works smoothly.
- [ ] Insert `\ce{H2O + CO2 -> H2CO3}` chemistry notation via `mhchem` and verify clean rendering.
- [ ] Type `->`, `<-`, `<->`, `=>` in LTR English text (`→`, `←`, `↔`, `⇒`) and verify direction-aware arrow conversion inside RTL Arabic paragraphs.
- [ ] Open Symbol Palette and insert Greek letters (`α`, `β`, `λ`, `Δ`), operators, and arrows.
- [ ] Verify symbol palette and math editor popover are usable cleanly on touch (`390×844`) viewports.

## 5. Annotations, Flow Chains & Drawing/Stylus (10)
- [ ] Insert a **Flow chain** (`/flow`): switch between horizontal, vertical, and cycle modes, reorder/add/remove steps, and check RTL arrow flipping.
- [ ] Draw an attached annotation arrow from a heading/word to a box or table cell; edit text above/before the span and confirm the arrow tracks its Yjs relative positions.
- [ ] Delete anchored text and confirm `AnnotationsPanel` surfaces `"Not attached"` with one-click re-attach and delete controls.
- [ ] Draw an **Inline drawing** block and an **Overlay pen stroke** with mouse, touch, and stylus; verify smooth `perfect-freehand` pressure strokes.
- [ ] Draw rough rectangle/circle/line/arrow shapes with shape-snap enabled and confirm crisp vector snapping.
- [ ] Test eraser stroke deletion, stroke color/thickness switches, and **Sketch page** creation from Page Tree.
- [ ] Interleave text edits and annotation/stroke edits; verify `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` (`PageUndoCoordinator`) undo/redo each person's actions in exact chronological order without touching collaborator edits.

## 6. Map ↔ Page Bridge, Templates, Daily Pages & AI (8)
- [ ] Open `"Send to map"` from a page (`SendToMapDialog`) and create/link a map section in `public.page_node_links`; verify canvas nodes show page link chips and `public.nodes` schema stays untouched.
- [ ] Turn a map chapter/section into a page (`mapToPage`) and insert an interactive **Map embed** (`MapEmbedNode`, card vs. live mini-canvas mode).
- [ ] Browse `TemplateGalleryDialog` across all `13` built-in study templates in EN, AR, and DE; create a page from **Cornell** and verify clean structure.
- [ ] Save a customized page as a reusable custom template (`SaveTemplateDialog`) and apply/delete it from Custom Templates.
- [ ] Click **Today** in the page tree sidebar; verify deterministic daily note creation under `Daily`, navigate Previous/Next day, and re-click Today to reopen the same page without duplicates.
- [ ] Verify a brand-new week-1 account seeds one localized **Welcome** guide page on its first map and never duplicates on subsequent visits.
- [ ] With a configured user AI key, open `PageAiPanel`, inspect the explicit consent notice, run summarize/table/Q&A/formula extraction on selected text or page, and insert validated blocks cleanly.
- [ ] Clear all AI keys in Settings and verify AI tools on Pages remain cleanly hidden (no error banners or broken shims).

## 7. Search, Collaboration, Sharing, Export & Admin (10)
- [ ] Press `Ctrl/Cmd+K`, search by page title or body text (including Arabic normalized forms like `أحمد` / `احمد`), inspect the **Pages** tab count, and open a match directly into `/maps/:id/pages/:pageId`.
- [ ] Open a map in two browser sessions: verify Yjs live co-editing across text/annotations/settings, active page presence dots in the tree, and live text cursor flags (`pcursor`) expiring after 10 s idle.
- [ ] Open a public/view/edit share link at `/s/:token`, switch between `Map | Pages`, and verify read-only protection + `"Copy to my library"` copies pages cleanly.
- [ ] Export current page and All Pages as **Markdown / ZIP** (`ExportPagesDialog`), inspect valid PKZIP extraction with embedded drawing PNGs/SVGs, and verify **JSON** backup integrity.
- [ ] Open **Print / PDF** (`PrintPagesDialog`), toggle TOC / page numbers / sheet styles, and verify clean print pagination.
- [ ] Import `.md`, `.html`, and MyNota `.json` files via **Import**: verify script/iframe stripping, blocked remote image count notice (`skippedImagesCount`), and exact JSON round-trip restoration.
- [ ] Verify **Admin › System** `features.pages` switch hides/disables Pages across navigation, `/maps/:id/pages` routes, and global search when turned off.
- [ ] Verify **Admin › Maps** displays per-map page counts and allows audited read-only page inspection (`ModerationPages`).

## 8. Mobile, Error Recovery & Security (4)
- [ ] On phone (`390×844`), open Style Panel and Annotations Panel and confirm both render as full-width scrollable bottom sheets (`max-h-[80dvh]`/`82dvh`).
- [ ] Focus text near the bottom of a mobile screen with `MobileAccessoryBar` visible and verify the active caret scrolls cleanly above the keyboard and bar.
- [ ] Verify no external image requests fire during untrusted HTML import and corrupted/empty Yjs docs fall back safely to `content_json` snapshot recovery.
- [ ] Trigger dark/light theme + EN/AR(RTL)/DE across key Pages dialogs; confirm zero horizontal page overflow, readable contrast (`>= 4.5:1`), and zero console errors.
