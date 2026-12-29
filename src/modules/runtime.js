// All stateful Steam-page behavior runs in one ESM-owned lexical scope.
// Pure helpers are imported by src/main.js and bundled into the same userscript IIFE.
export function startRuntime() {


    installStyles(GM_addStyle);


    if (window.location.href.includes('/app/')) {
        document.body.classList.add('app_details_page');
    }

    let highlightedGames = GM_getValue("highlightedGames", {});
    const GAME_ADDED_AT_STORAGE_KEY = 'crackedGameAddedAt';
    const BACKUP_ADDED_AT_PROPERTY = '__crackedGameAddedAt';
    const BACKUP_CUSTOM_NAMES_PROPERTY = '__crackedGameCustomNames';
    let gameAddedAt = GM_getValue(GAME_ADDED_AT_STORAGE_KEY, {});
    if (!gameAddedAt || typeof gameAddedAt !== 'object' || Array.isArray(gameAddedAt)) {
        gameAddedAt = {};
    } else {
        Object.keys(gameAddedAt).forEach(appId => {
            const timestamp = Number(gameAddedAt[appId]);
            if (!/^\d+$/.test(String(appId)) || !Number.isFinite(timestamp) || timestamp <= 0) {
                delete gameAddedAt[appId];
            } else {
                gameAddedAt[appId] = Math.floor(timestamp);
            }
        });
    }
    // 구버전 스크립트가 메타데이터 필드를 highlightedGames 안에 남겼더라도 날짜를 회수합니다.
    const legacyEmbeddedAddedAt = highlightedGames && highlightedGames[BACKUP_ADDED_AT_PROPERTY];
    if (legacyEmbeddedAddedAt && typeof legacyEmbeddedAddedAt === 'object' && !Array.isArray(legacyEmbeddedAddedAt)) {
        Object.keys(legacyEmbeddedAddedAt).forEach(appId => {
            const timestamp = Number(legacyEmbeddedAddedAt[appId]);
            if (/^\d+$/.test(String(appId)) && Number.isFinite(timestamp) && timestamp > 0 && !(Number(gameAddedAt[appId]) > 0)) {
                gameAddedAt[appId] = Math.floor(timestamp);
            }
        });
        delete highlightedGames[BACKUP_ADDED_AT_PROPERTY];
        GM_setValue('highlightedGames', highlightedGames);
    }
    const PENDING_UNMARK_STORAGE_KEY = 'pendingCrackedGameUnmarks';
    const storedPendingUnmarks = GM_getValue(PENDING_UNMARK_STORAGE_KEY, {});
    let pendingUnmarkGames = {};
    if (storedPendingUnmarks && typeof storedPendingUnmarks === 'object' && !Array.isArray(storedPendingUnmarks)) {
        Object.keys(storedPendingUnmarks).forEach(appId => {
            if (/^\d+$/.test(String(appId)) && !!storedPendingUnmarks[appId] && !!highlightedGames[appId]) {
                pendingUnmarkGames[String(appId)] = true;
            }
        });
    }

    // 이전 페이지 세션에서 '정돌'로 전환 대기 중이던 게임은 새 페이지 로드 시 실제 체크 해제합니다.
    if (Object.keys(pendingUnmarkGames).length) {
        Object.keys(pendingUnmarkGames).forEach(appId => {
            delete highlightedGames[appId];
            delete gameAddedAt[appId];
        });
        GM_setValue('highlightedGames', highlightedGames);
        GM_setValue(GAME_ADDED_AT_STORAGE_KEY, gameAddedAt);
        pendingUnmarkGames = {};
    }
    GM_setValue(PENDING_UNMARK_STORAGE_KEY, pendingUnmarkGames);

    // v5.23 이하 데이터에는 추가 시각이 없으므로, 기존 게임 전체에 동일한 마이그레이션 시각을 부여합니다.
    const currentMarkedIds = Object.keys(highlightedGames || {}).filter(appId =>
        /^\d+$/.test(String(appId)) && !!highlightedGames[appId]
    );
    const currentMarkedIdSet = new Set(currentMarkedIds);
    let addedAtStorageChanged = false;
    Object.keys(gameAddedAt).forEach(appId => {
        if (!currentMarkedIdSet.has(appId)) {
            delete gameAddedAt[appId];
            addedAtStorageChanged = true;
        }
    });
    const legacyIdsWithoutTimestamp = currentMarkedIds.filter(appId => !(Number(gameAddedAt[appId]) > 0));
    if (legacyIdsWithoutTimestamp.length) {
        const commonMigrationTimestamp = Date.now();
        legacyIdsWithoutTimestamp.forEach(appId => {
            gameAddedAt[appId] = commonMigrationTimestamp;
        });
        addedAtStorageChanged = true;
    }
    if (addedAtStorageChanged) GM_setValue(GAME_ADDED_AT_STORAGE_KEY, gameAddedAt);

    function persistGameAddedAt() {
        GM_setValue(GAME_ADDED_AT_STORAGE_KEY, gameAddedAt);
    }

    const BACKUP_FILE_NAME = "steam_highlighted_games.json";
    const AUTO_BACKUP_INTERVAL = 6 * 60 * 60 * 1000; // 6시간
    const CRACKED_PAGE_HASH = '#cracked-games';
    const CRACKED_PAGE_URL = `${window.location.origin}/${CRACKED_PAGE_HASH}`;
    let autoBackupInProgress = false;
    let crackedPageRenderToken = 0;
    const STEAM_API_KEY_STORAGE_KEY = 'steamWebApiKey';
    const STEAM_METADATA_CACHE_KEY = 'steamBrowseMetadataCache';
    const CUSTOM_GAME_NAMES_STORAGE_KEY = 'crackedGameCustomNames';
    const STEAM_METADATA_CACHE_VERSION = 6;
    const STEAM_METADATA_CACHE_TTL = 6 * 60 * 60 * 1000;
    const STEAM_METADATA_BATCH_SIZE = 20;
    const STEAM_TAG_NAME_CACHE_KEY = 'steamStoreTagNameCache';
    const CRACKED_VIEW_SETTINGS_KEY = 'crackedGamesViewSettings';
    const STEAM_TAGS_PER_GAME = 20;
    const STEAM_TAG_LOOKUP_BATCH_SIZE = 100;
    const CRACKED_TAG_CLOUD_LIMIT = 20;
    const GENRE_TAG_ALIASES = Object.freeze([
        { label: '액션', aliases: ['action', '액션'] },
        { label: '어드벤처', aliases: ['adventure', '어드벤처'] },
        { label: 'RPG', aliases: ['rpg', 'role-playing', 'role playing', '롤플레잉', '롤 플레잉'] },
        { label: '전략', aliases: ['strategy', '전략'] },
        { label: '시뮬레이션', aliases: ['simulation', '시뮬레이션'] },
        { label: '캐주얼', aliases: ['casual', '캐주얼'] },
        { label: '인디', aliases: ['indie', '인디'] },
        { label: '스포츠', aliases: ['sports', 'sport', '스포츠'] },
        { label: '레이싱', aliases: ['racing', '레이싱'] },
        { label: '대규모 멀티플레이어', aliases: ['massively multiplayer', 'mmo', '대규모 멀티플레이어'] }
    ]);
    const STORE_ITEM_IMAGE_ASSET_KEYS = Object.freeze([
        'header',
        'main_capsule',
        'header_image',
        'page_background',
        'library_hero',
        'small_capsule',
        'library_capsule',
        'capsule'
    ]);
    const STORE_IMAGE_CDN_HOSTS = Object.freeze([
        'https://shared.fastly.steamstatic.com/store_item_assets/',
        'https://shared.akamai.steamstatic.com/store_item_assets/',
        'https://shared.cloudflare.steamstatic.com/store_item_assets/'
    ]);
    const LEGACY_IMAGE_FILES = Object.freeze(['header.jpg', 'capsule_616x353.jpg', 'capsule_231x87.jpg']);
    const LEGACY_IMAGE_CDN_HOSTS = Object.freeze([
        'https://cdn.akamai.steamstatic.com/steam/apps/',
        'https://cdn.cloudflare.steamstatic.com/steam/apps/',
        'https://steamcdn-a.akamaihd.net/steam/apps/'
    ]);
    const SCRIPT_OWNED_MUTATION_SELECTOR = '#cracked_games_page, #cracked_backup_overlay, #cracked_highlighter_nav, .highlight-check-btn, #manual_buy_btn';
    const HIGHLIGHT_APPLY_DEBOUNCE_MS = 200;
    let gameMetadataCache = GM_getValue(STEAM_METADATA_CACHE_KEY, {});
    if (!gameMetadataCache || typeof gameMetadataCache !== 'object' || Array.isArray(gameMetadataCache)) {
        gameMetadataCache = {};
    }

    // 사용자 지정 게임명은 API 메타데이터 캐시와 분리해 보관합니다.
    let customGameNames = GM_getValue(CUSTOM_GAME_NAMES_STORAGE_KEY, {});
    if (!customGameNames || typeof customGameNames !== 'object' || Array.isArray(customGameNames)) {
        customGameNames = {};
    }
    let customGameNamesChanged = false;
    Object.keys(customGameNames).forEach(appId => {
        const name = customGameNames[appId];
        if (!/^\d+$/.test(String(appId)) || typeof name !== 'string' || !name.trim()) {
            delete customGameNames[appId];
            customGameNamesChanged = true;
        } else if (name !== name.trim()) {
            customGameNames[appId] = name.trim();
            customGameNamesChanged = true;
        }
    });

    // v5.26 이하에서 메타데이터 캐시에 저장했던 사용자 지정 게임명을 한 번만 이전합니다.
    Object.keys(gameMetadataCache).forEach(appId => {
        const metadata = gameMetadataCache[appId];
        if (!metadata || typeof metadata !== 'object' || !Object.prototype.hasOwnProperty.call(metadata, 'customName')) return;
        if (!Object.prototype.hasOwnProperty.call(customGameNames, appId) &&
            typeof metadata.customName === 'string' && metadata.customName.trim()) {
            customGameNames[appId] = metadata.customName.trim();
            customGameNamesChanged = true;
        }
        const nextMetadata = { ...metadata };
        delete nextMetadata.customName;
        gameMetadataCache[appId] = nextMetadata;
        customGameNamesChanged = true;
    });
    if (customGameNamesChanged) {
        GM_setValue(CUSTOM_GAME_NAMES_STORAGE_KEY, customGameNames);
        GM_setValue(STEAM_METADATA_CACHE_KEY, gameMetadataCache);
    }

    function persistCustomGameNames() {
        GM_setValue(CUSTOM_GAME_NAMES_STORAGE_KEY, customGameNames);
    }

    let steamMetadataStatus = '';
    let steamTagNameCache = GM_getValue(STEAM_TAG_NAME_CACHE_KEY, {});
    if (!steamTagNameCache || typeof steamTagNameCache !== 'object' || Array.isArray(steamTagNameCache)) {
        steamTagNameCache = {};
    }
    const storedCrackedViewSettingsRaw = GM_getValue(CRACKED_VIEW_SETTINGS_KEY, {});
    const storedCrackedViewSettings = storedCrackedViewSettingsRaw &&
        typeof storedCrackedViewSettingsRaw === 'object' && !Array.isArray(storedCrackedViewSettingsRaw)
        ? storedCrackedViewSettingsRaw : {};    let crackedViewState = {
        query: typeof storedCrackedViewSettings.query === 'string' ? storedCrackedViewSettings.query : '',
        sort: ['added-desc', 'added-asc', 'name-asc', 'name-desc', 'price-asc', 'price-desc', 'discount-desc', 'release-desc', 'release-asc', 'rating-desc'].includes(storedCrackedViewSettings.sort) &&
            (storedCrackedViewSettings.sort !== 'name-asc' || Number(storedCrackedViewSettings.sortVersion) >= 2)
            ? storedCrackedViewSettings.sort : 'added-desc',
        price: ['all', 'discounted', 'free', 'paid', 'unknown'].includes(storedCrackedViewSettings.price)
            ? storedCrackedViewSettings.price : 'all',
        genre: typeof storedCrackedViewSettings.genre === 'string' ? storedCrackedViewSettings.genre : 'all',
        franchise: typeof storedCrackedViewSettings.franchise === 'string' ? storedCrackedViewSettings.franchise : 'all',
        developer: typeof storedCrackedViewSettings.developer === 'string' ? storedCrackedViewSettings.developer : 'all',
        platform: ['all', 'windows', 'mac', 'linux'].includes(storedCrackedViewSettings.platform)
            ? storedCrackedViewSettings.platform : 'all',
        selectedTags: Array.isArray(storedCrackedViewSettings.selectedTags)
            ? storedCrackedViewSettings.selectedTags.map(String).slice(0, 20) : [],
        groupByFranchise: !!storedCrackedViewSettings.groupByFranchise,
        showAllTags: !!storedCrackedViewSettings.showAllTags
    };
    let crackedGameCardMap = new Map();

    // Steam 상단 메뉴의 Support 항목 바로 옆에 한국어 '복돌' 메뉴 추가
    // Support 링크의 도메인으로 판별하므로 Steam 사이트 언어와 무관하게 동작합니다.
    function ensureTopNavMenu() {
        const header = document.querySelector('#global_header');
        if (!header) return;

        const navContainer = header.querySelector('.supernav_container') || header;
        const supportLink = Array.from(navContainer.querySelectorAll('a.menuitem[href]')).find(link => {
            try {
                return new URL(link.href, window.location.href).hostname.toLowerCase() === 'help.steampowered.com';
            } catch (e) {
                return false;
            }
        });
        if (!supportLink) return;

        let menuItem = header.querySelector('#cracked_highlighter_nav');
        if (!menuItem) {
            menuItem = document.createElement('a');
            menuItem.id = 'cracked_highlighter_nav';
            menuItem.className = 'menuitem';
            menuItem.href = CRACKED_PAGE_URL;
            menuItem.textContent = '복돌';
            menuItem.addEventListener('click', event => {
                event.preventDefault();
                navigateToCrackedPage();
            });
        }

        // Steam이 헤더를 다시 구성하더라도 Support 바로 뒤에 유지합니다.
        if (menuItem.previousElementSibling !== supportLink) {
            supportLink.insertAdjacentElement('afterend', menuItem);
        }
    }

    const WISHLIST_GRID_ROOT_ID = 'sbe-wishlist-grid-root';
    let wishlistGridObserver = null;
    let wishlistGridRenderTimer = null;
    let wishlistGridBusy = false;
    let wishlistClickHandlerInstalled = false;
    const wishlistSessionAppIds = new Set();
    const wishlistRowsByAppId = new Map();
    const wishlistAddedDates = new Map();
    const wishlistRemovedAppIds = new Set();
    const wishlistBusyAppIds = new Set();
    const wishlistMovieCache = new Map();

    function isWishlistPage() {
        return window.location.pathname.startsWith('/wishlist/');
    }

    function getWishlistRows() {
        const modernRows = Array.from(document.querySelectorAll('[data-rfd-draggable-id^="WishlistItem-"]'))
            .filter(item => item.querySelector('.as-note[data-appid]'));
        if (modernRows.length) return modernRows;
        return Array.from(document.querySelectorAll('#wishlist_ctn .wishlist_row[data-app-id], #wishlist_ctn .wishlist_row[data-appid]'));
    }

    function getWishlistAppId(row) {
        const note = row && row.querySelector('.as-note[data-appid]');
        const value = note?.getAttribute('data-appid')
            || (row && (row.dataset.appId || row.dataset.appid || row.getAttribute('data-app-id') || row.getAttribute('data-appid')));
        return /^\d+$/.test(String(value || '')) ? String(value) : '';
    }

    function getWishlistNativeInfo(row) {
        const addedDateLabel = Array.from(row?.querySelectorAll('*') || [])
            .find(element => element.children.length === 0 && element.textContent.trim().startsWith('찜한 날짜:'));
        return {
            addedDate: addedDateLabel?.textContent.replace('찜한 날짜:', '').trim() || ''
        };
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

    function getWishlistActionContext() {
        const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        const inlineSource = document.documentElement.innerHTML;
        const sessionFromSource = inlineSource.match(/(?:var\s+)?g_sessionID\s*=\s*["']([^"']+)["']/)?.[1] || '';
        const baseFromSource = inlineSource.match(/(?:var\s+)?g_strWishlistBaseURL\s*=\s*["']([^"']+)["']/)?.[1] || '';
        const sessionId = String(
            pageWindow.g_sessionID ||
            window.g_sessionID ||
            document.querySelector('input[name="sessionid"]')?.value ||
            document.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/)?.[1] ||
            sessionFromSource ||
            ''
        );
        let wishlistBase = String(pageWindow.g_strWishlistBaseURL || window.g_strWishlistBaseURL || baseFromSource || '');
        if (!wishlistBase) {
            const match = window.location.pathname.match(/^(\/wishlist\/(?:profiles|id)\/[^/]+\/?)/);
            wishlistBase = match?.[1] || '';
        }
        if (wishlistBase && !wishlistBase.endsWith('/')) wishlistBase += '/';
        if (!sessionId) throw new Error('Steam 세션 정보를 찾지 못했습니다. 찜 목록 페이지를 새로고침한 뒤 다시 시도하세요.');
        if (!wishlistBase) throw new Error('Steam 찜 목록 주소를 확인하지 못했습니다. 찜 목록 페이지에서 다시 시도하세요.');
        return { pageWindow, sessionId, endpoint: new URL(wishlistBase, window.location.origin).href };
    }

    async function fetchSteamWishlistIds(pageFetch) {
        const url = new URL('/dynamicstore/userdata/', window.location.origin);
        url.searchParams.set('sbe_wishlist_check', String(Date.now()) + '-' + Math.random().toString(36).slice(2));
        const response = await pageFetch(url.href, {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Accept': 'application/json' }
        });
        if (!response.ok) {
            throw new Error('Steam 찜 목록 확인에 실패했습니다. (HTTP ' + response.status + ')');
        }
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('json')) {
            throw new Error('Steam 찜 목록 확인 응답이 JSON이 아닙니다. 로그인 또는 접근 권한을 확인하세요.');
        }
        const payload = await response.json();
        if (!payload || !Array.isArray(payload.rgWishlist)) {
            throw new Error('Steam 찜 목록 응답에 rgWishlist 데이터가 없습니다.');
        }
        return new Set(payload.rgWishlist.map(String));
    }

    async function modifySteamWishlist(appId, action) {
        const { pageWindow, sessionId, endpoint } = getWishlistActionContext();
        const pageFetch = typeof pageWindow.fetch === 'function'
            ? pageWindow.fetch.bind(pageWindow)
            : window.fetch.bind(window);
        const url = endpoint + (action === 'remove' ? 'remove/' : 'add/');
        const body = new URLSearchParams({ appid: String(appId), sessionid: sessionId }).toString();

        const response = await pageFetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'Accept': 'application/json, text/plain, */*'
            },
            body
        });
        const responseText = await response.text();
        let payload = null;
        try {
            payload = responseText ? JSON.parse(responseText) : null;
        } catch (error) {
            // Some Steam responses are empty or non-JSON; the authoritative wishlist check below decides success.
        }
        if (!response.ok) {
            throw new Error(payload?.error || 'Steam 찜 목록 변경 요청이 거부되었습니다. (HTTP ' + response.status + ')');
        }
        if (payload?.success !== undefined && ![true, 1, '1'].includes(payload.success)) {
            throw new Error(payload.error || 'Steam 찜 목록 변경 요청이 거부되었습니다.');
        }

        // HTTP 200 alone is not proof that Steam changed the account data.
        // Verify the resulting state against Steam's authenticated dynamic store data.
        const shouldExist = action === 'add';
        let lastIds = null;
        for (let attempt = 0; attempt < 4; attempt++) {
            if (attempt > 0) await delay(400);
            lastIds = await fetchSteamWishlistIds(pageFetch);
            const exists = lastIds.has(String(appId));
            if (exists === shouldExist) return true;
        }

        const actual = lastIds?.has(String(appId));
        throw new Error(actual
            ? 'Steam 계정의 찜 목록에서 게임이 제거되지 않았습니다. 잠시 후 다시 시도하세요.'
            : 'Steam 계정의 찜 목록에 게임이 추가되지 않았습니다. 잠시 후 다시 시도하세요.');
    }

    async function toggleWishlistState(appId, button) {
        const id = String(appId);
        if (wishlistBusyAppIds.has(id)) return;
        wishlistBusyAppIds.add(id);
        button.disabled = true;
        button.classList.add('is-loading');
        button.classList.remove('is-error');
        const action = wishlistRemovedAppIds.has(id) ? 'add' : 'remove';
        console.info('[Steam Bokdol Enhancer] Steam 찜 목록 변경 요청:', { appId: id, action });

        try {
            await modifySteamWishlist(id, action);
            if (action === 'remove') wishlistRemovedAppIds.add(id);
            else wishlistRemovedAppIds.delete(id);
            updateWishlistToggleButton(button, id);
            button.title = action === 'remove' ? '찜 목록에서 제거했습니다.' : '찜 목록에 다시 추가했습니다.';
            console.info('[Steam Bokdol Enhancer] Steam 찜 목록 변경 완료:', { appId: id, action });
        } catch (error) {
            console.error('[Steam Bokdol Enhancer] Steam 찜 목록 변경 실패:', { appId: id, action, error });
            button.classList.add('is-error');
            button.title = error.message || 'Steam 찜 목록 변경에 실패했습니다.';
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
            const appIds = [...wishlistSessionAppIds];
            const existing = new Map(Array.from(grid.querySelectorAll('.sbe-wishlist-card')).map(card => [card.dataset.appId, card]));
            appIds.forEach(appId => {
                const current = existing.get(appId);
                if (!current) grid.appendChild(createWishlistGameCard(appId, wishlistRowsByAppId.get(appId) || null));
                else if (current.dataset.metadataVersion !== String(gameMetadataCache[appId]?.cachedAt || 0)) {
                    current.dataset.metadataVersion = String(gameMetadataCache[appId]?.cachedAt || 0);
                }
                existing.delete(appId);
            });
            existing.forEach(card => card.remove());

            if (droppable) droppable.classList.add('sbe-wishlist-native-hidden');
            else rows.forEach(row => row.classList.add('sbe-wishlist-native-hidden'));
            const token = ++wishlistGridRenderToken;
            loadWishlistMetadata(appIds, token);
        } finally {
            wishlistGridBusy = false;
        }
    }

    function scheduleWishlistGridRender() {
        if (!isWishlistPage()) return;
        if (wishlistGridRenderTimer !== null) window.clearTimeout(wishlistGridRenderTimer);
        wishlistGridRenderTimer = window.setTimeout(() => {
            wishlistGridRenderTimer = null;
            renderWishlistGrid();
        }, 180);
    }

    function initWishlistGrid() {
        if (!isWishlistPage()) return;
        renderWishlistGrid();
        if (wishlistGridObserver) wishlistGridObserver.disconnect();
        wishlistGridObserver = new MutationObserver(records => {
            const selector = '[data-rfd-draggable-id^="WishlistItem-"], [data-rfd-droppable-id="droppable"], .as-note[data-appid], .wishlist_row';
            const hasWishlistItems = records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
                node.nodeType === 1 && (node.matches?.(selector) || node.querySelector?.(selector))
            ));
            if (hasWishlistItems) scheduleWishlistGridRender();
        });
        wishlistGridObserver.observe(document.body, { childList: true, subtree: true });
    }

    function isCrackedGamesPage() {
        return window.location.pathname === '/' && window.location.hash === CRACKED_PAGE_HASH;
    }

    function navigateToCrackedPage() {
        // 상세 페이지 등에서 눌러도 항상 Steam 상점 루트의 지정 URL로 이동합니다.
        if (window.location.pathname !== '/') {
            window.location.href = CRACKED_PAGE_URL;
            return;
        }
        if (isCrackedGamesPage()) {
            showCrackedGamesPage();
        } else {
            window.location.hash = CRACKED_PAGE_HASH;
        }
    }

    function ensureCrackedGamesPageElement() {
        let page = document.getElementById('cracked_games_page');
        if (!page) {
            page = document.createElement('main');
            page.id = 'cracked_games_page';
            // Steam의 헤더/본문 래퍼 내부에 삽입하지 않고 body 바로 아래에 둡니다.
            // 고정 오버레이 방식이라 Steam의 실제 DOM 래퍼 구조와 무관하게 표시됩니다.
            document.body.appendChild(page);
        }
        return page;
    }

    function updateCrackedGamesPageOffset() {
        const page = document.getElementById('cracked_games_page');
        if (!page) return;
        const header = document.getElementById('global_header');
        if (!header) {
            page.style.top = '0px';
            return;
        }
        const rect = header.getBoundingClientRect();
        const top = Math.max(0, Math.min(window.innerHeight, rect.bottom));
        page.style.top = `${top}px`;
    }

    function getMarkedAppIds() {
        return Object.keys(highlightedGames || {})
            .filter(appId => !!highlightedGames[appId] && /^\d+$/.test(String(appId)))
            .sort((a, b) => Number(a) - Number(b));
    }

    function getSteamApiKey() {
        const value = GM_getValue(STEAM_API_KEY_STORAGE_KEY, '');
        return typeof value === 'string' ? value.trim() : '';
    }

    function getSafeGameName(metadata, appId, includeCustomName = true) {
        if (!metadata || typeof metadata !== 'object') return '';
        const customName = customGameNames[String(appId)];
        if (includeCustomName && isValidGameName(customName, appId)) return customName.trim();
        if (isValidGameName(metadata.nameKo, appId) && containsHangul(metadata.nameKo)) return metadata.nameKo.trim();
        if (isValidGameName(metadata.nameEn, appId)) return metadata.nameEn.trim();
        if (isValidGameName(metadata.defaultName, appId)) return metadata.defaultName.trim();
        if (isValidGameName(metadata.name, appId)) return metadata.name.trim();
        return '';
    }

    function steamWebApiRequest(appIds, language, retryCount = 2) {
        const apiKey = getSteamApiKey();

        const payload = {
            ids: appIds.map(appId => ({ appid: Number(appId) })),
            context: { language, country_code: 'KR', steam_realm: 1 },
            data_request: {
                include_assets: true,
                include_basic_info: true,
                include_release: true,
                include_platforms: true,
                include_reviews: true,
                include_trailers: true,
                include_tag_count: STEAM_TAGS_PER_GAME,
                include_all_purchase_options: true,
                include_best_purchase_option: true
            }
        };
        const url = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?' +
            (apiKey ? 'key=' + encodeURIComponent(apiKey) + '&' : '') +
            'format=json&input_json=' + encodeURIComponent(JSON.stringify(payload));

        return requestSteamJson({
            url,
            timeout: 20000,
            retryCount,
            retryDelay: attempt => 700 * Math.pow(2, attempt - 1),
            httpErrorPrefix: 'Steam Web API',
            parseResponse: parsed => {
                const items = parsed && parsed.response && parsed.response.store_items;
                if (!Array.isArray(items)) {
                    const message = parsed && (parsed.error || parsed.message || parsed.response && parsed.response.error);
                    throw new Error(message ? String(message) : 'Steam Web API 응답에 store_items가 없습니다. API 키 또는 응답 형식을 확인하세요.');
                }
                return items;
            },
            networkErrorMessage: 'Steam Web API 네트워크 요청에 실패했습니다.',
            timeoutErrorMessage: 'Steam Web API 요청 시간이 초과되었습니다.'
        });
    }

    function steamLocalizedTagNamesRequest(tagIds, language = 'koreana', retryCount = 1) {
        const apiKey = getSteamApiKey();
        if (!apiKey) return Promise.reject(new Error('Steam Web API 키가 설정되지 않았습니다.'));
        const ids = [...new Set((tagIds || []).map(value => String(value)).filter(value => /^\d+$/.test(value)))];
        if (!ids.length) return Promise.resolve([]);
        const params = new URLSearchParams();
        params.set('key', apiKey);
        params.set('language', language);
        ids.forEach((tagId, index) => params.set(`tagids[${index}]`, tagId));
        const url = `https://api.steampowered.com/IStoreService/GetLocalizedNameForTags/v1/?${params.toString()}`;

        return requestSteamJson({
            url,
            timeout: 15000,
            retryCount,
            retryDelay: attempt => 500 * attempt,
            httpErrorPrefix: 'Steam 태그 이름 API',
            parseResponse: parsed => {
                const tags = parsed && parsed.response && parsed.response.tags;
                if (!Array.isArray(tags)) throw new Error('Steam 태그 이름 API 응답 형식이 올바르지 않습니다.');
                return tags;
            },
            networkErrorMessage: 'Steam 태그 이름 조회에 실패했습니다.',
            timeoutErrorMessage: 'Steam 태그 이름 조회 시간이 초과되었습니다.'
        });
    }

    async function fetchLocalizedTagNames(tagIds) {
        const uniqueIds = [...new Set((tagIds || []).map(String).filter(id => /^\d+$/.test(id)))];
        const missingIds = uniqueIds.filter(id => {
            const cached = steamTagNameCache[id];
            return !cached || !(cached.name || cached.englishName);
        });
        if (!missingIds.length) return;

        for (let index = 0; index < missingIds.length; index += STEAM_TAG_LOOKUP_BATCH_SIZE) {
            const batch = missingIds.slice(index, index + STEAM_TAG_LOOKUP_BATCH_SIZE);
            try {
                const localized = await steamLocalizedTagNamesRequest(batch, 'koreana', 1);
                localized.forEach(tag => {
                    const id = String(tag.tagid || '');
                    if (!/^\d+$/.test(id)) return;
                    steamTagNameCache[id] = {
                        name: String(tag.name || '').trim(),
                        englishName: String(tag.english_name || '').trim(),
                        normalizedName: String(tag.normalized_name || '').trim(),
                        cachedAt: Date.now()
                    };
                });
            } catch (error) {
                console.warn('[Cracked Games] 한국어 Steam 태그 이름 조회 실패:', error);
            }
        }

        const stillMissing = missingIds.filter(id => {
            const cached = steamTagNameCache[id];
            return !cached || !(cached.name || cached.englishName);
        });
        if (stillMissing.length) {
            for (let index = 0; index < stillMissing.length; index += STEAM_TAG_LOOKUP_BATCH_SIZE) {
                const batch = stillMissing.slice(index, index + STEAM_TAG_LOOKUP_BATCH_SIZE);
                try {
                    const english = await steamLocalizedTagNamesRequest(batch, 'english', 1);
                    english.forEach(tag => {
                        const id = String(tag.tagid || '');
                        if (!/^\d+$/.test(id)) return;
                        const previous = steamTagNameCache[id] || {};
                        steamTagNameCache[id] = {
                            name: previous.name || String(tag.name || '').trim(),
                            englishName: previous.englishName || String(tag.english_name || tag.name || '').trim(),
                            normalizedName: previous.normalizedName || String(tag.normalized_name || '').trim(),
                            cachedAt: Date.now()
                        };
                    });
                } catch (error) {
                    console.warn('[Cracked Games] 영어 Steam 태그 이름 조회 실패:', error);
                }
            }
        }
        GM_setValue(STEAM_TAG_NAME_CACHE_KEY, steamTagNameCache);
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
                englishById.get(String(appId)) || null,
                gameMetadataCache[appId] || {}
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
                applyLocalizedTagNames(gameMetadataCache[appId], steamTagNameCache);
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

    const metadataRecordTools = createMetadataRecordTools({
        cacheVersion: STEAM_METADATA_CACHE_VERSION,
        genreTagAliases: GENRE_TAG_ALIASES,
        isValidGameName,
        containsHangul,
        readNamedMetadataList,
        imageLoader: ImageLoader,
        getPurchasePrice,
        getBasicInfoLists,
        getRawStoreTags,
        getReleaseTimestamp,
        getPlatformFlags,
        getReviewSummary
    });
    const {
        deriveGenreNames,
        buildMetadataRecord,
        indexStoreItemsByAppId,
        hasValidKoreanMetadataName,
        applyLocalizedTagNames
    } = metadataRecordTools;
    const gameLibraryQuery = createGameLibraryQueryTools({
        getMetadataCache: () => gameMetadataCache,
        getCustomGameNames: () => customGameNames,
        getViewState: () => crackedViewState,
        getAddedAt: () => gameAddedAt,
        getSafeGameName
    });
    const {
        getCrackedGameMetadata,
        getCrackedGameName,
        getCrackedGamePriceValue,
        getCrackedGameFranchise,
        getCrackedGameSearchText,
        matchesCrackedGameFilters,
        compareCrackedGames
    } = gameLibraryQuery;

    function refreshCrackedGamesControls(appIds) {
        const page = document.getElementById('cracked_games_page');
        if (!page) return;
        const genreSelect = page.querySelector('.cracked-genre-filter');
        const franchiseSelect = page.querySelector('.cracked-franchise-filter');
        const developerSelect = page.querySelector('.cracked-developer-filter');
        const genres = new Set();
        const franchises = new Set();
        const developers = new Set();
        const tagCounts = new Map();

        (appIds || getMarkedAppIds()).forEach(appId => {
            const metadata = getCrackedGameMetadata(appId);
            (metadata.genres || []).forEach(name => genres.add(String(name)));
            (metadata.franchises || []).forEach(name => franchises.add(String(name)));
            (metadata.developers || []).forEach(name => developers.add(String(name)));
            (metadata.tags || []).forEach(tag => {                const tagId = String(tag.tagid || '');
                const name = String(tag.name || tag.englishName || '').trim();
                if (!tagId || !name) return;
                const current = tagCounts.get(tagId) || { tagId, name, count: 0, weight: 0 };
                current.count++;
                current.weight += Number(tag.weight) || 0;
                if (name.length > current.name.length && !current.name.match(/[가-힣]/)) current.name = name;
                tagCounts.set(tagId, current);
            });
        });

        const rebuildSelect = (select, defaultLabel, values, selectedValue) => {
            if (!select) return;
            select.replaceChildren();
            const defaultOption = document.createElement('option');
            defaultOption.value = 'all';
            defaultOption.textContent = defaultLabel;
            select.appendChild(defaultOption);
            values.forEach(value => {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = value;
                select.appendChild(option);
            });
            const exists = values.includes(selectedValue);
            select.value = exists ? selectedValue : 'all';
        };
        rebuildSelect(genreSelect, '장르 전체', [...genres].sort((a, b) => a.localeCompare(b, 'ko-KR')), crackedViewState.genre);
        rebuildSelect(franchiseSelect, '시리즈 전체', [...franchises].sort((a, b) => a.localeCompare(b, 'ko-KR')), crackedViewState.franchise);
        rebuildSelect(developerSelect, '개발사 전체', [...developers].sort((a, b) => a.localeCompare(b, 'ko-KR')), crackedViewState.developer);
        // 메타데이터가 배치 단위로 로딩되는 동안 저장된 필터를 성급하게 초기화하지 않습니다.
        // 전체 목록의 조회가 끝난 뒤 normalizeCrackedViewFacetState()에서 유효성을 정리합니다.

        const cloud = page.querySelector('.cracked-tag-cloud');
        const moreButton = page.querySelector('.cracked-tag-more');
        const tagSummary = page.querySelector('.cracked-tag-overview-summary');
        if (cloud) {
            const sortedTags = [...tagCounts.values()].sort((a, b) => b.count - a.count || b.weight - a.weight || a.name.localeCompare(b.name, 'ko-KR'));
            const selected = new Set(crackedViewState.selectedTags.map(String));
            const visibleTags = crackedViewState.showAllTags ? sortedTags : sortedTags.slice(0, CRACKED_TAG_CLOUD_LIMIT);
            selected.forEach(tagId => {
                const extra = sortedTags.find(tag => tag.tagId === tagId);
                if (extra && !visibleTags.some(tag => tag.tagId === tagId)) visibleTags.push(extra);
            });
            cloud.replaceChildren();
            visibleTags.forEach(tag => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'cracked-tag-chip';
                button.dataset.tagid = tag.tagId;
                button.setAttribute('aria-pressed', selected.has(tag.tagId) ? 'true' : 'false');
                const label = document.createElement('span');
                label.textContent = tag.name;
                const count = document.createElement('span');
                count.className = 'cracked-tag-chip-count';
                count.textContent = String(tag.count);
                button.append(label, count);
                button.addEventListener('click', () => {
                    const id = String(tag.tagId);
                    const current = new Set(crackedViewState.selectedTags.map(String));
                    if (current.has(id)) current.delete(id);
                    else current.add(id);
                    crackedViewState.selectedTags = [...current].slice(0, 20);
                    persistCrackedViewSettings();
                    refreshCrackedGamesControls(appIds);
                    applyCrackedGameViewState(appIds);
                });
                cloud.appendChild(button);
            });
            if (moreButton) {
                moreButton.hidden = sortedTags.length <= CRACKED_TAG_CLOUD_LIMIT;
                moreButton.textContent = crackedViewState.showAllTags ? '접기' : `전체 태그 ${sortedTags.length}개 보기`;
            }
            if (tagSummary) {
                tagSummary.textContent = sortedTags.length
                    ? `보유 게임에서 자주 사용된 태그 · 숫자는 해당 태그가 붙은 게임 수`
                    : 'Steam API에서 태그 메타데이터를 받으면 자동으로 집계됩니다.';
            }
        }
    }

    function normalizeCrackedViewFacetState(appIds) {
        const ids = appIds || getMarkedAppIds();
        // 일부 게임의 조회가 실패했거나 아직 진행 중이면 필터 선택을 보존합니다.
        if (!ids.length || !ids.every(appId => isMetadataFresh(getCrackedGameMetadata(appId)))) return;

        const genres = new Set();
        const franchises = new Set();
        const developers = new Set();
        const tagIds = new Set();
        ids.forEach(appId => {
            const metadata = getCrackedGameMetadata(appId);
            (metadata.genres || []).forEach(value => genres.add(String(value)));
            (metadata.franchises || []).forEach(value => franchises.add(String(value)));
            (metadata.developers || []).forEach(value => developers.add(String(value)));
            (metadata.tags || []).forEach(tag => tagIds.add(String(tag.tagid)));
        });

        let changed = false;
        if (crackedViewState.genre !== 'all' && !genres.has(crackedViewState.genre)) {
            crackedViewState.genre = 'all';
            changed = true;
        }
        if (crackedViewState.franchise !== 'all' && !franchises.has(crackedViewState.franchise)) {
            crackedViewState.franchise = 'all';
            changed = true;
        }
        if (crackedViewState.developer !== 'all' && !developers.has(crackedViewState.developer)) {
            crackedViewState.developer = 'all';
            changed = true;
        }
        const validTags = crackedViewState.selectedTags.filter(tagId => tagIds.has(String(tagId)));
        if (validTags.length !== crackedViewState.selectedTags.length) {
            crackedViewState.selectedTags = validTags;
            changed = true;
        }
        if (changed) persistCrackedViewSettings();
    }

    function applyCrackedGameViewState(appIds) {
        const page = document.getElementById('cracked_games_page');
        const results = page && page.querySelector('.cracked-games-results');
        if (!results) return;
        const allIds = appIds || getMarkedAppIds();
        const query = crackedViewState.query.trim().toLocaleLowerCase();
        const selectedTagIds = new Set(crackedViewState.selectedTags.map(String));
        const visibleIds = allIds.filter(appId => matchesCrackedGameFilters(appId, query, selectedTagIds)).sort(compareCrackedGames);
        const fragment = document.createDocumentFragment();

        if (crackedViewState.groupByFranchise) {
            const groups = new Map();
            visibleIds.forEach(appId => {
                const franchise = getCrackedGameFranchise(getCrackedGameMetadata(appId)) || '시리즈 정보 없음';
                if (!groups.has(franchise)) groups.set(franchise, []);
                groups.get(franchise).push(appId);
            });
            const groupNames = [...groups.keys()].sort((a, b) => {
                if (a === '시리즈 정보 없음') return 1;
                if (b === '시리즈 정보 없음') return -1;
                return a.localeCompare(b, 'ko-KR');
            });
            groupNames.forEach(groupName => {
                const group = document.createElement('section');
                group.className = 'cracked-series-group';
                const heading = document.createElement('h2');
                heading.className = 'cracked-series-heading';
                heading.append(document.createTextNode(groupName));
                const count = document.createElement('span');
                count.className = 'cracked-series-count';
                count.textContent = `${groups.get(groupName).length}개`;
                heading.appendChild(count);
                const grid = document.createElement('div');
                grid.className = 'cracked-games-grid';
                groups.get(groupName).forEach(appId => {
                    const card = crackedGameCardMap.get(String(appId));
                    if (card) grid.appendChild(card);
                });
                group.append(heading, grid);
                fragment.appendChild(group);
            });
        } else {
            const grid = document.createElement('div');
            grid.className = 'cracked-games-grid';
            visibleIds.forEach(appId => {
                const card = crackedGameCardMap.get(String(appId));
                if (card) grid.appendChild(card);
            });
            fragment.appendChild(grid);
        }

        if (!visibleIds.length) {
            const empty = document.createElement('div');
            empty.className = 'cracked-filter-empty';
            empty.textContent = allIds.length ? '검색 또는 필터 조건에 맞는 게임이 없습니다.' : '등록된 게임이 없습니다.';
            fragment.appendChild(empty);
        }
        results.replaceChildren(fragment);

        const count = page.querySelector('.cracked-page-count');
        if (count) {
            const discounted = allIds.filter(id => Number(getCrackedGameMetadata(id).discount_percent) > 0).length;
            const free = allIds.filter(id => !!getCrackedGameMetadata(id).is_free).length;
            count.textContent = `${visibleIds.length}개 표시 / 전체 ${allIds.length}개 · 할인 ${discounted}개 · 무료 ${free}개 · ${steamMetadataStatus || '메타데이터 확인 중...'}`;
        }
        const groupToggle = page.querySelector('.cracked-group-by-franchise');
        if (groupToggle) groupToggle.checked = !!crackedViewState.groupByFranchise;
        const activeSummary = page.querySelector('.cracked-active-filter-summary');
        if (activeSummary) {
            const filters = [];
            if (crackedViewState.query.trim()) filters.push('검색어');
            if (crackedViewState.price !== 'all') filters.push(({ discounted: '할인 중', free: '무료', paid: '유료', unknown: '가격 미확인' })[crackedViewState.price] || '가격');
            if (crackedViewState.genre !== 'all') filters.push(crackedViewState.genre);
            if (crackedViewState.franchise !== 'all') filters.push(crackedViewState.franchise);
            if (crackedViewState.developer !== 'all') filters.push(crackedViewState.developer);
            if (crackedViewState.platform !== 'all') filters.push(({ windows: 'Windows', mac: 'macOS', linux: 'Linux' })[crackedViewState.platform] || '플랫폼');
            if (crackedViewState.selectedTags.length) filters.push(`태그 ${crackedViewState.selectedTags.length}개`);
            activeSummary.textContent = filters.length
                ? `적용 중: ${filters.join(' · ')}${crackedViewState.selectedTags.length > 1 ? ' (선택한 태그 모두 포함)' : ''}`
                : '게임명·App ID·개발사·시리즈·태그를 검색하거나 원하는 조건으로 필터링할 수 있습니다.';
        }
    }

    function createCrackedGamesToolbar(appIds) {
        const toolbar = document.createElement('section');
        toolbar.className = 'cracked-library-toolbar';
        const controls = document.createElement('div');
        controls.className = 'cracked-toolbar-controls';

        const search = document.createElement('input');
        search.type = 'search';
        search.className = 'cracked-search-input';
        search.placeholder = '게임명, App ID, 개발사, 시리즈, 태그 검색';
        search.value = crackedViewState.query;
        search.setAttribute('aria-label', '게임 목록 검색');

        const sort = createToolbarSelect('cracked-sort-filter', '복돌순', [
            { value: 'added-desc', label: '복돌순' },
            { value: 'added-asc', label: '복돌 역순' },
            { value: 'name-asc', label: '이름순' },
            { value: 'name-desc', label: '이름 역순' },
            { value: 'price-asc', label: '가격 낮은순' },
            { value: 'price-desc', label: '가격 높은순' },
            { value: 'discount-desc', label: '할인율 높은순' },
            { value: 'release-desc', label: '출시일 최신순' },
            { value: 'release-asc', label: '출시일 오래된순' },
            { value: 'rating-desc', label: '긍정 평가순' }
        ]);
        sort.querySelector('option').remove();
        sort.value = crackedViewState.sort;

        const price = createToolbarSelect('cracked-price-filter', '가격: 전체', [
            { value: 'discounted', label: '할인 중' },
            { value: 'free', label: '무료 게임' },
            { value: 'paid', label: '유료 게임' },
            { value: 'unknown', label: '가격 정보 없음' }
        ]);
        price.value = crackedViewState.price;

        const genre = createToolbarSelect('cracked-genre-filter', '장르 전체', []);
        const franchise = createToolbarSelect('cracked-franchise-filter', '시리즈 전체', []);
        const developer = createToolbarSelect('cracked-developer-filter', '개발사 전체', []);
        const platform = createToolbarSelect('cracked-platform-filter', '플랫폼 전체', [
            { value: 'windows', label: 'Windows 지원' },
            { value: 'mac', label: 'macOS 지원' },
            { value: 'linux', label: 'Linux 지원' }
        ]);
        developer.value = crackedViewState.developer;
        platform.value = crackedViewState.platform;

        const clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'cracked-clear-filters';
        clear.textContent = '초기화';

        controls.append(search, sort, price, genre, franchise, developer, platform, clear);

        const tagOverview = document.createElement('div');
        tagOverview.className = 'cracked-tag-overview';
        const tagHead = document.createElement('div');
        tagHead.className = 'cracked-tag-overview-head';
        const tagTitle = document.createElement('span');
        tagTitle.className = 'cracked-tag-overview-title';
        tagTitle.textContent = '태그 모아보기';
        const tagSummary = document.createElement('span');
        tagSummary.className = 'cracked-tag-overview-summary';
        tagHead.append(tagTitle, tagSummary);
        const tagCloud = document.createElement('div');
        tagCloud.className = 'cracked-tag-cloud';
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'cracked-tag-more';
        more.addEventListener('click', () => {
            crackedViewState.showAllTags = !crackedViewState.showAllTags;
            persistCrackedViewSettings();
            refreshCrackedGamesControls(appIds);
        });
        tagOverview.append(tagHead, tagCloud, more);

        const viewOptions = document.createElement('div');
        viewOptions.className = 'cracked-library-view-options';
        const groupLabel = document.createElement('label');
        groupLabel.className = 'cracked-group-toggle';
        const groupToggle = document.createElement('input');
        groupToggle.type = 'checkbox';
        groupToggle.className = 'cracked-group-by-franchise';
        groupToggle.checked = !!crackedViewState.groupByFranchise;
        const groupText = document.createElement('span');
        groupText.textContent = '시리즈별 묶어보기';
        groupLabel.append(groupToggle, groupText);
        const activeSummary = document.createElement('span');
        activeSummary.className = 'cracked-active-filter-summary';
        activeSummary.textContent = '여러 태그를 선택하면 모든 선택 태그를 포함한 게임만 표시합니다.';
        viewOptions.append(groupLabel, activeSummary);
        toolbar.append(controls, tagOverview, viewOptions);

        let searchTimer = null;
        search.addEventListener('input', () => {
            crackedViewState.query = search.value;
            if (searchTimer !== null) window.clearTimeout(searchTimer);
            searchTimer = window.setTimeout(() => {
                persistCrackedViewSettings();
                applyCrackedGameViewState(appIds);
            }, 100);
        });
        const bindSelect = (element, property) => element.addEventListener('change', () => {
            crackedViewState[property] = element.value;
            persistCrackedViewSettings();
            applyCrackedGameViewState(appIds);
        });
        bindSelect(sort, 'sort');
        bindSelect(price, 'price');
        bindSelect(genre, 'genre');
        bindSelect(franchise, 'franchise');
        bindSelect(developer, 'developer');
        bindSelect(platform, 'platform');
        groupToggle.addEventListener('change', () => {
            crackedViewState.groupByFranchise = groupToggle.checked;
            persistCrackedViewSettings();
            applyCrackedGameViewState(appIds);
        });
        clear.addEventListener('click', () => {
            crackedViewState = {
                query: '', sort: 'added-desc', price: 'all', genre: 'all', franchise: 'all', developer: 'all',
                platform: 'all', selectedTags: [], groupByFranchise: false, showAllTags: false
            };
            persistCrackedViewSettings();
            search.value = '';
            sort.value = 'added-desc';
            price.value = 'all';
            platform.value = 'all';
            groupToggle.checked = false;
            refreshCrackedGamesControls(appIds);
            applyCrackedGameViewState(appIds);
        });

        refreshCrackedGamesControls(appIds);
        return toolbar;
    }

    function updateCrackedGameCard(appId, metadata) {
        const card = crackedGameCardMap.get(String(appId)) || document.querySelector(`#cracked_games_page [data-cracked-appid="${appId}"]`);
        if (!card) return;
        const displayName = getSafeGameName(metadata, appId);
        const link = card.querySelector('.cracked-game-link');
        const name = card.querySelector('.cracked-game-name');
        const image = card.querySelector('.cracked-game-image');
        const fallback = card.querySelector('.cracked-game-image-fallback');
        const priceLine = card.querySelector('.cracked-game-price-line');
        if (displayName) {
            if (name) name.textContent = displayName;
            if (link) link.removeAttribute('title');
            if (image) image.alt = displayName;
        } else if (name) {
            name.textContent = getSteamApiKey() ? '게임 정보를 확인할 수 없습니다.' : 'Steam API 키 설정 필요';
        }
        if (priceLine) updateGamePrice(priceLine, metadata);
        if (image && fallback) setGameCardImage(image, fallback, appId, metadata);
    }

    async function loadMissingGameMetadata(appIds, renderToken) {
        const apiKey = getSteamApiKey();
        if (!apiKey) {
            steamMetadataStatus = 'Tampermonkey 메뉴의 설정에서 API 키를 입력하면 게임명·이미지·가격·태그 정보를 불러옵니다.';
            refreshCrackedGamesControls(appIds);
            applyCrackedGameViewState(appIds);
            return;
        }

        const missing = appIds.filter(appId => !isMetadataFresh(gameMetadataCache[appId]));
        if (!missing.length) {
            // 기존 캐시에 태그 ID만 있고 이름이 비어 있으면 태그 이름만 보완합니다.
            const idsNeedingTagNames = appIds.filter(appId =>
                (gameMetadataCache[appId] && Array.isArray(gameMetadataCache[appId].tags)) &&
                gameMetadataCache[appId].tags.some(tag => !tag.name && !tag.englishName)
            );
            if (idsNeedingTagNames.length) {
                const tagIds = idsNeedingTagNames.flatMap(appId =>
                    (gameMetadataCache[appId].tags || []).map(tag => String(tag.tagid))
                );
                await fetchLocalizedTagNames(tagIds);
                if (renderToken !== crackedPageRenderToken || !isCrackedGamesPage()) return;
                idsNeedingTagNames.forEach(appId => {
                    const metadata = gameMetadataCache[appId];
                    metadata.tags = (metadata.tags || []).map(tag => {
                        const names = steamTagNameCache[String(tag.tagid)] || {};
                        return { ...tag, name: String(names.name || names.englishName || '').trim(), englishName: String(names.englishName || '').trim() };
                    });
                    metadata.genres = deriveGenreNames(metadata.tags, metadata.genres || []);
                });
                saveMetadataCache();
            }
            normalizeCrackedViewFacetState(appIds);
            steamMetadataStatus = '저장된 메타데이터 캐시 사용 중';
            refreshCrackedGamesControls(appIds);
            applyCrackedGameViewState(appIds);
            return;
        }

        steamMetadataStatus = `메타데이터 확인 중... (${missing.length}개)`;
        const initialStatus = document.querySelector('#cracked_games_page .cracked-page-count');
        if (initialStatus) initialStatus.textContent = `${appIds.length}개 게임 · ${steamMetadataStatus}`;

        for (let index = 0; index < missing.length; index += STEAM_METADATA_BATCH_SIZE) {
            if (renderToken !== crackedPageRenderToken || !isCrackedGamesPage()) return;
            const batch = missing.slice(index, index + STEAM_METADATA_BATCH_SIZE);
            try {
                const updatedIds = await fetchMetadataBatch(batch);
                if (renderToken !== crackedPageRenderToken || !isCrackedGamesPage()) return;
                updatedIds.forEach(appId => updateCrackedGameCard(appId, gameMetadataCache[appId] || {}));
                if (updatedIds.length < batch.length) {
                    steamMetadataStatus = '일부 게임의 메타데이터를 Steam에서 제공하지 않았습니다.';
                }
            } catch (error) {
                if (renderToken !== crackedPageRenderToken || !isCrackedGamesPage()) return;
                console.error('[Cracked Games] Steam Web API 조회 실패:', error);
                steamMetadataStatus = error.message || 'Steam Web API 조회에 실패했습니다.';
                batch.forEach(appId => {
                    if (!gameMetadataCache[appId]) updateCrackedGameCard(appId, {});
                });
            }
            if (renderToken !== crackedPageRenderToken || !isCrackedGamesPage()) return;
            refreshCrackedGamesControls(appIds);
            applyCrackedGameViewState(appIds);
            await delay(250);
        }
        if (!steamMetadataStatus || steamMetadataStatus.startsWith('메타데이터 확인 중')) {
            steamMetadataStatus = 'Steam Web API 메타데이터 적용 완료';
        }
        normalizeCrackedViewFacetState(appIds);
        refreshCrackedGamesControls(appIds);
        applyCrackedGameViewState(appIds);
    }

    function createGameStatusButton(appId, className, deferUnmarkUntilRefresh = false) {
        const button = document.createElement('a');
        button.href = 'javascript:void(0);';
        button.className = className || 'btnv6_blue_hoverfade btn_medium btn_buy_custom';
        const label = document.createElement('span');
        button.appendChild(label);

        let update = () => {};
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            if (deferUnmarkUntilRefresh) {
                togglePendingUnmark(appId);
            } else {
                toggleGame(appId);
            }
            update();
        });

        update = () => {
            const marked = !!highlightedGames[appId];
            const pendingUnmark = deferUnmarkUntilRefresh && !!pendingUnmarkGames[appId];
            const active = marked && !pendingUnmark;
            label.textContent = active ? '복돌' : '정돌';
            button.classList.toggle('active', active);
            button.classList.toggle('pending-unmark', pendingUnmark);
            button.setAttribute('aria-label', pendingUnmark ? '정돌 상태로 변경 예약됨' : (active ? '복돌 체크됨' : '정돌 상태'));
        };
        update();
        return { button, update };
    }

    function formatCrackedAddedDate(timestamp) {
        const date = new Date(Number(timestamp) || 0);
        if (!Number.isFinite(date.getTime())) return '날짜 없음';
        return `${date.getFullYear()}년 ${String(date.getMonth() + 1).padStart(2, '0')}월 ${String(date.getDate()).padStart(2, '0')}일`;
    }


    // Stable API consumed by the library UI; implementation and cache state stay in this component.
    const GameLibrary = Object.freeze({
        getCrackedGameMetadata,
        getCrackedGameName,
        getCrackedGamePriceValue,
        getCrackedGameFranchise,
        getCrackedGameSearchText,
        matchesCrackedGameFilters,
        compareCrackedGames,
        refreshCrackedGamesControls,
        normalizeCrackedViewFacetState,
        applyCrackedGameViewState,
        createCrackedGamesToolbar,
        updateCrackedGameCard,
        loadMissingGameMetadata,
        createGameStatusButton,
        formatCrackedAddedDate
    });
    function editCrackedGameName(appId, nameElement) {
        if (nameElement.querySelector('input')) return;
        const metadata = gameMetadataCache[appId] || {};
        const originalName = getSafeGameName(metadata, appId, false);
        const input = document.createElement('input');
        input.type = 'text';
        input.value = customGameNames[String(appId)] || originalName;
        input.setAttribute('aria-label', '게임명 편집');
        input.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;color:inherit;background:transparent;border:none;outline:none;box-shadow:none;padding:2px 4px;';
        nameElement.textContent = '';
        nameElement.appendChild(input);
        input.focus();
        input.select();
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                const value = input.value.trim();
                if (value) customGameNames[String(appId)] = value;
                else delete customGameNames[String(appId)];
                persistCustomGameNames();
                const displayName = value || originalName;
                nameElement.textContent = displayName;
                nameElement.removeAttribute('title');
                const card = nameElement.closest('.cracked-game-card');
                const image = card && card.querySelector('.cracked-game-image');
                if (image) image.alt = displayName;
            } else if (event.key === 'Escape') {
                event.preventDefault();
                nameElement.textContent = customGameNames[String(appId)] || originalName;
            }
        });
    }

    function editCrackedAddedDate(appId, dateElement) {
        if (dateElement.querySelector('input')) return;
        const input = document.createElement('input');
        input.type = 'text';
        input.value = GameLibrary.formatCrackedAddedDate(gameAddedAt[appId]).replace(/\D/g, '');
        input.placeholder = 'YYYYMMDD';
        input.setAttribute('aria-label', '복돌일 편집');
        input.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;color:inherit;background:transparent;border:none;outline:none;box-shadow:none;padding:2px 4px;';
        dateElement.textContent = '';
        dateElement.appendChild(input);
        input.focus();
        input.select();
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                const match = /^(\d{4})(\d{2})(\d{2})$/.exec(input.value.trim());
                if (!match) return;
                const year = Number(match[1]);
                const month = Number(match[2]);
                const day = Number(match[3]);
                const date = new Date(year, month - 1, day);
                if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return;
                gameAddedAt[appId] = date.getTime();
                persistGameAddedAt();
                dateElement.textContent = GameLibrary.formatCrackedAddedDate(gameAddedAt[appId]);
                if (crackedViewState.sort === 'added-desc' || crackedViewState.sort === 'added-asc') {
                    GameLibrary.applyCrackedGameViewState(getMarkedAppIds());
                }
            } else if (event.key === 'Escape') {
                event.preventDefault();
                dateElement.textContent = GameLibrary.formatCrackedAddedDate(gameAddedAt[appId]);
            }
        });
    }

    function buildGameCard(appId, metadata) {
        const data = metadata || {};
        const card = document.createElement('article');
        card.className = 'cracked-game-card';
        card.dataset.crackedAppid = appId;

        const imageLink = document.createElement('a');
        imageLink.className = 'cracked-game-link';
        imageLink.href = `/app/${encodeURIComponent(appId)}/`;
        imageLink.removeAttribute('title');

        const imageWrap = document.createElement('div');
        imageWrap.className = 'cracked-game-image-wrap';
        const image = document.createElement('img');
        image.className = 'cracked-game-image';
        image.loading = 'eager';
        image.decoding = 'async';
        image.fetchPriority = 'auto';
        image.alt = getSafeGameName(data, appId) || 'Steam 게임 이미지';
        image.style.display = 'none';
        const fallback = document.createElement('div');
        fallback.className = 'cracked-game-image-fallback';
        fallback.textContent = 'Steam 메타데이터 불러오는 중...';
        imageWrap.append(fallback, image);
        ImageLoader.setGameCardImage(image, fallback, appId, data);
        imageLink.appendChild(imageWrap);

        const info = document.createElement('div');
        info.className = 'cracked-game-info';
        const name = document.createElement('a');
        name.className = 'cracked-game-name';
        name.href = `/app/${encodeURIComponent(appId)}/`;
        name.textContent = getSafeGameName(data, appId) || (getSteamApiKey() ? '게임 정보 불러오는 중...' : 'Steam API 키 설정 필요');
        name.removeAttribute('title');
        name.addEventListener('contextmenu', event => {
            event.preventDefault();
            editCrackedGameName(String(appId), name);
        });

        const priceLine = document.createElement('div');
        priceLine.className = 'cracked-game-price-line';
        const price = document.createElement('span');
        price.className = 'cracked-game-price';
        const original = document.createElement('span');
        original.className = 'cracked-game-original-price';
        priceLine.append(original, price);
        updateGamePrice(priceLine, data);

        const actions = document.createElement('div');
        actions.className = 'cracked-game-actions';
        const status = GameLibrary.createGameStatusButton(
            appId,
            'btnv6_blue_hoverfade btn_medium btn_buy_custom cracked-game-status-button',
            true
        );
        actions.appendChild(status.button);

        const addedDate = document.createElement('div');
        addedDate.textContent = GameLibrary.formatCrackedAddedDate(gameAddedAt[String(appId)]);
        addedDate.style.cssText = 'padding:5px 0 6px;color:#8fa6b8;font-size:10px;line-height:1.2;cursor:context-menu;';
        addedDate.addEventListener('contextmenu', event => {
            event.preventDefault();
            editCrackedAddedDate(String(appId), addedDate);
        });

        const footer = document.createElement('div');
        footer.className = 'cracked-game-footer';
        footer.append(addedDate, actions);
        info.append(name, priceLine, footer);
        card.append(imageLink, info);
        return card;
    }

    function showCrackedGamesPage() {
        if (!document.body) return;
        document.body.classList.add('cracked-games-view');
        const page = ensureCrackedGamesPageElement();
        // 새 DOM을 만들기 전에 기존 카드의 이미지 요청과 타이머를 먼저 정리합니다.
        ImageLoader.cancelCrackedPageImageLoads(page);
        updateCrackedGamesPageOffset();
        const renderToken = ++crackedPageRenderToken;
        const appIds = getMarkedAppIds();
        crackedGameCardMap = new Map();

        const inner = document.createElement('div');
        inner.className = 'cracked-page-inner';

        const heading = document.createElement('div');
        heading.className = 'cracked-page-heading';
        const titleBlock = document.createElement('div');
        const title = document.createElement('h1');
        title.className = 'cracked-page-title';
        title.textContent = '복돌 게임 모음';
        const count = document.createElement('div');
        count.className = 'cracked-page-count';
        steamMetadataStatus = getSteamApiKey() ? '메타데이터 확인 중...' : 'Tampermonkey 메뉴의 설정에서 Steam API 키를 설정하세요.';
        count.textContent = `${appIds.length}개 게임 · ${steamMetadataStatus}`;
        titleBlock.append(title, count);

        const pageActions = document.createElement('div');
        pageActions.className = 'cracked-page-actions';
        const backButton = document.createElement('button');
        backButton.type = 'button';
        backButton.className = 'cracked-back-button';
        backButton.textContent = '상점으로 돌아가기';
        backButton.addEventListener('click', () => {
            if (window.location.hash === CRACKED_PAGE_HASH) window.location.hash = '';
        });
        pageActions.appendChild(backButton);
        heading.append(titleBlock, pageActions);
        inner.appendChild(heading);

        if (appIds.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'cracked-empty-state';
            const emptyTitle = document.createElement('div');
            emptyTitle.className = 'cracked-empty-title';
            emptyTitle.textContent = '등록된 게임이 없습니다.';
            const emptyText = document.createElement('div');
            emptyText.textContent = 'Steam 상점에서 게임의 복돌 버튼을 눌러 목록에 추가하세요.';
            empty.append(emptyTitle, emptyText);
            inner.appendChild(empty);
        } else {
            inner.appendChild(GameLibrary.createCrackedGamesToolbar(appIds));
            const results = document.createElement('div');
            results.className = 'cracked-games-results';
            const grid = document.createElement('div');
            grid.className = 'cracked-games-grid';
            appIds.forEach(appId => {
                const card = buildGameCard(appId, gameMetadataCache[appId]);
                crackedGameCardMap.set(String(appId), card);
                grid.appendChild(card);
            });
            results.appendChild(grid);
            inner.appendChild(results);
        }

        page.replaceChildren(inner);
        if (appIds.length) {
            GameLibrary.refreshCrackedGamesControls(appIds);
            GameLibrary.applyCrackedGameViewState(appIds);
            GameLibrary.loadMissingGameMetadata(appIds, renderToken);
        }
    }

    function hideCrackedGamesPage() {
        const page = document.getElementById('cracked_games_page');
        if (page) {
            // 모음 페이지를 벗어나는 경우 대기 중인 정돌 전환을 실제 체크 해제로 확정합니다.
            commitPendingUnmarks();
            ImageLoader.cancelCrackedPageImageLoads(page);
            page.remove();
        }
        document.body.classList.remove('cracked-games-view');
        crackedGameCardMap.clear();
        crackedPageRenderToken++;
    }

    function handleCrackedPageRoute() {
        if (isCrackedGamesPage()) showCrackedGamesPage();
        else hideCrackedGamesPage();
    }

    function applyHighlights(candidateRows = null) {
        ensureTopNavMenu();
        const isAppPage = document.body.classList.contains('app_details_page');
        const gameRows = candidateRows || document.querySelectorAll(`a[data-ds-appid], div[data-ds-appid], .search_result_row, .tab_item`);

        gameRows.forEach(row => {
            const appId = row.getAttribute('data-ds-appid') || row.getAttribute('data-app-id');
            if (!appId) return;

            const isHighlighted = !!highlightedGames[appId];
            row.classList.toggle('manual-highlight', isHighlighted);

            // [Free 기능 및 백업 로직]
            const priceEls = row.querySelectorAll('.game_purchase_price, .discount_final_price, .search_price');
            priceEls.forEach(el => {
                if (isHighlighted) {
                    if (!el.getAttribute('data-old-price')) {
                        el.setAttribute('data-old-price', el.textContent.trim());
                    }
                    const currentPrice = el.textContent;
                    if (currentPrice !== 'Free' && currentPrice.trim() !== '무료') {
                        el.textContent = '무료';
                    }
                } else {
                    const oldPrice = el.getAttribute('data-old-price');
                    if (oldPrice && el.textContent !== oldPrice) {
                        el.textContent = oldPrice;
                    }
                }
            });

            if (!isAppPage) {
                let btn = row.querySelector('.highlight-check-btn');
                if (!btn) {
                    btn = document.createElement('div');
                    btn.className = 'highlight-check-btn';
                    btn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); toggleGame(appId); };

                    const target = row.querySelector('.tab_item_cap') || row.querySelector('.search_capsule') || row;
                    if (target) {
                        if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
                        target.appendChild(btn);
                    }
                }
                const hasOverlap = row.querySelector('.gamepass-indicator-overlay, .broadcast_live_stream_icon');
                btn.classList.toggle('pushed-down', !!hasOverlap);
                btn.classList.toggle('active', isHighlighted);
            }
        });

        if (isAppPage) {
            const appId = window.location.pathname.split('/')[2];
            const queueBtn = document.querySelector('a.btnv6_blue_hoverfade.btn_medium.right.responsive_hidden');
            if (queueBtn && !document.getElementById('manual_buy_btn')) {
                const status = GameLibrary.createGameStatusButton(
                    appId,
                    'btnv6_blue_hoverfade btn_medium responsive_hidden btn_buy_custom'
                );
                status.button.id = 'manual_buy_btn';
                queueBtn.parentNode.insertBefore(status.button, queueBtn);
            }
        }
    }

    function persistPendingUnmarks() {
        GM_setValue(PENDING_UNMARK_STORAGE_KEY, pendingUnmarkGames);
    }

    function togglePendingUnmark(appId) {
        if (!highlightedGames[appId]) return;
        if (pendingUnmarkGames[appId]) {
            // '정돌'을 다시 누르면 체크 해제 예약을 취소하고 복돌 상태로 되돌립니다.
            delete pendingUnmarkGames[appId];
        } else {
            // 현재 페이지에서는 카드를 유지하고 버튼만 정돌로 바꿉니다.
            pendingUnmarkGames[appId] = true;
        }
        persistPendingUnmarks();
    }

    function commitPendingUnmarks() {
        const pendingIds = Object.keys(pendingUnmarkGames);
        if (!pendingIds.length) return false;

        let changed = false;
        let timestampsChanged = false;
        pendingIds.forEach(appId => {
            if (highlightedGames[appId]) {
                delete highlightedGames[appId];
                changed = true;
            }
            if (Object.prototype.hasOwnProperty.call(gameAddedAt, appId)) {
                delete gameAddedAt[appId];
                timestampsChanged = true;
            }
        });
        pendingUnmarkGames = {};
        GM_setValue(PENDING_UNMARK_STORAGE_KEY, pendingUnmarkGames);
        if (changed) GM_setValue('highlightedGames', highlightedGames);
        if (timestampsChanged) persistGameAddedAt();
        return changed;
    }

    function getBackupGameData() {
        const snapshot = { ...(highlightedGames || {}) };
        Object.keys(pendingUnmarkGames).forEach(appId => delete snapshot[appId]);
        const customNames = {};
        Object.keys(snapshot).forEach(appId => {
            const customName = customGameNames[appId];
            if (typeof customName === 'string' && customName.trim()) {
                customNames[appId] = customName.trim();
            }
        });
        snapshot[BACKUP_CUSTOM_NAMES_PROPERTY] = customNames;
        return snapshot;
    }

    function toggleGame(appId) {
        const id = String(appId);
        if (!/^\d+$/.test(id)) return;

        // 상세 페이지나 상점의 일반 버튼을 직접 조작하면 해당 App ID의 예약 상태를 먼저 취소합니다.
        if (pendingUnmarkGames[id]) {
            delete pendingUnmarkGames[id];
            persistPendingUnmarks();
        }
        if (highlightedGames[id]) {
            delete highlightedGames[id];
            delete gameAddedAt[id];
        } else {
            highlightedGames[id] = true;
            // 재추가할 때마다 기존 시각을 재사용하지 않고 새 시각을 기록합니다.
            gameAddedAt[id] = Date.now();
        }
        GM_setValue("highlightedGames", highlightedGames);
        persistGameAddedAt();
        applyHighlights();
        if (isCrackedGamesPage()) showCrackedGamesPage();
    }

    // --- CAT_fileStorage 기반 클라우드 백업 및 복원 ---

    const backupDataTools = createBackupDataTools({
        addedAtProperty: BACKUP_ADDED_AT_PROPERTY,
        customNamesProperty: BACKUP_CUSTOM_NAMES_PROPERTY
    });
    const {
        normalizeGameData,
        normalizeAddedAtData,
        normalizeCustomGameNames,
        buildBackupData,
        normalizeBackupSnapshot,
        serializeGameData,
        parseBackupData,
        fillMissingAddedAtTimestamps
    } = backupDataTools;

    function applyImportedBackupData(importedData, mergeWithCurrent) {
        const imported = parseBackupData(importedData);
        if (mergeWithCurrent) {
            const mergedGames = normalizeGameData(highlightedGames);
            const mergedAddedAt = { ...gameAddedAt };
            Object.keys(imported.games).forEach(appId => {
                mergedGames[appId] = true;
                if (imported.addedAt[appId]) {
                    mergedAddedAt[appId] = imported.addedAt[appId];
                }
                if (Object.prototype.hasOwnProperty.call(imported.customNames, appId)) {
                    customGameNames[appId] = imported.customNames[appId];
                }
            });
            fillMissingAddedAtTimestamps(imported.games, mergedAddedAt);
            highlightedGames = mergedGames;
            gameAddedAt = mergedAddedAt;
        } else {
            highlightedGames = imported.games;
            gameAddedAt = { ...imported.addedAt };
            fillMissingAddedAtTimestamps(highlightedGames, gameAddedAt);
            customGameNames = { ...imported.customNames };
        }

        persistCustomGameNames();
        pendingUnmarkGames = {};
        GM_setValue(PENDING_UNMARK_STORAGE_KEY, pendingUnmarkGames);
        GM_setValue('highlightedGames', highlightedGames);
        persistGameAddedAt();
    }

    // 백업·복원 기능의 외부 진입점을 한 객체로 모읍니다.
    // 내부 정규화 함수는 기존 구현을 유지해 구버전 JSON 호환성을 보존합니다.
    const BackupManager = Object.freeze({
        createSnapshot: getBackupGameData,
        // Include dates from their separate userscript storage record in every backup.
        createPayload: data => buildBackupData(data, gameAddedAt),
        normalize: normalizeBackupSnapshot,
        serialize: serializeGameData,
        parse: parseBackupData,
        restore: applyImportedBackupData
    });

    // 클라우드 파일 목록에서 현재 백업 파일을 찾습니다.
    function findCloudBackupFile(files) {
        return Array.isArray(files)
            ? files.find(file => file && file.name === BACKUP_FILE_NAME) || null
            : null;
    }

    // 공통 업로드 함수 (자동/수동 공유)
    function uploadBackup(isAuto = false, dataToUpload = BackupManager.createSnapshot(), onComplete = null) {
        try {
            const safeData = BackupManager.createPayload(dataToUpload);
            const dataStr = JSON.stringify(safeData);
            const blob = new Blob([dataStr], { type: 'application/json' });

            CAT_fileStorage("upload", {
                path: BACKUP_FILE_NAME,
                data: blob,
                onload: () => {
                    GM_setValue("lastBackupTime", Date.now());
                    if (isAuto) {
                        console.log("☁️ [Auto Backup] 로컬 데이터와 클라우드 데이터가 달라 클라우드 백업을 갱신했습니다.");
                    } else {
                        alert("성공적으로 클라우드에 백업을 완료했습니다!");
                    }
                    if (typeof onComplete === 'function') onComplete(true);
                },
                onerror: (err) => {
                    if (isAuto) {
                        console.error("☁️ [Auto Backup] 자동 백업 업로드 실패:", err);
                    } else {
                        alert("백업 업로드 실패: " + JSON.stringify(err));
                    }
                    if (typeof onComplete === 'function') onComplete(false);
                }
            });
        } catch (e) {
            if (!isAuto) alert("백업 데이터 생성 오류: " + e.message);
            else console.error("☁️ [Auto Backup] 백업 데이터 생성 실패:", e);
            if (typeof onComplete === 'function') onComplete(false);
        }
    }

    // 6시간마다 클라우드 파일을 실제로 내려받아 로컬 데이터와 비교합니다.
    // 데이터가 다르거나 클라우드 백업 파일이 없으면 로컬 데이터를 클라우드에 업로드합니다.
    function checkAndAutoBackup() {
        if (autoBackupInProgress) return;

        let localSnapshot;
        try {
            localSnapshot = BackupManager.createPayload(BackupManager.createSnapshot());
        } catch (error) {
            console.error("☁️ [Auto Backup] 로컬 데이터 형식이 올바르지 않아 비교를 중단했습니다.", error);
            return;
        }

        autoBackupInProgress = true;
        let completed = false;
        const finish = () => {
            if (completed) return;
            completed = true;
            autoBackupInProgress = false;
        };

        try {
            CAT_fileStorage("list", {
                path: "",
                onload: (files) => {
                    try {
                        const backupFile = findCloudBackupFile(files);
                        if (!backupFile) {
                            console.log("☁️ [Auto Backup] 클라우드 백업 파일이 없어 새 백업을 생성합니다.");
                            uploadBackup(true, localSnapshot, finish);
                            return;
                        }

                        CAT_fileStorage("download", {                            file: backupFile,
                            onload: (blob) => {
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                    try {
                                        const cloudData = JSON.parse(event.target.result);
                                        const localSerialized = BackupManager.serialize(localSnapshot);
                                        const cloudSerialized = BackupManager.serialize(cloudData);
                                        if (localSerialized !== cloudSerialized) {
                                            console.log("☁️ [Auto Backup] 로컬/클라우드 데이터 차이를 확인했습니다. 클라우드 백업을 갱신합니다.");
                                            uploadBackup(true, localSnapshot, finish);
                                        } else {
                                            console.log("☁️ [Auto Backup] 로컬 데이터와 클라우드 데이터가 같습니다. 백업을 생략합니다.");
                                            finish();
                                        }
                                    } catch (error) {
                                        console.error("☁️ [Auto Backup] 클라우드 백업 데이터가 손상되었거나 형식이 올바르지 않아 자동 덮어쓰기를 중단했습니다.", error);
                                        finish();
                                    }
                                };
                                reader.onerror = () => {
                                    console.error("☁️ [Auto Backup] 클라우드 백업 파일을 읽지 못했습니다.");
                                    finish();
                                };
                                try {
                                    reader.readAsText(blob);
                                } catch (error) {
                                    console.error("☁️ [Auto Backup] 클라우드 백업 파일을 읽지 못했습니다.", error);
                                    finish();
                                }
                            },
                            onerror: (error) => {
                                console.error("☁️ [Auto Backup] 클라우드 백업 다운로드 실패:", error);
                                finish();
                            }
                        });
                    } catch (error) {
                        console.error("☁️ [Auto Backup] 클라우드 파일 확인 중 오류가 발생했습니다.", error);
                        finish();
                    }
                },
                onerror: (error) => {
                    console.error("☁️ [Auto Backup] 클라우드 파일 목록 조회 실패:", error);
                    finish();
                }
            });
        } catch (error) {
            console.error("☁️ [Auto Backup] 클라우드 백업 확인을 시작하지 못했습니다.", error);
            finish();
        }
    }

    // --- 백업/복원 기능 ---

    function restoreCloudBackup() {
        CAT_fileStorage("list", {
            path: "",
            onload: (files) => {
                const backupFile = findCloudBackupFile(files);
                if (!backupFile) {
                    alert("클라우드 저장소에서 백업 파일을 찾을 수 없습니다. 먼저 백업을 진행해 주세요.");
                    return;
                }

                CAT_fileStorage("download", {
                    file: backupFile,
                    onload: (blob) => {
                        const reader = new FileReader();
                        reader.onload = (event) => {
                            try {
                                const importedData = JSON.parse(event.target.result);
                                if (confirm("기존 데이터에 클라우드 백업 데이터를 합치시겠습니까? (취소 시 기존 데이터 덮어쓰기)")) {
                                    BackupManager.restore(importedData, true);
                                } else if (confirm("기존 데이터를 완전히 지우고 클라우드 데이터로 대체하시겠습니까?")) {
                                    BackupManager.restore(importedData, false);
                                } else {
                                    return;
                                }
                                alert("성공적으로 복원되었습니다!");
                                location.reload();
                            } catch (err) {
                                alert("백업 데이터 파일을 읽는 중 오류가 발생했습니다: " + err.message);
                            }
                        };
                        reader.readAsText(blob);
                    },
                    onerror: (err) => {
                        alert("백업 파일 다운로드 실패: " + JSON.stringify(err));
                    }
                });
            },
            onerror: (err) => {
                alert("파일 목록 조회 실패: " + JSON.stringify(err));
            }
        });
    }

    function downloadLocalBackup() {
        try {
            const dataStr = JSON.stringify(BackupManager.createPayload(BackupManager.createSnapshot()), null, 4);
            const blob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = BACKUP_FILE_NAME;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            alert("로컬 백업 생성 실패: " + e.message);
        }
    }

    function restoreLocalBackup() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const importedData = JSON.parse(event.target.result);
                    if (confirm("기존 데이터에 로컬 백업 데이터를 합치시겠습니까? (취소 시 기존 데이터 덮어쓰기)")) {
                        BackupManager.restore(importedData, true);
                    } else if (confirm("기존 데이터를 완전히 지우고 로컬 데이터로 대체하시겠습니까?")) {
                        BackupManager.restore(importedData, false);
                    } else {
                        return;
                    }
                    alert("성공적으로 복원되었습니다!");
                    location.reload();
                } catch (err) {
                    alert("파일 파싱 실패: 유효한 백업 파일이 아닙니다.");
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    const BACKUP_MENU_ICONS = {
        cloudUpload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M16 44h31a10 10 0 0 0 0-20 16 16 0 0 0-30-3 12 12 0 0 0-1 23Z" fill="none" stroke="#a9c7dc" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 39V25m-7 7 7-7 7 7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        cloudDownload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M16 44h31a10 10 0 0 0 0-20 16 16 0 0 0-30-3 12 12 0 0 0-1 23Z" fill="none" stroke="#a9c7dc" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 24v15m-7-7 7 7 7-7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        folderDownload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M7 18h19l5 6h26v26H7Z" fill="#243b4e" stroke="#a9c7dc" stroke-width="3.2" stroke-linejoin="round"/><path d="M32 29v14m-7-7 7 7 7-7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        folderUpload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M7 18h19l5 6h26v26H7Z" fill="#243b4e" stroke="#a9c7dc" stroke-width="3.2" stroke-linejoin="round"/><path d="M32 43V29m-7 7 7-7 7 7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    };

    function closeBackupPanel() {
        const overlay = document.getElementById('cracked_backup_overlay');
        if (overlay) overlay.remove();
        document.removeEventListener('keydown', handleBackupPanelKeydown, true);
    }

    function handleBackupPanelKeydown(event) {
        if (event.key === 'Escape') closeBackupPanel();
    }

    function createBackupAction(icon, label, description, action) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'backup-action';

        const iconContainer = document.createElement('span');
        iconContainer.className = 'backup-action-icon';
        iconContainer.innerHTML = icon;

        const textContainer = document.createElement('span');
        const labelElement = document.createElement('span');
        labelElement.className = 'backup-action-label';
        labelElement.textContent = label;
        const descriptionElement = document.createElement('span');
        descriptionElement.className = 'backup-action-description';
        descriptionElement.textContent = description;
        textContainer.append(labelElement, descriptionElement);
        button.append(iconContainer, textContainer);
        button.addEventListener('click', () => {
            closeBackupPanel();
            action();
        });
        return button;
    }

    function createSteamApiKeySection() {
        const section = document.createElement('div');
        section.className = 'steam-api-key-section';

        const label = document.createElement('label');
        label.className = 'steam-api-key-label';
        label.textContent = 'Steam Web API 키';
        label.htmlFor = 'steam_web_api_key_input';

        const row = document.createElement('div');
        row.className = 'steam-api-key-row';
        const input = document.createElement('input');
        input.id = 'steam_web_api_key_input';
        input.className = 'steam-api-key-input';
        input.type = 'password';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.placeholder = 'Steam Web API Key 입력';
        input.value = getSteamApiKey();

        const saveButton = document.createElement('button');
        saveButton.type = 'button';
        saveButton.className = 'steam-api-key-save';
        saveButton.textContent = '저장';

        const status = document.createElement('span');
        status.className = 'steam-api-key-status';
        status.textContent = getSteamApiKey()
            ? 'API 키가 이 브라우저의 Tampermonkey 저장소에 저장되어 있습니다.\n클라우드·로컬 백업에는 포함되지 않습니다. 키를 변경하려면 새 키를 입력하세요.'
            : 'Steam Web API 키가 필요합니다. 발급: https://steamcommunity.com/dev · 키는 클라우드·로컬 백업에 포함되지 않습니다.';

        saveButton.addEventListener('click', async () => {
            const value = input.value.trim();
            GM_setValue(STEAM_API_KEY_STORAGE_KEY, value);
            gameMetadataCache = {};
            GM_setValue(STEAM_METADATA_CACHE_KEY, {});
            steamMetadataStatus = '';
            if (!value) {
                status.textContent = 'API 키를 삭제했습니다.';
                if (isCrackedGamesPage()) showCrackedGamesPage();
                return;
            }

            saveButton.disabled = true;
            saveButton.textContent = '확인 중...';
            status.textContent = 'Steam Web API 연결을 확인하고 있습니다.';
            try {
                // 알려진 공개 App ID 한 개로 키와 엔드포인트 응답을 테스트합니다.
                const testItems = await steamWebApiRequest(['570'], 'koreana', 0);
                if (!testItems.some(item => String(item.appid) === '570' && Number(item.success) === 1)) {
                    throw new Error('API 응답은 받았지만 테스트 게임 메타데이터가 반환되지 않았습니다.');
                }
                status.textContent = 'Steam Web API 연결 성공. 메타데이터를 불러올 수 있습니다.';
                if (isCrackedGamesPage()) showCrackedGamesPage();
            } catch (error) {
                status.textContent = `저장은 완료했지만 API 연결에 실패했습니다: ${error.message}`;
            } finally {
                saveButton.disabled = false;
                saveButton.textContent = '저장';
            }
        });

        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') saveButton.click();
        });
        row.append(input, saveButton);
        section.append(label, row, status);
        return section;
    }

    function openBackupPanel() {
        closeBackupPanel();

        const overlay = document.createElement('div');
        overlay.id = 'cracked_backup_overlay';
        overlay.addEventListener('click', event => {
            if (event.target === overlay) closeBackupPanel();
        });

        const dialog = document.createElement('section');
        dialog.id = 'cracked_backup_dialog';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', '설정');

        const header = document.createElement('div');
        header.className = 'backup-dialog-header';
        const title = document.createElement('h2');
        title.className = 'backup-dialog-title';
        title.textContent = '설정';
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'backup-dialog-close';
        closeButton.textContent = '×';
        closeButton.setAttribute('aria-label', '닫기');
        closeButton.addEventListener('click', closeBackupPanel);
        header.append(title, closeButton);

        const content = document.createElement('div');
        content.className = 'backup-dialog-content';
        content.append(
            createBackupAction(BACKUP_MENU_ICONS.cloudUpload, '클라우드 백업', '로컬 데이터를 클라우드에 저장', () => uploadBackup(false)),
            createBackupAction(BACKUP_MENU_ICONS.cloudDownload, '클라우드 복원', '클라우드 백업 데이터를 가져오기', restoreCloudBackup),
            createBackupAction(BACKUP_MENU_ICONS.folderDownload, '로컬 백업', 'JSON 백업 파일 다운로드', downloadLocalBackup),
            createBackupAction(BACKUP_MENU_ICONS.folderUpload, '로컬 복원', 'JSON 백업 파일 불러오기', restoreLocalBackup)
        );

        const apiKeySection = createSteamApiKeySection();

        const footer = document.createElement('div');
        footer.className = 'backup-dialog-footer';
        footer.textContent = 'Steam API 키는 이 브라우저의 Tampermonkey 저장소에만 보관되며 클라우드·로컬 백업 파일에는 포함되지 않습니다.';

        dialog.append(header, content, apiKeySection, footer);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);
        document.addEventListener('keydown', handleBackupPanelKeydown, true);
        closeButton.focus();
    }

    // 설정 메뉴에서 백업·복원 및 Steam API 키를 함께 관리합니다.
    GM_registerMenuCommand("설정", openBackupPanel);

    // --- 실행 제어 ---
    if (isWishlistPage()) initWishlistGrid();
    consumePendingNativeWishlistAdd();
    applyHighlights();
    handleCrackedPageRoute();

    // 페이지가 열려 있는 동안 6시간마다 비교합니다. 첫 실행 시에도 한 번 즉시 비교합니다.
    checkAndAutoBackup();
    window.setInterval(checkAndAutoBackup, AUTO_BACKUP_INTERVAL);
    window.addEventListener('hashchange', handleCrackedPageRoute);
    window.addEventListener('resize', updateCrackedGamesPageOffset);

    installHighlightMutationObserver({
        document,
        window,
        MutationObserver,
        applyHighlights,
        debounceMs: HIGHLIGHT_APPLY_DEBOUNCE_MS,
        ownedSelector: SCRIPT_OWNED_MUTATION_SELECTOR
    });
}
