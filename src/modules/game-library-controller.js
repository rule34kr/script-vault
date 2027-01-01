// Game-library card and status interactions, isolated from the runtime closure.
export function createGameLibraryController({
    document, highlightedGames, pendingUnmarkGames, togglePendingUnmark, toggleGame,
    getGameMetadataCache, getSafeGameName, customGameNames, persistCustomGameNames,
    gameAddedAt, persistGameAddedAt, getCrackedViewState, getMarkedAppIds,
    gameLibrary, getSteamApiKey, imageLoader, updateGamePrice
}) {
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


    function editCrackedGameName(appId, nameElement) {
        if (nameElement.querySelector('input')) return;
        const metadata = getGameMetadataCache()[appId] || {};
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
        input.value = gameLibrary.formatCrackedAddedDate(gameAddedAt[appId]).replace(/\D/g, '');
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
                dateElement.textContent = gameLibrary.formatCrackedAddedDate(gameAddedAt[appId]);
                if (getCrackedViewState().sort === 'added-desc' || getCrackedViewState().sort === 'added-asc') {
                    gameLibrary.applyCrackedGameViewState(getMarkedAppIds());
                }
            } else if (event.key === 'Escape') {
                event.preventDefault();
                dateElement.textContent = gameLibrary.formatCrackedAddedDate(gameAddedAt[appId]);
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
        imageLoader.setGameCardImage(image, fallback, appId, data);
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
        const status = gameLibrary.createGameStatusButton(
            appId,
            'btnv6_blue_hoverfade btn_medium btn_buy_custom cracked-game-status-button',
            true
        );
        actions.appendChild(status.button);

        const addedDate = document.createElement('div');
        addedDate.textContent = gameLibrary.formatCrackedAddedDate(gameAddedAt[String(appId)]);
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


    return Object.freeze({ createGameStatusButton, formatCrackedAddedDate, editCrackedGameName, editCrackedAddedDate, buildGameCard });
}
