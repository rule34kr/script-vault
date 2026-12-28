// Pure Steam StoreBrowse record construction and tag normalization.
// Browser/network/storage concerns are injected by the runtime.
export function createMetadataRecordTools({
    cacheVersion,
    genreTagAliases = [],
    isValidGameName,
    containsHangul,
    readNamedMetadataList,
    imageLoader,
    getPurchasePrice,
    getBasicInfoLists,
    getRawStoreTags,
    getReleaseTimestamp,
    getPlatformFlags,
    getReviewSummary,
    now = () => Date.now()
}) {
    function deriveGenreNames(tags, explicitGenres = []) {
        const result = new Set(readNamedMetadataList(explicitGenres));
        const tagNames = (tags || []).flatMap(tag => [tag.name, tag.englishName]).filter(Boolean)
            .map(name => String(name).trim().toLocaleLowerCase());
        genreTagAliases.forEach(genre => {
            if (genre.aliases.some(alias => tagNames.includes(alias.toLocaleLowerCase()))) result.add(genre.label);
        });
        return [...result].sort((a, b) => a.localeCompare(b, 'ko-KR'));
    }

    function buildMetadataRecord(appId, koreanItem, englishItem, existingCache = {}) {
        const cached = existingCache.cacheVersion === cacheVersion ? existingCache : {};
        const koName = koreanItem && Number(koreanItem.success) !== 0 &&
            isValidGameName(koreanItem.name, appId) && containsHangul(koreanItem.name)
            ? koreanItem.name.trim() : '';
        const enName = englishItem && Number(englishItem.success) !== 0 && isValidGameName(englishItem.name, appId)
            ? englishItem.name.trim() : '';
        const defaultSourceName = (koreanItem && Number(koreanItem.success) !== 0 && isValidGameName(koreanItem.name, appId)
            ? koreanItem.name.trim() : '') ||
            (englishItem && Number(englishItem.success) !== 0 && isValidGameName(englishItem.name, appId)
                ? englishItem.name.trim() : '');
        const selectedName = koName || enName || defaultSourceName || '';
        const items = [koreanItem, englishItem].filter(item => item && Number(item.success) !== 0);
        const imageCandidates = [
            ...imageLoader.getStoreItemImageUrls(koreanItem, appId),
            ...imageLoader.getStoreItemImageUrls(englishItem, appId)
        ];
        const uniqueImageCandidates = [...new Set(imageCandidates)];
        const imageUrl = uniqueImageCandidates[0] || cached.header_image || '';
        const imageFallback = uniqueImageCandidates[1] || cached.header_image_fallback || '';
        const purchaseSource = items.find(item => (
            item.is_free || item.best_purchase_option ||
            (Array.isArray(item.purchase_options) && item.purchase_options.length)
        )) || koreanItem || englishItem || {};
        const purchase = getPurchasePrice(purchaseSource);
        const franchises = getBasicInfoLists(items, 'franchises');
        const developers = getBasicInfoLists(items, 'developers');
        const publishers = getBasicInfoLists(items, 'publishers');
        const rawTags = getRawStoreTags(items);
        const explicitGenres = getBasicInfoLists(items, 'genres');
        const releaseTimestamp = getReleaseTimestamp(items);
        const platforms = getPlatformFlags(items);
        const reviews = getReviewSummary(items);
        const trailerSource = items.map(item => item && item.trailers).find(value => value);
        const microtrailerUrl = (() => {
            const candidates = [];
            const visit = value => {
                if (typeof value === 'string') {
                    if (/microtrailer\.(?:webm|mp4)(?:[?#]|$)/i.test(value)) candidates.push(value);
                    return;
                }
                if (Array.isArray(value)) {
                    value.forEach(visit);
                    return;
                }
                if (value && typeof value === 'object') {
                    Object.values(value).forEach(visit);
                }
            };
            visit(trailerSource);
            const selected = candidates.find(value => /microtrailer\.webm(?:[?#]|$)/i.test(value)) || candidates[0] || '';
            if (!selected) return '';
            try {
                const url = /^https?:\/\//i.test(selected)
                    ? new URL(selected)
                    : new URL(selected.replace(/^\/+/, '').replace(/^store_trailers\//i, ''), 'https://video.fastly.steamstatic.com/store_trailers/');
                url.hostname = 'video.fastly.steamstatic.com';
                url.pathname = url.pathname
                    .replace(/\/store_trailers\/steam\/apps\//i, '/store_trailers/')
                    .replace(/\/store_trailers\//i, '/store_trailers/')
                    .replace(/\/microtrailer\.(?:webm|mp4)$/i, match => match.toLowerCase());
                url.search = '';
                url.hash = '';
                return url.href;
            } catch (error) {
                return '';
            }
        })();
        const record = {
            cacheVersion,
            cachedAt: now(),
            name: selectedName,
            nameKo: koName,
            nameEn: enName,
            defaultName: defaultSourceName,
            header_image: imageUrl,
            header_image_fallback: imageFallback,
            header_image_candidates: uniqueImageCandidates.length ? uniqueImageCandidates : (cached.header_image_candidates || []),
            is_free: purchase.isFree,
            final_formatted: purchase.finalFormatted,
            initial_formatted: purchase.originalFormatted,
            final_price_cents: purchase.finalPriceCents,
            original_price_cents: purchase.originalPriceCents,
            discount_percent: purchase.discountPercent,
            currency: 'KRW',
            tag_ids: rawTags,
            tags: rawTags.map(tag => ({ ...tag, name: '', englishName: '' })),
            genres: explicitGenres,
            franchises,
            developers,
            publishers,
            release_timestamp: releaseTimestamp,
            platforms,
            review_percent_positive: reviews.percentPositive,
            review_count: reviews.reviewCount,
            microtrailer_url: microtrailerUrl || cached.microtrailer_url || ''
        };
        record.genres = deriveGenreNames(record.tags, explicitGenres);
        if (!items.length || (!record.name && !record.header_image && !record.final_formatted && !record.is_free)) return null;
        return record;
    }

    function indexStoreItemsByAppId(items) {
        const indexed = new Map();
        if (!Array.isArray(items)) return indexed;
        items.forEach(item => {
            if (item && item.appid !== undefined && item.appid !== null) indexed.set(String(item.appid), item);
        });
        return indexed;
    }

    function hasValidKoreanMetadataName(item, appId) {
        return !!(item && Number(item.success) !== 0 && isValidGameName(item.name, appId) && containsHangul(item.name));
    }

    function applyLocalizedTagNames(metadata, tagNameCache = {}) {
        metadata.tags = (metadata.tag_ids || []).map(tag => {
            const names = tagNameCache[String(tag.tagid)] || {};
            return {
                tagid: String(tag.tagid),
                weight: Number(tag.weight) || 0,
                name: String(names.name || names.englishName || '').trim(),
                englishName: String(names.englishName || '').trim()
            };
        });
        metadata.genres = deriveGenreNames(metadata.tags, metadata.genres || []);
    }

    return Object.freeze({ deriveGenreNames, buildMetadataRecord, indexStoreItemsByAppId, hasValidKoreanMetadataName, applyLocalizedTagNames });
}
