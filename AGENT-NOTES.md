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
