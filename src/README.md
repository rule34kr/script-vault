# Steam Bokdol Enhancer development source

The installable artifact remains `scripts/steam-bokdol-enhancer.user.js`. The source now uses a staged ES Module entry for stateless helpers, while stateful Steam-page runtime fragments remain ordered until their shared-state dependencies are migrated safely.

## ES Module layer

- `src/main.js` — named-import entry manifest used by the userscript bundler.
- `src/modules/steam-transport.js` — shared JSON request transport, retry, timeout, and delay helper.
- `src/modules/game-name-utils.js` — pure game-name validation and Hangul detection helpers.
- `src/modules/metadata-utils.js` — pure StoreBrowse purchase, developer, tag, release, platform, and review parsers.

The module files use native `export` declarations and are imported by the entry manifest. The project-specific build linker validates every named import/export, places module implementations inside the userscript IIFE, and emits the existing single-file installable userscript. No runtime module loading or additional userscript grants are required.

## Stateful runtime fragments

The files under `src/parts/` still share the original userscript IIFE scope because they depend on mutable state and cross-component functions. They are not yet independent ES Modules. This is intentional: state ownership, mutation points, and initialization order must be migrated incrementally rather than simulated with global variables or unsafe circular imports.

1. `00-userscript-and-styles.js` — userscript metadata, IIFE entry, and styles.
2. `01-state-and-storage.js` — persistent state, configuration, and shared state initialization.
3. `02-shared-helpers-and-steam-api.js` — shared helpers and localized tag lookup; stateless request transport was extracted to the ESM layer.
4. `03-metadata.js` — Steam Store metadata parsing, normalization, and cache persistence.
5. `04-image-loader.js` — Steam image URL resolution, bounded loading queue, retries, cancellation, and fallback handling.
6. `05-game-library.js` — library metadata access, search cache, filters, sorting, facets, and metadata refresh.
7. `06-game-library-ui.js` — game card construction, library page rendering, user edits, and Steam listing highlights.
8. `07-backup-manager.js` — backup snapshots, normalization, serialization, restore, and cloud/local flows.
9. `08-settings-ui.js` — settings and backup dialog UI.
10. `09-observer-and-runtime-bootstrap.js` — MutationObserver filtering, targeted row collection, event wiring, and startup.

## Build and checks

Requires Node.js 18 or newer:

```sh
npm run build
npm test
```

The build validates the ESM entry imports and matching named exports, bundles the modules into the shared userscript IIFE, and assembles the ordered stateful runtime fragments. The resulting file remains the existing ScriptCat update/download target. Unit tests exercise pure helpers and Steam transport retry/error handling without contacting Steam.
