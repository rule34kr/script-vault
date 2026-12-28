/* Steam API, metadata construction, and image loading — ordered source fragment; shared IIFE scope is intentional. */
    function getMarkedAppIds() {
        return Object.keys(highlightedGames || {})
            .filter(appId => !!highlightedGames[appId] && /^\d+$/.test(String(appId)))
            .sort((a, b) => Number(a) - Number(b));
    }

    function getSteamApiKey() {
        const value = GM_getValue(STEAM_API_KEY_STORAGE_KEY, '');
        return typeof value === 'string' ? value.trim() : '';
    }

    function isValidGameName(value, appId) {
        if (typeof value !== 'string') return false;
        const name = value.trim();
        return !!name && name !== String(appId) && !/^app\s*id\s*[:#]?\s*\d+$/i.test(name);
    }

    function containsHangul(value) {
        return typeof value === 'string' && /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(value);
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

    function delay(milliseconds) {
        return new Promise(resolve => window.setTimeout(resolve, milliseconds));
    }

    function steamWebApiRequest(appIds, language, retryCount = 2) {
        const apiKey = getSteamApiKey();
        if (!apiKey) return Promise.reject(new Error('Steam Web API 키가 설정되지 않았습니다. 설정 패널에서 입력하세요.'));
        if (typeof GM_xmlhttpRequest !== 'function') {
            return Promise.reject(new Error('GM_xmlhttpRequest 권한이 없습니다. Tampermonkey 스크립트를 다시 저장하고 권한을 확인하세요.'));
        }

        const payload = {
            ids: appIds.map(appId => ({ appid: Number(appId) })),
            context: { language, country_code: 'KR', steam_realm: 1 },
            data_request: {
                include_assets: true,
                include_basic_info: true,
                include_release: true,
                include_platforms: true,
                include_reviews: true,
                include_tag_count: STEAM_TAGS_PER_GAME,
                include_all_purchase_options: true,
                include_best_purchase_option: true
            }
        };
        const url = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?' +
            'key=' + encodeURIComponent(apiKey) +
            '&format=json&input_json=' + encodeURIComponent(JSON.stringify(payload));

        return new Promise((resolve, reject) => {
            let attempt = 0;
            const send = () => {
                attempt++;
                GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    timeout: 20000,
                    headers: { 'Accept': 'application/json' },
                    onload: response => {
                        try {
                            if (response.status < 200 || response.status >= 300) {
                                throw new Error(`Steam Web API HTTP ${response.status}`);
                            }
                            const parsed = JSON.parse(response.responseText);
                            const items = parsed && parsed.response && parsed.response.store_items;
                            if (!Array.isArray(items)) {
                                const message = parsed && (parsed.error || parsed.message || parsed.response && parsed.response.error);
                                throw new Error(message ? String(message) : 'Steam Web API 응답에 store_items가 없습니다. API 키 또는 응답 형식을 확인하세요.');
                            }
                            resolve(items);
                        } catch (error) {
                            if (attempt <= retryCount) {
                                delay(700 * Math.pow(2, attempt - 1)).then(send);
                            } else {
                                reject(error);
                            }
                        }
                    },
                    onerror: () => {
                        if (attempt <= retryCount) delay(700 * Math.pow(2, attempt - 1)).then(send);
                        else reject(new Error('Steam Web API 네트워크 요청에 실패했습니다.'));
                    },
                    ontimeout: () => {
                        if (attempt <= retryCount) delay(700 * Math.pow(2, attempt - 1)).then(send);
                        else reject(new Error('Steam Web API 요청 시간이 초과되었습니다.'));
                    }
                });
            };
            send();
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

        return new Promise((resolve, reject) => {
            let attempt = 0;
            const send = () => {
                attempt++;
                GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    timeout: 15000,
                    headers: { 'Accept': 'application/json' },
                    onload: response => {
                        try {
                            if (response.status < 200 || response.status >= 300) {
                                throw new Error(`Steam 태그 이름 API HTTP ${response.status}`);
                            }
                            const parsed = JSON.parse(response.responseText);
                            const tags = parsed && parsed.response && parsed.response.tags;
                            if (!Array.isArray(tags)) throw new Error('Steam 태그 이름 API 응답 형식이 올바르지 않습니다.');
                            resolve(tags);
                        } catch (error) {
                            if (attempt <= retryCount) delay(500 * attempt).then(send);
                            else reject(error);
                        }
                    },
                    onerror: () => {
                        if (attempt <= retryCount) delay(500 * attempt).then(send);
                        else reject(new Error('Steam 태그 이름 조회에 실패했습니다.'));
                    },
                    ontimeout: () => {
                        if (attempt <= retryCount) delay(500 * attempt).then(send);
                        else reject(new Error('Steam 태그 이름 조회 시간이 초과되었습니다.'));
                    }
                });
            };
            send();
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

