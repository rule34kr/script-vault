# Steam Bokdol Enhancer development source

The installable artifact remains `scripts/steam-bokdol-enhancer.user.js`. The editable source is kept in ordered fragments under `src/parts/` and assembled by `npm run build`.

## Source layout

1. `00-userscript-and-styles.js` — userscript metadata, IIFE entry, styles.
2. `01-state-and-storage.js` — persistent state, configuration, shared helpers.
3. `02-steam-api-metadata-images.js` — Steam API, metadata construction, image loading.
4. `03-library-state-and-controls.js` — library filtering, sorting, view state, controls.
5. `04-library-rendering-and-highlighting.js` — rendering, game actions, highlighting.
6. `05-backup-manager.js` — backup snapshots, normalization, serialization, restore, cloud/local flows.
7. `06-settings-ui.js` — settings and backup dialog.
8. `07-observer-and-bootstrap.js` — mutation observer helpers.
9. `08-runtime-bootstrap.js` — startup and event wiring.

These files are ordered source fragments, not independently evaluated ES modules. They intentionally share the original userscript IIFE scope to preserve existing closure-based state and avoid changing runtime semantics during the structural migration. Do not reorder them. The build script concatenates them without rewriting source content.

## Build

Requires Node.js 18 or newer. Run:

```sh
npm run build
```

The build writes the single-file userscript to `scripts/steam-bokdol-enhancer.user.js`, which is the existing ScriptCat update/download target. Update the metadata version before a release and adjust the version assertion in `scripts/build.mjs` accordingly.
