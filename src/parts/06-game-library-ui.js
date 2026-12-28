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

