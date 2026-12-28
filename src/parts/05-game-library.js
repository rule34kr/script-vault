    function getCrackedGameMetadata(appId) {
        return gameMetadataCache[String(appId)] || {};
    }

    function getCrackedGameName(appId, metadata = getCrackedGameMetadata(appId)) {
        return getSafeGameName(metadata, appId) || String(metadata.defaultName || metadata.name || appId);
    }

    function getCrackedGamePriceValue(metadata) {
        if (metadata && metadata.is_free) return 0;
        const value = metadata && metadata.final_price_cents;
        return value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
            ? null : Number(value);
    }

    function getCrackedGameFranchise(metadata) {
        return metadata && Array.isArray(metadata.franchises) ? String(metadata.franchises[0] || '') : '';
    }

    // 검색 결과 문자열은 메타데이터 참조와 사용자 지정 이름이 바뀔 때만 다시 계산합니다.
    const crackedGameSearchTextCache = new Map();
    const crackedGameNameCollator = new Intl.Collator('ko-KR', { numeric: true, sensitivity: 'base' });

    function getCrackedGameSearchText(appId, metadata) {
        const key = String(appId);
        const customName = String(customGameNames[key] || '');
        const cached = crackedGameSearchTextCache.get(key);
        if (cached && cached.metadata === metadata && cached.customName === customName &&
            cached.developers === metadata.developers && cached.publishers === metadata.publishers &&
            cached.franchises === metadata.franchises && cached.genres === metadata.genres &&
            cached.tags === metadata.tags) {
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
        crackedGameSearchTextCache.set(key, {
            metadata,
            customName,
            developers: metadata.developers,
            publishers: metadata.publishers,
            franchises: metadata.franchises,
            genres: metadata.genres,
            tags: metadata.tags,
            text
        });
        return text;
    }

    function matchesCrackedGameFilters(appId, query = crackedViewState.query.trim().toLocaleLowerCase(), selectedTagIds = null) {
        const metadata = getCrackedGameMetadata(appId);
        if (query && !getCrackedGameSearchText(appId, metadata).includes(query)) return false;

        const price = getCrackedGamePriceValue(metadata);
        switch (crackedViewState.price) {
            case 'discounted': if (!(Number(metadata.discount_percent) > 0)) return false; break;
            case 'free': if (!metadata.is_free) return false; break;
            case 'paid': if (metadata.is_free || price === null || price <= 0) return false; break;
            case 'unknown': if (metadata.is_free || price !== null) return false; break;
        }

        if (crackedViewState.genre !== 'all' && !(metadata.genres || []).includes(crackedViewState.genre)) return false;
        if (crackedViewState.franchise !== 'all' && !(metadata.franchises || []).includes(crackedViewState.franchise)) return false;
        if (crackedViewState.developer !== 'all' && !(metadata.developers || []).includes(crackedViewState.developer)) return false;
        if (crackedViewState.platform !== 'all') {
            const platforms = metadata.platforms;
            if (platforms && typeof platforms[crackedViewState.platform] === 'boolean' && !platforms[crackedViewState.platform]) return false;
        }
        if (crackedViewState.selectedTags.length) {
            const tagIds = new Set((metadata.tags || []).map(tag => String(tag.tagid)));
            const requiredTagIds = selectedTagIds || new Set(crackedViewState.selectedTags.map(String));
            if (![...requiredTagIds].every(tagId => tagIds.has(tagId))) return false;
        }
        return true;
    }

    function compareCrackedGames(appIdA, appIdB) {
        const a = getCrackedGameMetadata(appIdA);
        const b = getCrackedGameMetadata(appIdB);
        const nameCompare = crackedGameNameCollator.compare(getCrackedGameName(appIdA, a), getCrackedGameName(appIdB, b));
        const priceA = getCrackedGamePriceValue(a);
        const priceB = getCrackedGamePriceValue(b);
        const releaseA = Number(a.release_timestamp) || 0;
        const releaseB = Number(b.release_timestamp) || 0;
        const ratingA = a.review_percent_positive !== null && a.review_percent_positive !== undefined &&
            Number.isFinite(Number(a.review_percent_positive)) ? Number(a.review_percent_positive) : -1;
        const ratingB = b.review_percent_positive !== null && b.review_percent_positive !== undefined &&
            Number.isFinite(Number(b.review_percent_positive)) ? Number(b.review_percent_positive) : -1;
        const addedAtA = Number(gameAddedAt[String(appIdA)]) || 0;
        const addedAtB = Number(gameAddedAt[String(appIdB)]) || 0;
        switch (crackedViewState.sort) {
            case 'added-desc': return addedAtB - addedAtA || nameCompare || (Number(appIdA) - Number(appIdB));
            case 'added-asc': return addedAtA - addedAtB || nameCompare || (Number(appIdA) - Number(appIdB));
            case 'name-desc': return -nameCompare;
            case 'price-asc':
            case 'price-desc': {
                if (priceA === null && priceB !== null) return 1;
                if (priceB === null && priceA !== null) return -1;
                if (priceA === null && priceB === null) return Number(appIdA) - Number(appIdB);
                return crackedViewState.sort === 'price-asc' ? priceA - priceB : priceB - priceA;
            }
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
