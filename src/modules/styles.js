// Steam page styles are isolated from stateful runtime logic.
export function installStyles(GM_addStyle) {
    GM_addStyle(`
        /* 1. 하이라이트 배경 스타일 (제공 데이터 100% 복제) */
        body:not(.app_details_page) .manual-highlight {
            background-color: rgb(0, 206, 103) !important;
            background-image: linear-gradient(135deg, rgba(0, 0, 0, 0.7) 10%, rgba(0, 0, 0, 0) 100%) !important;
            position: relative !important;
            box-sizing: content-box !important;
            box-shadow: rgba(0, 0, 0, 0.4) 0px 0px 0px 9999px !important;
            clip-path: inset(0 0 0 0);
            color: rgb(255, 255, 255) !important;
            transition: outline 0.1s ease, box-shadow 0.1s ease !important;
        }

        /* 2. 내부 텍스트 스타일 (v4.1 원본 데이터 100% 복제) */

        /* [최종 할인 가격] 원본 스타일 유지 */
        .manual-highlight .discount_final_price {
            display: block !important;
            color: rgba(255, 255, 255, 0.65) !important;
            font: 300 13px / 16px "Motiva Sans", sans-serif !important;
            font-weight: 300 !important;
            font-size: 13px !important;
            line-height: 16px !important;
            text-decoration: none !important;
        }

        /* [태그 영역] */
        .manual-highlight .tab_item_top_tags {
            display: block !important;
            color: rgba(255, 255, 255, 0.31) !important;
            font: 400 12px / 20px Arial, Helvetica, sans-serif !important;
            font-weight: 400 !important;
            font-size: 12px !important;
            line-height: 20px !important;
            text-overflow: ellipsis !important;
            white-space: nowrap !important;
            overflow: hidden !important;
        }
        .manual-highlight .top_tag {
            color: rgba(255, 255, 255, 0.31) !important;
            font-weight: 400 !important;
        }

        /* [할인 전 원가] */
        .manual-highlight .discount_original_price {
            position: relative !important;
            color: rgba(255, 255, 255, 0.31) !important;
            font: 300 11px / 12px "Motiva Sans", sans-serif !important;
            font-weight: 300 !important;
            font-size: 11px !important;
            line-height: 12px !important;
            text-decoration: line-through !important;
        }

        /* [출시일 등 기타 정보] */
        .manual-highlight .search_released {
            color: rgba(255, 255, 255, 0.31) !important;
            font-weight: 300 !important;
        }

        /* 3. 복돌 배지 및 상호작용 스타일 (기존 유지) */
        .highlight-check-btn {
            position: absolute !important;
            left: 8px !important;
            top: 8px !important;
            z-index: 10 !important;
            display: flex !important;
            align-items: center !important;
            padding: 3px 8px !important;
            column-gap: 4px !important;
            border-radius: 3px !important;
            background: rgba(16, 124, 16, 0.1) !important;
            border: 0.8px solid rgba(13, 107, 13, 0.2) !important;
            cursor: pointer;
            transition: all 0.2s ease !important;
            pointer-events: auto;
            user-select: none;
            opacity: 0.3;
            box-sizing: content-box !important;
        }

        .tab_item .highlight-check-btn,
        .tab_row_item .highlight-check-btn,
        .search_result_row .highlight-check-btn,
        .discovery_queue_item .highlight-check-btn { left: 4px !important; top: 4px !important; }
        .highlight-check-btn.pushed-down { top: 36px !important; }
        .tab_row_item .highlight-check-btn.pushed-down,
        .search_result_row .highlight-check-btn.pushed-down { top: 32px !important; }

        .tab_item:hover .highlight-check-btn,
        .search_result_row:hover .highlight-check-btn,
        .discovery_queue_item:hover .highlight-check-btn,
        .highlight-check-btn:hover {
            opacity: 0.8 !important;
            background: rgba(16, 124, 16, 0.6) !important;
        }

        .highlight-check-btn,
        #cracked_games_page .cracked-game-status-button {
            --cracked-steam-brand-icon: url(\"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiIgZmlsbD0iI2ZmZiI+PHBhdGggZD0iTS4zMjkgMTAuMzMzQTguMDEgOC4wMSAwIDAgMCA3Ljk5IDE2QzEyLjQxNCAxNiAxNiAxMi40MTggMTYgOHMtMy41ODYtOC04LjAwOS04QTguMDA2IDguMDA2IDAgMCAwIDAgNy40NjhsLjAwMy4wMDYgNC4zMDQgMS43NjlBMi4yIDIuMiAwIDAgMSA1LjYyIDguODhsMS45Ni0yLjg0NC0uMDAxLS4wNGEzLjA0NiAzLjA0NiAwIDAgMSAzLjA0Mi0zLjA0MyAzLjA0NiAzLjA0NiAwIDAgMSAzLjA0MiAzLjA0MyAzLjA0NyAzLjA0NyAwIDAgMS0zLjExMSAzLjA0NGwtMi44MDQgMmEyLjIyMyAyLjIyMyAwIDAgMS0zLjA3NSAyLjExIDIuMjIgMi4yMiAwIDAgMS0xLjMxMi0xLjU2OEwuMzMgMTAuMzMzWiIvPjxwYXRoIGQ9Ik00Ljg2OCAxMi42ODNhMS43MTUgMS43MTUgMCAwIDAgMS4zMTgtMy4xNjUgMS43IDEuNyAwIDAgMC0xLjI2My0uMDJsMS4wMjMuNDI0YTEuMjYxIDEuMjYxIDAgMSAxLS45NyAyLjMzbC0uOTktLjQxYTEuNyAxLjcgMCAwIDAgLjg4Mi44NFptMy43MjYtNi42ODdhMi4wMyAyLjAzIDAgMCAwIDIuMDI3IDIuMDI5IDIuMDMgMi4wMyAwIDAgMCAyLjAyNy0yLjAyOSAyLjAzIDIuMDMgMCAwIDAtMi4wMjctMi4wMjcgMi4wMyAyLjAzIDAgMCAwLTIuMDI3IDIuMDI3bTIuMDMtMS41MjdhMS41MjQgMS41MjQgMCAxIDEtLjAwMiAzLjA0OCAxLjUyNCAxLjUyNCAwIDAgMSAuMDAyLTMuMDQ4Ii8+PC9zdmc+\");
        }

        .highlight-check-btn::before {
            content: '';
            display: block !important;
            width: 14px !important;
            height: 14px !important;
            background-image: var(--cracked-steam-brand-icon);
            background-size: contain;
            background-repeat: no-repeat;
            background-position: center;
            flex-shrink: 0;
        }

        .highlight-check-btn::after {
            content: '복돌';
            font-size: 11px !important;
            line-height: 11px !important;
            font-weight: 500 !important;
            letter-spacing: 0.2px !important;
            color: #ffffff !important;
            font-family: "Motiva Sans", sans-serif;
            white-space: nowrap !important;
        }

        .highlight-check-btn.active {
            opacity: 1 !important;
            background: linear-gradient(135deg, rgb(16, 124, 16) 0%, rgb(14, 122, 14) 100%) !important;
            border: 0.8px solid rgb(13, 107, 13) !important;
            box-shadow: 0 1.5px 4px rgba(0, 0, 0, 0.4) !important;
        }

        .btn_buy_custom {
            margin-right: 5px !important;
            display: inline-block !important;
            cursor: pointer;
            transition: background 0.2s;
            border-radius: 2px;
            padding: 0 8px !important;
            line-height: 30px !important;
            text-align: center;
        }
        .btn_buy_custom.active { background: linear-gradient(to right, #8dbd06 0%, #536904 100%) !important; }
        .btn_buy_custom.active span { color: #ffffff !important; font-weight: 500; }

        /* 4. 복돌 체크 게임 모음 페이지 */
        body.cracked-games-view {
            background: #1b2838 !important;
            overflow: hidden !important;
        }
        body.cracked-games-view #global_header {
            position: relative !important;
            z-index: 10001 !important;
        }
        #cracked_games_page {
            position: fixed;
            top: 104px;
            right: 0;
            bottom: 0;
            left: 0;
            z-index: 10000;
            box-sizing: border-box;
            width: 100%;
            overflow-x: hidden;
            overflow-y: auto;
            padding: 36px 24px 64px;
            background: #1b2838;
            color: #c7d5e0;
            font-family: Arial, Helvetica, sans-serif;
        }
        #cracked_games_page .cracked-page-inner {
            width: 100%;
            max-width: 1200px;
            margin: 0 auto;
        }
        #cracked_games_page .cracked-page-heading {
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 14px;
            margin-bottom: 22px;
            padding-bottom: 16px;
            border-bottom: 1px solid rgba(199, 213, 224, 0.16);
        }
        #cracked_games_page .cracked-page-actions {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            flex-wrap: wrap;
            gap: 8px;
        }
        #cracked_games_page .cracked-page-title {
            margin: 0;
            color: #ffffff;
            font-size: 28px;
            line-height: 1.2;
            font-weight: 600;
        }
        #cracked_games_page .cracked-page-count {
            margin-top: 8px;
            color: #8f98a0;
            font-size: 13px;
        }
        #cracked_games_page .cracked-library-toolbar {
            display: flex;
            flex-direction: column;
            gap: 11px;
            margin: 0 0 18px;
            padding: 13px 14px;
            border: 1px solid rgba(199, 213, 224, 0.12);
            background: rgba(12, 20, 29, 0.42);
        }
        #cracked_games_page .cracked-toolbar-controls {
            display: grid;
            grid-template-columns: minmax(200px, 1.5fr) repeat(6, minmax(106px, 1fr)) auto;
            gap: 8px;
            align-items: center;
        }
        #cracked_games_page .cracked-search-input,
        #cracked_games_page .cracked-filter-select,
        #cracked_games_page .cracked-clear-filters {
            display: block;
            width: 100%;
            min-width: 0;
            height: 34px;
            box-sizing: border-box;
            border: 1px solid #40566b;
            border-radius: 2px;
            padding: 0 9px;
            background: #172330;
            color: #dfe7ed;
            font: 12px Arial, Helvetica, sans-serif;
        }
        #cracked_games_page .cracked-search-input::placeholder { color: #8292a2; }
        #cracked_games_page .cracked-search-input:focus,
        #cracked_games_page .cracked-filter-select:focus {
            outline: 1px solid #66c0f4;
            border-color: #66c0f4;
        }
        #cracked_games_page .cracked-clear-filters {
            width: auto;
            padding: 0 12px;
            white-space: nowrap;
            cursor: pointer;
            background: #263d52;
        }
        #cracked_games_page .cracked-clear-filters:hover { background: #365d7a; color: #fff; }
        #cracked_games_page .cracked-tag-overview {
            display: flex;
            flex-direction: column;
            gap: 7px;
            padding-top: 10px;
            border-top: 1px solid rgba(199, 213, 224, 0.1);
        }
        #cracked_games_page .cracked-tag-overview-head,
        #cracked_games_page .cracked-library-view-options {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px 14px;
        }
        #cracked_games_page .cracked-tag-overview-title {
            color: #c7d5e0;
            font-size: 11px;
            font-weight: 600;
        }
        #cracked_games_page .cracked-tag-overview-summary {
            color: #71869a;
            font-size: 10px;
        }
        #cracked_games_page .cracked-tag-cloud {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
        }
        #cracked_games_page .cracked-tag-chip {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            min-height: 24px;
            border: 1px solid rgba(102, 192, 244, 0.2);
            border-radius: 2px;
            padding: 2px 8px;
            background: rgba(42, 71, 94, 0.48);
            color: #b8c9d8;
            font-size: 10.5px;
            cursor: pointer;
            transition: background 0.12s ease, border-color 0.12s ease;
        }
        #cracked_games_page .cracked-tag-chip:hover {
            border-color: rgba(102, 192, 244, 0.65);
            background: rgba(42, 71, 94, 0.9);
        }
        #cracked_games_page .cracked-tag-chip[aria-pressed="true"] {
            border-color: #66c0f4;
            background: #315b78;
            color: #fff;
        }
        #cracked_games_page .cracked-tag-chip-count { color: #7f9bb0; font-size: 9px; }
        #cracked_games_page .cracked-tag-more {
            align-self: flex-start;
            border: 0;
            padding: 2px 0;
            background: transparent;
            color: #66c0f4;
            font-size: 10px;
            cursor: pointer;
        }
        #cracked_games_page .cracked-group-toggle {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: #aebdca;
            font-size: 11px;
            cursor: pointer;
            user-select: none;
        }
        #cracked_games_page .cracked-group-toggle input { accent-color: #66c0f4; }
        #cracked_games_page .cracked-active-filter-summary {
            color: #8292a2;
            font-size: 10px;
        }
        #cracked_games_page .cracked-games-results { min-width: 0; }
        #cracked_games_page .cracked-series-group { margin: 0 0 24px; }
        #cracked_games_page .cracked-series-heading {
            display: flex;
            align-items: baseline;
            gap: 9px;
            margin: 0 0 10px;
            padding: 0 0 7px;
            border-bottom: 1px solid rgba(199, 213, 224, 0.14);
            color: #e5eaf0;
            font-size: 16px;
            font-weight: 600;
        }
        #cracked_games_page .cracked-series-count { color: #8292a2; font-size: 10px; font-weight: 400; }
        #cracked_games_page .cracked-filter-empty {
            padding: 48px 16px;
            background: rgba(0, 0, 0, 0.12);
            color: #8292a2;
            text-align: center;
            font-size: 13px;
        }
        #cracked_games_page .cracked-back-button {
            border: 0;
            border-radius: 2px;
            padding: 9px 14px;
            background: #2a475e;
            color: #dfe7ed;
            font-size: 13px;
            cursor: pointer;
        }
        #cracked_games_page .cracked-back-button:hover {
            background: #365d7a;
            color: #ffffff;
        }
        #sbe-wishlist-grid-root {
            width: min(1200px, calc(100% - 40px));
            margin: 22px auto 34px;
            color: #c7d5e0;
            font-family: Arial, Helvetica, sans-serif;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-grid {
            display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px;
        }
        #wishlist_ctn .wishlist_row.sbe-wishlist-native-hidden { display: none !important; }
        [data-rfd-droppable-id="droppable"].sbe-wishlist-native-hidden { display: none !important; }
        #sbe-wishlist-grid-root .sbe-wishlist-card {
            position: relative; z-index: 0; display: flex; flex-direction: column; min-width: 0; overflow: visible;
            background: #243447; box-shadow: 0 2px 8px rgba(0,0,0,.22);
            transition: transform .16s ease, background .16s ease;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card:hover { z-index: 10; transform: translateY(-3px); background: #2b4056; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-link { position: relative; display: block; color: inherit; text-decoration: none; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-image-wrap {
            position: relative; z-index: 1; width: 100%; aspect-ratio: 460 / 215; overflow: visible; background: #17212d;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-image-wrap:hover { z-index: 5; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-image,
        #sbe-wishlist-grid-root .sbe-wishlist-card-preview {
            position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-preview {
            z-index: 1; border-radius: 2px; transform: scale(1); transform-origin: center;
            box-shadow: 0 3px 12px rgba(0,0,0,.28);
            transition: transform .18s ease, box-shadow .18s ease;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-image-wrap:hover .sbe-wishlist-card-preview {
            transform: scale(1.08); box-shadow: 0 12px 30px rgba(0,0,0,.58);
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-body {
            display: flex; flex: 1 1 auto; min-width: 0; flex-direction: column; gap: 3px; padding: 9px 11px 7px;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-name {
            display: -webkit-box; overflow: hidden; min-height: 2.4em; max-height: 2.4em;
            color: #e5eaf0; font-size: 15px; line-height: 1.2; font-weight: 650;
            margin: 0; text-decoration: none; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-name:hover { color: #66c0f4; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-price-line {
            display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px; margin: 0; min-height: 13px; line-height: 1;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-price { margin-top: 0; color: #c6d4df; font-size: 11px; line-height: 1.15; font-weight: 600; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-price.discounted { color: #a4d007; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-price.unknown { color: #8292a2; font-size: 10px; font-weight: 400; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-original-price {
            color: #8292a2; font-size: 9.5px; line-height: 1.2; text-decoration: line-through;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-review { color: #8f98a0; font-size: 11px; line-height: 1.35; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-review.positive { color: #a4d007; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-review.mixed { color: #d6b65c; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-review.negative { color: #d97970; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 1px; }
        #sbe-wishlist-grid-root .sbe-wishlist-card-tags span {
            max-width: 100%; overflow: hidden; padding: 4px 7px; border-radius: 3px;
            background: rgba(102,192,244,.12); color: #a9cfe7; font-size: 10px; line-height: 1.2;
            text-overflow: ellipsis; white-space: nowrap;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-tags span.is-empty {
            padding: 0; background: transparent; color: #778899;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-footer {
            display: flex; align-items: center; justify-content: space-between; gap: 8px;
            margin-top: auto; padding-top: 3px;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-card-added-date {
            min-width: 0; overflow: hidden; color: #8292a2; font-size: 10px;
            text-overflow: ellipsis; white-space: nowrap;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-toggle {
            display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center;
            position: relative; z-index: 2; pointer-events: auto;
            min-width: 64px; min-height: 25px; padding: 0 10px; border: 1px solid rgba(143,152,160,.25);
            border-radius: 4px; background: rgba(15,25,36,.55); color: #b8c7d5;
            font-size: 10.5px; font-weight: 600; cursor: pointer; transition: background .15s ease, border-color .15s ease, color .15s ease;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-toggle:hover {
            border-color: rgba(102,192,244,.55); background: rgba(102,192,244,.16); color: #dff3ff;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-toggle.is-removed {
            border-color: rgba(164,208,7,.35); background: rgba(112,145,0,.13); color: #c2df65;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-toggle.is-removed:hover {
            border-color: rgba(164,208,7,.7); background: rgba(112,145,0,.25); color: #e3f5a5;
        }
        #sbe-wishlist-grid-root .sbe-wishlist-toggle:disabled { opacity: .55; cursor: wait; }
        #sbe-wishlist-grid-root .sbe-wishlist-toggle.is-error {
            border-color: rgba(217,121,112,.7); background: rgba(145,48,42,.22); color: #ffaaa2;
        }
        @media (max-width: 900px) {
            #sbe-wishlist-grid-root { width: calc(100% - 28px); }
            #sbe-wishlist-grid-root .sbe-wishlist-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
            #sbe-wishlist-grid-root .sbe-wishlist-card-body { padding: 8px; }
        }
        @media (max-width: 600px) {
            #sbe-wishlist-grid-root .sbe-wishlist-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
            #sbe-wishlist-grid-root .sbe-wishlist-card-name { font-size: 13px; }
        }
        #cracked_games_page .cracked-games-grid {
            display: grid;
            grid-template-columns: repeat(5, minmax(0, 1fr));
            gap: 16px;
        }
        #cracked_games_page .cracked-game-card {
            display: flex;
            flex-direction: column;
            overflow: hidden;
            min-width: 0;
            background: #243447;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.22);
            transition: transform 0.16s ease, background 0.16s ease;
        }
        #cracked_games_page .cracked-game-card:hover {
            transform: translateY(-3px);
            background: #2b4056;
        }
        #cracked_games_page .cracked-game-link {
            display: block;
            color: inherit;
            text-decoration: none;
        }
        #cracked_games_page .cracked-game-image-wrap {
            position: relative;
            width: 100%;
            aspect-ratio: 460 / 215; /* Steam header 이미지 비율에 맞춰 좌우 잘림 방지 */
            overflow: hidden;
            background: #17212d;
        }
        #cracked_games_page .cracked-game-image {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: contain; /* 이미지 전체 표시: 좌우 크롭 방지 */
        }
        #cracked_games_page .cracked-game-image-fallback {
            display: flex;
            width: 100%;
            height: 100%;
            align-items: center;
            justify-content: center;
            padding: 8px;
            box-sizing: border-box;
            color: #738496;
            font-size: 12px;
            text-align: center;
        }
        #cracked_games_page .cracked-game-info {
            display: flex;
            flex: 1 1 auto; /* 같은 그리드 행의 카드 높이를 끝까지 채움 */
            min-width: 0;
            min-height: 70px;
            box-sizing: border-box;
            flex-direction: column;
            gap: 0;
            padding: 5px 7px 0;
        }
        #cracked_games_page .cracked-game-name {
            display: -webkit-box;
            overflow: hidden;
            min-height: 0;
            max-height: 2.34em;
            margin: 0 0 4px;
            color: #e5eaf0;
            font-size: 13px;
            line-height: 1.17;
            font-weight: 600;
            text-decoration: none;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 2;
        }
        #cracked_games_page .cracked-game-name:hover,
        #cracked_games_page .cracked-game-price:hover {
            color: #66c0f4;
        }
        #cracked_games_page .cracked-game-price-line {
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            gap: 4px;
            margin: 0;
            min-height: 13px;
            line-height: 1;
        }
        #cracked_games_page .cracked-game-price {
            color: #c6d4df;
            font-size: 11px;
            line-height: 1.15;
            font-weight: 600;
            text-decoration: none;
        }
        #cracked_games_page .cracked-game-price.discounted {
            color: #a4d007;
        }
        #cracked_games_page .cracked-game-original-price {
            color: #8292a2;
            font-size: 9.5px;
            line-height: 1.2;
            text-decoration: line-through;
        }
        #cracked_games_page .cracked-game-price.unknown {
            color: #8292a2;
            font-size: 10px;
            font-weight: 400;
        }
        #cracked_games_page .cracked-game-footer {
            display: flex;
            flex: 0 0 auto;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            margin-top: auto;
            min-width: 0;
        }
        #cracked_games_page .cracked-game-actions {
            display: flex;
            flex: 0 0 auto;
            align-items: center;
            justify-content: flex-end;
            box-sizing: border-box;
            padding: 0 0 4px;
        }
        #cracked_games_page .cracked-game-status-button {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            column-gap: 4px !important;
            min-width: 66px;
            height: 21px !important;
            min-height: 21px !important;
            margin-right: 0 !important;
            padding: 0 8px !important;
            border-radius: 2px !important;
            font-size: 10.5px !important;
            line-height: 21px !important;
            text-align: center;
            box-sizing: border-box !important;
        }
        #cracked_games_page .cracked-game-status-button::before {
            content: '';
            display: inline-block !important;
            flex: 0 0 12px;
            width: 12px !important;
            height: 12px !important;
            background-image: var(--cracked-steam-brand-icon);
            background-size: contain;
            background-repeat: no-repeat;
            background-position: center;
        }
        #cracked_games_page .cracked-game-status-button span {
            display: inline-block !important;
            padding: 0 !important;
            font-size: inherit !important;
            line-height: inherit !important;
            white-space: nowrap;
        }
        #cracked_games_page .cracked-empty-state {
            padding: 70px 20px;
            text-align: center;
            color: #8f98a0;
            background: rgba(0, 0, 0, 0.12);
        }
        #cracked_games_page .cracked-empty-title {
            margin-bottom: 10px;
            color: #c7d5e0;
            font-size: 19px;
            font-weight: 600;
        }
        /* 5. 백업/복원 패널 및 구름·폴더 내부 화살표 SVG 아이콘 */
        #cracked_backup_overlay {
            position: fixed;
            inset: 0;
            z-index: 20000;
            display: flex;
            align-items: center;
            justify-content: center;
            box-sizing: border-box;
            padding: 20px;
            background: rgba(0, 0, 0, 0.76);
            font-family: Arial, Helvetica, sans-serif;
        }
        #cracked_backup_dialog {
            width: min(560px, 100%);
            max-height: calc(100vh - 40px);
            overflow-y: auto;
            overflow-x: hidden;
            border: 1px solid rgba(102, 192, 244, 0.2);
            border-radius: 4px;
            background: #171d25;
            color: #c7d5e0;
            box-shadow: 0 18px 60px rgba(0, 0, 0, 0.55);
        }
        #cracked_backup_dialog .backup-dialog-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            padding: 19px 22px;
            border-bottom: 1px solid rgba(199, 213, 224, 0.12);
            background: #1b2838;
        }
        #cracked_backup_dialog .backup-dialog-title {
            margin: 0;
            color: #ffffff;
            font-size: 19px;
            font-weight: 600;
        }
        #cracked_backup_dialog .backup-dialog-close {
            width: 30px;
            height: 30px;
            border: 0;
            border-radius: 2px;
            background: transparent;
            color: #8f98a0;
            font-size: 24px;
            line-height: 1;
            cursor: pointer;
        }
        #cracked_backup_dialog .backup-dialog-close:hover {
            background: rgba(255, 255, 255, 0.08);
            color: #ffffff;
        }
        #cracked_backup_dialog .backup-dialog-content {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            padding: 20px;
        }
        #cracked_backup_dialog .backup-action {
            display: flex;
            align-items: center;
            gap: 13px;
            min-width: 0;
            padding: 15px 13px;
            border: 1px solid rgba(199, 213, 224, 0.12);
            border-radius: 3px;
            background: #202d3b;
            color: #c7d5e0;
            text-align: left;
            cursor: pointer;
            transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
        }
        #cracked_backup_dialog .backup-action:hover {
            transform: translateY(-1px);
            border-color: rgba(102, 192, 244, 0.48);
            background: #2a4054;
        }
        #cracked_backup_dialog .backup-action-icon {
            display: block;
            flex: 0 0 48px;
            width: 48px;
            height: 48px;
        }
        #cracked_backup_dialog .backup-action-label {
            display: block;
            color: #ffffff;
            font-size: 14px;
            line-height: 1.35;
            font-weight: 600;
        }
        #cracked_backup_dialog .backup-action-description {
            display: block;
            margin-top: 5px;
            color: #8f98a0;
            font-size: 11px;
            line-height: 1.4;
        }

        #cracked_backup_dialog .steam-api-key-section {
            margin: 0 20px 16px;
            padding: 13px 14px;
            border: 1px solid rgba(102, 192, 244, 0.18);
            border-radius: 3px;
            background: #1b2838;
        }
        #cracked_backup_dialog .steam-api-key-label {
            display: block;
            margin-bottom: 7px;
            color: #ffffff;
            font-size: 12px;
            font-weight: 600;
        }
        #cracked_backup_dialog .steam-api-key-row {
            display: flex;
            gap: 8px;
        }
        #cracked_backup_dialog .steam-api-key-input {
            flex: 1;
            min-width: 0;
            height: 34px;
            box-sizing: border-box;
            border: 1px solid #40566b;
            border-radius: 2px;
            padding: 0 9px;
            background: #101820;
            color: #e5eaf0;
            font-size: 12px;
        }
        #cracked_backup_dialog .steam-api-key-input:focus {
            outline: 1px solid #66c0f4;
            border-color: #66c0f4;
        }
        #cracked_backup_dialog .steam-api-key-save {
            flex: 0 0 auto;
            border: 0;
            border-radius: 2px;
            padding: 0 12px;
            background: #2a475e;
            color: #ffffff;
            font-size: 12px;
            cursor: pointer;
        }
        #cracked_backup_dialog .steam-api-key-save:hover { background: #365d7a; }
        #cracked_backup_dialog .steam-api-key-status {
            display: block;
            margin-top: 7px;
            color: #8f98a0;
            font-size: 10px;
            line-height: 1.45;
            white-space: pre-line;
        }

        #cracked_backup_dialog .backup-dialog-footer {
            padding: 0 20px 17px;
            color: #687786;
            font-size: 11px;
            line-height: 1.5;
        }

        /* API 키 전용 팝업: 입력 필드와 버튼을 한 줄로 정렬하고 폭을 내용에 맞춥니다. */
        #cracked_backup_dialog.cracked-api-key-dialog {
            display: flex;
            flex-direction: column;
            width: min(460px, calc(100vw - 32px));
            max-width: 460px;
            padding: 0;
            border-radius: 5px;
            box-sizing: border-box;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .backup-dialog-header {
            min-height: 58px;
            padding: 14px 19px;
            box-sizing: border-box;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .backup-dialog-title {
            font-size: 18px;
            line-height: 1.3;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-section {
            display: block;
            width: auto;
            margin: 18px;
            padding: 17px;
            box-sizing: border-box;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-label {
            margin: 0 0 9px;
            font-size: 13px;
            line-height: 1.3;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-row {
            display: flex;
            flex-direction: row;
            align-items: stretch;
            gap: 8px;
            width: 100%;
            min-width: 0;
            box-sizing: border-box;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-input {
            display: block;
            flex: 1 1 auto;
            width: 0;
            min-width: 0;
            height: 40px;
            margin: 0;
            padding: 0 11px;
            border: 1px solid #40566b;
            border-radius: 3px;
            box-sizing: border-box;
            background: #101820;
            color: #e5eaf0;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 13px;
            line-height: 40px;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-save {
            display: inline-flex;
            flex: 0 0 76px;
            align-items: center;
            justify-content: center;
            width: 76px;
            min-width: 76px;
            height: 40px;
            margin: 0;
            padding: 0 12px;
            border: 0;
            border-radius: 3px;
            box-sizing: border-box;
            background: #2a475e;
            color: #ffffff;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 13px;
            line-height: 1;
            white-space: nowrap;
            cursor: pointer;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-status {
            margin-top: 10px;
            font-size: 11px;
            line-height: 1.5;
            overflow-wrap: anywhere;
        }
        #cracked_backup_dialog.cracked-api-key-dialog .backup-dialog-footer {
            padding: 0 18px 18px;
            font-size: 10.5px;
            line-height: 1.5;
        }
        @media (max-width: 480px) {
            #cracked_backup_dialog .backup-dialog-content { grid-template-columns: 1fr; }
        }

        @media (max-width: 1120px) {
            #cracked_games_page .cracked-toolbar-controls {
                grid-template-columns: minmax(220px, 1.5fr) repeat(3, minmax(130px, 1fr));
            }
            #cracked_games_page .cracked-clear-filters { width: 100%; }
        }
        @media (max-width: 900px) {
            #cracked_games_page .cracked-toolbar-controls { grid-template-columns: repeat(3, minmax(0, 1fr)); }
            #cracked_games_page .cracked-search-input { grid-column: span 2; }
        }
        @media (max-width: 680px) {
            #cracked_games_page .cracked-toolbar-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            #cracked_games_page .cracked-search-input { grid-column: 1 / -1; }
        }
        @media (max-width: 900px) {
            #cracked_games_page .cracked-games-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
            #cracked_games_page .cracked-game-name { font-size: 12px; }
            #cracked_games_page .cracked-game-info { min-height: 70px; }
        }
        @media (max-width: 680px) {
            #cracked_games_page .cracked-games-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
            #cracked_games_page .cracked-game-info { min-height: 68px; padding: 5px 6px 0; }
            #cracked_games_page .cracked-game-actions { margin-left: -6px; margin-right: -6px; }
            #cracked_games_page .cracked-game-name { font-size: 12px; max-height: 2.34em; }
        }
        @media (max-width: 520px) {
            #cracked_games_page { padding: 20px 10px 36px; }
            #cracked_games_page .cracked-page-title { font-size: 21px; }
            #cracked_games_page .cracked-page-actions { width: 100%; justify-content: flex-start; }
            #cracked_games_page .cracked-library-toolbar { padding: 10px; gap: 9px; }
            #cracked_games_page .cracked-toolbar-controls { gap: 6px; }
            #cracked_games_page .cracked-filter-select,
            #cracked_games_page .cracked-search-input,
            #cracked_games_page .cracked-clear-filters { height: 32px; font-size: 11px; }
            #cracked_games_page .cracked-games-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
            #cracked_games_page .cracked-game-info { min-height: 66px; padding: 4px 5px 0; }
            #cracked_games_page .cracked-game-actions { margin-left: -5px; margin-right: -5px; }
            #cracked_games_page .cracked-game-name { font-size: 11.5px; max-height: 2.34em; }
            #cracked_games_page .cracked-game-price { font-size: 10px; }
            #cracked_games_page .cracked-game-status-button { min-width: 60px; height: 20px !important; min-height: 20px !important; line-height: 20px !important; font-size: 10px !important; }
            #cracked_backup_dialog .steam-api-key-section { margin: 0 14px 14px; }
            #cracked_backup_dialog .steam-api-key-row { flex-direction: column; }
            #cracked_backup_dialog .steam-api-key-save { height: 32px; }
            #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-section { margin: 14px; padding: 14px; }
            #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-row { flex-direction: column; }
            #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-input { width: 100%; height: 40px; }
            #cracked_backup_dialog.cracked-api-key-dialog .steam-api-key-save { width: 100%; min-width: 0; flex-basis: 40px; height: 40px; }
        }

    `);
}
