# Design system

"Neo-brutalist notebook": Perfusense's bold outlines, hard shadows, and tactile buttons, moved from a clinical dashboard onto colorful notebook paper.

## Tokens

| Element | Spec |
|---|---|
| Background | Warm off-white paper; faint dot grid on the canvas |
| Ink | `#121C1B` for outlines, text, shadows |
| Brand | Teal `#0D9488` to start (to be revisited, see open questions) |
| Chapter palette | 8 highlighter colors in order: yellow, coral, sky, mint, lavender, pink, orange, lime |
| Mastery | Small dot per block: red → amber → green |
| Latin font | Space Grotesk |
| Arabic font | IBM Plex Sans Arabic (or Cairo), matched in size and weight |
| Mono font | Space Mono — numbers and small badges only |
| Borders | 2px ink, 10–12px radius |
| Shadows | Hard offset (e.g. `2px 2px 0 #121C1B`) on buttons, panels, and the selected node; lighter outline on regular canvas nodes |
| Motion | Buttons press in on click (Perfusense `.neo-btn`); the map grows as AI works; search flies to a node |

All colors are CSS variables with light and dark values.

## Rules

- **Color rule**: chapter color = region tint + node border. Node type = icon badge (lucide icon). The two never compete.
- **Never color alone**: every meaning has an icon or label too.
- Mono labels sparingly, and never uppercase or letter-spaced in Arabic (Arabic has no uppercase; long German words in caps are hard to read).
- Hard shadows only where they add focus; hundreds of shadowed nodes look heavy.

## Node types → icons (suggested)

| Type | Icon idea |
|---|---|
| definition | book-open |
| concept | lightbulb |
| process_step | list-ordered |
| event | calendar |
| person | user |
| formula | sigma |
| example | flask-conical |
| comparison | columns-2 |
| key_fact | star |
| warning | triangle-alert |
| vocabulary | languages |

## Themes and direction

- Light and dark themes.
- App UI in English (the default for every first visit, regardless of browser language), Arabic, German. Full RTL mirroring when the UI language is Arabic (use logical CSS properties: `ms-`, `me-`, `start`, `end`).
- Each node has its own `dir`, so Arabic nodes render correctly inside an English UI and vice versa.
- Default map layout is **top-down** (decided 2026-10-30): the map title at the top, top-level sections as columns below it, and each section's blocks stacked under it. Process sections stack their steps vertically with arrows.
- In Arabic UI the columns run right-to-left.

## Tablet

- No hover-only interactions: the sidebar opens on tap.
- Long-press replaces right-click.
- Pinch to zoom, two-finger pan.
- Large touch targets, especially node connection handles.
- Side panels become slide-over sheets.
- Stylus annotation is a later idea.

## Accessibility

- Good contrast in both themes.
- Keyboard shortcuts for all main canvas actions on desktop.
- Focus states visible on every interactive element.

## Design review rules (decided 2026-10-31)

The owner installed two design skills (`.claude/skills/ui-ux-pro-max`, `.claude/skills/taste-skill`)
and chose to **refine the neo-brutalist style, not replace it**:
- Borders, hard shadows and the chapter colors stay MyNota's identity, used with intent: a hard
  shadow marks something you can press or the one primary surface of a screen, not every box.
- Color goes on content (chapters, sections, mastery, links) more than on chrome (frames, menus).
- Navigation recedes: the active item is clear but quiet.
- Type carries hierarchy: one clear heading per screen, numbers as type rather than tiles.
- Honest data states: zero shows as 0, missing as a dash, empty sections keep their frame and say
  what to do.
- ui-ux-pro-max's accessibility and interaction rules are required: contrast 4.5:1, visible focus,
  44 px touch targets, labels on icon-only buttons, `prefers-reduced-motion`, no emoji icons.

### Polish pass 4.D (2026-10-31)

- **Light-theme contrast fixes.** `--brand` is now `#0f766e` (hover `#115e59`) so brand text and white
  on brand pass 4.5:1; `--ink-faint` `#5c6865`; `--success` `#147a3b`; `--warning` `#9a4a0a`.
  Dark-theme values already passed and are unchanged.
- **Shadows.** `Panel` has no shadow by default. Shadows stay on buttons, pressable cards (library
  map cards), dialogs, menus, popovers, the canvas toolbar, the auth card and selected canvas blocks.
- **Navigation.** The active sidebar item is a bordered white row in bold, with no fill or shadow.
- **Type.** Badges and word labels ("118 words", "3 maps") use the text face, semibold, with
  `tabular-nums`. Space Mono is kept for figures that line up: page numbers, P/N references,
  zoom percent, counters, keyboard keys.
- **Disabled controls** are flat and sunken (`bg-paper-sunken`, muted text, no shadow), not faded.
- **Touch.** Small buttons grow to 44 px on coarse pointers (`pointer-coarse:`).
- **Motion.** Global `prefers-reduced-motion` CSS; canvas camera moves use `motionMs()` and become
  instant.
- **Landing.** Two-line headline, no eyebrow, feature cards are colored block fields without icons.
- Two patterns are kept on purpose and marked `taste-skill-ignore`: the paper dot grid and the hatch
  on chapters waiting to be built.

### Midnight notebook (dark theme)

The dark theme uses a deep slate-navy surface ladder paired with warm off-white ink, cool-slate borders, luminous teal accents, and pastel highlighter light islands (`src/styles/index.css`, `[data-theme='dark']`):
- **Surface ladder**: sunken `#14161c` (`--paper-sunken`, `--input-bg`), base `#1a1d25` (`--paper`), card `#222631` (`--surface`), elevated menu/dialog `#2a2f3c` (`--surface-overlay`), muted `#323847` (`--surface-muted`).
- **Ink & chrome**: `--ink` `#f3f1ec`, `--ink-muted` `#c3c8d4`, `--ink-faint` `#9aa1b1` (`>= 4.5:1` on every surface tier including `--surface-muted`); borders `--line` `#8a93a6` (`>= 3.0:1`), `--line-soft`, hairline `--line-subtle`; deep backdrop `--scrim` `#0a0b0fba`, top-edge inner sheen `--highlight`, and dark focus halo `--glow`.
- **Brand & selection**: luminous teal `--brand` `#5eead4` (hover `#86f2e1`) with deep teal `--brand-ink` `#072622`, teal ledge `--brand-ledge` `#1f9d8c` (`.neo-shadow-brand`), and `--selected` / `--selected-ink` using teal rather than a glaring white pill.
- **Highlighter light islands**: the 8 `--ch-*` chapter colors are bright pastels with `--on-color` `#10131a`. Any exact `.bg-ch-*` or `.on-color` element switches nested `--ink`, `--line`, and `--surface` back to light values so dark ink stays crisp inside colored tiles (`>= 8.7:1`). Region washes stay restrained (`--region-mix: 14%`, `--wash: 13%`, `--wash-strong: 19%`).
- **Warm-paper islands**: `.paper-island` preserves warm `#fbf7ee` paper and `#121c1b` ink inside print/PDF and QR previews while keeping an outer border visible on dark surfaces. `.mynota-page-sheet` similarly preserves plain `#ffffff` white paper and dark ink inside the Pages writing sheet in both light and dark modes.
- **Logo & exports**: `Logo.tsx` keeps fixed mark colors in both themes (only the wordmark follows `--ink`), and `src/features/export/*` PDFs remain light.
- **Verification**: `/dev/theme` (development specimen page) and `tests/unit/theme-contrast.test.ts` (enforces exact `:root` light-theme preservation and WCAG contrast across all dark surface/ink/chapter pairs).

### Canvas redesign (2026-11-01, steps 1-6)

Asked for by the owner after a real map came out as one long column of title-only cards.
- **Cards** show the summary always and the block's first formula first (KaTeX, scaled to fit);
  height follows the content (`layout.blockCard`).
- **Opening in place**: a click opens the block on the map (formulas first, then summary and
  details, Open / Edit); the cards around it slide (`expandedCard`, transitions on node
  transform and size, link paths follow). Double-click, Enter or Open shows the side panel.
- **Grouped columns**: a section's top-level blocks and their sub-blocks are split over up to 4
  balanced columns (`balancedColumns`), the section card centred above with a rail
  (`RailEdge`); process and timeline sections stay one ordered column.
- **Links colored by meaning**: cause coral, structure blue, contrast pink, learning order
  violet, loose teal (`visuals.relationColor`); the label always names the link.
- **Side panel** opens blocks as a study card (`panels/BlockReader.tsx`): formulas first,
  summary, details, sub-ideas and links as chips that fly to the block, flashcards, source text
  folded; Edit switches to the form.
- **Motion**: cards rise in, meaning links draw themselves, cards lift on hover; all off with
  reduced motion.
- `/dev/canvas` (development only) shows the real canvas with a sample map, no account.

### Motion system (2026-11-01, "lively")

The owner asked for more animation across the whole app (lively, keeping the neo-brutalist
style). Shared pieces live in `src/styles/index.css`:
- **Tokens**: `ease-spring` (slight overshoot, for things the student touches) and `ease-soft`
  (for things that appear); utilities `animate-rise`, `animate-pop`, `animate-fade`,
  `animate-wiggle`. Durations stay between 150 and 450 ms so studying never waits.
- **Patterns**: `.mynota-page` (a page rises in; the app shell keys it by the first path segment),
  `.mynota-stagger` (children rise one after another, capped at 350 ms), `.mynota-skeleton` /
  `<Skeleton>` (loading shimmer).
- **Components**: buttons lift with a spring and press flat; trailing icons lean forward on hover;
  every native `<dialog>` springs open and slips away on close (`@starting-style`, discrete
  transitions); toasts pop up, show a time-left bar and drop away; alerts rise in; inputs turn
  their border brand-colored on focus; nav items have colored icon tiles that wiggle on hover;
  count badges pop when the number changes.
- Animations fill **backwards only**, so no transform stays on an element after it ends.
- **Reduced motion** turns all of it off (global rule at the end of the stylesheet).
- **Workspace**: the details sheet slides in from its side and each opened block fades in; the
  outline drawer eases open and its chevrons turn; menus and link popovers pop; hint pills,
  notices and the toolbar rise in; a tool that is switched on pops its icon; "Saved" shows a
  check that pops.
- **Admin**: the open tab carries a brand bar, each tab page rises in, stats stagger in (links
  lift like buttons), the signups chart grows, table rows fade in and highlight on hover,
  skeletons while loading.

### Organic lines and phones (2026-11-01)

Asked for by the owner: organic connection lines, smoother motion, and phone ergonomics (building on the Midnight Notebook token system above).
- **Organic lines** (`canvas/organic.ts`): tree lines are smooth curves with a tapered, filled
  body (thick at the parent, thin at the child) and the thin centre line on top carrying the
  arrowhead. Every branch of one kind has the same number of points, so lines morph with the
  cards when the layout changes. Section → block branches sweep in the 30px gap above the
  blocks, then run down the gap beside the column and curl into each block.
- **Nearest sides and arrowheads** (same day, asked for by the owner): every tree line the AI
  builds joins its two cards at the nearest pair of side midpoints (top, right, bottom, left),
  skipping sides that face away and any curve that would run through another card or another
  section's colored area; it leaves and enters squarely, so arrowheads never kink at the card.
  Only when every pair is blocked does the line route around the column as before. Arrowheads
  are drawn by the line itself (a filled, slightly notched triangle, tip on the card's edge),
  not React Flow markers. The side choice is cached per node list and card positions, so
  panning never recomputes it.
- **One bend, no S** (2026-11-03, asked for by the owner): every map line bends one way only.
  A curve whose two handles turn opposite ways is an S; then its first handle moves onto the
  line from the second handle to the start (`oneBend` in `canvas/organic.ts`), so it leans out
  of its parent and still arrives squarely, arrowhead straight into the card. Applied to tree
  lines, their fallbacks and the labelled links; a blocked section line is a bracket that turns
  one way (out of the section's side, down the gap, into the card). Tested on 8,000 random
  side-to-side curves (`tests/unit/organic-edges.test.ts`). Tree-line outlines are sampled at
  20 points per curve for a smoother taper.
- **Smoother motion**: one ease-out curve (`--ease-soft`, quint) and a softer spring; cards glide
  480 ms and their lines morph in step (not while dragging); map camera moves use
  `camera(ms)` from `lib/motion.ts` (eased out, a little longer); no double-tap delay on
  touch controls.
- **Phones**: `cn` does not resolve conflicting classes, so hide things on small screens with
  a variant (`max-sm:hidden`), never a plain `hidden` next to a component's own `inline-flex`.
  The map header moves Export and Add notes into a "More actions" menu below 640px; auth
  links have 44px tap areas.

### Theme switch everywhere, short cards, folded sub-cards, reading order (2026-11-03)

- **Theme switch on every screen**: the map, a study session, a new map and a shared map have a
  one-tap light/dark button (`ThemeButton`: a moon in light mode, a sun in dark; on phones the
  map's More menu has it). **Shift+D** switches anywhere except while typing, with a short note
  (`useThemeShortcut`, mounted in `App`). Switching from "system" picks the opposite of what shows.
- **Short cards**: a card shows its title, its formula and at most two lines of summary. A click
  selects it and opens its details in the side panel; cards no longer grow in place, so the map
  keeps still.
- **Folded sub-cards**: a card with sub-cards has a tab in the bottom corner (clear of the link
  dot in the middle of the edge): "▾ 3" when folded, "▴" when open. Folding is kept per screen
  (`canvasUi.folds`, over the saved `collapsed`), so viewers can fold too. New AI maps start with
  sub-cards folded.
- **Reading order**: each section and card has a small number tag on its top edge ("2", "2.1",
  "2.1.1"; in a book, within the chapter) from `readingNumbers` in `canvas/layout.ts`. Process
  steps keep their step numbers instead.

### A more organised map: rows, tidy boxes, a neat title line, links on demand (2026-11-03)

Asked for by the owner ("we need more organization of the map").
- **Sections in rows**: sections no longer sit in one endless row. Each is laid out on its own,
  then they are placed in rows of the same count (a tidy grid) in reading order (left to right,
  top to bottom; mirrored in RTL), choosing the count that makes the whole closest to a page
  (`pageRatio` 1.6 wide to 1 tall). Book chapters do the same with their sections.
- **Tidy section boxes**: a section's card is a heading bar across the top of its box (title on
  one side, shape and card count on the other, a stripe of the section color along its bottom),
  and the boxes in a row share the same bottom. The heading groups the section's cards, so there
  are no lines from a section to its top-level cards any more (nor into a process's first step);
  lines remain only inside a card's own sub-tree and between process steps.
- **The title's line (bus)**: one neutral line down from the title to a gutter above the first
  row, short drops in each section's color into its heading; lower rows are reached by a spine
  left of every box (right in RTL), so the line never crosses a section (`Bus` in `layout.ts`,
  `BusEdge` in `edges.tsx`). Chapter tabs reach their sections the same way.
- **Links on demand**: a link between two sections is drawn only while one of its cards (or the
  link) is selected; otherwise each card shows a chip on its top edge ("→ 4.1" out, "← 2.1" in,
  two at most plus "+n"), and a chip selects the other card and moves the view to it. Links
  inside one section are always drawn; suggested links stay visible for review. Zoomed out to
  sections, bundled links show only for the selected section.
Tests: `tests/unit/organised-layout.test.ts`.

### Study PDF (Perfusense design, `src/features/export/studypdf/tokens.ts`)

- **Palette**: Perfusense page chrome (`mintFrost #F1FCF9` default or `white #FFFFFF`, `bioSlate #EBF6F4` formula boxes, `parchment #EDE8DC` AI tags and inline cards, `surgicalTeal #1D635D`, `cyanGlow #ADEFE7`, `ink #121C1B`, `charcoal #3F4947`, `softPeach #FE9572`) paired with MyNota's 8 light-mode chapter fills (`CHAPTER_FILL`), never dark theme values.
- **Isolation**: PDF page components use inline React styles from `tokens.ts` only — no app CSS variables, no Tailwind classes, and no HTML strings.
- **Typography & RTL**: `Space Grotesk` (Latin/German), `IBM Plex Sans Arabic` (RTL, +3 px line-height, no uppercase or letter-spacing), `Space Mono` (badges/numbers/footers in LTR). Hard ink shadows always fall bottom-right in both LTR and RTL.

### Handwritten Notebook Sheets (`src/features/pages/notebook/`)

- **Zero raster textures**: Every ruled, margin, grid, dot, and cornell paper background, binder punch hole, spiral wire ring, corner bracket, washi tape strip, paperclip, and callout frame is rendered strictly with CSS gradients and crisp stroke SVGs.
- **14 Contrast-Checked Palette Modes** (`7 palettes × light/dark`): `mint-teal`, `cherry`, `golden`, `lavender`, `rose`, `navy-ink`, `graphite`. All palettes keep `--nb-ink` / `--nb-paper` `>= 7:1`, `--nb-title` / `--nb-paper` `>= 4.5:1`, `--nb-ink` / `--nb-hl` `>= 7:1`, and `--nb-on-a` / `--nb-a` `>= 4.5:1` in both light and dark modes (verified by unit test on `notebook.css`).
- **Lazy `.woff2`-only Handwriting Fonts** (`fonts.css` imported only in lazy `PagesView` & `/dev/notebook`): `Patrick Hand`, `Permanent Marker`, `Kalam`, `Caveat` for Latin/German (`ä ö ü ß` covered) and `Playpen Sans Arabic`, `Reem Kufi`, `Aref Ruqaa` for Arabic, zero `.woff` legacy fallbacks, `unicode-range` subsetted so Landing/Sign-In/Library bundles stay untouched.
- **Readability & RTL**: `dir="auto"` per block; Arabic copy uses natural flowing type without uppercase or letter-spacing; spiral/binder rings and margin lines mirror cleanly via logical CSS properties; rotated elements (`Sticky Note`, highlights, doodles) keep inner text unrotated or crisp; `@media print` hides chrome and preserves notebook colors; `/dev/notebook` renders all 7 looks and interactive specimens in dev builds.
- **Mobile & Touch Ergonomics**: Below `sm` (`640 px`), `StylePanel` and `AnnotationsPanel` convert into full-width bottom sheets (`max-h-[80dvh]`/`82dvh`), `PageHeader` collapses secondary controls cleanly into `⋯`, `MobileAccessoryBar` listens to `visualViewport` + `selectionUpdate` so the active caret scrolls clear above on-screen keyboards and accessory bars, and coarse-pointer controls maintain 40–44 px+ tap targets.


### Pages Layout Scale, Density & Scrollbars (V2)

- **Z-index scale** (`src/styles/index.css`): `--z-base: 0`, `--z-sticky: 10`, `--z-panel: 20`, `--z-toolbar: 30`, `--z-popover: 40`, `--z-dialog: 50`, `--z-toast: 60`. Enforced in `src/features/pages/**` by `tests/unit/pages-layout-guard.test.ts`, which also guards against unapproved `position: fixed` / `sticky`.
- **Single crisp sheet edge & brush title**: Sheets use one `1.5px` border with a soft ambient shadow (no stacked double edges); highlighter `brush` bands sit cleanly behind text via `::before` and `isolation: isolate`.
- **Calibrated density & typography**: `compact` (`26px`), `normal` (`30px`, default), `relaxed` (`36px`) ruled line steps paired with proportional Latin/Arabic font sizes so ≥ 24 lines fit cleanly at 100% zoom on desktop.
- **Slim scrollbars**: `.mynota-pages-scroll`, `.mynota-nb-desk`, and `.mynota-pages-shell *` use rounded 8px token-colored scrollbars, with `prefers-reduced-motion` support across Pages chrome.

### Cursors (2026-12-24, `src/styles/cursors.css`)

- One black and green set for the app, pages, maps and boards: arrow, hand, text, pen, grab, grabbing, crosshair, move. A light rim keeps them visible on dark paper.
- Each is an inline SVG behind a variable (`--cur-*`) with the system cursor as fallback. Use the variable, never a bare `cursor:` keyword, so that pages and maps look the same. Devices without a mouse and forced-colour mode keep the system cursors.

### Nota, the study companion (`src/features/buddy/`)

- An original book character in the style of 1930s rubber-hose cartoons, drawn only with SVG paths. Seven colours (`art/palette.ts`); the cover is MyNota's green (decided 2026-12-24).
- Five ages, each with its own silhouette (`art/phases.ts`): pocket notebook, paperback, hardcover, tome, grimoire. Twelve mouths, six hand poses. `art/book.ts` draws the book from any side, so it can really turn round.
- **Rig** (`rig/`): a pose is a plain object of numbers (`pose.ts`); `skeleton.ts` turns it into joints with two-bone inverse kinematics, `painter.ts` writes only the attributes that changed. React renders the puppet once per age, never per frame.
- **Life** (`life/`): `machine.ts` holds the states and their priorities (no drawing, no clock); `clips/` holds the choreographies, written once for a Nota of phase 3 that faces right and mirrored and scaled by `score.ts` into one GSAP timeline. `actor.ts` joins them with idle life, springs and particles; its owner calls `tick(seconds)`.
- Rules for new clips: set out from the pose Nota is in, wind up before big moves, move feet only through the air (`score.step`, `score.jump`), never use a linear ease.
- `tests/unit/buddy-motion.test.ts` measures every clip in every age, frame by frame (torn limbs, sliding feet, snaps, arms over the face), and cuts every movement off with every other one. Add a new clip to its list.
- GSAP is only loaded together with Nota's life.
- The playground is at `/dev/buddy` (development only): a button for every state, speed, slow motion, single frames, skeleton. In the console, `buddyFilm((a) => a.play(1), { every: 0.2 })` lays the frames of a movement side by side.
- **On the screen** (`app/stage.ts`, `place/`): `Stage` owns the only animation loop and writes to the elements directly; React renders the bubble. The loop stops while the tab is hidden.
- **Places**: a screen marks where Nota may stand with `data-buddy-perch="edge | margin | corner"` (on top of the element, in the empty strip beside it, in a lower corner) and what must stay free with `data-buddy-avoid` (never covered) or `data-buddy-avoid="soft"` (text and cards: at most 12 % covered). Toolbars, menus, dialogs, the minimap, the selected block and the typing caret are kept free without being marked. **Every new screen needs both marks.** Put the perch on an element that does not move by itself.
- Nota moves only when the route or the window changes or after covering something for 600 ms. It walks along the same ground and hops to another height. Without a free place its head peeks over the lower edge or the bar there. A place the student chose is remembered per kind of screen on the device.
- 140 px tall, 80 px on phones; Settings › Nota: show, size, play, sleep, sounds (off by default), reset position. Only the drawn shape takes the pointer.
- With reduced motion no loop runs: Nota changes between still poses with a short fade.
