import { delay, requestSteamJson } from './modules/steam-transport.js';
import { isValidGameName, containsHangul } from './modules/game-name-utils.js';
import { getPurchasePrice, readNamedMetadataList, getBasicInfoLists, getRawStoreTags, getReleaseTimestamp, getPlatformFlags, getReviewSummary } from './modules/metadata-utils.js';
import { startRuntime } from './modules/runtime.js';
import { installHighlightMutationObserver } from './modules/highlight-mutation-observer.js';
import { installStyles } from './modules/styles.js';
import { createBackupDataTools } from './modules/backup-data.js';
import { createMetadataRecordTools } from './modules/metadata-record.js';
import { createGameLibraryQueryTools } from './modules/game-library-query.js';
