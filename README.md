# Heirloom Press

Turn a portrait photo into linocut style art for a leather stamp, and save it as a print-ready STL.

**Live page:** https://creekdawg12.github.io/heirloom-press/

Photos stay on your device. The page has no server and uploads nothing.

## What it does

- Turns a photo into bold black and white art. Styles: classic linocut, engraved lines, bold poster, and a plain trace for drawings.
- Removes the background and keeps the person. **Fix edges** lets you brush parts back in or take more away.
- Splits the picture into 1 to 4 stamp heights. Taller areas press deeper and come out darker.
- Shows the art as ink, as the stamp, and pressed into leather.
- Makes a small test stamp with six marked heights, so you can try them on a scrap first.
- Saves a leather or ink PNG, a true size SVG, and a closed STL plate, mirrored so it reads right in the leather.

## Using it

1. Tap **Load photo**. Drag and pinch to place it.
2. Tap **Remove background** if there is clutter behind the person.
3. Set **Black coverage** until the face reads well.
4. Pick the number of **Stamp heights**. Three suits most portraits.
5. Tap **Stamp plate STL** and slice it. 0.1 mm layers and a 0.4 mm nozzle work for most faces.

The last portrait is kept in the browser that made it. It does not carry over to other devices.

## Good to know

- The leather colors on screen are a simulation. Test on a scrap of the same hide.
- The heights test is about 1.6 by 0.9 inches. Each height shows twice, on opposite sides, so the stamp presses level. If a pair does not match, the press was tilted.
- The background remover was made for photos of people. Things that touch the person, like a flag or a curtain, can get kept. Brush them away.

## Changing it

The page is one file, `index.html`, built from `src/` and `assets/`. Edit those, then run:

```
python3 build.py
```

It needs Python 3 and nothing else. GitHub Pages serves the `main` branch as it is, so a push to `main` goes live.

| File | What is in it |
| --- | --- |
| `src/page.html` | Markup, styles and help text |
| `src/app.js` | Buttons, brushes, undo, saving and the memory of the last portrait |
| `src/engine.js` | The filter: tones, outlines, hatching, stamp heights |
| `src/person.js` | Finds the person in a photo |
| `src/vector.js` | Outlines, SVG, STL and the heights test stamp |
| `src/render.js` | The leather, stamp and ink pictures |
| `src/worker.js` | Runs the slow steps in the background |
| `assets/` | The samples and the weights for the person finder |

The two men in the sample portraits are not real people. Both were made on a computer.

See `THIRD-PARTY.md` for the work this builds on.
