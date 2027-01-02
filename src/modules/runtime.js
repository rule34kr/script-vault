// All stateful Steam-page behavior runs in one ESM-owned lexical scope.
// Pure helpers are imported by src/main.js and bundled into the same userscript IIFE.
export function startRuntime() {


    installStyles(GM_addStyle);

    const gameStateStore = createGameStateStore({ getValue: GM_getValue, setValue: GM_setValue });


    if (window.location.href.includes('/app/')) {
        document.body.classList.add('app_details_page');
    }

    let highlightedGames = gameStateStore.loadHighlightedGames();
    const BACKUP_ADDED_AT_PROPERTY = '__crackedGameAddedAt';
    const BACKUP_CUSTOM_NAMES_PROPERTY = '__crackedGameCustomNames';
    let gameAddedAt = gameStateStore.loadGameAddedAt();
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
        gameStateStore.saveHighlightedGames(highlightedGames);
    }
    const storedPendingUnmarks = gameStateStore.loadPendingUnmarks();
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
        gameStateStore.saveHighlightedGames(highlightedGames);
        gameStateStore.saveGameAddedAt(gameAddedAt);
        pendingUnmarkGames = {};
    }
    gameStateStore.savePendingUnmarks(pendingUnmarkGames);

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
    if (addedAtStorageChanged) gameStateStore.saveGameAddedAt(gameAddedAt);

    function persistGameAddedAt() {
        gameStateStore.saveGameAddedAt(gameAddedAt);
    }

    const BACKUP_FILE_NAME = "steam_highlighted_games.json";
    const AUTO_BACKUP_INTERVAL = 6 * 60 * 60 * 1000; // 6시간
    const CRACKED_PAGE_HASH = '#cracked-games';
    const CRACKED_PAGE_URL = `${window.location.origin}/${CRACKED_PAGE_HASH}`;
    let crackedPageRenderToken = 0;
        const STEAM_METADATA_CACHE_VERSION = 6;
    const STEAM_METADATA_CACHE_TTL = 6 * 60 * 60 * 1000;
    const STEAM_METADATA_BATCH_SIZE = 20;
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
    let gameMetadataCache = gameStateStore.loadMetadataCache();
    if (!gameMetadataCache || typeof gameMetadataCache !== 'object' || Array.isArray(gameMetadataCache)) {
        gameMetadataCache = {};
    }

    // 사용자 지정 게임명은 API 메타데이터 캐시와 분리해 보관합니다.
    let customGameNames = gameStateStore.loadCustomGameNames();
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
        gameStateStore.saveCustomGameNames(customGameNames);
        gameStateStore.saveMetadataCache(gameMetadataCache);
    }

    function persistCustomGameNames() {
        gameStateStore.saveCustomGameNames(customGameNames);
    }

    let steamMetadataStatus = '';
    let steamTagNameCache = gameStateStore.loadTagNameCache();
    if (!steamTagNameCache || typeof steamTagNameCache !== 'object' || Array.isArray(steamTagNameCache)) {
        steamTagNameCache = {};
    }
    let crackedViewState = loadCrackedViewSettings(gameStateStore.loadCrackedViewSettings());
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

    const wishlistController = createWishlistController({
        window, document, MutationObserver, createWishlistState,
        getWishlistRows: () => getWishlistRows(document),
        getWishlistAppId, getWishlistNativeInfo, findNativeWishlistRemoveControl,
        gameMetadataCache, getSafeGameName, fetchMetadataBatch, isMetadataFresh,
        delay, steamMetadataBatchSize: STEAM_METADATA_BATCH_SIZE
    });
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
        return gameStateStore.getSteamApiKey();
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

    const deduplicateTagNameBatch = createRequestDeduplicator();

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
                const localized = await deduplicateTagNameBatch('koreana:' + batch.slice().sort().join(','), () => steamLocalizedTagNamesRequest(batch, 'koreana', 1));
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
                    const english = await deduplicateTagNameBatch('english:' + batch.slice().sort().join(','), () => steamLocalizedTagNamesRequest(batch, 'english', 1));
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
        gameStateStore.saveTagNameCache(steamTagNameCache);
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
        gameStateStore.saveMetadataCache(gameMetadataCache);
    }

    const deduplicateMetadataBatch = createRequestDeduplicator();

    async function fetchMetadataBatch(appIds) {
        const ids = normalizeSteamAppIds(appIds);
        if (!ids.length) return [];
        const key = ids.slice().sort().join(',');
        return deduplicateMetadataBatch(key, () => fetchMetadataBatchInternal(ids));
    }

    async function fetchMetadataBatchInternal(appIds) {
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
        gameStateStore.saveCrackedViewSettings(crackedViewState);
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

    const ImageLoader = createImageLoader({
        window, getSteamApiKey,
        storeItemImageAssetKeys: STORE_ITEM_IMAGE_ASSET_KEYS,
        storeImageCdnHosts: STORE_IMAGE_CDN_HOSTS,
        legacyImageFiles: LEGACY_IMAGE_FILES,
        legacyImageCdnHosts: LEGACY_IMAGE_CDN_HOSTS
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
        if (image && fallback) ImageLoader.setGameCardImage(image, fallback, appId, metadata);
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
        createGameStatusButton: (...args) => gameLibraryController.createGameStatusButton(...args),
        formatCrackedAddedDate: timestamp => gameLibraryController.formatCrackedAddedDate(timestamp)
    });
    const gameLibraryController = createGameLibraryController({
        document, highlightedGames, pendingUnmarkGames,
        togglePendingUnmark: appId => togglePendingUnmark(appId), toggleGame: appId => toggleGame(appId),
        getGameMetadataCache: () => gameMetadataCache, getSafeGameName,
        customGameNames, persistCustomGameNames, gameAddedAt, persistGameAddedAt,
        getCrackedViewState: () => crackedViewState, getMarkedAppIds,
        gameLibrary: GameLibrary, getSteamApiKey, imageLoader: ImageLoader, updateGamePrice
    });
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
                const card = gameLibraryController.buildGameCard(appId, gameMetadataCache[appId]);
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

    const highlightController = createHighlightController({
        document, window, highlightedGames,
        ensureTopNavMenu,
        toggleGame: appId => toggleGame(appId),
        createGameStatusButton: (...args) => GameLibrary.createGameStatusButton(...args)
    });
    const applyHighlights = highlightController.applyHighlights;

    function persistPendingUnmarks() {
        gameStateStore.savePendingUnmarks(pendingUnmarkGames);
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
        gameStateStore.savePendingUnmarks(pendingUnmarkGames);
        if (changed) gameStateStore.saveHighlightedGames(highlightedGames);
        if (timestampsChanged) persistGameAddedAt();
        return changed;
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
        gameStateStore.saveHighlightedGames(highlightedGames);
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
        gameStateStore.savePendingUnmarks(pendingUnmarkGames);
        gameStateStore.saveHighlightedGames(highlightedGames);
        persistGameAddedAt();
    }

    function getBackupGameData() {
        const snapshot = { ...(highlightedGames || {}) };
        Object.keys(pendingUnmarkGames).forEach(appId => delete snapshot[appId]);
        const customNames = {};
        Object.keys(snapshot).forEach(appId => {
            const customName = customGameNames[appId];
            if (typeof customName === 'string' && customName.trim()) customNames[appId] = customName.trim();
        });
        snapshot[BACKUP_CUSTOM_NAMES_PROPERTY] = customNames;
        return snapshot;
    }

    const BackupManager = createBackupManager({
        window, document, Blob, URL, FileReader, location, CAT_fileStorage, alert, confirm, console,
        setValue: GM_setValue, backupFileName: BACKUP_FILE_NAME, autoBackupInterval: AUTO_BACKUP_INTERVAL,
        createSnapshot: getBackupGameData, createPayload: data => buildBackupData(data, gameAddedAt),
        serialize: serializeGameData, restore: applyImportedBackupData, getSteamApiKey,
        saveSteamApiKey: value => gameStateStore.saveSteamApiKey(value),
        clearMetadataCache: () => {
            gameMetadataCache = {};
            gameStateStore.saveMetadataCache({});
            steamMetadataStatus = '';
        },
        testSteamApiKey: async () => {
            const testItems = await steamWebApiRequest(['570'], 'koreana', 0);
            if (!testItems.some(item => String(item.appid) === '570' && Number(item.success) === 1)) {
                throw new Error('API 응답은 받았지만 테스트 게임 메타데이터가 반환되지 않았습니다.');
            }
        },
        isCrackedGamesPage, showCrackedGamesPage
    });
    GM_registerMenuCommand("설정", BackupManager.openBackupPanel);

    // --- 실행 제어 ---
    if (wishlistController.isWishlistPage()) wishlistController.initWishlistGrid();
    wishlistController.consumePendingNativeWishlistAdd();
    applyHighlights();
    handleCrackedPageRoute();

    // 페이지가 열려 있는 동안 6시간마다 비교합니다. 첫 실행 시에도 한 번 즉시 비교합니다.
    BackupManager.checkAndAutoBackup();
    window.setInterval(BackupManager.checkAndAutoBackup, AUTO_BACKUP_INTERVAL);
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
