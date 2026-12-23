# Agent notes: stat widgets

Branch: `agent/widgets`. Not merged, so the live site has not changed.

## What I did

Five new kinds of tile:

| Widget | What you can change |
|---|---|
| Progress ring | Percentage (slider or typed, 0 to 100), label |
| Number + change | Number, change, label. A change starting with + or − gets an arrow |
| Bar chart | Title, up to 8 bars (name and number each), one highlighted bar |
| Picture circles | Up to 8 pictures from your library, an optional extra circle like "+12", label |
| Tags | Title, up to 12 short tags |

Every widget also has its own colour, text colour and box fill. The rest works like any other box: resize, drag to swap, duplicate, delete, undo, and Float or Pulse for the whole box. Nothing moves inside a widget.

- **Add menu:** a new **Add** button sits by the board (next to Shuffle on a phone). The "+" on an empty spot opens the same list.
- **Tile panel:** the numbers and words come first, then size, then colours.
- **Drawing:** the screen and all downloads use the same new file, `js/widgets.js`. `js/widgetdata.js` holds what each widget stores. `js/export.js` was not touched.
- **Honest charts:** bars always start at zero. A bar's number shrinks to fit and is never cut short. "57K", "1,200" and "£1.2M" are understood as numbers.

## What I checked

All in a desktop browser, using sample pictures.

- **Builds with no errors:** Bento has no build step, so I took this to mean that every script passes a syntax check and the page runs with no errors. Both pass.
- **Each widget:** added from the Add menu, edited, resized with a handle, moved onto another box, and undone and redone. All five pass.
- **Final re-check on the finished code:** I added and edited all five again, then resized and moved each one with real mouse drags, and downloaded a 4:5 picture. No errors, and the picture matches the screen. On the first run, three of the ten drags did nothing (resizing the ring, resizing the bars, moving the number). All three worked when I repeated them with a short pause between steps. I think my test was going too fast, but I did not prove it, so look out for it on the phone.
- **4:5 picture:** downloads with no error. Passed on a desktop size and on a phone-sized window (375 wide) starting from an empty board.
- **Download matches the screen:** compared by pixel for all five widgets in 1:1, 4:5, 9:16 and 16:9. The only differences are slight edge smoothing.
- **Video:** a 3 second 4:5 MP4 saves, and its last frame matches the picture. **GIF, JPG and WebP** save without an error; I did not compare those by pixel. Video and GIF were only made in 4:5.
- **Also:** widgets survive a refresh, a damaged save does not break the page, removing a library picture takes it out of the circles (and Undo brings it back), and very long or empty content still fits.

## What we must check next class

Open the test version on your phone (sign in to Vercel if it asks): https://bento-grid-maker-git-agent-widgets-catherineonyeulos-projects.vercel.app

I could not test on a real phone, so please do this part:

1. Tap **Add** and add each of the five widgets.
2. Change its numbers. Check that the keyboard does not hide what you are typing.
3. Resize one with the handles and drag one onto another, with a finger. If a drag does nothing, note which widget and what you did just before.
4. Download a 4:5 picture and compare it with the screen.
5. If the phone is an iPhone, do this in Safari. I only tested in a Chrome-type browser.

## Questions for you

1. **CLAUDE.md says "No stat box and no automatic counts on the board."** Your new request asks for stat boxes, so I followed the request. I kept the second half: only numbers you type appear. Should that line in CLAUDE.md be updated? I left it alone.
2. **There was no menu called "Add".** The nearest thing was the "+" on an empty spot, which disappears when the board is full of boxes. I added the Add button so widgets can always be reached. Is that where you want it?
3. **Widgets start with example numbers** (72%, 57K and so on), like the text styles do. Would you rather they start empty?

## Small changes just outside the tiles

- `js/layout.js`: three lines, so widgets get a sensible starting size. No layouts were added or changed.
- `js/fonts.js`: one line, so a download waits for the widgets' font.
- `styles/app.css`: a hidden "Undo" message was still catching clicks at the bottom of the screen, on top of the new Add button. It now ignores them.

## What I could not do, or left alone

- No testing on a real phone or in Safari.
- I did not look up outside design references. The widgets follow the look already in the app.
- In light mode, the "Undo" button inside the pop-up message is hard to read (white on white). It was like that before, and it is outside this job, so I did not change it.
