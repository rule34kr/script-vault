import assert from 'node:assert/strict';
import { containsHangul, isValidGameName } from '../src/modules/game-name-utils.js';
import { createWishlistState } from '../src/modules/wishlist-state.js';
import { createWishlistController, getWishlistSearchInput, isWishlistRowVisible, getWishlistSearchResultAppIds, hasWishlistSearchNoResults } from '../src/modules/wishlist-controller.js';
import { createGameLibraryQueryTools } from '../src/modules/game-library-query.js';
import { createMetadataRecordTools } from '../src/modules/metadata-record.js';
import { createBackupDataTools } from '../src/modules/backup-data.js';
import { requestSteamJson, createRequestDeduplicator, normalizeSteamAppIds } from '../src/modules/steam-transport.js';
import { getPurchasePrice, getBasicInfoLists, getRawStoreTags, getReleaseTimestamp, getPlatformFlags, getReviewSummary } from '../src/modules/metadata-utils.js';

assert.equal(isValidGameName('Valid title', 570), true);
assert.equal(isValidGameName('  Valid title  ', 570), true);
assert.equal(isValidGameName('570', 570), false);
assert.equal(isValidGameName('App ID: 570', 570), false);
assert.equal(isValidGameName('', 570), false);
assert.equal(isValidGameName(123, 570), false);
assert.equal(containsHangul('한글 게임'), true);
assert.equal(containsHangul('English only'), false);
assert.equal(containsHangul(null), false);


assert.deepEqual(getPurchasePrice({ is_free: true }), {
  isFree: true, finalFormatted: '', originalFormatted: '', discountPercent: 0,
  finalPriceCents: null, originalPriceCents: null
});
assert.deepEqual(getPurchasePrice({ best_purchase_option: {
  formatted_final_price: '₩10,000', formatted_original_price: '₩20,000',
  discount_pct: 50, final_price_in_cents: 1000000, original_price_in_cents: 2000000
} }), {
  isFree: false, finalFormatted: '₩10,000', originalFormatted: '₩20,000',
  discountPercent: 50, finalPriceCents: 1000000, originalPriceCents: 2000000
});
assert.deepEqual(getBasicInfoLists([
  { basic_info: { developers: ['Studio A', { name: 'Studio B' }] } },
  { developers: ['Studio A', 'Studio C'] }
], 'developers'), ['Studio A', 'Studio B', 'Studio C']);
assert.deepEqual(getRawStoreTags([
  { tags: [{ tagid: 1, weight: 2 }, { tagid: 2, weight: 4 }] },
  { tagids: [1, 3] }
]), [{ tagid: '2', weight: 4 }, { tagid: '1', weight: 2 }, { tagid: '3', weight: 0 }]);
assert.equal(getReleaseTimestamp([{ release: { steam_release_date: 12345 } }]), 12345);
assert.deepEqual(getPlatformFlags([{ platforms: { windows: true, mac: false, steamos_linux: true } }]), {
  windows: true, mac: false, linux: true
});
assert.deepEqual(getReviewSummary([{ reviews: { summary_filtered: { percent_positive: 94, review_count: 1200 } } }]), {
  percentPositive: 94, reviewCount: 1200
});

const originalWindow = globalThis.window;
const originalRequest = globalThis.GM_xmlhttpRequest;
try {
  globalThis.window = { setTimeout: callback => queueMicrotask(callback) };
  let calls = 0;
  globalThis.GM_xmlhttpRequest = options => {
    calls++;
    if (calls === 1) options.onerror();
    else options.onload({ status: 200, responseText: '{"result":{"ok":true}}' });
  };
  const result = await requestSteamJson({
    url: 'https://api.steampowered.com/test',
    timeout: 1000,
    retryCount: 1,
    retryDelay: () => 0,
    httpErrorPrefix: 'Test API',
    parseResponse: value => value.result,
    networkErrorMessage: 'network failed',
    timeoutErrorMessage: 'timeout'
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 2, 'Transport should retry a failed network request once.');

  globalThis.GM_xmlhttpRequest = options => options.onload({ status: 503, responseText: '{}' });
  await assert.rejects(
    requestSteamJson({
      url: 'https://api.steampowered.com/test',
      timeout: 1000,
      retryCount: 0,
      retryDelay: () => 0,
      httpErrorPrefix: 'Test API',
      parseResponse: value => value,
      networkErrorMessage: 'network failed',
      timeoutErrorMessage: 'timeout'
    }),
    /Test API HTTP 503/
  );
} finally {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
  if (originalRequest === undefined) delete globalThis.GM_xmlhttpRequest;
  else globalThis.GM_xmlhttpRequest = originalRequest;
}






// Wishlist filtering must honor Steam-hidden ancestors but ignore the enhancer's own hidden wrapper.
const steamAncestorTestClassList = names => ({ contains: name => names.includes(name) });
const steamVisibleParent = { hidden: false, style: {}, classList: steamAncestorTestClassList([]), getAttribute: () => null, parentElement: null };
const steamHiddenParent = { hidden: false, style: {}, classList: steamAncestorTestClassList([]), getAttribute: () => null, parentElement: steamVisibleParent };
const enhancerHiddenParent = { hidden: false, style: {}, classList: steamAncestorTestClassList(['sbe-wishlist-native-hidden']), getAttribute: () => null, parentElement: steamVisibleParent };
const steamTestRow = parentElement => ({ hidden: false, style: {}, classList: steamAncestorTestClassList([]), parentElement, getAttribute: () => null });
const steamAncestorStyle = element => ({ display: element === steamHiddenParent ? 'none' : 'block', visibility: 'visible' });
assert.equal(isWishlistRowVisible(steamTestRow(steamHiddenParent), steamAncestorStyle), false,
  'A Steam-hidden ancestor must exclude a row from search results.');
assert.equal(isWishlistRowVisible(steamTestRow(enhancerHiddenParent), steamAncestorStyle), true,
  'The enhancer-hidden list wrapper must not exclude a Steam-visible row.');
assert.equal(isWishlistRowVisible(steamTestRow(steamVisibleParent), steamAncestorStyle), true);
assert.deepEqual(getWishlistSearchResultAppIds(
  [steamTestRow(steamHiddenParent), steamTestRow(steamVisibleParent)],
  () => '570',
  row => isWishlistRowVisible(row, steamAncestorStyle)
), ['570'], 'Only rows visible through the full ancestor chain may be rendered.');

// Game-library query, cache invalidation, filtering, and sorting tests.
const queryState = { query: '', price: 'all', genre: 'all', franchise: 'all', developer: 'all', platform: 'all', selectedTags: [], sort: 'price-asc' };
const queryMetadata = {
  '10': { name: 'Alpha', final_price_cents: 1200, discount_percent: 10, developers: ['Studio A'], genres: ['Action'], platforms: { windows: true }, tags: [{ tagid: '1', name: 'Combat' }] },
  '20': { name: 'Beta', is_free: true, developers: ['Studio B'], genres: ['Puzzle'], platforms: { windows: true }, tags: [{ tagid: '2', name: 'Logic' }] },
  '30': { name: 'Gamma', final_price_cents: null, developers: ['Studio C'] }
};
const customNames = {};
const queryTools = createGameLibraryQueryTools({
  getMetadataCache: () => queryMetadata,
  getCustomGameNames: () => customNames,
  getViewState: () => queryState,
  getAddedAt: () => ({ '10': 100, '20': 200, '30': 300 }),
  getSafeGameName: (metadata, appId) => customNames[String(appId)] || metadata.name || ''
});
assert.equal(queryTools.getCrackedGamePriceValue(queryMetadata['20']), 0);
assert.equal(queryTools.getCrackedGamePriceValue(queryMetadata['30']), null);
assert.equal(queryTools.matchesCrackedGameFilters('10', 'studio a'), true);
assert.equal(queryTools.matchesCrackedGameFilters('20', 'studio a'), false);
queryState.price = 'free';
assert.equal(queryTools.matchesCrackedGameFilters('20', ''), true);
assert.equal(queryTools.matchesCrackedGameFilters('10', ''), false);
queryState.price = 'all';
queryState.selectedTags = ['1'];
assert.equal(queryTools.matchesCrackedGameFilters('10', ''), true);
assert.equal(queryTools.matchesCrackedGameFilters('20', ''), false);
queryState.selectedTags = [];
assert.ok(queryTools.compareCrackedGames('20', '10') < 0, 'Free games should sort before paid games by price.');
assert.ok(queryTools.compareCrackedGames('10', '30') < 0, 'Unknown prices should sort after known prices.');
const beforeRename = queryTools.getCrackedGameSearchText('10', queryMetadata['10']);
customNames['10'] = 'Renamed title';
const afterRename = queryTools.getCrackedGameSearchText('10', queryMetadata['10']);
assert.notEqual(beforeRename, afterRename, 'Custom-name changes must invalidate cached search text.');
assert.ok(afterRename.includes('renamed title'));

// StoreBrowse metadata record tests with injected pure helpers.
const metadataTools = createMetadataRecordTools({
  cacheVersion: 5,
  genreTagAliases: [{ label: 'Action', aliases: ['action'] }],
  isValidGameName: (name, appId) => typeof name === 'string' && !!name.trim() && name.trim() !== String(appId),
  containsHangul: value => /[가-힣]/.test(String(value || '')),
  readNamedMetadataList: values => Array.isArray(values) ? values.map(value => typeof value === 'string' ? value : value?.name).filter(Boolean) : [],
  imageLoader: { getStoreItemImageUrls: item => item?.image ? [item.image] : [] },
  getPurchasePrice: () => ({ isFree: false, finalFormatted: '₩1,000', originalFormatted: '', finalPriceCents: 1000, originalPriceCents: 1000, discountPercent: 0 }),
  getBasicInfoLists: (items, key) => items.flatMap(item => item[key] || []),
  getRawStoreTags: items => items.flatMap(item => item.tags || []),
  getReleaseTimestamp: () => 123,
  getPlatformFlags: () => ({ windows: true, mac: false, linux: false }),
  getReviewSummary: () => ({ percentPositive: 90, reviewCount: 10 }),
  now: () => 1700000000000
});
const koreanStoreItem = { appid: 10, success: 1, name: '한글 게임', image: 'image-a', tags: [{ tagid: 1, weight: 5 }], developers: ['Studio'] };
const englishStoreItem = { appid: 10, success: 1, name: 'English Game', image: 'image-b' };
assert.equal(metadataTools.hasValidKoreanMetadataName(koreanStoreItem, 10), true);
assert.equal(metadataTools.hasValidKoreanMetadataName(englishStoreItem, 10), false);
assert.equal(metadataTools.indexStoreItemsByAppId([koreanStoreItem]).get('10'), koreanStoreItem);
const metadataRecord = metadataTools.buildMetadataRecord(10, koreanStoreItem, englishStoreItem);
assert.equal(metadataRecord.name, '한글 게임');
assert.equal(metadataRecord.header_image, 'image-a');
assert.deepEqual(metadataRecord.header_image_candidates, ['image-a', 'image-b']);
assert.equal(metadataRecord.cachedAt, 1700000000000);
metadataTools.applyLocalizedTagNames(metadataRecord, { '1': { name: '액션', englishName: 'Action' } });
assert.equal(metadataRecord.tags[0].name, '액션');
assert.deepEqual(metadataRecord.genres, ['Action']);
assert.equal(metadataTools.buildMetadataRecord(10, { appid: 10, success: 0 }, null), null);

// Backup codec tests: legacy payloads, normalization, and custom-name preservation.
const backupTools = createBackupDataTools({
  addedAtProperty: '__crackedGameAddedAt',
  customNamesProperty: '__crackedGameCustomNames',
  now: () => 1700000000000
});
assert.deepEqual(backupTools.normalizeGameData({ '20': true, '3': 1, '4': false, invalid: true }), { '3': true, '20': true });
assert.deepEqual(backupTools.normalizeBackupSnapshot({ '3': true }), {
  games: { '3': true }, addedAt: {}, customNames: {}
}, 'Legacy backups without metadata fields must remain readable.');
const backupPayload = backupTools.buildBackupData({
  '3': true, '20': true,
  __crackedGameAddedAt: { '3': 123.9, '20': -1, '99': 999 },
  __crackedGameCustomNames: { '3': '  Custom title  ', '20': '  ', '99': 'orphan' }
});
assert.deepEqual(backupPayload, {
  '3': true, '20': true,
  __crackedGameAddedAt: { '3': 123 },
  __crackedGameCustomNames: { '3': 'Custom title' }
});
const backupPayloadFromSeparateTimestampStore = backupTools.buildBackupData({ '3': true, '20': true }, { '3': 1700000000123, '20': 1700000000456, '99': 9 });
assert.deepEqual(backupPayloadFromSeparateTimestampStore.__crackedGameAddedAt, {
  '3': 1700000000123, '20': 1700000000456
}, 'Backup creation must include timestamps held in separate local storage.');
assert.deepEqual(JSON.parse(backupTools.serializeGameData(backupPayloadFromSeparateTimestampStore)).addedAt, {
  '3': 1700000000123, '20': 1700000000456
}, 'Serialized backups must retain separately stored timestamps.');
assert.deepEqual(backupTools.parseBackupData(backupPayload), {
  games: { '3': true, '20': true },
  addedAt: { '3': 123 },
  customNames: { '3': 'Custom title' }
});
const serializedBackup = JSON.parse(backupTools.serializeGameData(backupPayload));
assert.deepEqual(serializedBackup.customNames, { '3': 'Custom title' });
const missingTimestamps = {};
backupTools.fillMissingAddedAtTimestamps({ '3': true, '20': true }, missingTimestamps);
assert.deepEqual(missingTimestamps, { '3': 1700000000000, '20': 1700000000000 });

// Mutation observer integration tests with a minimal DOM/clock harness.
import { installHighlightMutationObserver } from '../src/modules/highlight-mutation-observer.js';
const originalNode = globalThis.Node;
try {
  globalThis.Node = { ELEMENT_NODE: 1 };
  let callback;
  let scheduled;
  const applied = [];
  const row = { isConnected: true };
  const target = {
    nodeType: 1,
    matches: () => false,
    closest: () => null,
    querySelectorAll: () => [row]
  };
  const body = { classList: { contains: () => false } };
  class FakeMutationObserver {
    constructor(handler) { callback = handler; }
    observe(node, options) { assert.equal(node, body); assert.deepEqual(options, { childList: true, subtree: true }); }
  }
  const fakeWindow = {
    setTimeout(handler, delay) { assert.equal(delay, 200); scheduled = handler; return 7; },
    clearTimeout() {}
  };
  const observer = installHighlightMutationObserver({
    document: { body }, window: fakeWindow, MutationObserver: FakeMutationObserver,
    applyHighlights: rows => applied.push(rows)
  });
  assert.ok(observer instanceof FakeMutationObserver);
  callback([{ target, addedNodes: [], removedNodes: [] }]);
  assert.equal(typeof scheduled, 'function');
  scheduled();
  assert.deepEqual(applied, [[row]], 'Only affected connected game rows should be reprocessed.');

  // Detail pages retain the full-scan recovery path when a mutation has no game row.
  body.classList.contains = name => name === 'app_details_page';
  const nonRowTarget = { ...target, querySelectorAll: () => [] };
  callback([{ target: nonRowTarget, addedNodes: [], removedNodes: [] }]);
  scheduled();
  assert.equal(applied.at(-1), null, 'App detail page mutations without rows must request a full scan.');
} finally {
  if (originalNode === undefined) delete globalThis.Node;
  else globalThis.Node = originalNode;
}


// Wishlist session state factory: each runtime gets isolated collections.
const wishlistState = createWishlistState();
assert.ok(wishlistState.sessionAppIds instanceof Set);
assert.ok(wishlistState.rowsByAppId instanceof Map);
assert.ok(wishlistState.addedDates instanceof Map);
assert.ok(wishlistState.removedAppIds instanceof Set);
assert.ok(wishlistState.busyAppIds instanceof Set);
assert.ok(wishlistState.movieCache instanceof Map);
wishlistState.sessionAppIds.add('10');
wishlistState.removedAppIds.add('10');
assert.equal(wishlistState.sessionAppIds.has('10'), true);
assert.equal(createWishlistState().sessionAppIds.has('10'), false, 'Wishlist state must not leak between runtime instances.');

process.stdout.write('ESM unit tests passed: name validation, Hangul detection, game-library query/sort, metadata parsing, backup compatibility, transport retry, mutation observer, and wishlist DOM adapters.\n');


// Wishlist DOM adapters: current Steam layout, legacy fallback, IDs, dates, and native delete control.
import { getWishlistRows, getWishlistAppId, getWishlistNativeInfo, findNativeWishlistRemoveControl } from '../src/modules/wishlist-dom.js';
const modernRow = {
  querySelector: selector => selector === '.as-note[data-appid]' ? { getAttribute: () => '570' } : null,
  querySelectorAll: () => []
};
const legacyRow = {
  dataset: { appId: '730' },
  getAttribute: name => name === 'data-appid' ? '731' : null,
  querySelector: () => null,
  querySelectorAll: () => []
};
let selectorCalls = [];
const fakeDocument = {
  querySelectorAll(selector) {
    selectorCalls.push(selector);
    if (selector === '[data-rfd-draggable-id^="WishlistItem-"]') return [modernRow];
    if (selector === '#wishlist_ctn .wishlist_row[data-app-id], #wishlist_ctn .wishlist_row[data-appid]') return [legacyRow];
    return [];
  }
};
assert.deepEqual(getWishlistRows(fakeDocument), [modernRow], 'Modern Steam wishlist rows take precedence when present.');
assert.deepEqual(selectorCalls, ['[data-rfd-draggable-id^="WishlistItem-"]']);
assert.deepEqual(getWishlistRows({
  querySelectorAll: selector => selector.includes('[data-rfd-draggable-id') ? [] : [legacyRow],
  querySelector: selector => selector === '[data-rfd-droppable-id="droppable"]' ? {} : null
}), [], 'An empty modern search result must not fall back to stale legacy rows.');
assert.deepEqual(getWishlistRows({ querySelectorAll: selector => selector.includes('#wishlist_ctn') ? [legacyRow] : [] }), [legacyRow],
  'Legacy wishlist rows remain supported when modern rows are absent.');
assert.equal(getWishlistAppId(modernRow), '570', 'Modern app IDs come from Steam note data.');
assert.equal(getWishlistAppId(legacyRow), '730', 'Legacy app IDs prefer the appId dataset field.');
assert.equal(getWishlistAppId({ dataset: {}, getAttribute: name => name === 'data-appid' ? 'bad-id' : null, querySelector: () => null }), '',
  'Invalid app IDs must be ignored.');
const dateLabel = { children: [], textContent: '찜한 날짜: 2026년 1월 1일' };
assert.deepEqual(getWishlistNativeInfo({ querySelectorAll: () => [dateLabel] }), { addedDate: '2026년 1월 1일' });
assert.deepEqual(getWishlistNativeInfo(null), { addedDate: '' });
const nativeDelete = { closest: selector => selector === '.sbe-wishlist-grid' ? null : undefined, querySelector: () => ({ textContent: '삭제' }) };
const customDelete = { closest: selector => selector === '.sbe-wishlist-grid' ? {} : null, querySelector: () => ({ textContent: '삭제' }) };
const unrelatedButton = { closest: () => null, querySelector: () => ({ textContent: '편집' }) };
assert.equal(findNativeWishlistRemoveControl({ querySelectorAll: () => [customDelete, unrelatedButton, nativeDelete] }), nativeDelete,
  'Only Steam native delete controls may be invoked.');
assert.equal(findNativeWishlistRemoveControl(null), null);

const steamSearchInput = {
  id: 'wishlist_search_input', type: 'text', value: '프로스트펑크',
  name: '', className: '', placeholder: 'Search wishlist',
  getAttribute: () => null, closest: () => null
};
const globalSearchInput = {
  id: 'store_nav_search_term', type: 'search', value: '',
  name: '', className: '', placeholder: '',
  getAttribute: () => null, closest: () => null
};
assert.equal(getWishlistSearchInput({ querySelectorAll: () => [globalSearchInput, steamSearchInput] }), steamSearchInput,
  'Wishlist search discovery must ignore Steam global navigation search.');
assert.equal(getWishlistSearchInput({ querySelectorAll: () => [globalSearchInput] }), null);
assert.equal(getWishlistSearchInput({
  querySelector: selector => selector === 'input.QoJP0e0vzFA-' ? steamSearchInput : null,
  querySelectorAll: () => [globalSearchInput]
}), steamSearchInput, 'The current Steam wishlist search selector must be preferred.');
assert.equal(hasWishlistSearchNoResults({
  querySelector: selector => selector === '.uTozs1Q00-o-' ? {
    querySelector: childSelector => childSelector === 'h3' ? { textContent: '일치하는 제품이 없습니다.' } : null
  } : null
}), true, 'Steam empty-search state must be detected from its explicit result panel.');
assert.equal(hasWishlistSearchNoResults({ querySelector: () => null }), false);

assert.equal(isWishlistRowVisible({ hidden: true }), false, 'Native hidden rows must not appear in the grid.');
assert.equal(isWishlistRowVisible({ style: { display: 'none' }, getAttribute: () => null }), false);
assert.equal(isWishlistRowVisible({ style: {}, getAttribute: name => name === 'aria-hidden' ? 'true' : null }), false);
assert.equal(isWishlistRowVisible({ style: {}, getAttribute: () => null }, () => ({ display: 'none', visibility: 'visible' })), false);
assert.equal(isWishlistRowVisible({ style: {}, getAttribute: () => null }, () => ({ display: 'block', visibility: 'visible' })), true);
const searchRows = [
  { appId: '10', visible: true },
  { appId: '20', visible: false },
  { appId: '30', visible: true }
];
assert.deepEqual(getWishlistSearchResultAppIds(searchRows, row => row.appId, row => row.visible),
  ['10', '30'], 'The grid must mirror only Steam-visible search rows.');
assert.deepEqual(getWishlistSearchResultAppIds(searchRows, row => row.appId, () => false),
  [], 'A Steam search with no matches must produce an empty grid.');


// Wishlist controller composition and per-runtime state isolation.
const controllerWindow = { location: { pathname: '/wishlist/' } };
const controllerDocument = { body: {}, querySelectorAll: () => [], getElementById: () => null };
const controllerDeps = {
  window: controllerWindow, document: controllerDocument, MutationObserver: class {},
  createWishlistState, getWishlistRows: () => [], getWishlistAppId: () => '',
  getWishlistNativeInfo: () => ({ addedDate: '' }), findNativeWishlistRemoveControl: () => null,
  gameMetadataCache: {}, getSafeGameName: () => '', fetchMetadataBatch: async () => [],
  isMetadataFresh: () => true, delay: async () => {}, steamMetadataBatchSize: 20
};
const wishlistControllerA = createWishlistController(controllerDeps);
const wishlistControllerB = createWishlistController(controllerDeps);
assert.equal(wishlistControllerA.isWishlistPage(), true);
controllerWindow.location.pathname = '/app/10/';
assert.equal(wishlistControllerA.isWishlistPage(), false);
assert.equal(typeof wishlistControllerA.initWishlistGrid, 'function');
assert.equal(typeof wishlistControllerA.consumePendingNativeWishlistAdd, 'function');
assert.notEqual(wishlistControllerA, wishlistControllerB, 'Each runtime must own a separate wishlist controller.');


// Highlight controller applies marked state and delegates status-button actions.
import { createHighlightController } from '../src/modules/highlight-controller.js';
let toggledAppId = '';
let statusCreated = 0;
const fakeClassList = { values: new Set(), toggle(name, enabled) { if (enabled) this.values.add(name); else this.values.delete(name); } };
const fakeRow = {
  classList: fakeClassList,
  getAttribute: name => name === 'data-ds-appid' ? '42' : null,
  querySelectorAll: () => [],
  querySelector: () => null
};
const fakeBody = { classList: { contains: name => name === 'app_details_page' } };
const fakeDoc = { body: fakeBody, querySelectorAll: () => [fakeRow], querySelector: () => null, getElementById: () => null };
const highlightController = createHighlightController({
  document: fakeDoc, window: { location: { pathname: '/' } }, highlightedGames: { '42': true },
  ensureTopNavMenu() {}, toggleGame(id) { toggledAppId = id; },
  createGameStatusButton() { statusCreated++; return { button: { id: '', classList: { toggle() {}, }, }, }; }
});
highlightController.applyHighlights();
assert.equal(fakeClassList.values.has('manual-highlight'), true, 'Marked games must receive the highlight class.');
assert.equal(typeof highlightController.applyHighlights, 'function');


// Cracked-library view settings validation and persistence.
import { loadCrackedViewSettings, persistCrackedViewSettingsValue } from '../src/modules/cracked-view-settings.js';
const defaultViewSettings = loadCrackedViewSettings(null);
assert.equal(defaultViewSettings.sort, 'added-desc');
assert.equal(defaultViewSettings.price, 'all');
assert.deepEqual(defaultViewSettings.selectedTags, []);
const restoredViewSettings = loadCrackedViewSettings({ sort: 'name-asc', sortVersion: 2, selectedTags: [1, '2', ...Array.from({ length: 25 }, (_, i) => i + 3)], groupByFranchise: true });
assert.equal(restoredViewSettings.sort, 'name-asc');
assert.equal(restoredViewSettings.groupByFranchise, true);
assert.equal(restoredViewSettings.selectedTags.length, 20);
assert.equal(loadCrackedViewSettings({ sort: 'name-asc', sortVersion: 1 }).sort, 'added-desc');
let savedSettings = null;
persistCrackedViewSettingsValue((key, value) => { savedSettings = { key, value }; }, 'view-key', restoredViewSettings);
assert.equal(savedSettings.key, 'view-key');
assert.equal(savedSettings.value.sortVersion, 2);
assert.equal(savedSettings.value.selectedTags.length, 20);

// Image loader factory keeps queue state isolated per runtime instance.
import { createImageLoader } from '../src/modules/image-loader.js';
const imageLoaderWindow = { clearTimeout() {}, setTimeout() { return 1; } };
const imageLoaderDeps = { window: imageLoaderWindow, getSteamApiKey: () => 'key', storeItemImageAssetKeys: ['header'], storeImageCdnHosts: ['https://shared.fastly.steamstatic.com/store_item_assets/'], legacyImageFiles: ['header.jpg'], legacyImageCdnHosts: ['https://cdn.akamai.steamstatic.com/steam/apps/'] };
const imageLoaderA = createImageLoader(imageLoaderDeps);
const imageLoaderB = createImageLoader(imageLoaderDeps);
assert.notEqual(imageLoaderA, imageLoaderB);
assert.deepEqual(imageLoaderA.getGameImageCandidates('10', { header_image: 'https://example.com/header.jpg' }), ['https://example.com/header.jpg', 'https://cdn.akamai.steamstatic.com/steam/apps/10/header.jpg']);
assert.ok(imageLoaderA.hasStoreImageAssets({ assets: { header: 'header.jpg', asset_url_format: 'https://example.com/${FILENAME}' } }));


// Backup manager owns automatic backup state and cloud upload orchestration.
import { createBackupManager } from '../src/modules/backup-manager.js';
let cloudListRequest=null,uploadedBackup=null,lastBackupTimestamp=0;
const backupManager=createBackupManager({
 window:{},document:{},Blob,URL,FileReader:class{},location:{},
 setValue(key,value){if(key==='lastBackupTime')lastBackupTimestamp=value;},
 CAT_fileStorage(action,args){if(action==='list')cloudListRequest=args;if(action==='upload')uploadedBackup=args;},
 alert(){},confirm:()=>false,console:{log(){},error(){}},
 createSnapshot:()=>({'123':true}),createPayload:data=>data,serialize:data=>JSON.stringify(data),
 restore(){},getSteamApiKey:()=>'',saveSteamApiKey(){},clearMetadataCache(){},testSteamApiKey:async()=>{},
 isCrackedGamesPage:()=>false,showCrackedGamesPage(){}
});
assert.equal(backupManager.getBackupFileName(),'steam_highlighted_games.json');
assert.equal(backupManager.getAutoBackupInterval(),6*60*60*1000);
backupManager.checkAndAutoBackup();
assert.equal(cloudListRequest.path,'');
cloudListRequest.onload([]);
assert.equal(uploadedBackup.path,'steam_highlighted_games.json');
assert.ok(uploadedBackup.data instanceof Blob);
uploadedBackup.onload();
assert.ok(lastBackupTimestamp>0);
assert.equal(typeof backupManager.openBackupPanel,'function');
assert.equal(typeof backupManager.restoreCloudBackup,'function');
assert.equal(typeof backupManager.downloadLocalBackup,'function');
assert.equal(typeof backupManager.restoreLocalBackup,'function');


// Feature style modules retain all source CSS rules and stable cascade positions.
import { baseStyleChunks } from '../src/modules/styles-base.js';
import { navigationStyleChunks } from '../src/modules/styles-navigation.js';
import { highlightStyleChunks } from '../src/modules/styles-highlight.js';
import { wishlistStyleChunks } from '../src/modules/styles-wishlist.js';
import { gameLibraryStyleChunks } from '../src/modules/styles-game-library.js';
import { settingsStyleChunks } from '../src/modules/styles-settings.js';
import { backupStyleChunks } from '../src/modules/styles-backup.js';
const featureStyleChunks = [baseStyleChunks, navigationStyleChunks, highlightStyleChunks, wishlistStyleChunks, gameLibraryStyleChunks, settingsStyleChunks, backupStyleChunks].flat();
assert.equal(featureStyleChunks.length, 179, 'Every original CSS rule must be assigned to exactly one feature module.');
assert.equal(new Set(featureStyleChunks.map(chunk => chunk.order)).size, featureStyleChunks.length, 'Every CSS rule must retain a unique source-order position.');
const orderedFeatureStyles = featureStyleChunks.slice().sort((a, b) => a.order - b.order);
assert.ok(orderedFeatureStyles.every((chunk, index) => index === 0 || orderedFeatureStyles[index - 1].order < chunk.order), 'Feature styles must preserve their original cascade order.');
for (const [chunks, selector] of [[highlightStyleChunks, '.manual-highlight'], [navigationStyleChunks, '#global_header'], [wishlistStyleChunks, '#sbe-wishlist-grid-root'], [gameLibraryStyleChunks, '#cracked_games_page'], [settingsStyleChunks, '.cracked-api-key-dialog'], [backupStyleChunks, '#cracked_backup_overlay']]) {
  assert.ok(chunks.some(chunk => chunk.css.includes(selector)), 'Expected selector in feature style group: ' + selector);
}


// Game state store centralizes legacy keys without changing stored value shapes.
import { createGameStateStore } from '../src/modules/game-state-store.js';
const gameStateValues = new Map([
  ['highlightedGames', { '570': true }], ['crackedGameAddedAt', { '570': 1700000000000 }],
  ['pendingCrackedGameUnmarks', { '730': true }], ['steamBrowseMetadataCache', { '570': { nameEn: 'Dota 2' } }],
  ['crackedGameCustomNames', { '570': 'Dota Custom' }], ['steamStoreTagNameCache', { '1': { name: 'Action' } }],
  ['crackedGamesViewSettings', { sort: 'name-asc' }], ['steamWebApiKey', '  api-key  ']
]);
const gameStateWrites = [];
const gameStateStore = createGameStateStore({
  getValue(key, fallback) { return gameStateValues.has(key) ? gameStateValues.get(key) : fallback; },
  setValue(key, value) { gameStateWrites.push([key, value]); gameStateValues.set(key, value); }
});
assert.deepEqual(gameStateStore.loadHighlightedGames(), { '570': true });
assert.deepEqual(gameStateStore.loadGameAddedAt(), { '570': 1700000000000 });
assert.deepEqual(gameStateStore.loadPendingUnmarks(), { '730': true });
assert.deepEqual(gameStateStore.loadMetadataCache(), { '570': { nameEn: 'Dota 2' } });
assert.deepEqual(gameStateStore.loadCustomGameNames(), { '570': 'Dota Custom' });
assert.deepEqual(gameStateStore.loadTagNameCache(), { '1': { name: 'Action' } });
assert.deepEqual(gameStateStore.loadCrackedViewSettings(), { sort: 'name-asc' });
assert.equal(gameStateStore.getSteamApiKey(), 'api-key');
const nextGames = { '570': true, '730': true };
const nextAddedAt = { '570': 1700000000000, '730': 1700000001000 };
gameStateStore.saveHighlightedGames(nextGames);
gameStateStore.saveGameAddedAt(nextAddedAt);
gameStateStore.savePendingUnmarks({});
gameStateStore.saveCustomGameNames({ '570': 'Dota Custom' });
gameStateStore.saveMetadataCache({});
gameStateStore.saveTagNameCache({});
gameStateStore.saveCrackedViewSettings({ sort: 'added-desc' });
gameStateStore.saveSteamApiKey('new-key');
assert.deepEqual(gameStateWrites.map(([key]) => key), ['highlightedGames', 'crackedGameAddedAt', 'pendingCrackedGameUnmarks', 'crackedGameCustomNames', 'steamBrowseMetadataCache', 'steamStoreTagNameCache', 'crackedGamesViewSettings', 'steamWebApiKey']);
assert.equal(gameStateValues.get('highlightedGames'), nextGames);
assert.equal(gameStateValues.get('crackedGameAddedAt'), nextAddedAt);
assert.equal(gameStateStore.getSteamApiKey(), 'new-key');
assert.equal(createGameStateStore({ getValue: (_key, fallback) => fallback, setValue() {} }).getSteamApiKey(), '');


// In-flight request deduplication shares concurrent work and evicts settled promises.
const deduplicateRequest = createRequestDeduplicator();
let deduplicatedCallCount = 0;
let resolveDeduplicatedRequest;
const firstSharedRequest = deduplicateRequest('app:570', () => {
  deduplicatedCallCount++;
  return new Promise(resolve => { resolveDeduplicatedRequest = resolve; });
});
const secondSharedRequest = deduplicateRequest('app:570', () => {
  deduplicatedCallCount++;
  return Promise.resolve('unexpected duplicate');
});
assert.equal(firstSharedRequest, secondSharedRequest, 'Concurrent callers for the same key must receive the same promise.');
await Promise.resolve();
assert.equal(deduplicatedCallCount, 1, 'Only one request factory may run for an in-flight key.');
resolveDeduplicatedRequest('shared result');
assert.equal(await firstSharedRequest, 'shared result');
assert.equal(await deduplicateRequest('app:570', async () => { deduplicatedCallCount++; return 'fresh result'; }), 'fresh result', 'Settled requests must be evicted.');
await assert.rejects(deduplicateRequest('app:730', async () => { throw new Error('temporary failure'); }), /temporary failure/);
assert.equal(await deduplicateRequest('app:730', async () => 'retry succeeded'), 'retry succeeded', 'Rejected requests must be evicted so callers can retry.');
assert.equal(deduplicatedCallCount, 2);


// Steam metadata IDs are normalized, validated, and deduplicated before requests.
assert.deepEqual(normalizeSteamAppIds([570, '570', 'bad-id', '', 730, null, undefined]), ['570', '730']);
assert.deepEqual(normalizeSteamAppIds([]), []);
assert.deepEqual(normalizeSteamAppIds(null), []);
assert.deepEqual(normalizeSteamAppIds(['001', '1', '1a', '-1']), ['001', '1']);
