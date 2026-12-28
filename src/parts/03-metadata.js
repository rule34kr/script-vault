    function getPurchasePrice(item) {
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

    function readNamedMetadataList(value) {
        if (!Array.isArray(value)) return [];
        const names = value.map(entry => {
            if (typeof entry === 'string') return entry.trim();
            if (entry && typeof entry === 'object') return String(entry.name || entry.title || '').trim();
            return '';
        }).filter(Boolean);
        return [...new Set(names)];
    }

    function getBasicInfoLists(items, property) {
        const values = [];
        (items || []).forEach(item => {
            if (!item || typeof item !== 'object') return;
            const basicInfo = item.basic_info && typeof item.basic_info === 'object' ? item.basic_info : {};
            values.push(...readNamedMetadataList(basicInfo[property]));
            values.push(...readNamedMetadataList(item[property]));
        });
        return [...new Set(values)];
    }

    function getRawStoreTags(items) {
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

    function getReleaseTimestamp(items) {
        for (const item of items || []) {
            const release = item && item.release && typeof item.release === 'object' ? item.release : {};
            const value = Number(release.steam_release_date || release.original_release_date || release.original_steam_release_date || 0);
            if (Number.isFinite(value) && value > 0) return value;
        }
        return 0;
    }

    function getPlatformFlags(items) {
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

    function getReviewSummary(items) {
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

    // Steam StoreBrowse는 별도 장르 필드 대신 태그를 제공하므로 대표 장르 태그로 분류합니다.
    function deriveGenreNames(tags, explicitGenres = []) {
        const result = new Set(readNamedMetadataList(explicitGenres));
        const tagNames = (tags || []).flatMap(tag => [tag.name, tag.englishName]).filter(Boolean)
            .map(name => String(name).trim().toLocaleLowerCase());
        GENRE_TAG_ALIASES.forEach(genre => {
            if (genre.aliases.some(alias => tagNames.includes(alias.toLocaleLowerCase()))) result.add(genre.label);
        });
        return [...result].sort((a, b) => a.localeCompare(b, 'ko-KR'));
    }

    function isMetadataFresh(metadata) {
        return !!(
            metadata &&
            metadata.cacheVersion === STEAM_METADATA_CACHE_VERSION &&
            Number(metadata.cachedAt) > 0 &&
            Date.now() - Number(metadata.cachedAt) < STEAM_METADATA_CACHE_TTL
        );
    }

    function saveMetadataCache() {
        GM_setValue(STEAM_METADATA_CACHE_KEY, gameMetadataCache);
    }

    function buildMetadataRecord(appId, koreanItem, englishItem) {
        const existingCache = gameMetadataCache[appId] || {};
        const cached = existingCache.cacheVersion === STEAM_METADATA_CACHE_VERSION ? existingCache : {};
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
            ...ImageLoader.getStoreItemImageUrls(koreanItem, appId),
            ...ImageLoader.getStoreItemImageUrls(englishItem, appId)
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
        const hasSuccessfulItem = items.length > 0;

        const record = {
            cacheVersion: STEAM_METADATA_CACHE_VERSION,
            cachedAt: Date.now(),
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
            review_count: reviews.reviewCount
        };
        record.genres = deriveGenreNames(record.tags, explicitGenres);
        if (!hasSuccessfulItem || (!record.name && !record.header_image && !record.final_formatted && !record.is_free)) {
            return null;
        }
        return record;
    }

    function indexStoreItemsByAppId(items) {
        const indexed = new Map();
        if (!Array.isArray(items)) return indexed;
        items.forEach(item => {
            if (item && item.appid !== undefined && item.appid !== null) {
                indexed.set(String(item.appid), item);
            }
        });
        return indexed;
    }

    function hasValidKoreanMetadataName(item, appId) {
        return !!(
            item &&
            Number(item.success) !== 0 &&
            isValidGameName(item.name, appId) &&
            containsHangul(item.name)
        );
    }

    function applyLocalizedTagNames(metadata) {
        metadata.tags = (metadata.tag_ids || []).map(tag => {
            const names = steamTagNameCache[String(tag.tagid)] || {};
            return {
                tagid: String(tag.tagid),
                weight: Number(tag.weight) || 0,
                name: String(names.name || names.englishName || '').trim(),
                englishName: String(names.englishName || '').trim()
            };
        });
        metadata.genres = deriveGenreNames(metadata.tags, metadata.genres || []);
    }

    async function fetchMetadataBatch(appIds) {
        const koreanItems = await steamWebApiRequest(appIds, 'koreana');
        const koreanById = indexStoreItemsByAppId(koreanItems);
        const fallbackIds = appIds.filter(appId => {
            const item = koreanById.get(String(appId));
            // 한국어 이름이 있어도 이미지 에셋이 빠졌다면 영어 응답에서 이미지 메타데이터를 보완합니다.
            return !hasValidKoreanMetadataName(item, appId) || !ImageLoader.hasStoreImageAssets(item);
        });

        let englishById = new Map();
        if (fallbackIds.length) {
            try {
                const englishItems = await steamWebApiRequest(fallbackIds, 'english');
                englishById = indexStoreItemsByAppId(englishItems);
            } catch (error) {
                console.warn('[Cracked Games] 영어 이름 보완 조회 실패:', error);
            }
        }

        const updated = [];
        for (const appId of appIds) {
            const record = buildMetadataRecord(
                appId,
                koreanById.get(String(appId)) || null,
                englishById.get(String(appId)) || null
            );
            if (record) {
                gameMetadataCache[appId] = record;
                updated.push(appId);
            }
        }

        if (updated.length) {
            const tagIds = updated.flatMap(appId => (gameMetadataCache[appId].tag_ids || []).map(tag => String(tag.tagid)));
            await fetchLocalizedTagNames(tagIds);
            updated.forEach(appId => {
                applyLocalizedTagNames(gameMetadataCache[appId]);
            });
            saveMetadataCache();
        }
        return updated;
    }

    function updateGamePrice(priceLine, metadata) {
        const data = metadata || {};
        const price = priceLine.querySelector('.cracked-game-price');
        const original = priceLine.querySelector('.cracked-game-original-price');
        price.classList.remove('discounted', 'unknown');
        original.textContent = '';
        original.style.display = 'none';
        if (data.is_free) {
            price.textContent = '무료';
            return;
        }
        if (typeof data.final_formatted === 'string' && data.final_formatted.trim()) {
            price.textContent = data.final_formatted.trim();
            if (Number(data.discount_percent) > 0 && data.initial_formatted) {
                price.classList.add('discounted');
                original.textContent = data.initial_formatted;
                original.style.display = 'inline';
            }
            return;
        }
        price.textContent = getSteamApiKey() ? '가격 정보 없음' : 'API 키 필요';
        price.classList.add('unknown');
    }

    function persistCrackedViewSettings() {
        GM_setValue(CRACKED_VIEW_SETTINGS_KEY, {
            query: crackedViewState.query,
            sort: crackedViewState.sort,
            sortVersion: 2,
            price: crackedViewState.price,
            genre: crackedViewState.genre,
            franchise: crackedViewState.franchise,
            developer: crackedViewState.developer,
            platform: crackedViewState.platform,
            selectedTags: crackedViewState.selectedTags.slice(0, 20),
            groupByFranchise: !!crackedViewState.groupByFranchise,
            showAllTags: !!crackedViewState.showAllTags
        });
    }

    function createToolbarSelect(className, defaultLabel, options) {
        const select = document.createElement('select');
        select.className = `cracked-filter-select ${className}`;
        const defaultOption = document.createElement('option');
        defaultOption.value = 'all';
        defaultOption.textContent = defaultLabel;
        select.appendChild(defaultOption);
        (options || []).forEach(option => {
            const element = document.createElement('option');
            element.value = option.value;
            element.textContent = option.label;
            select.appendChild(element);
        });
        return select;
    }

