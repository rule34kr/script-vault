import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBundle } from './build.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = createBundle();
const distribution = readFileSync(resolve(root, 'scripts/steam-bokdol-enhancer.user.js'), 'utf8');

assert.equal(source, distribution, 'Built userscript must match the ESM modules and ordered runtime fragments.');
assert.ok(source.startsWith('// ==UserScript=='), 'Userscript metadata must be at byte zero.');
assert.match(source, /^\/\/ @version\s+5\.31\s*$/m, 'Expected release version 5.31.');
assert.ok(source.trimEnd().endsWith('})();'), 'Userscript IIFE must be closed.');
assert.ok(source.includes("CUSTOM_GAME_NAMES_STORAGE_KEY = 'crackedGameCustomNames'"), 'Custom game names must use independent storage.');
assert.ok(source.includes("if (!/^\\d+$/.test(String(appId))"), 'Legacy custom-name migration must validate numeric App IDs.');
assert.ok(source.includes('const BackupManager = Object.freeze({'), 'Backup operations must be exposed through BackupManager.');
assert.equal((source.match(/GM_xmlhttpRequest\(\{/g) || []).length, 1, 'Steam API transport should be centralized.');
assert.ok(source.includes('__crackedGameAddedAt') && source.includes('__crackedGameCustomNames'), 'Legacy backup payload fields must remain supported.');
assert.ok(source.includes('customNames: snapshot.customNames'), 'Serialized backups must retain custom game names.');
assert.ok(source.includes('const crackedGameSearchTextCache = new Map()'), 'Normalized game search text must be cached.');
assert.ok(source.includes('function collectAffectedGameRows(records)'), 'Mutation observer must collect affected game rows.');
assert.ok(source.includes('scheduleApplyHighlights(collectAffectedGameRows(records))'), 'Mutation observer must schedule targeted row updates.');
assert.ok(source.includes('function getStoreItemImageUrls('), 'Steam image URL resolution must be present in the image-loader component.');
assert.ok(source.includes('function pumpCrackedImageLoadQueue('), 'Image loading must use the bounded queue.');
assert.ok(source.includes('function getCrackedGameSearchText('), 'Game-library search must remain available.');
assert.ok(source.includes('function applyCrackedGameViewState('), 'Game-library filtering and sorting must remain available.');
assert.ok(source.includes('function buildGameCard('), 'Game-library card rendering must remain available.');
assert.ok(source.includes('const ImageLoader = Object.freeze({'), 'Image-loader component API must be exposed.');
assert.ok(source.includes('const GameLibrary = Object.freeze({'), 'Game-library component API must be exposed.');
assert.ok(source.includes('crackedGameNameCollator'), 'Game-name sorting should reuse a collator.');
assert.ok(source.includes('const selectedTagIds = new Set(crackedViewState.selectedTags.map(String))'), 'Selected tag IDs should be normalized once per filter pass.');
assert.ok(source.includes("const fullScanRequired = !rows.length && document.body.classList.contains('app_details_page')"), 'App detail pages must retain the purchase-button recovery scan.');

const entry = readFileSync(resolve(root, 'src/main.js'), 'utf8');
assert.match(entry, /import\s+\{[^}]*requestSteamJson[^}]*\}\s+from\s+['"]\.\/modules\/steam-transport\.js['"]/);
assert.match(entry, /import\s+\{[^}]*isValidGameName[^}]*\}\s+from\s+['"]\.\/modules\/game-name-utils\.js['"]/);
assert.ok(!readFileSync(resolve(root, 'src/parts/02-shared-helpers-and-steam-api.js'), 'utf8').includes('function requestSteamJson('), 'Steam transport must live in its ESM module.');

assert.match(entry, /import\\s+\\{[^}]*getPurchasePrice[^}]*\\}\\s+from\\s+['"]\\.\\/modules\\/metadata-utils\\.js['"]/);
assert.ok(!readFileSync(resolve(root, 'src/parts/03-metadata.js'), 'utf8').includes('function getPurchasePrice('), 'Pure metadata parsers must live in the ESM module.');

process.stdout.write('Checks passed: ESM module linking, userscript bundle, storage migration, API transport, and backup compatibility.\\n');
