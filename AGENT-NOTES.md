# Agent notes: looks and saved layouts, joined and live

Put live on 2026-12-30, at the owner's request: looks, saved layouts, stats and picture backgrounds.
Branch: `looks-and-layouts`, now the same as `main`. The original branches are unchanged.

**Checked on the joined version**
- A saved layout keeps its structure when looks are changed, in all four sizes, and after a refresh. Undo is exact.
- The automated tests for both jobs pass again, and the built-in layouts give the same result as before.
- A picture, a GIF and a 3-second video were made with a look and a saved layout on.
- `CLAUDE.md` now describes both features.

**Still to check next class:** everything on a real phone (see both lists below).

The two notes below were written before joining, so where they say "not live yet", that is no longer true.

---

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

---

# Agent notes: my own saved layouts

Branch: `agent/my-layouts`. It starts from `stat-widgets`, so it also contains stats and picture backgrounds
(not live yet). It does not contain the looks, which are on `agent/looks`.

## What I did
- **Save this layout**, at the top of the Layout panel: type a name, press Save. Nothing on the board moves.
- **My layouts** shows each saved one with a live preview of your own boxes. Tap to use it. The "…" button has Rename and Delete.
- Only the places are saved, never pictures or words. They stay in this browser.
- **New pictures:** each box goes to the place that suits its shape: tall to tall, wide to wide.
- **Other sizes:** the same structure, stretched to the new shape.
- **Fewer pictures than places:** places close up, choosing the ones that leave the best shapes.
  **More pictures:** the biggest place splits in two. There is never a hole.
- Shuffle keeps your places and moves the pictures between them. Boxes can still be resized by hand.
- Delete has Undo. A board that uses a deleted layout keeps its look.
- Two layouts cannot share a name: the second gets a number.

Files: `js/mylayouts.js` (new), `js/designed.js`, `js/store.js`, `js/app.js`, `js/icons.js`, `index.html`, `styles/app.css`.

## What I checked ("The agent checks": all true)
Done in the app, twice (11 boxes at desktop size, then 6 boxes at phone size):
1. Shaped a grid by hand and saved it.
2. Deleted every box and loaded a different set of pictures (test pictures I made).
3. Applied the layout: exactly the same structure. Also the same in all four sizes.
4. Refreshed: the layout is still in the list and the board is the same.

Also:
- Rename, delete, Undo, same name twice, long names, an empty board, dark and light mode. No errors.
- Stress test on the final version: 53,080 tries of a saved layout with new boxes, all the same structure; 106,160 edits
  (resize, add, delete, shuffle) with no hole and no lost box.
- The built-in layouts give exactly the same result as before in 45,396 comparisons.

## What we must check next class
- On your phone, with your own pictures: shape a grid, save it, load other pictures, tap your layout, refresh.
- Does the keyboard cover the name field?

## Questions for you
1. The job says 20 built-in layouts. The app has 12. I left all 12 as they are.
2. If a board has an open spot when you save, the boxes next to it grow to close it. Is that what you want?

## What I could not do
- Test on a real phone or in Safari.
- Make a new download with a saved layout. Downloads use the same places as the screen.
- One line outside the panel had to change: the note in Board settings that says who sets the columns and rows.
- `CLAUDE.md` does not mention My layouts yet, because the job said to change nothing else.
- `agent/looks` has its own `AGENT-NOTES.md`, so joining the two branches will need both notes kept.
