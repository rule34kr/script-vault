# Steam Bokdol Enhancer development source

The installable artifact remains `scripts/steam-bokdol-enhancer.user.js`. The editable source is kept in ordered, focused fragments under `src/parts/` and assembled by `npm run build`.

## Source layout

1. `00-userscript-and-styles.js` — userscript metadata, IIFE entry, and styles.
2. `01-state-and-storage.js` — persistent state, configuration, and shared state initialization.
3. `02-shared-helpers-and-steam-api.js` — shared helpers, Steam JSON transport/retry, and localized tag lookup.
4. `03-metadata.js` — Steam Store metadata parsing, normalization, and cache persistence.
5. `04-image-loader.js` — Steam image URL resolution, bounded loading queue, retries, cancellation, and fallback handling.
6. `05-game-library.js` — library metadata access, search cache, filters, sorting, facets, and metadata refresh.
7. `06-game-library-ui.js` — game card construction, library page rendering, user edits, and Steam listing highlights.
8. `07-backup-manager.js` — backup snapshots, normalization, serialization, restore, and cloud/local flows.
9. `08-settings-ui.js` — settings and backup dialog UI.
10. `09-observer-and-runtime-bootstrap.js` — MutationObserver filtering, targeted row collection, event wiring, and startup.

These files are ordered source fragments, not independently evaluated ES modules. They intentionally share the original userscript IIFE scope to preserve closure-based state and avoid changing runtime ownership during the structural split. The image loader and game-library responsibilities now have dedicated source files and explicit frozen API facades (`ImageLoader` and `GameLibrary`). Cross-component callers use these facades rather than depending on implementation function names. Do not reorder them. The build script concatenates the fragments without rewriting source content.

## Build and checks

Requires Node.js 18 or newer:

```sh
npm run build
npm test
```

The build writes the single-file userscript to `scripts/steam-bokdol-enhancer.user.js`, which remains the existing ScriptCat update/download target. Update the version guard in `scripts/build.mjs` and `scripts/check.mjs` when releasing a new version.
