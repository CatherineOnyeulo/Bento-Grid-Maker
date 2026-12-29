# Agent notes: one-click looks

Branch: `agent/looks`. It starts from `stat-widgets`, because the looks colour the number tiles.
So it also contains stats and picture backgrounds, which are not live yet. It does not contain My layouts (`agent/my-layouts`).

## What I did
- Added a **Looks** section at the top of the Background panel, with 12 looks: Night, Paper, Pastel, Mono,
  Neon, Sage, Ink, Sunset, Blueprint, Lime, Rose, Sand. Each has a small preview.
- One tap sets the background, gap, corners, and the colours of text and number boxes. One box gets the strong colour.
- **Words on pictures (captions)** get a stronger shade when you use a look. It is black on a picture that fills its box,
  and the box's own colour where a picture stands on a colour.
- Pictures, logos, brand colour boxes, fonts, sizes, words and the layout are not changed.
- Files: `js/looks.js` (new), and additions in `js/app.js`, `js/draw.js`, `js/store.js`, `index.html`, `styles/app.css`.

## Your decisions (2026-12-30)
- The stronger caption shade is allowed, **for looks only**. A board that has not used a look is drawn as before.
- Checking the **12 layouts** in the app is enough. "20" in the job was not the real number.

## What I checked ("The agent checks": all true, with 12 layouts)
- **Text and captions:** 48,384 checks, none below 4.5 to 1. Every look, all 12 layouts, all 4 sizes, using the worst
  single dot behind each piece of text. The pictures included plain white, black and white checks, and bright noise.
  Lowest: captions 4.7, words on the background 6.5, text boxes 8.0.
- **Number boxes:** worked out from each look's colours, which do not depend on the layout. All above 4.5 to 1.
- **Undo:** put on a look, then another, then Undo, once on each of the 12 layouts. The saved board came back exactly the same.
- A PNG download with a look and captions: the shade is in the download too.
- Phone size, desktop, dark and light mode (before the caption change). No errors.

## What we must check next class
- On a real phone, pick three looks. Does each one look finished?
- Try your own photos, with a caption on at least one.

## Good to know
- The job says "Style panel". There is no panel with that name, so Looks is in Background.
- A look replaces brand colours on text and number boxes. Undo brings them back.
- The stronger shade stays on a caption after a look, even if you change the background later. The Shade switch turns it off.
- If you change a caption's colour or its box colour by hand after a look, the contrast is up to you.

## What I could not do
- Test on a real phone or in Safari. Make a GIF or video with a look on.
- `CLAUDE.md` does not mention Looks yet, because the job said to change nothing else.
