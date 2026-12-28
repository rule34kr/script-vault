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


    // Public boundary for metadata and library UI. Internal queue state remains private to this component.
    const ImageLoader = Object.freeze({
        getStoreItemImageUrls,
        hasStoreImageAssets,
        getGameImageCandidates,
        setGameCardImage,
        cancelCrackedPageImageLoads
    });
