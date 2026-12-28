// ESM entry manifest. The build step bundles these named imports into the userscript IIFE.
import { delay, requestSteamJson } from './modules/steam-transport.js';
import { isValidGameName, containsHangul } from './modules/game-name-utils.js';
