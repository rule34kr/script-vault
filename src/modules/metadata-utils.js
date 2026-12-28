// Pure Steam StoreBrowse metadata parsers; no storage, DOM, or network access.
export function getPurchasePrice(item) {
    const purchase = item && (item.best_purchase_option ||
        (Array.isArray(item.purchase_options) && item.purchase_options[0]) || null);
    if (!purchase) {
        return {
            isFree: !!(item && item.is_free),
            finalFormatted: '',
            originalFormatted: '',
            discountPercent: 0,
            finalPriceCents: null,
            originalPriceCents: null
        };
    }
    const finalFormatted = String(
        purchase.formatted_final_price || purchase.formatted_price || purchase.final_formatted || ''
    ).trim();
    const originalFormatted = String(
        purchase.formatted_original_price || purchase.original_formatted || ''
    ).trim();
    const discountPercent = Number(purchase.discount_pct ?? purchase.discount_percent ?? 0) || 0;
    const rawFinalPrice = purchase.final_price_in_cents ?? purchase.final_price ?? null;
    const rawOriginalPrice = purchase.original_price_in_cents ?? purchase.original_price ?? null;
    const finalPriceCents = rawFinalPrice === null || rawFinalPrice === '' || !Number.isFinite(Number(rawFinalPrice))
        ? null : Number(rawFinalPrice);
    const originalPriceCents = rawOriginalPrice === null || rawOriginalPrice === '' || !Number.isFinite(Number(rawOriginalPrice))
        ? null : Number(rawOriginalPrice);
    const isFree = !!(item && item.is_free) || /^(free|무료)$/i.test(finalFormatted) ||
        (finalPriceCents !== null && finalPriceCents === 0);
    return { isFree, finalFormatted, originalFormatted, discountPercent, finalPriceCents, originalPriceCents };
}

export function readNamedMetadataList(value) {
    if (!Array.isArray(value)) return [];
    const names = value.map(entry => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object') return String(entry.name || entry.title || '').trim();
        return '';
    }).filter(Boolean);
    return [...new Set(names)];
}

export function getBasicInfoLists(items, property) {
    const values = [];
    (items || []).forEach(item => {
        if (!item || typeof item !== 'object') return;
        const basicInfo = item.basic_info && typeof item.basic_info === 'object' ? item.basic_info : {};
        values.push(...readNamedMetadataList(basicInfo[property]));
        values.push(...readNamedMetadataList(item[property]));
    });
    return [...new Set(values)];
}

export function getRawStoreTags(items) {
    const tagMap = new Map();
    (items || []).forEach(item => {
        if (!item || typeof item !== 'object') return;
        const rawTags = Array.isArray(item.tags) ? item.tags :
            (Array.isArray(item.tagids) ? item.tagids.map(tagid => ({ tagid })) : []);
        rawTags.forEach(tag => {
            const idValue = tag && typeof tag === 'object' ? tag.tagid : tag;
            const tagId = String(idValue || '');
            if (!/^\d+$/.test(tagId)) return;
            const weight = Number(tag && typeof tag === 'object' ? tag.weight : 0) || 0;
            const current = tagMap.get(tagId);
            if (!current || weight > current.weight) tagMap.set(tagId, { tagid: tagId, weight });
        });
    });
    return [...tagMap.values()].sort((a, b) => b.weight - a.weight);
}

export function getReleaseTimestamp(items) {
    for (const item of items || []) {
        const release = item && item.release && typeof item.release === 'object' ? item.release : {};
        const value = Number(release.steam_release_date || release.original_release_date || release.original_steam_release_date || 0);
        if (Number.isFinite(value) && value > 0) return value;
    }
    return 0;
}

export function getPlatformFlags(items) {
    for (const item of items || []) {
        const platforms = item && item.platforms && typeof item.platforms === 'object' ? item.platforms : null;
        if (!platforms) continue;
        return {
            windows: !!platforms.windows,
            mac: !!platforms.mac,
            linux: !!(platforms.steamos_linux || platforms.linux)
        };
    }
    return null;
}

export function getReviewSummary(items) {
    for (const item of items || []) {
        const reviews = item && item.reviews && typeof item.reviews === 'object' ? item.reviews : null;
        if (!reviews) continue;
        const summary = reviews.summary_filtered || reviews.summary_unfiltered || reviews.summary_language_specific || {};
        const percent = summary.percent_positive === null || summary.percent_positive === undefined
            ? NaN : Number(summary.percent_positive);
        const count = summary.review_count === null || summary.review_count === undefined
            ? NaN : Number(summary.review_count);
        if (Number.isFinite(percent) || Number.isFinite(count)) {
            return {
                percentPositive: Number.isFinite(percent) ? percent : null,
                reviewCount: Number.isFinite(count) ? count : null
            };
        }
    }
    return { percentPositive: null, reviewCount: null };
}
