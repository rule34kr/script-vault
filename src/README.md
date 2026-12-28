# Steam Bokdol Enhancer source

The installable artifact is `scripts/steam-bokdol-enhancer.user.js`. The source is now organized as native ES Modules and bundled at build time into the existing single-file userscript format. The userscript does not load modules at runtime and requires no additional grants.

## Source layout

- `src/userscript-header.txt` — userscript metadata, update URL, grants, and matching rules.
- `src/main.js` — explicit ESM import manifest and runtime entry.
- `src/modules/steam-transport.js` — shared Steam JSON transport, retries, timeout, and delay.
- `src/modules/game-name-utils.js` — pure game-name validation and Hangul detection.
- `src/modules/metadata-utils.js` — pure StoreBrowse purchase, developer, tag, release, platform, and review parsers.
- `src/modules/styles.js` — isolated Steam page stylesheet injection.
- `src/modules/backup-data.js` — pure backup normalization, legacy compatibility, and serialization helpers.
- `src/modules/metadata-record.js` — pure StoreBrowse record construction, tag localization, and metadata normalization.
- `src/modules/game-library-query.js` — injected game-library search, filter, and sort logic with a private search-text cache.
- `src/modules/highlight-mutation-observer.js` — injected DOM mutation filtering, row collection, debounce scheduling, and observer lifecycle.
- `src/modules/runtime.js` — stateful Steam-page runtime, including storage migration, metadata cache, image loader, game library and UI, backup manager, settings UI, observers, and startup.

The stateful features remain within one runtime module because they share mutable state and initialization order extensively. Keeping them in one module preserves the original lexical ownership and avoids introducing global state, circular imports, or fragile dependency injection. Styles and DOM observation are separated behind explicit injected boundaries; pure functionality is separated into independently testable modules. Further decomposition of the runtime should happen only alongside explicit dependency/context APIs and behavior tests, not by splitting files alone.

## Build and validation

Requires Node.js 18 or newer:

```sh
npm run build
npm test
```

The test suite also exercises the injected DOM observer with a lightweight fake DOM/clock harness, including the app-detail recovery scan. The build validates named imports and exports, bundles all modules into the userscript IIFE, and writes `scripts/steam-bokdol-enhancer.user.js`. GitHub Actions runs syntax checks, static regression assertions, unit tests for pure modules and Steam transport, and publishes the generated userscript on pushes to `main`.
