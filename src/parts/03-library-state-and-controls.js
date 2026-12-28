/* Library filtering, sorting, view state, and controls — ordered source fragment; shared IIFE scope is intentional. */
    function getStoreItemImageUrls(item, appId, includeLegacyFallback = false) {
        const assets = item && item.assets && typeof item.assets === 'object' ? item.assets : {};
        const assetFiles = STORE_ITEM_IMAGE_ASSET_KEYS
            .map(key => assets[key])
            .filter(value => typeof value === 'string' && value.trim());
        const format = typeof assets.asset_url_format === 'string' ? assets.asset_url_format.trim() : '';
        const candidates = [];
        const add = value => {
            if (typeof value === 'string' && /^https:\/\//i.test(value) && !candidates.includes(value)) {
                candidates.push(value);
            }
        };

        for (const file of assetFiles) {
            if (/^https?:\/\//i.test(file)) {
                add(file);
                continue;
            }
            if (!format) continue;

            const expanded = format
                .replace(/\$\{FILENAME\}/g, file)
                .replace(/\$%7BFILENAME%7D/gi, file);
            try {
                const resolved = new URL(expanded, STORE_IMAGE_CDN_HOSTS[0]);
                if (resolved.protocol !== 'https:') continue;

                const marker = '/store_item_assets/';
                const markerIndex = resolved.pathname.indexOf(marker);
                if (markerIndex >= 0) {
                    const relativeAsset = resolved.pathname.slice(markerIndex + marker.length) + resolved.search;
                    STORE_IMAGE_CDN_HOSTS.forEach(host => add(host + relativeAsset.replace(/^\/+/, '')));
                } else if (resolved.hostname.endsWith('.steamstatic.com')) {
                    add(resolved.href);
                }
            } catch (error) {
                console.warn('[Cracked Games] Steam 이미지 경로 해석 실패:', appId, error);
            }
        }

        if (includeLegacyFallback) {
            LEGACY_IMAGE_CDN_HOSTS.forEach(host => {
                LEGACY_IMAGE_FILES.forEach(file => add(`${host}${encodeURIComponent(appId)}/${file}`));
            });
        }
        return candidates;
    }

    function hasStoreImageAssets(item) {
        const assets = item && item.assets && typeof item.assets === 'object' ? item.assets : null;
        if (!assets) return false;
        const hasFile = STORE_ITEM_IMAGE_ASSET_KEYS.some(key =>
            typeof assets[key] === 'string' && assets[key].trim()
        );
        const hasFormat = typeof assets.asset_url_format === 'string' && assets.asset_url_format.trim();
        const hasAbsoluteFile = STORE_ITEM_IMAGE_ASSET_KEYS.some(key =>
            typeof assets[key] === 'string' && /^https?:\/\//i.test(assets[key])
        );
        return hasFile && (hasFormat || hasAbsoluteFile);
    }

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
            ...getStoreItemImageUrls(koreanItem, appId),
            ...getStoreItemImageUrls(englishItem, appId)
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
            return !hasValidKoreanMetadataName(item, appId) || !hasStoreImageAssets(item);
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

    function getGameImageCandidates(appId, metadata) {
        const candidates = [];
        const add = value => {
            if (typeof value === 'string' && /^https:\/\//i.test(value) && !candidates.includes(value)) {
                candidates.push(value);
            }
        };
        if (metadata && Array.isArray(metadata.header_image_candidates)) {
            metadata.header_image_candidates.forEach(add);
        }
        add(metadata && metadata.header_image);
        add(metadata && metadata.header_image_fallback);
        // 캐시에 이미지 에셋이 없더라도 기존 Steam CDN의 기본 이미지 경로를 최종 시도합니다.
        getStoreItemImageUrls(null, appId, true).forEach(add);
        return candidates;
    }

    // 이미지 요청을 자체 큐로 관리합니다.
    // Steam 페이지의 내부 스크롤 영역에서 loading="lazy"가 10개 이후 실행되지 않는 현상을 피하고,
    // 동시 요청 수를 제한해 브라우저 연결 슬롯이 한꺼번에 소진되지 않도록 합니다.
    const crackedImageLoadQueue = [];
    let activeCrackedImageLoads = 0;
    const MAX_CONCURRENT_CRACKED_IMAGE_LOADS = 4;

    function pumpCrackedImageLoadQueue() {
        while (activeCrackedImageLoads < MAX_CONCURRENT_CRACKED_IMAGE_LOADS && crackedImageLoadQueue.length) {
            const state = crackedImageLoadQueue.shift();
            if (!state || state.cancelled || state.image._crackedImageLoaderState !== state) continue;
            state.slotHeld = true;
            activeCrackedImageLoads++;
            loadNextCrackedImageCandidate(state);
        }
    }

    function releaseCrackedImageSlot(state, pumpAfterRelease = true) {
        if (!state || !state.slotHeld) return;
        state.slotHeld = false;
        activeCrackedImageLoads = Math.max(0, activeCrackedImageLoads - 1);
        if (pumpAfterRelease) pumpCrackedImageLoadQueue();
    }

    function clearCrackedImageTimeout(state) {
        if (state && state.timeoutId !== null) {
            window.clearTimeout(state.timeoutId);
            state.timeoutId = null;
        }
    }

    function cancelCrackedImageLoad(state, pumpAfterRelease = true) {
        if (!state) return;
        state.cancelled = true;
        clearCrackedImageTimeout(state);

        const queuedIndex = crackedImageLoadQueue.indexOf(state);
        if (queuedIndex !== -1) crackedImageLoadQueue.splice(queuedIndex, 1);
        releaseCrackedImageSlot(state, pumpAfterRelease);
    }

    function cancelCrackedPageImageLoads(page) {
        if (!page) return;
        let cancelledAny = false;
        page.querySelectorAll('.cracked-game-image').forEach(image => {
            const state = image._crackedImageLoaderState;
            if (state) {
                cancelCrackedImageLoad(state, false);
                cancelledAny = true;
            }
            image.onload = null;
            image.onerror = null;
            image.removeAttribute('src');
            image._crackedImageLoaderState = null;
        });
        if (cancelledAny) pumpCrackedImageLoadQueue();
    }

    function finishCrackedImageLoad(state, success) {
        const image = state.image;
        if (image._crackedImageLoaderState !== state || state.cancelled) return;
        clearCrackedImageTimeout(state);
        state.finished = true;
        state.success = !!(success && image.naturalWidth > 0 && image.naturalHeight > 0);
        if (state.success) {
            image.style.display = 'block';
            state.fallback.style.display = 'none';
        } else {
            image.style.display = 'none';
            state.fallback.textContent = state.candidates.length
                ? '이미지 로딩 실패'
                : (getSteamApiKey() ? '이미지 정보 없음' : 'Steam API 키 필요');
            state.fallback.style.display = 'flex';
            if (state.candidates.length) {
                console.warn(`[Cracked Games] 이미지 후보를 모두 불러오지 못했습니다. AppID: ${state.appId}`, state.candidates);
            }
        }
        releaseCrackedImageSlot(state);
    }

    function loadNextCrackedImageCandidate(state) {
        const image = state.image;
        if (state.cancelled || state.finished || image._crackedImageLoaderState !== state) return;
        clearCrackedImageTimeout(state);

        if (state.candidateIndex >= state.candidates.length) {
            finishCrackedImageLoad(state, false);
            return;
        }

        const requestToken = ++state.requestToken;
        const candidate = state.candidates[state.candidateIndex++];
        state.fallback.textContent = '이미지 불러오는 중...';
        state.fallback.style.display = 'flex';
        image.style.display = 'none';
        image.src = candidate;

        state.timeoutId = window.setTimeout(() => {
            if (state.cancelled || image._crackedImageLoaderState !== state || requestToken !== state.requestToken) return;
            state.requestToken++;
            image.removeAttribute('src');
            loadNextCrackedImageCandidate(state);
        }, 6000);
    }

    function setGameCardImage(image, fallback, appId, metadata) {
        const candidates = getGameImageCandidates(appId, metadata || {});
        const candidatesKey = candidates.join('\n');
        const previousState = image._crackedImageLoaderState;

        // 동일한 URL 목록으로 이미 로딩 중이거나 로딩에 성공한 이미지는 다시 요청하지 않습니다.
        if (previousState && !previousState.cancelled && previousState.candidatesKey === candidatesKey &&
            (!previousState.finished || previousState.success || candidates.length === 0)) {
            return;
        }
        if (previousState) cancelCrackedImageLoad(previousState);

        image.onload = null;
        image.onerror = null;
        image.removeAttribute('src');
        image.loading = 'eager';
        image.decoding = 'async';

        const state = {
            image,
            fallback,
            appId,
            candidates,
            candidatesKey,
            candidateIndex: 0,
            requestToken: 0,
            timeoutId: null,
            slotHeld: false,
            cancelled: false,
            finished: false,
            success: false
        };
        image._crackedImageLoaderState = state;

        image.onload = () => {
            if (image._crackedImageLoaderState !== state || state.cancelled) return;
            if (!image.naturalWidth || !image.naturalHeight) {
                loadNextCrackedImageCandidate(state);
                return;
            }
            finishCrackedImageLoad(state, true);
        };
        image.onerror = () => {
            if (image._crackedImageLoaderState !== state || state.cancelled) return;
            loadNextCrackedImageCandidate(state);
        };

        if (!candidates.length) {
            state.finished = true;
            fallback.textContent = getSteamApiKey() ? '이미지 정보 없음' : 'Steam API 키 필요';
            fallback.style.display = 'flex';
            image.style.display = 'none';
            return;
        }

        fallback.textContent = '이미지 불러오는 중...';
        fallback.style.display = 'flex';
        crackedImageLoadQueue.push(state);
        pumpCrackedImageLoadQueue();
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

