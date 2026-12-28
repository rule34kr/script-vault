/* Persistent state, configuration, and shared helpers — ordered source fragment; shared IIFE scope is intentional. */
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
    const STEAM_METADATA_CACHE_VERSION = 5;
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

