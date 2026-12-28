// Pure backup payload normalization and serialization helpers.
// Storage/property names and the clock are injected to keep this module environment-independent.
export function createBackupDataTools({
    addedAtProperty = '__crackedGameAddedAt',
    customNamesProperty = '__crackedGameCustomNames',
    now = () => Date.now()
} = {}) {
    function normalizeGameData(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('백업 데이터 형식이 올바르지 않습니다.');
        }
        const appIds = Object.keys(data)
            .filter(appId => /^\\d+$/.test(appId) && !!data[appId])
            .sort((a, b) => Number(a) - Number(b));
        const normalized = {};
        appIds.forEach(appId => { normalized[appId] = true; });
        return normalized;
    }

    function normalizeAddedAtData(data, games = normalizeGameData(data)) {
        const raw = data && data[addedAtProperty] && typeof data[addedAtProperty] === 'object' && !Array.isArray(data[addedAtProperty])
            ? data[addedAtProperty] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const timestamp = Number(raw[appId]);
            if (Number.isFinite(timestamp) && timestamp > 0) normalized[appId] = Math.floor(timestamp);
        });
        return normalized;
    }

    function normalizeCustomGameNames(data, games = normalizeGameData(data)) {
        const raw = data && data[customNamesProperty] && typeof data[customNamesProperty] === 'object' && !Array.isArray(data[customNamesProperty])
            ? data[customNamesProperty] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const name = raw[appId];
            if (typeof name === 'string' && name.trim()) normalized[appId] = name.trim();
        });
        return normalized;
    }

    function buildBackupData(dataToBackup, timestampSource = {}) {
        const games = normalizeGameData(dataToBackup);
        const embedded = dataToBackup && dataToBackup[addedAtProperty];
        const source = embedded && typeof embedded === 'object' && !Array.isArray(embedded)
            ? { [addedAtProperty]: embedded }
            : { [addedAtProperty]: timestampSource || {} };
        return {
            ...games,
            [addedAtProperty]: normalizeAddedAtData(source, games),
            [customNamesProperty]: normalizeCustomGameNames(dataToBackup, games)
        };
    }

    function normalizeBackupSnapshot(data) {
        const games = normalizeGameData(data);
        return {
            games,
            addedAt: normalizeAddedAtData(data, games),
            customNames: normalizeCustomGameNames(data, games)
        };
    }

    function serializeGameData(data) {
        const snapshot = normalizeBackupSnapshot(data);
        return JSON.stringify({ games: snapshot.games, addedAt: snapshot.addedAt, customNames: snapshot.customNames });
    }

    function fillMissingAddedAtTimestamps(games, addedAt) {
        const missing = Object.keys(games).filter(appId => !(Number(addedAt[appId]) > 0));
        if (!missing.length) return;
        const timestamp = now();
        missing.forEach(appId => { addedAt[appId] = timestamp; });
    }

    return Object.freeze({
        normalizeGameData,
        normalizeAddedAtData,
        normalizeCustomGameNames,
        buildBackupData,
        normalizeBackupSnapshot,
        serializeGameData,
        parseBackupData: normalizeBackupSnapshot,
        fillMissingAddedAtTimestamps
    });
}
