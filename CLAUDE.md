# Notes for Claude sessions working in this repo

Heirloom Press, live at https://creekdawg12.github.io/heirloom-press/. Read `README.md` first.

## Ground rules

- **Edit `src/`, never `index.html`.** `index.html` is built. Run `python3 build.py` and commit both.
- **One source, two builds.** `python3 build.py claude` writes `claude.html`, the copy that runs as a Claude artifact. There, portraits are saved with the page and open on the owner's other devices. The public site has no accounts and saves nothing off the device. In `src/page.html`, lines between `<!--site-->` and `<!--/site-->` go only into the site, and lines between `<!--claude-->` and `<!--/claude-->` only into the artifact. `src/app.js` is shared: everything that needs an account checks for `window.claude` first. `claude.html` is not committed.
- **No people's photos in this repo.** The only faces allowed are the made-up samples and art made from them.
- **Saved work must keep opening.** Browsers hold the last portrait in the IndexedDB database `heirloom-press`, store `k`, keys `state` and `photo`. Keep those names and the field names in `S` and `prefs`, or convert old ones.
- **Writing style:** no em dashes, plain words, short sentences.
- **A push to `main` is a release.** GitHub Pages serves the branch as it is, so test first.

## Checks before a push

- Load the page in a headless browser at 320, 393 and 1280 px, light and dark. No sideways scroll, no console errors.
- Load a photo, remove the background, set 1 to 4 heights, undo back to the start, reload, and see the same portrait.
- Save the plate STL at every number of heights, and the heights test. Each must be watertight and one piece, with the right outside size. Trimesh does this in Python.
- If `src/person.js` changes, compare its output with the original model. It matched to 0.00003.
- Try it with `window.Worker` removed. The page then runs the same code on itself.
