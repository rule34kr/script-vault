// Centralized persistence boundary for the script's existing game-related state.
// Storage keys and serialized values intentionally match the legacy runtime.
const STORAGE_KEYS = Object.freeze({
    highlightedGames: 'highlightedGames', gameAddedAt: 'crackedGameAddedAt',
    pendingUnmarks: 'pendingCrackedGameUnmarks', metadataCache: 'steamBrowseMetadataCache',
    customGameNames: 'crackedGameCustomNames', tagNameCache: 'steamStoreTagNameCache',
    viewSettings: 'crackedGamesViewSettings', steamApiKey: 'steamWebApiKey'
});
export function createGameStateStore({ getValue, setValue }) {
    if (typeof getValue !== 'function' || typeof setValue !== 'function') throw new TypeError('Game state storage requires getValue and setValue functions.');
    const read = (key, fallback = {}) => getValue(STORAGE_KEYS[key], fallback);
    const write = (key, value) => setValue(STORAGE_KEYS[key], value);
    return Object.freeze({
        loadHighlightedGames: () => read('highlightedGames'), saveHighlightedGames: value => write('highlightedGames', value),
        loadGameAddedAt: () => read('gameAddedAt'), saveGameAddedAt: value => write('gameAddedAt', value),
        loadPendingUnmarks: () => read('pendingUnmarks'), savePendingUnmarks: value => write('pendingUnmarks', value),
        loadMetadataCache: () => read('metadataCache'), saveMetadataCache: value => write('metadataCache', value),
        loadCustomGameNames: () => read('customGameNames'), saveCustomGameNames: value => write('customGameNames', value),
        loadTagNameCache: () => read('tagNameCache'), saveTagNameCache: value => write('tagNameCache', value),
        loadCrackedViewSettings: () => read('viewSettings'), saveCrackedViewSettings: value => write('viewSettings', value),
        getSteamApiKey: () => { const value = read('steamApiKey', ''); return typeof value === 'string' ? value.trim() : ''; },
        saveSteamApiKey: value => write('steamApiKey', value)
    });
}
