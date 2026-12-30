# Bento Maker — brief

A small web app that turns a handful of pictures and videos into one designed bento grid, ready to post or drop on a slide — as a still, a GIF or a short video.

## Who it is for

Designers, creators, makers and small businesses who want to show several pieces of their work in one post or slide that looks **designed, not dumped**.

## What it does (the core loop)

1. Drop pictures and videos in. They go into your library.
2. Bento Maker lays the ones you choose out as a bento grid by itself.
3. Shuffle, pick a layout, resize and swap boxes until it looks right.
4. Add text boxes (title, number, quote, caption…).
5. Download at the right size for a post or a slide.

## What is in it

**Library**
- Drop as many pictures and videos as you like (drag and drop, paste, or pick from the device).
- Upload ten, use five: each item in the library is on or off the board with one tap.
- Sample pictures, drawn in the browser (no image files shipped), can be added one by one or all at once.

**Layout**
- Three designed layouts, made to look like a brand presentation: **Rows** (bands with one, two or three boxes), **Staggered** (columns whose edges don't line up, often with one wide box across two) and **Showcase** (one big picture, small boxes around it). Each picks which box suits which place, and always fills the board.
- Nine simple grids, each shown as a live preview of your own boxes: Fit, Mosaic, Columns, Hero, Spotlight, Banner, Split, Even, Zigzag.
- "Fit": tall pictures get tall boxes, wide pictures get wide boxes.
- **My layouts:** "Save this layout" keeps the grid on screen under a name, with a live preview. It works with other pictures, other numbers of boxes and all four sizes; each box goes to the place that suits its shape. Rename and delete. Only the places are saved, in this browser.
- **Shuffle** moves the boxes to new places with a smooth glide — never a jump.
- Drag one box onto another to swap them; drop a box on an empty cell to move it there.

**Boxes** (click a box to select it)
- Resize with handles on the box edges and corners; it snaps to whole grid cells and the other boxes move out of the way. Width/height steppers in the side panel do the same.
- Right-click (long-press on touch) for: Edit, Replace, Add to this box, Reset size, Delete. The Delete key works too.
- Replace a picture or video from the library, the samples or the device.
- One box can hold several pictures/videos, shown as a slideshow (slide, fade or scroll).
- A picture can fill its box, show whole, or stand **on a colour** with space around it (slider). Ordinary pictures on a colour get round corners.
- See-through pictures go on a colour by themselves, and the empty space round them is cut off.
- **Take out the background:** offered when a picture stands on one plain colour. It works in from the edges, so a white label on a product stays. The original is kept, so it can be switched back.
- Choose which part of a picture shows: double-click the box (or "Move the picture") and drag it; scroll or the Zoom slider to zoom. The cropped-off part shows faintly while moving. Each picture in a slideshow keeps its own position.

**Text** (lives in grid boxes, like pictures)
- Text boxes start from a style: Headline, Headline + line, Number, Quote, Caption, List, Call to action.
- A box can hold several pieces of text; each has its own font, weight, size, colour, alignment, position (9-point), line height, letter spacing, upper case and italic.
- Text boxes have a fill colour (or none). A whole bento can be text.
- A caption can sit over a picture box, with an optional shade behind it.
- Clicking text on the board opens it for editing.
- Fonts: a curated set to pick from; the board default is a sans (Geist), never a serif imposed by the app.
- No automatic counts on the board (e.g. "6 pieces of work"). Only text the user writes appears.

**Stats** (live in grid boxes, like pictures)
- Five kinds: progress ring, number + change, bar chart (up to 8 bars, one can be highlighted), picture circles, tags.
- Every number and word is typed by the user. New ones start with example numbers, like the text styles do.
- They arrive in the brand colours when there is a kit. Bars always start at zero, and a number is never cut short.

**Brand**
- Add a logo (and an icon, if there is one), or just type the brand name. Up to six brand colours, taken from the logo or the pictures, or picked by hand.
- These make ready-made boxes: logo, icon, logo on light, your colours, one colour. Add one at a time or as a set; they move, resize and delete like any other box.
- A plain background behind the logo is taken out by itself, with a switch to bring it back.
- The logo turns white or dark by itself where its own colours would get lost; each logo box can also be set to its own colours, white or dark, and has a "Space around" slider.
- "Put them behind my pictures" puts the brand colours behind every picture that stands on a colour or is see-through.
- Changing a brand colour changes it everywhere it is used on the board.

**Board**
- Four sizes: **1:1, 4:5, 9:16, 16:9**.
- Columns (2–6), rows (auto, or 2–10), gap, corner roundness.
- Background: colour, gradient (linear / radial / soft mesh, angle, 2–3 colours), pattern (dots, grid, lines, checks, waves, plus; colour, scale), or a picture (blur, shade). Grain can be added on top of any.
- Background can be themed from the pictures.
- **Looks:** 12 one-tap looks at the top of the Background panel. Each sets the background, gap, corners and the colours of text and stat boxes, and gives captions a shade strong enough for any picture. Undo brings back what was there.
- Every colour control has swatches plus a "+" that opens a full colour picker and a hex field.

**Motion**
- **Board intro** (the only whole-board motion): how the boxes arrive — Settle, Cascade, Pop, Slide in, Assemble, or none. Plays on open, on "Play", and at the start of GIF/video downloads.
- **Per-box motion** (one box at a time): slow zoom, pan, float, pulse; slideshow for boxes with several items; marquee, typewriter or rise for text; videos play in their box.
- When the device is set to reduce motion, everything simply appears; downloads still move.

**Download**
- Sharp PNG at twice the display size, as the default.
- Other still formats and qualities (PNG / JPG / WebP, 1×–3×).
- Animated GIF.
- Video (MP4), made frame by frame in the browser so the intro never stutters; browsers that cannot do that record it as it plays (WebM). No sound.
- File names say what the file is: board name (or its first text), shape, kind and size, e.g. "My first product - 4x5 post - picture 2160x2700.png". Saving the same thing again adds " (1)", " (2)"…

**Boards**
- **My boards** lists every board with a small preview: open, new, rename, duplicate, delete (with Undo). The board you leave is saved, and everything on it can still be edited when you come back.
- All boards share one picture library. A picture taken out of the library stays on the other boards that show it.
- A new board starts without a brand; "Use my last brand" brings the logo and colours over.
- **Clear this board:** just the boxes, or everything (boxes, brand and background). Undo brings it back. The pictures stay in the library.

**Saving**
- Work is saved in the browser, so a refresh never loses it. Boards do not move between devices.

## What to leave out

- Sign-in.
- A database.
- Pre-made templates with placeholder pictures (text styles are fine: the user writes the words).
- Free-form, overlapping placement: boxes always sit on the grid.

## Done when

On a phone: drop five pictures, shuffle twice, add a title, and download a sharp 4:5 picture you would post today.

## Decisions (settled with the owner)

2026-12-30, tenth round (several boards):
- **Each board has its own save slot.** A board from before the list becomes the first one in it.
- **An untouched new board leaves nothing behind** when you go to another board.
- **Undo works inside one board.** It starts again when another board is opened.
- **Later, not now:** saving a board as a file, for a backup or to move it to another device.

2026-12-30, ninth round (looks and saved layouts):
- **Looks never change** pictures, logos, brand colour boxes, words, fonts, sizes or the layout. All their text reads at 4.5 to 1 or better.
- **The stronger caption shade belongs to looks only.** Boards that have not used one are drawn as before.
- **The 12 built-in layouts are enough.** Saved layouts sit above them and never change them.
- **Shuffle on a saved layout** keeps the places and moves the boxes between them.

2026-12-30, eighth round (stats):
- **Stat boxes are in,** as their own tool, "Stats". This replaces "No stat box" from the second round. Still no automatic counts.
- **Stats never take the "one big picture" place** in a designed layout, and only the whole box can move (float, pulse).

2026-12-28, seventh round (picture backgrounds):
- **The colour behind a picture comes from the brand kit:** one the picture stands out on, shared out across the board. Without a kit it is a soft tint of the picture.
- **Backgrounds are only taken out when asked,** and only plain ones; photos of real scenes are left alone.
- Pictures stay inside their box. Nothing overlaps the grid.

2026-12-28, sixth round (brand kit):
- **The brand kit is its own tool, "Brand".** One kit per board, saved in the browser. The logo files stay out of the picture library.
- **Logo, colour and text boxes never take the "one big picture" place** in a designed layout.

2026-12-28, fifth round (boards should look designed, not like a collage; from the owner's brand-presentation references):
- **All three designed layouts are built: Rows, Staggered, Showcase.** They come first in the Layout panel; new boards start on Rows.
- **Designed layouts use a fine grid** (12 cells across, 20 on a slide), so box widths can differ from row to row. The Columns and Rows limits are shown where the layout uses them.
- Nothing overlaps the grid.

2026-12-28, fourth round (from testing on a phone):
- **No box is ever hidden.** If space runs out, other boxes shrink, then rows are added, then the oldest hand-made sizes give way.
- **A saved picture is never thrown away because it failed to open once.** Only files the browser itself has cleared are dropped, and the app says so.
- **Moving a picture on a phone:** double-tap and drag in one go; letting go finishes it. Double-tap without dragging stays in moving mode (drag, pinch to zoom) until you tap elsewhere.
- **Typing on a phone:** double-tap the words and only the keyboard opens, on the normal text editor (words, font, size, colour), which stays in view above it with the board. No separate typing bar. A single tap only selects.
- **Undo and Redo are both on the phone**, and pulling down from the top bar reloads the page.

2026-12-20, third round:
- **Pictures can be repositioned and zoomed inside their box** (see Boxes).
- **The tool rail drives the box editor:** with a box selected, picking a tool highlights the matching part of the box editor (Pictures → picture, Layout → size, Text → text, Motion → motion for this box).
- **Motion is labelled by scope:** "Whole board" (the intro) and "One box" (a box's own motion), so they are never confused.
- **No permanent help cards in panels.** Guidance is short first-time tips, each shown once and remembered.

2026-12-20, second round (these replace earlier ones where they differ):
- **Name: Bento Maker.**
- **Video in and out.** Videos can go in boxes; downloads include a video file made in the browser (MP4 where supported, WebM otherwise). Still nothing is uploaded.
- **Resizing: handles that snap to grid cells**, others move out of the way, plus steppers in the side panel.
- **Text: Option A.** Text lives in grid boxes (whole bento can be text) and can be a caption over a picture box. Text boxes start from styles with different sizes and positions (including a number style), and a box can hold several pieces of text.
- **No automatic counts on the board.** (Stat boxes came in the eighth round.)
- **Motion:** whole-board motion is an intro only; anything that loops is set per box.
- **Tool rail:** each rail button opens its own panel (one at a time). The right side shows the selected box, or board settings when nothing is selected.
- **Boxes on the board: max 12.** The library itself has no limit.

2026-12-20, first round (still in force):
- **App theme:** dark mode is primary ("quiet dark studio"), with a switch to a light mode ("light paper studio").
- **Grid limits are shown on every control:** columns 2–6, rows 2–10, boxes max 12.
- **Design system v0.1 (from the owner's references):** graphite dark / paper light interface, **one accent only: lime `#C8F135`**, used as a fill with graphite text, only for the main action, the selected box, slider fills and active markers. UI type: Geist + Geist Mono. Radii 6/10/14/20/pill. Motion: press 120 ms, glide 460 ms, settle 520 ms with 60 ms stagger.
- **Direction: Option A — Studio.** Desktop: top bar (project, undo/redo, theme, Shuffle, Download), left tool rail, the active tool's panel, board in the centre on a dotted canvas, inspector on the right. Phone: board on top, Shuffle under it, tool sheet with bottom tabs, Download opens a bottom sheet. Design canvas: https://claude.ai/artifact/1SJDms1v2M5DoHDjS9ryZF . Options B and C are not used.
- Layouts are automatic arrangements of whatever you choose, not pre-made designs.

---

## Build rules (every change must follow these)

1. **Plain HTML, CSS and JavaScript** in this folder. No framework, no build step, nothing to install. It must deploy to Vercel as static files as-is.
2. **Downloads are drawn on a `<canvas>`**, from the same layout and drawing code as the screen, so they match what you see and stay sharp (2× by default).
3. **Pictures and videos never leave the browser.** No uploads, no network calls with media data, no analytics on content. (Web fonts are the only network requests.)
4. **Lucide icons** for all icons.
5. **Hide every scroll bar** (scrolling still works).
6. The page has a **title, a short description and a preview picture** (Open Graph / Twitter meta) for when the link is shared. `og:image` uses the full site address: https://bento-grid-maker-neon.vercel.app (GitHub: CatherineOnyeulo/Bento-Grid-Maker; Vercel deploys every push to main).
7. It must **look like a real product, not a template.** Use the frontend-design and fable-micro-interactions skills when designing or changing the interface. The visual direction comes from the owner's references (see Decisions); do not invent one.
8. Dark mode is the default; a light mode is one switch away and remembered.
9. All app colours, type, radii and spacing live in CSS custom properties in one place, so the look can be swapped without touching layout code.
10. **No sign-in, no database.** Ever.
11. Respect `prefers-reduced-motion` everywhere: motion becomes instant, nothing is lost.
12. Mobile first: the "done when" test above runs on a phone and must pass.
13. Saved work lives in the browser only (localStorage / IndexedDB).
