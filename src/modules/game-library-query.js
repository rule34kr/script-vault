// Stateful game-library query/sort helpers with explicit state providers.
// The cache is private to this module; callers supply current application state lazily.
export function createGameLibraryQueryTools({
    getMetadataCache,
    getCustomGameNames,
    getViewState,
    getAddedAt,
    getSafeGameName
}) {
    const searchTextCache = new Map();
    const nameCollator = new Intl.Collator('ko-KR', { numeric: true, sensitivity: 'base' });

    function getCrackedGameMetadata(appId) {
        return getMetadataCache()[String(appId)] || {};
    }

    function getCrackedGameName(appId, metadata = getCrackedGameMetadata(appId)) {
        return getSafeGameName(metadata, appId) || String(metadata.defaultName || metadata.name || appId);
    }

    function getCrackedGamePriceValue(metadata) {
        if (metadata && metadata.is_free) return 0;
        const value = metadata && metadata.final_price_cents;
        return value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
    }

    function getCrackedGameFranchise(metadata) {
        return metadata && Array.isArray(metadata.franchises) ? String(metadata.franchises[0] || '') : '';
    }

    function getCrackedGameSearchText(appId, metadata) {
        const key = String(appId);
        const customName = String(getCustomGameNames()[key] || '');
        const cached = searchTextCache.get(key);
        if (cached && cached.metadata === metadata && cached.customName === customName &&
            cached.developers === metadata.developers && cached.publishers === metadata.publishers &&
            cached.franchises === metadata.franchises && cached.genres === metadata.genres && cached.tags === metadata.tags) {
            return cached.text;
        }
        const fields = [
            key,
            getCrackedGameName(key, metadata),
            ...(metadata.developers || []),
            ...(metadata.publishers || []),
            ...(metadata.franchises || []),
            ...(metadata.genres || []),
            ...(metadata.tags || []).flatMap(tag => [tag.name, tag.englishName])
        ];
        const text = fields.filter(Boolean).join(' ').toLocaleLowerCase();
        searchTextCache.set(key, {
            metadata, customName,
            developers: metadata.developers, publishers: metadata.publishers,
            franchises: metadata.franchises, genres: metadata.genres, tags: metadata.tags, text
        });
        return text;
    }

    function matchesCrackedGameFilters(appId, query = getViewState().query.trim().toLocaleLowerCase(), selectedTagIds = null) {
        const metadata = getCrackedGameMetadata(appId);
        const state = getViewState();
        if (query && !getCrackedGameSearchText(appId, metadata).includes(query)) return false;
        const price = getCrackedGamePriceValue(metadata);
        switch (state.price) {
            case 'discounted': if (!(Number(metadata.discount_percent) > 0)) return false; break;
            case 'free': if (!metadata.is_free) return false; break;
            case 'paid': if (metadata.is_free || price === null || price <= 0) return false; break;
            case 'unknown': if (metadata.is_free || price !== null) return false; break;
        }
        if (state.genre !== 'all' && !(metadata.genres || []).includes(state.genre)) return false;
        if (state.franchise !== 'all' && !(metadata.franchises || []).includes(state.franchise)) return false;
        if (state.developer !== 'all' && !(metadata.developers || []).includes(state.developer)) return false;
        if (state.platform !== 'all') {
            const platforms = metadata.platforms;
            if (platforms && typeof platforms[state.platform] === 'boolean' && !platforms[state.platform]) return false;
        }
        if (state.selectedTags.length) {
            const tagIds = new Set((metadata.tags || []).map(tag => String(tag.tagid)));
            const required = selectedTagIds || new Set(state.selectedTags.map(String));
            if (![...required].every(tagId => tagIds.has(tagId))) return false;
        }
        return true;
    }

    function compareCrackedGames(appIdA, appIdB) {
        const a = getCrackedGameMetadata(appIdA);
        const b = getCrackedGameMetadata(appIdB);
        const nameCompare = nameCollator.compare(getCrackedGameName(appIdA, a), getCrackedGameName(appIdB, b));
        const priceA = getCrackedGamePriceValue(a);
        const priceB = getCrackedGamePriceValue(b);
        const releaseA = Number(a.release_timestamp) || 0;
        const releaseB = Number(b.release_timestamp) || 0;
        const ratingA = a.review_percent_positive !== null && a.review_percent_positive !== undefined && Number.isFinite(Number(a.review_percent_positive)) ? Number(a.review_percent_positive) : -1;
        const ratingB = b.review_percent_positive !== null && b.review_percent_positive !== undefined && Number.isFinite(Number(b.review_percent_positive)) ? Number(b.review_percent_positive) : -1;
        const addedAt = getAddedAt();
        const addedAtA = Number(addedAt[String(appIdA)]) || 0;
        const addedAtB = Number(addedAt[String(appIdB)]) || 0;
        const sort = getViewState().sort;
        switch (sort) {
            case 'added-desc': return addedAtB - addedAtA || nameCompare || Number(appIdA) - Number(appIdB);
            case 'added-asc': return addedAtA - addedAtB || nameCompare || Number(appIdA) - Number(appIdB);
            case 'name-desc': return -nameCompare;
            case 'price-asc':
            case 'price-desc':
                if (priceA === null && priceB !== null) return 1;
                if (priceB === null && priceA !== null) return -1;
                if (priceA === null && priceB === null) return Number(appIdA) - Number(appIdB);
                return sort === 'price-asc' ? priceA - priceB : priceB - priceA;
            case 'discount-desc': return (Number(b.discount_percent) || 0) - (Number(a.discount_percent) || 0) || nameCompare;
            case 'release-desc': return releaseB - releaseA || nameCompare;
            case 'release-asc':
                if (!releaseA && releaseB) return 1;
                if (!releaseB && releaseA) return -1;
                return releaseA - releaseB || nameCompare;
            case 'rating-desc': return ratingB - ratingA || nameCompare;
            case 'name-asc':
            default: return nameCompare;
        }
    }

    return Object.freeze({
        getCrackedGameMetadata, getCrackedGameName, getCrackedGamePriceValue,
        getCrackedGameFranchise, getCrackedGameSearchText, matchesCrackedGameFilters,
        compareCrackedGames, clearSearchTextCache: () => searchTextCache.clear()
    });
}
