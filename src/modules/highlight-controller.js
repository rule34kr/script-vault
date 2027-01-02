// Applies cracked-game highlighting to Steam store rows and detail pages.
export function createHighlightController({ document, window, highlightedGames, ensureTopNavMenu, toggleGame, createGameStatusButton }) {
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
            const appId = window.location.pathname.match(/^\\/app\\/(\\d+)/)?.[1];
            if (appId && !document.getElementById('manual_buy_btn')) {
                const status = createGameStatusButton(
                    appId,
                    'btnv6_blue_hoverfade btn_medium responsive_hidden btn_buy_custom'
                );
                status.button.id = 'manual_buy_btn';

                // Steam varies the detail-page purchase layout by product and viewport.
                // Prefer the original action row, then fall back to the wishlist/purchase area.
                const queueButton = document.querySelector('a.btnv6_blue_hoverfade.btn_medium.right.responsive_hidden');
                const wishlistArea = document.querySelector('#add_to_wishlist_area');
                const purchaseArea = document.querySelector('#game_area_purchase, #game_area_purchase_game, .game_area_purchase');
                if (queueButton?.parentNode) {
                    queueButton.parentNode.insertBefore(status.button, queueButton);
                } else if (wishlistArea?.parentNode) {
                    wishlistArea.parentNode.insertBefore(status.button, wishlistArea);
                } else if (purchaseArea) {
                    purchaseArea.appendChild(status.button);
                }
            }
        }
    }
    return Object.freeze({ applyHighlights });
}
