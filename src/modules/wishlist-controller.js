// Stateful wishlist orchestration. Dependencies are injected by the runtime composition root.
export function createWishlistController({
    window,
    document,
    MutationObserver,
    createWishlistState,
    getWishlistRows,
    getWishlistAppId,
    getWishlistNativeInfo,
    findNativeWishlistRemoveControl,
    gameMetadataCache,
    getSafeGameName,
    fetchMetadataBatch,
    isMetadataFresh,
    delay,
    steamMetadataBatchSize
}) {
    const STEAM_METADATA_BATCH_SIZE = steamMetadataBatchSize;
const WISHLIST_GRID_ROOT_ID = 'sbe-wishlist-grid-root';
    let wishlistGridObserver = null;
    let wishlistGridRenderTimer = null;
    let wishlistGridBusy = false;
    let wishlistClickHandlerInstalled = false;
    let wishlistSearchListenersInstalled = false;
    const {
        sessionAppIds: wishlistSessionAppIds,
        rowsByAppId: wishlistRowsByAppId,
        addedDates: wishlistAddedDates,
        removedAppIds: wishlistRemovedAppIds,
        busyAppIds: wishlistBusyAppIds,
        movieCache: wishlistMovieCache
    } = createWishlistState();

    function isWishlistPage() {
        return window.location.pathname.startsWith('/wishlist/');
    }

    function getWishlistVideoUrl(appId) {
        const id = String(appId);
        const cached = wishlistMovieCache.get(id);
        if (cached) return cached;

        const request = (async () => {
            let metadata = gameMetadataCache[id] || {};
            if (!metadata.microtrailer_url) {
                await fetchMetadataBatch([id]);
                metadata = gameMetadataCache[id] || {};
            }
            return typeof metadata.microtrailer_url === 'string' ? metadata.microtrailer_url : '';
        })().catch(error => {
            wishlistMovieCache.delete(id);
            throw error;
        });
        wishlistMovieCache.set(id, request);
        return request;
    }

    function updateWishlistToggleButton(button, appId) {
        const removed = wishlistRemovedAppIds.has(String(appId));
        button.textContent = removed ? '다시 찜' : '찜 해제';
        button.classList.toggle('is-removed', removed);
        button.setAttribute('aria-pressed', removed ? 'false' : 'true');
        button.setAttribute('aria-label', removed ? '찜 목록에 다시 추가' : '찜 목록에서 해제');
    }

    const PENDING_NATIVE_WISHLIST_ADD_KEY = 'sbePendingNativeWishlistAdd';

    function consumePendingNativeWishlistAdd() {
        if (!/^\/app\/\d+\/?$/.test(window.location.pathname)) return;
        let pending;
        try {
            pending = JSON.parse(window.sessionStorage.getItem(PENDING_NATIVE_WISHLIST_ADD_KEY) || 'null');
        } catch (error) {
            window.sessionStorage.removeItem(PENDING_NATIVE_WISHLIST_ADD_KEY);
            return;
        }
        const appId = window.location.pathname.match(/^\/app\/(\d+)/)?.[1];
        if (!pending || String(pending.appId) !== String(appId) || Number(pending.expiresAt) < Date.now()) return;
        window.sessionStorage.removeItem(PENDING_NATIVE_WISHLIST_ADD_KEY);

        const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        let attempts = 0;
        const tryNativeAdd = () => {
            const nativeButton = document.querySelector('#add_to_wishlist_area > a, #add_to_wishlist_area button');
            const nativeAddFunction = typeof pageWindow.AddToWishlist === 'function';
            if (nativeButton && (nativeAddFunction || nativeButton.hasAttribute('onclick'))) {
                console.info('[Steam Bokdol Enhancer] Steam 기본 찜 추가 버튼 실행:', { appId });
                nativeButton.click();
                return;
            }
            if (++attempts < 100) window.setTimeout(tryNativeAdd, 100);
            else console.warn('[Steam Bokdol Enhancer] Steam 기본 찜 추가 버튼을 찾지 못했습니다:', { appId });
        };
        window.setTimeout(tryNativeAdd, 100);
    }

    async function toggleWishlistState(appId, button) {
        const id = String(appId);
        if (wishlistBusyAppIds.has(id)) return;
        wishlistBusyAppIds.add(id);
        button.disabled = true;
        button.classList.add('is-loading');
        button.classList.remove('is-error');
        const action = wishlistRemovedAppIds.has(id) ? 'add' : 'remove';
        console.info('[Steam Bokdol Enhancer] Steam 기본 찜 버튼 위임:', { appId: id, action });

        try {
            if (action === 'remove') {
                const row = wishlistRowsByAppId.get(id);
                const nativeButton = findNativeWishlistRemoveControl(row);
                if (!nativeButton) {
                    throw new Error('Steam 기본 삭제 버튼을 찾지 못했습니다. Steam 원본 찜 목록이 로드된 뒤 다시 시도하세요.');
                }

                // 커스텀 카드 상태를 먼저 갱신하고 Steam 원본 삭제 버튼의 클릭 로직을 그대로 실행합니다.
                wishlistRemovedAppIds.add(id);
                updateWishlistToggleButton(button, id);
                button.title = 'Steam 기본 삭제 버튼을 실행했습니다.';
                // 찜 해제 직후 커스텀 카드도 즉시 제거하고, 같은 페이지의 재렌더링에서도 다시 나타나지 않게 합니다.
                wishlistSessionAppIds.delete(id);
                document.querySelector(`.sbe-wishlist-card[data-app-id="${id}"]`)?.remove();
                nativeButton.click();
                console.info('[Steam Bokdol Enhancer] Steam 기본 삭제 버튼 클릭 완료:', { appId: id });
            } else {
                window.sessionStorage.setItem(PENDING_NATIVE_WISHLIST_ADD_KEY, JSON.stringify({
                    appId: id,
                    expiresAt: Date.now() + 15000
                }));
                window.location.assign('/app/' + encodeURIComponent(id) + '/');
            }
        } catch (error) {
            if (action === 'remove') wishlistRemovedAppIds.delete(id);
            console.error('[Steam Bokdol Enhancer] Steam 기본 찜 버튼 실행 실패:', { appId: id, action, error });
            button.classList.add('is-error');
            button.textContent = '실행 실패';
            button.title = error.message || 'Steam 기본 찜 버튼 실행에 실패했습니다.';
        } finally {
            wishlistBusyAppIds.delete(id);
            button.disabled = false;
            button.classList.remove('is-loading');
        }
    }

    function createWishlistGameCard(appId, row) {
        const id = String(appId);
        const metadata = gameMetadataCache[id] || {};
        if (row) {
            wishlistRowsByAppId.set(id, row);
            const nativeInfo = getWishlistNativeInfo(row);
            if (nativeInfo.addedDate) wishlistAddedDates.set(id, nativeInfo.addedDate);
        }
        const card = document.createElement('article');
        card.className = 'sbe-wishlist-card';
        card.dataset.appId = id;
        card.classList.toggle('is-removed', wishlistRemovedAppIds.has(id));

        const link = document.createElement('a');
        link.className = 'sbe-wishlist-card-link';
        link.href = `/app/${encodeURIComponent(id)}/`;
        const gameName = getSafeGameName(metadata, id, false) || 'Steam API 정보 불러오는 중';
        link.setAttribute('aria-label', gameName);

        const imageWrap = document.createElement('div');
        imageWrap.className = 'sbe-wishlist-card-image-wrap';
        const image = document.createElement('img');
        image.className = 'sbe-wishlist-card-image';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.alt = gameName;
        image.src = metadata.header_image || metadata.header_image_fallback || '';
        imageWrap.appendChild(image);

        let previewVideo = null;
        let pointerInside = false;
        const startPreview = async () => {
            if (previewVideo || !imageWrap.isConnected) return;
            try {
                const videoUrl = await getWishlistVideoUrl(id);
                if (!videoUrl || !pointerInside || !imageWrap.isConnected) return;
                previewVideo = document.createElement('video');
                previewVideo.className = 'sbe-wishlist-card-preview';
                // Prevent Chromium/Edge from injecting its hover PiP overlay on this decorative preview.
                previewVideo.disablePictureInPicture = true;
                previewVideo.setAttribute('disablepictureinpicture', '');
                previewVideo.disableRemotePlayback = true;
                previewVideo.setAttribute('disableremoteplayback', '');
                previewVideo.muted = true;
                previewVideo.loop = true;
                previewVideo.autoplay = true;
                previewVideo.playsInline = true;
                previewVideo.preload = 'none';
                previewVideo.src = videoUrl;
                imageWrap.appendChild(previewVideo);
                const playback = previewVideo.play();
                if (playback && typeof playback.catch === 'function') playback.catch(() => {});
            } catch (error) {
                console.warn('[Steam Bokdol Enhancer] 찜 목록 영상 미리보기 조회 실패:', error);
            }
        };
        imageWrap.addEventListener('pointerenter', () => {
            pointerInside = true;
            startPreview();
        });
        imageWrap.addEventListener('pointerleave', () => {
            pointerInside = false;
            if (previewVideo) {
                previewVideo.pause();
                try { previewVideo.currentTime = 0; } catch (error) { /* metadata may not be ready */ }
                previewVideo.remove();
                previewVideo = null;
            }
        });
        link.appendChild(imageWrap);

        const body = document.createElement('div');
        body.className = 'sbe-wishlist-card-body';

        const name = document.createElement('a');
        name.className = 'sbe-wishlist-card-name';
        name.href = link.href;
        name.textContent = gameName;

        const priceLine = document.createElement('div');
        priceLine.className = 'sbe-wishlist-card-price-line';
        const price = document.createElement('span');
        price.className = 'sbe-wishlist-card-price';
        const originalPrice = document.createElement('span');
        originalPrice.className = 'sbe-wishlist-card-original-price';
        if (metadata.is_free) {
            price.textContent = '무료';
        } else if (typeof metadata.final_formatted === 'string' && metadata.final_formatted.trim()) {
            price.textContent = metadata.final_formatted.trim();
            if (Number(metadata.discount_percent) > 0 && metadata.initial_formatted) {
                price.classList.add('discounted');
                originalPrice.textContent = metadata.initial_formatted;
            }
        } else {
            price.textContent = '가격 정보 없음';
            price.classList.add('unknown');
        }
        priceLine.append(originalPrice, price);

        const review = document.createElement('div');
        review.className = 'sbe-wishlist-card-review';
        const percent = Number(metadata.review_percent_positive);
        const reviewCount = Number(metadata.review_count);
        if (Number.isFinite(percent) && Number.isFinite(reviewCount) && reviewCount > 0) {
            review.textContent = `평가 ${percent}% 긍정 · ${reviewCount.toLocaleString('ko-KR')}개`;
            review.classList.add(percent >= 80 ? 'positive' : percent >= 60 ? 'mixed' : 'negative');
        } else {
            review.textContent = '평가 정보 없음';
        }

        const tags = document.createElement('div');
        tags.className = 'sbe-wishlist-card-tags';
        const metadataTags = Array.isArray(metadata.tags) ? metadata.tags.map(tag => tag.name || tag.englishName || '') : [];
        metadataTags.slice(0, 5).forEach(tag => {
            const label = String(tag || '').trim();
            if (!label) return;
            const chip = document.createElement('span');
            chip.textContent = label;
            tags.appendChild(chip);
        });
        if (!tags.childElementCount) {
            const empty = document.createElement('span');
            empty.className = 'is-empty';
            empty.textContent = '태그 정보 없음';
            tags.appendChild(empty);
        }

        const footer = document.createElement('div');
        footer.className = 'sbe-wishlist-card-footer';
        const addedDate = document.createElement('span');
        addedDate.className = 'sbe-wishlist-card-added-date';
        addedDate.textContent = wishlistAddedDates.get(id) || '찜한 날짜 정보 없음';

        const toggleButton = document.createElement('button');
        toggleButton.type = 'button';
        toggleButton.className = 'sbe-wishlist-toggle';
        updateWishlistToggleButton(toggleButton, id);
        toggleButton.disabled = wishlistBusyAppIds.has(id);
        toggleButton.dataset.wishlistToggle = id;
        toggleButton.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            if (toggleButton.disabled) return;
            console.info('[Steam Bokdol Enhancer] 찜 버튼 click 이벤트 수신:', id);
            toggleWishlistState(id, toggleButton);
        });
        footer.append(addedDate, toggleButton);
        body.append(name, priceLine, review, tags, footer);
        card.append(link, body);
        return card;
    }

    function updateWishlistGridCard(appId, row) {
        const root = document.getElementById(WISHLIST_GRID_ROOT_ID);
        if (!root) return;
        const previous = root.querySelector(`.sbe-wishlist-card[data-app-id="${appId}"]`);
        const next = createWishlistGameCard(appId, row || wishlistRowsByAppId.get(String(appId)) || null);
        if (previous) previous.replaceWith(next);
        else root.querySelector('.sbe-wishlist-grid')?.appendChild(next);
    }

    async function loadWishlistMetadata(appIds, renderToken) {
        const missing = appIds.filter(appId => !isMetadataFresh(gameMetadataCache[appId]));
        for (let index = 0; index < missing.length; index += STEAM_METADATA_BATCH_SIZE) {
            if (!isWishlistPage() || renderToken !== wishlistGridRenderToken) return;
            const batch = missing.slice(index, index + STEAM_METADATA_BATCH_SIZE);
            try {
                const updated = await fetchMetadataBatch(batch);
                if (!isWishlistPage() || renderToken !== wishlistGridRenderToken) return;
                updated.forEach(appId => updateWishlistGridCard(String(appId), wishlistRowsByAppId.get(String(appId)) || null));
            } catch (error) {
                console.warn('[Steam Bokdol Enhancer] 찜 목록 메타데이터 조회 실패:', error);
            }
            await delay(250);
        }
    }

    let wishlistGridRenderToken = 0;
    function renderWishlistGrid() {
        if (!isWishlistPage() || !document.body || wishlistGridBusy) return;
        const rows = getWishlistRows();
        rows.forEach(row => {
            const appId = getWishlistAppId(row);
            if (!appId) return;
            wishlistSessionAppIds.add(appId);
            wishlistRowsByAppId.set(appId, row);
            const addedDate = getWishlistNativeInfo(row).addedDate;
            if (addedDate) wishlistAddedDates.set(appId, addedDate);
        });
        if (!wishlistSessionAppIds.size) {
            document.getElementById(WISHLIST_GRID_ROOT_ID)?.remove();
            document.querySelector('[data-rfd-droppable-id="droppable"]')?.classList.remove('sbe-wishlist-native-hidden');
            return;
        }
        wishlistGridBusy = true;
        try {
            const modernRows = rows.filter(row => row.matches('[data-rfd-draggable-id^="WishlistItem-"]'));
            const droppable = modernRows.length ? modernRows[0].closest('[data-rfd-droppable-id="droppable"]') :
                document.querySelector('[data-rfd-droppable-id="droppable"]');
            const anchor = droppable || rows[0] || document.getElementById(WISHLIST_GRID_ROOT_ID);
            const host = anchor?.parentElement;
            if (!host) return;

            let root = document.getElementById(WISHLIST_GRID_ROOT_ID);
            if (!root) {
                root = document.createElement('section');
                root.id = WISHLIST_GRID_ROOT_ID;
                root.innerHTML = '<div class="sbe-wishlist-grid"></div>';
            }
            if (root.parentElement !== host || (anchor !== root && root.nextElementSibling !== anchor)) host.insertBefore(root, anchor);

            const grid = root.querySelector('.sbe-wishlist-grid');
            const searchInput = getWishlistSearchInput(document);
            const searchActive = typeof searchInput?.value === 'string' && searchInput.value.trim().length > 0;
            // Steam removes the React droppable list entirely when a search has no matches.
            // In that state, the explicit empty-result panel is authoritative: never fall
            // back to the session's unfiltered wishlist IDs.
            const searchHasNoResults = searchActive && hasWishlistSearchNoResults(document);
            // Steam's native sort controls reorder the original rows. Mirror that DOM order
            // instead of the order in which app IDs were first discovered during this session.
            const nativeSortedAppIds = rows.map(getWishlistAppId).filter(Boolean);
            const orderedWishlistAppIds = [
                ...nativeSortedAppIds,
                ...[...wishlistSessionAppIds].filter(appId => !nativeSortedAppIds.includes(appId))
            ];
            const matchingAppIds = searchActive
                ? (searchHasNoResults ? [] : getWishlistSearchResultAppIds(rows, getWishlistAppId, row =>
                    isWishlistRowVisible(row, window.getComputedStyle?.bind(window))))
                : orderedWishlistAppIds;
            const appIds = matchingAppIds.filter(appId => !wishlistRemovedAppIds.has(appId));
            const existing = new Map(Array.from(grid.querySelectorAll('.sbe-wishlist-card')).map(card => [card.dataset.appId, card]));
            appIds.forEach(appId => {
                const current = existing.get(appId);
                const card = current || createWishlistGameCard(appId, wishlistRowsByAppId.get(appId) || null);
                if (current && current.dataset.metadataVersion !== String(gameMetadataCache[appId]?.cachedAt || 0)) {
                    current.dataset.metadataVersion = String(gameMetadataCache[appId]?.cachedAt || 0);
                }
                // appendChild restores each card to Steam's original wishlist order
                // after a filtered search has temporarily removed preceding cards.
                grid.appendChild(card);
                existing.delete(appId);
            });
            existing.forEach(card => card.remove());

            hideNativeWishlistList(droppable, rows);
            const token = ++wishlistGridRenderToken;
            loadWishlistMetadata(appIds, token);
        } finally {
            wishlistGridBusy = false;
        }
    }

    function hideNativeWishlistList(droppable = document.querySelector('[data-rfd-droppable-id="droppable"]'), rows = getWishlistRows()) {
        if (droppable) {
            droppable.classList.add('sbe-wishlist-native-hidden');
            return;
        }
        rows.forEach(row => row.classList.add('sbe-wishlist-native-hidden'));
    }

    function scheduleWishlistGridRender(delayMs = 180) {
        if (!isWishlistPage()) return;
        if (wishlistGridRenderTimer !== null) window.clearTimeout(wishlistGridRenderTimer);
        wishlistGridRenderTimer = window.setTimeout(() => {
            wishlistGridRenderTimer = null;
            renderWishlistGrid();
        }, delayMs);
    }

    function installWishlistSearchListeners() {
        if (wishlistSearchListenersInstalled || typeof document.addEventListener !== 'function') return;
        const handleSearchEvent = event => {
            const searchInput = getWishlistSearchInput(document);
            if (!searchInput || event.target !== searchInput) return;
            // Steam owns the matching rules. Wait for its input/IME handler to update native rows.
            scheduleWishlistGridRender(260);
        };
        ['input', 'change', 'compositionstart', 'compositionupdate', 'compositionend'].forEach(eventName => {
            document.addEventListener(eventName, handleSearchEvent, true);
        });
        wishlistSearchListenersInstalled = true;
    }

    function initWishlistGrid() {
        if (!isWishlistPage()) return;
        installWishlistSearchListeners();
        renderWishlistGrid();
        if (wishlistGridObserver) wishlistGridObserver.disconnect();
        wishlistGridObserver = new MutationObserver(records => {
            const selector = '[data-rfd-draggable-id^="WishlistItem-"], [data-rfd-droppable-id="droppable"], .as-note[data-appid], .wishlist_row, .uTozs1Q00-o-';
            const rowSelector = '[data-rfd-draggable-id^="WishlistItem-"], #wishlist_ctn .wishlist_row';
            const hasWishlistItems = records.some(record => {
                if (record.type === 'attributes') {
                    const target = record.target;
                    if (target.matches?.('[data-rfd-droppable-id="droppable"]')) {
                        return !target.classList?.contains('sbe-wishlist-native-hidden');
                    }
                    return !!(target.matches?.(rowSelector) || target.closest?.(rowSelector));
                }
                return [...record.addedNodes, ...record.removedNodes].some(node =>
                    node.nodeType === 1 && (node.matches?.(selector) || node.querySelector?.(selector))
                );
            });
            if (hasWishlistItems) {
                // A React refresh can replace the hidden native list. Hide it synchronously in this observer.
                hideNativeWishlistList();
                scheduleWishlistGridRender(120);
            }
        });
        wishlistGridObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'style', 'hidden', 'aria-hidden']
        });
    }
    return Object.freeze({
        isWishlistPage,
        consumePendingNativeWishlistAdd,
        initWishlistGrid,
        renderWishlistGrid,
        scheduleWishlistGridRender
    });
}

export function getWishlistSearchInput(document) {
    // Steam's current wishlist search field has a stable, page-specific class.
    const nativeSearchInput = document?.querySelector?.('input.QoJP0e0vzFA-');
    if (nativeSearchInput) return nativeSearchInput;
    const inputs = Array.from(document?.querySelectorAll?.('input') || []);
    return inputs.find(input => {
        const attributes = [
            input.id,
            input.name,
            input.className,
            input.placeholder,
            input.getAttribute?.('aria-label'),
            input.getAttribute?.('title')
        ].map(value => String(value || '')).join(' ').toLowerCase();
        if (/store_nav_search|global_header/.test(attributes)) return false;
        if (input.closest?.('#global_header, #store_nav_search_form, #store_nav_search')) return false;
        return input.type === 'search' || /wishlist|wish_list|찜|search|검색/.test(attributes);
    }) || null;
}

export function isWishlistRowVisible(row, getComputedStyle) {
    if (!row) return false;

    // Steam may hide a filtered item through an ancestor while leaving the
    // draggable row's own computed style unchanged. Inspect every ancestor,
    // except the native-list wrapper hidden by this userscript itself.
    for (let current = row; current; current = current.parentElement) {
        if (current.classList?.contains('sbe-wishlist-native-hidden')) continue;
        if (current.hidden || current.getAttribute?.('aria-hidden') === 'true') return false;

        const inlineStyle = current.style || {};
        if (inlineStyle.display === 'none' || inlineStyle.visibility === 'hidden') return false;

        if (typeof getComputedStyle === 'function') {
            try {
                const computedStyle = getComputedStyle(current);
                if (computedStyle?.display === 'none' || computedStyle?.visibility === 'hidden') return false;
            } catch {
                // Detached nodes and cross-realm style lookups must not break rendering.
            }
        }
    }
    return true;
}

export function hasWishlistSearchNoResults(document) {
    const emptyState = document?.querySelector?.('.uTozs1Q00-o-');
    if (!emptyState) return false;
    const heading = emptyState.querySelector?.('h3')?.textContent || emptyState.textContent || '';
    return /일치하는 제품이 없습니다|no matching products/i.test(String(heading));
}

export function getWishlistSearchResultAppIds(rows, getAppId, isVisible) {
    const appIds = new Set();
    for (const row of rows || []) {
        if (!isVisible(row)) continue;
        const appId = getAppId(row);
        if (appId) appIds.add(String(appId));
    }
    return [...appIds];
}
