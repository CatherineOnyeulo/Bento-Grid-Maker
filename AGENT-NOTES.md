# Agent notes: one-click looks

Branch: `agent/looks`. It starts from `stat-widgets`, because the looks colour the number tiles.
So it also contains stats and picture backgrounds, which are not live yet.

## What I did
- Added a **Looks** section at the top of the Background panel, with 12 looks: Night, Paper, Pastel, Mono,
  Neon, Sage, Ink, Sunset, Blueprint, Lime, Rose, Sand. Each has a small preview.
- One tap sets the background, gap, corners, and the colours of text and number boxes. One box gets the strong colour.
- Words on pictures (captions): the look measures the picture and picks white on a shade, white, or black, whichever reads best.
- Pictures, logos, brand colour boxes, fonts, sizes, words and the layout are not changed.
- Files: `js/looks.js` (new), and small additions in `js/app.js`, `index.html`, `styles/app.css`.

## What I checked
Passed:
- **Text boxes:** every look, on all 12 layouts and all 4 sizes, measured from the drawn picture
  (leaving out the faintest 2% of dots). Lowest contrast 6.6 to 1; the goal is 4.5.
- **Number boxes:** worked out from each look's colours, which do not depend on the layout: figures, labels, and words
  on coloured tags. All are above 4.5 to 1.
- **Undo:** put on a look, then another, then Undo, once on each of the 12 layouts. The saved board came back exactly the same.
- Phone size, desktop, dark and light mode. No errors.

## "The agent checks" is NOT fully true yet
Two parts are blocked. Both need your decision, because the job's own rules stop me from fixing them.

1. **There are 12 layouts, not 20.** I looked on every branch, here and on GitHub: 12 is the most any of them has.
   The job says no new layouts, so "each of the 20 layouts" cannot be checked. All 12 that exist were checked.
2. **Captions over busy pictures.** On the test board (2 pictures with captions, all looks, layouts and sizes),
   530 of 1,152 caption checks are below 4.5 to 1. The worst is under 2 to 1.
   I then tried black, white and 50 greys on every one, with the shade on and off: none of the 530 can pass that way.
   A look can only turn the shade on or off. How strong it is sits in the shared drawing code (`js/draw.js`),
   and the job says not to change anything outside Looks.
   (An earlier version of these notes said 480; this count was taken again, box by box.)

**Stopped here:** I was stuck on these same two problems for three turns in a row, so I stopped, as the goal says.
To carry on I need your answers to questions 1 and 3 below.

## Questions for you
1. **"20 layouts":** the app has 12 (3 designed, 9 simple). New layouts were not part of this job, so I checked all 12. Is the 20 from another plan?
2. **"Style panel":** there is no panel with that name. I used Background, the closest one. Is that right?
3. **Captions:** may I make the shade behind captions stronger in `js/draw.js`? It should fix the failures, but I have not tried it.
   It would also change captions on boards that do not use a look, unless you want it for looks only.
4. **Brand colours:** a look replaces brand colours on text and number boxes. Should there be a look made from the brand kit?

## What we must check next class
- On a real phone, pick three looks. Does each one look finished?
- Try your own photos, with a caption on at least one.

## What I could not do
- Test on a real phone or in Safari.
- I did not search for outside colour references, and did not make a new download with a look on. Downloads use the same drawing code as the screen.
- `CLAUDE.md` does not mention Looks yet, because the job said to change nothing else.
