# Runtime Refactoring Dependency Map

Baseline: `main` at `d8a7471c41e8ca1d9093351e1e801dc62b668f48cce6de7d7f4963303160bd83`.

## Scope

`src/modules/runtime.js` is 2,559 lines (about 116 KB). It currently owns the page lifecycle and most stateful behavior inside one `startRuntime()` closure. The source is already split into pure/helper modules, but the runtime feature groups still share lexical state.

## Feature groups and boundaries

| Runtime lines | Feature group | Main functions | Shared dependencies |
|---|---|---|---|
| 1–216 | Bootstrap and persistent state | storage normalization, migrations, persistence helpers | GM storage, shared game maps, settings |
| 217–263 | Steam navigation | `ensureTopNavMenu` | route navigation, page URL |
| 264–624 | Wishlist | wishlist state, metadata loading, card creation, render and observer setup | metadata cache/fetch, DOM helpers, Steam native controls, session storage |
| 625–908 | Cracked-page routing and metadata | route handling, Steam API requests, metadata batching, view settings | API key, transport, metadata caches, persistent state |
| 909–1216 | Image loading | image candidates, queue, cancellation, card image updates | metadata, card map, timers, DOM |
| 1217–1571 | Library controls and filtering | toolbar, facet normalization, view-state application | query tools, metadata, custom names, view state |
| 1572–1953 | Library cards and page rendering | card updates/build, lazy metadata, page show/hide | image queue, metadata, added dates, card map, routing |
| 1954–2154 | Highlight state | highlight application, pending unmark, toggle, import | highlighted games, added dates, pending state, Steam rows |
| 2155–2559 | Backup and settings UI | cloud/local backup, restore, backup panel, API key section | storage, backup codec, transport, highlighted games and metadata |

## Existing extracted modules

- `wishlist-state.js`: isolated wishlist collections.
- `wishlist-dom.js`: Steam wishlist DOM adapters.
- `game-library-query.js`: pure library filtering, search and sorting.
- `metadata-record.js` and `metadata-utils.js`: metadata normalization.
- `backup-data.js`: backup normalization and serialization compatibility.
- `steam-transport.js`: Steam request/retry transport.
- `highlight-mutation-observer.js`: mutation observer scheduling.
- `styles.js`: style installation.

## Dependency constraints

1. The current build reads only named imports in `src/main.js`, strips their exports, and concatenates module bodies into one IIFE. Nested imports are not supported.
2. Most runtime functions close over mutable values declared in `startRuntime()`. Moving a function verbatim into another module will break those lexical references.
3. The wishlist and library both consume metadata fetch/cache functions; the library image loader also shares card state and cancellation lifecycle.
4. Highlight and backup code share the same persisted game map, added-at timestamps, custom names, and migration rules. Backup extraction must preserve legacy payload compatibility.
5. Runtime DOM code must continue to call Steam's native wishlist controls rather than reimplementing Steam actions.

## Safe extraction order

1. Extract wishlist orchestration behind `createWishlistController(deps)`; keep DOM adapters and state factory as pure modules. Inject only the required metadata, DOM, navigation and logging operations.
2. Extract highlight orchestration with explicit state/storage dependencies; keep storage keys and serialized values unchanged.
3. Extract backup manager after highlight state is explicit, because backup/restore reads and writes the same state.
4. Extract image loading as a controller with injected timers, DOM and metadata lookup; preserve cancellation and queue limits.
5. Extract library page/card rendering after image and highlight contracts are stable.
6. Extract settings and navigation UI last, then reduce `startRuntime()` to composition and lifecycle wiring.

## Validation gates

- Run `npm test` after each extraction.
- Add focused factory/controller tests with fake DOM and injected dependencies before moving stateful code.
- Keep existing storage keys and backup JSON shape unchanged.
- Run the full Actions workflow and inspect each job step.
- Verify the published generated userscript is rebuilt from the same source commit.
