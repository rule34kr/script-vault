import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBundle } from './build.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = createBundle();
const distribution = readFileSync(resolve(root, 'scripts/steam-bokdol-enhancer.user.js'), 'utf8');

assert.equal(source, distribution, 'Built userscript must match the complete ESM source graph.');
assert.ok(source.includes('function installStyles(GM_addStyle)'), 'Styles must be isolated in their own ESM module.');
assert.ok(source.includes('chunks.map(chunk => chunk.css).join'), 'Feature styles must be installed in their original cascade order.');
for (const selector of ['.manual-highlight', '.highlight-check-btn', '#global_header', '#sbe-wishlist-grid-root', '#cracked_games_page', '#cracked_backup_overlay', '.cracked-api-key-dialog']) {
  assert.ok(source.includes(selector), 'Feature style selector must remain in the generated bundle: ' + selector);
}
assert.ok(source.startsWith('// ==UserScript=='), 'Userscript metadata must be at byte zero.');
assert.match(source, /^\/\/ @version\s+5.63\s*$/m, 'Expected release version 5.63.');
assert.ok(source.trimEnd().endsWith('})();'), 'Userscript IIFE must be closed.');
assert.ok(source.includes('startRuntime();'), 'The bundled ESM runtime must be started.');
assert.equal(source.split('GM_xmlhttpRequest({').length - 1, 1, 'Only metadata requests use GM_xmlhttpRequest; wishlist actions use native Steam controls.');
assert.ok(source.includes("customGameNames: 'crackedGameCustomNames'"), 'Custom game names must use independent storage.');
assert.ok(source.includes('createGameStateStore({ getValue: GM_getValue, setValue: GM_setValue })'), 'Runtime must use the centralized game-state persistence boundary.');
assert.ok(source.includes('__crackedGameAddedAt') && source.includes('__crackedGameCustomNames'), 'Legacy backup payload fields must remain supported.');
assert.ok(source.includes('customNames: snapshot.customNames'), 'Serialized backups must retain custom game names.');
assert.ok(source.includes('createBackupDataTools({'), 'Runtime must use the isolated backup codec module.');
assert.ok(source.includes('createRequestDeduplicator()'), 'Concurrent Steam metadata and tag requests must share in-flight work.');
assert.ok(source.includes('deduplicateMetadataBatch(key'), 'Metadata batches must be deduplicated while in flight.');
assert.ok(source.includes('normalizeSteamAppIds(appIds)'), 'Metadata batching must use validated Steam app IDs.');
assert.ok(source.includes('createMetadataRecordTools({'), 'Runtime must use the isolated metadata record module.');
assert.ok(source.includes('createGameLibraryQueryTools({'), 'Runtime must use the isolated game-library query module.');
assert.ok(source.includes('const searchTextCache = new Map()'), 'Normalized game search text must be cached inside the query module.');
assert.ok(source.includes('installHighlightMutationObserver({'), 'Runtime must install the isolated mutation observer.');
assert.ok(source.includes('collectAffectedGameRows(records)'), 'Mutation observer must collect affected game rows.');
assert.ok(source.includes('scheduleApplyHighlights(collectAffectedGameRows(records))'), 'Mutation observer must schedule targeted row updates.');
assert.ok(source.includes('createImageLoader({'), 'Image-loader API must remain available through its factory.');
assert.ok(source.includes('const GameLibrary = Object.freeze({'), 'Game-library API must remain available.');
assert.ok(source.includes('imageLoader, updateGamePrice'), 'Game-library card rendering must receive its price renderer dependency.');
assert.ok(source.includes('gameLibraryController.buildGameCard('), 'Runtime must delegate game-card creation to the extracted controller.');
assert.ok(source.includes('ImageLoader.setGameCardImage('), 'Runtime must delegate card image updates to the image loader.');
assert.ok(source.includes('const BackupManager = createBackupManager({'), 'Backup API must remain available through its manager factory.');
assert.ok(source.includes('createPayload: data => buildBackupData(data, gameAddedAt)'), 'Backup payloads must include separately stored game-added timestamps.');
assert.ok(source.includes("const fullScanRequired = !rows.length && document.body.classList.contains('app_details_page')"), 'App detail pages must retain the purchase-button recovery scan.');
assert.ok(source.includes('[data-rfd-draggable-id^="WishlistItem-"]'), 'Wishlist cards must support the current Steam draggable item structure.');
assert.ok(source.includes('.as-note[data-appid]'), 'Wishlist app IDs must be read from the current Steam note element.');
assert.ok(source.includes('[data-rfd-droppable-id="droppable"]'), 'Wishlist grid must replace the current Steam droppable list.');
assert.ok(source.includes('wishlistRemovedAppIds'), 'Wishlist removals must remain reversible in the current grid session.');
assert.ok(source.includes('button[class~="p0Gsr94HawQ-"].Focusable'), 'Wishlist removal must target Steam’s original delete button.');
assert.ok(source.includes('span.MqFcMoKfvAw-'), 'Wishlist removal must identify the native delete label.');
assert.ok(source.includes("label?.textContent.trim() === '삭제'"), 'Wishlist removal must match the native 삭제 control.');
assert.ok(source.includes('nativeButton.click();'), 'Wishlist removal must invoke the original Steam button click handler.');
assert.ok(source.includes('wishlistSessionAppIds.delete(id);'), 'Wishlist removal must immediately remove the custom card from the current session.');
assert.ok(source.includes('?.remove();'), 'Wishlist removal must remove the rendered game card immediately.');
assert.ok(source.includes('const matchingAppIds = searchActive') && source.includes('matchingAppIds.filter(appId => !wishlistRemovedAppIds.has(appId))'), 'Removed wishlist cards must stay hidden during subsequent grid renders and search results.');
assert.ok(source.includes('PENDING_NATIVE_WISHLIST_ADD_KEY'), 'Wishlist re-add must continue through Steam’s native add button.');
assert.ok(!source.includes('modifySteamWishlist') && !source.includes('removefromwishlist'), 'Wishlist actions must not send custom API requests.');
assert.ok(source.includes('sbe-wishlist-card-original-price'), 'Wishlist prices must display the crossed-out original price.');
assert.ok(source.includes('metadata.initial_formatted'), 'Wishlist prices must use the original formatted price metadata.');
assert.ok(source.includes('getWishlistVideoUrl'), 'Wishlist cards must support Steam trailer hover previews.');
assert.ok(source.includes("previewVideo.disablePictureInPicture = true"), 'Wishlist hover previews must disable the browser picture-in-picture overlay.');
assert.ok(source.includes("previewVideo.setAttribute('disablepictureinpicture', '')"), 'Wishlist hover previews must expose the PiP disable attribute.');
assert.ok(source.includes('include_trailers: true'), 'Steam StoreBrowse metadata must include trailer assets.');
assert.ok(source.includes("(apiKey ? 'key=' + encodeURIComponent(apiKey) + '&' : '')"), 'Steam StoreBrowse metadata must work without a Web API key.');
assert.ok(source.includes('microtrailer_url: microtrailerUrl'), 'Wishlist preview URL must be read from StoreBrowse microtrailer metadata.');
assert.ok(source.includes("toggleButton.addEventListener('click', event => {"), 'Each wishlist toggle button must own its click handler directly.');
assert.ok(source.includes('event.preventDefault();\n            event.stopPropagation();'), 'Wishlist button clicks must not navigate the game card or bubble to parent handlers.');
assert.ok(source.includes('if (toggleButton.disabled) return;'), 'Wishlist button handler must ignore disabled buttons.');
assert.ok(source.includes('toggleWishlistState(id, toggleButton);'), 'Wishlist button handler must invoke the state toggle.');
assert.ok(!source.includes("document.addEventListener('click'"), 'Wishlist button clicks must not depend on a document-level delegated handler.');
assert.ok(source.includes('toggleButton.dataset.wishlistToggle = id'), 'Wishlist buttons must retain their app ID as a data attribute.');
assert.ok(source.includes('찜 버튼 click 이벤트 수신:'), 'Wishlist click-handler execution must be logged for diagnostics.');
assert.ok(source.includes("replace(/\\/store_trailers\\/steam\\/apps\\//i, '/store_trailers/')"), 'Steam microtrailer URLs must normalize the /steam/apps/ path prefix.');
assert.ok(source.includes("include_trailers: true"), 'StoreBrowse requests must include trailer metadata.');
assert.ok(source.includes('metadata.final_formatted'), 'Wishlist prices must come from Korean Steam API metadata.');

const entry = readFileSync(resolve(root, 'src/main.js'), 'utf8');
for (const moduleName of ['steam-transport', 'styles-base', 'styles-navigation', 'styles-highlight', 'styles-wishlist', 'styles-game-library', 'styles-settings', 'styles-backup', 'game-name-utils', 'metadata-utils', 'highlight-mutation-observer', 'styles', 'backup-data', 'metadata-record', 'game-library-query', 'game-library-controller', 'cracked-view-settings', 'backup-manager', 'image-loader', 'game-state-store', 'wishlist-state', 'wishlist-dom', 'wishlist-controller', 'highlight-controller', 'runtime']) {
  assert.ok(entry.includes('./modules/' + moduleName + '.js'), 'Missing ESM import: ' + moduleName);
}
const runtime = readFileSync(resolve(root, 'src/modules/runtime.js'), 'utf8');
assert.ok(!runtime.includes('GM_getValue(') && !runtime.includes('GM_setValue('), 'Runtime must not access persistent storage outside the game-state store.');
assert.match(runtime, /^export function startRuntime\(\)/m, 'All stateful runtime behavior must be owned by an ESM export.');
assert.ok(!runtime.includes('})();'), 'The runtime ESM module must not contain the legacy IIFE wrapper.');
process.stdout.write('Checks passed: complete ESM bundle, runtime bootstrap, storage migration, API transport, and backup compatibility.\n');

assert.ok(!source.includes("event.target instanceof Element"), 'Wishlist clicks must not depend on cross-realm Element instanceof checks.');
assert.ok(source.includes('transform: scale(1.08)'), 'Wishlist hover previews must pop out above the cover.');
assert.ok(source.includes('margin-top: auto; padding-top: 3px;'), 'Wishlist footers must align to the bottom of cards.');
assert.ok(!source.includes('sbe-wishlist-count'), 'Wishlist heading and item count must be omitted.');

assert.ok(source.includes("getWishlistRows(document)"), 'Wishlist DOM adapters must be part of the generated bundle.');
assert.ok(source.includes('getWishlistSearchInput(document)'), 'Wishlist grid must read Steam native search input state.');
assert.ok(source.includes("input.QoJP0e0vzFA-"), 'Wishlist search must prefer Steam current wishlist input selector.');
assert.ok(source.includes('hasWishlistSearchNoResults(document)'), 'An explicit Steam zero-result panel must clear the wishlist grid.');
assert.ok(source.includes('.uTozs1Q00-o-'), 'Wishlist observer must detect Steam zero-result panel changes.');

assert.ok(source.includes('getWishlistSearchResultAppIds(rows, getWishlistAppId'), 'Wishlist grid must mirror Steam native search results.');
assert.ok(source.includes('isWishlistRowVisible(row'), 'Wishlist search must respect native row visibility.');
assert.ok(source.includes("'compositionupdate', 'compositionend'"), 'Wishlist search must track Korean IME composition updates.');
assert.ok(source.includes("attributeFilter: ['class', 'style', 'hidden', 'aria-hidden']"), 'Wishlist grid must react to native row visibility changes.');
assert.ok(source.includes('hideNativeWishlistList();'), 'A re-created native wishlist list must be hidden before the next paint.');

assert.ok(source.includes('createHighlightController({'), 'Runtime must use the isolated highlight controller.');
assert.ok(source.includes('createGameLibraryController({'), 'Runtime must use the isolated game-library controller.');

const imageLoader = readFileSync(resolve(root, 'src/modules/image-loader.js'), 'utf8');
const viewSettings = readFileSync(resolve(root, 'src/modules/cracked-view-settings.js'), 'utf8');
assert.ok(runtime.includes('createImageLoader({'), 'Runtime must use the isolated image loader.');
assert.ok(runtime.includes('loadCrackedViewSettings(gameStateStore.loadCrackedViewSettings())'), 'Runtime must restore settings through the centralized state store and settings module.');
assert.ok(imageLoader.includes('MAX_CONCURRENT_CRACKED_IMAGE_LOADS = 4'), 'Image loader must preserve the bounded request queue.');
assert.ok(viewSettings.includes('selectedTags.slice(0, 20)'), 'Settings persistence must retain the tag selection limit.');

const backupManagerSource = readFileSync(resolve(root, 'src/modules/backup-manager.js'), 'utf8');
assert.ok(source.includes('createBackupManager({'), 'Runtime must use the isolated backup manager.');
assert.ok(backupManagerSource.includes("path:backupFileName"), 'Cloud backup must preserve the existing filename path.');
assert.ok(backupManagerSource.includes('autoBackupInProgress'), 'Automatic backup must keep its in-flight guard.');
assert.ok(backupManagerSource.includes('steam_web_api_key_input'), 'Settings panel must retain the Steam API key editor.');

assert.ok(source.includes('const status = createGameStatusButton('), 'Game detail status buttons must use the injected game-library factory.');
assert.ok(source.includes("#add_to_wishlist_area"), 'Game detail status buttons must support the wishlist-area fallback.');
assert.ok(source.includes('const nativeSortedAppIds = rows.map(getWishlistAppId)'), 'Wishlist grid must follow Steam native sort order.');
assert.ok(source.includes('text-align: center !important;'), 'Custom status button labels must remain centered.');
