# Steam Bokdol Enhancer development source

The installable artifact remains `scripts/steam-bokdol-enhancer.user.js`. The editable source is kept in ordered fragments under `src/parts/` and assembled by `npm run build`.

## Source layout

1. `00-userscript-and-styles.js` — userscript metadata, IIFE entry, styles.
2. `01-state-and-storage.js` — persistent state, configuration, and shared state initialization.
3. `02-shared-helpers-and-steam-api.js` — common helpers, a shared Steam JSON transport/retry helper, and localized tag lookup.
4. `03-metadata-and-image-loader.js` — metadata extraction, cache handling, and image candidate/loading logic.
5. `04-library-state-and-controls.js` — library data access, filtering, sorting, view state, and toolbar controls.
6. `05-library-rendering-and-highlighting.js` — game cards, editing actions, and Steam highlighting.
7. `06-backup-manager.js` — backup snapshots, normalization, serialization, restore, and cloud/local flows, exposed through `BackupManager`.
8. `07-settings-ui.js` — settings and backup dialog UI.
9. `08-observer-and-runtime-bootstrap.js` — MutationObserver filtering, event wiring, and startup.

These are ordered source fragments, not independently evaluated ES modules. They intentionally share the original userscript IIFE scope to preserve closure-based state and runtime behavior during the first structural migration. Do not reorder them. The build script concatenates them without rewriting source content.

## Build

Requires Node.js 18 or newer. Run:

```sh
npm run build
npm test
```

The build writes the single-file userscript to `scripts/steam-bokdol-enhancer.user.js`, which is the existing ScriptCat update/download target. When changing the userscript version, update the version assertion in `scripts/build.mjs` as well.
