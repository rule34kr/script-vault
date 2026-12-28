// ==UserScript==
// @name         Steam Bokdol Enhancer
// @name:ko      스팀 복돌 인핸서
// @namespace    https://github.com/rule34kr/script-vault
// @version      5.32
// @updateURL    https://raw.githubusercontent.com/rule34kr/script-vault/main/scripts/steam-bokdol-enhancer.user.js
// @downloadURL  https://raw.githubusercontent.com/rule34kr/script-vault/main/scripts/steam-bokdol-enhancer.user.js
// @description     Enhances the Steam Store with interactive game highlighting and a dedicated library for managing marked games. Browse your collection with search, sorting, filters, tag selection, and franchise grouping. Retrieve game details, prices, images, release dates, platforms, developers, and review scores through the Steam Web API. Includes local and cloud backup, restore, and automatic backup support.
// @description:ko  Steam 상점에 게임 하이라이트 및 복돌 게임 관리 기능을 추가합니다. 게임을 직접 표시하거나 해제하고, 별도의 게임 목록에서 검색·정렬·가격 및 장르 필터링·태그 선택·프랜차이즈별 그룹화를 이용할 수 있습니다. Steam Web API를 통해 게임 정보, 가격, 이미지, 출시일, 지원 플랫폼, 개발사 및 평가 정보를 가져오며, 로컬·클라우드 백업과 복원 및 자동 백업 기능도 제공합니다.
// @author       ChatGPT
// @license      MIT
// @icon         https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQF7MpO1Z-zamKS_eYLxaxFAnsXjCmnFq_bnw&s
// @match        https://store.steampowered.com/*
// @exclude      https://store.steampowered.com/wishlist/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        CAT_fileStorage
// @grant        GM_xmlhttpRequest
// @connect      api.steampowered.com
// ==/UserScript==
(function() {
    'use strict';

// Bundled from src/modules/steam-transport.js
// Stateless transport helpers shared by Steam API endpoints.
function delay(milliseconds) {
    return new Promise(resolve => window.setTimeout(resolve, milliseconds));
}

// Centralized Steam JSON transport, retry, timeout, and response parsing.
function requestSteamJson({
    url,
    timeout,
    retryCount,
    retryDelay,
    httpErrorPrefix,
    parseResponse,
    networkErrorMessage,
    timeoutErrorMessage
}) {
    if (typeof GM_xmlhttpRequest !== 'function') {
        return Promise.reject(new Error('GM_xmlhttpRequest 권한이 없습니다. Tampermonkey 스크립트를 다시 저장하고 권한을 확인하세요.'));
    }

    return new Promise((resolve, reject) => {
        let attempt = 0;
        const retryOrReject = (error, finalMessage = null) => {
            if (attempt <= retryCount) {
                delay(retryDelay(attempt)).then(send);
            } else {
                reject(finalMessage ? new Error(finalMessage) : error);
            }
        };
        const send = () => {
            attempt++;
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                timeout,
                headers: { 'Accept': 'application/json' },
                onload: response => {
                    try {
                        if (response.status < 200 || response.status >= 300) {
                            throw new Error(`${httpErrorPrefix} HTTP ${response.status}`);
                        }
                        resolve(parseResponse(JSON.parse(response.responseText)));
                    } catch (error) {
                        retryOrReject(error);
                    }
                },
                onerror: () => retryOrReject(new Error(networkErrorMessage), networkErrorMessage),
                ontimeout: () => retryOrReject(new Error(timeoutErrorMessage), timeoutErrorMessage)
            });
        };
        send();
    });
}

// Bundled from src/modules/game-name-utils.js
// Pure game-name validation helpers; no Steam or browser state is accessed.
function isValidGameName(value, appId) {
    if (typeof value !== 'string') return false;
    const name = value.trim();
    return !!name && name !== String(appId) && !/^app\s*id\s*[:#]?\s*\d+$/i.test(name);
}

function containsHangul(value) {
    return typeof value === 'string' && /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(value);
}

// Bundled from src/modules/metadata-utils.js
// Pure Steam StoreBrowse metadata parsers; no storage, DOM, or network access.
function getPurchasePrice(item) {
    const purchase = item && (item.best_purchase_option ||
        (Array.isArray(item.purchase_options) && item.purchase_options[0]) || null);
    if (!purchase) {
        return {
            isFree: !!(item && item.is_free),
            finalFormatted: '',
            originalFormatted: '',
            discountPercent: 0,
            finalPriceCents: null,
            originalPriceCents: null
        };
    }
    const finalFormatted = String(
        purchase.formatted_final_price || purchase.formatted_price || purchase.final_formatted || ''
    ).trim();
    const originalFormatted = String(
        purchase.formatted_original_price || purchase.original_formatted || ''
    ).trim();
    const discountPercent = Number(purchase.discount_pct ?? purchase.discount_percent ?? 0) || 0;
    const rawFinalPrice = purchase.final_price_in_cents ?? purchase.final_price ?? null;
    const rawOriginalPrice = purchase.original_price_in_cents ?? purchase.original_price ?? null;
    const finalPriceCents = rawFinalPrice === null || rawFinalPrice === '' || !Number.isFinite(Number(rawFinalPrice))
        ? null : Number(rawFinalPrice);
    const originalPriceCents = rawOriginalPrice === null || rawOriginalPrice === '' || !Number.isFinite(Number(rawOriginalPrice))
        ? null : Number(rawOriginalPrice);
    const isFree = !!(item && item.is_free) || /^(free|무료)$/i.test(finalFormatted) ||
        (finalPriceCents !== null && finalPriceCents === 0);
    return { isFree, finalFormatted, originalFormatted, discountPercent, finalPriceCents, originalPriceCents };
}

function readNamedMetadataList(value) {
    if (!Array.isArray(value)) return [];
    const names = value.map(entry => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object') return String(entry.name || entry.title || '').trim();
        return '';
    }).filter(Boolean);
    return [...new Set(names)];
}

function getBasicInfoLists(items, property) {
    const values = [];
    (items || []).forEach(item => {
        if (!item || typeof item !== 'object') return;
        const basicInfo = item.basic_info && typeof item.basic_info === 'object' ? item.basic_info : {};
        values.push(...readNamedMetadataList(basicInfo[property]));
        values.push(...readNamedMetadataList(item[property]));
    });
    return [...new Set(values)];
}

function getRawStoreTags(items) {
    const tagMap = new Map();
    (items || []).forEach(item => {
        if (!item || typeof item !== 'object') return;
        const rawTags = Array.isArray(item.tags) ? item.tags :
            (Array.isArray(item.tagids) ? item.tagids.map(tagid => ({ tagid })) : []);
        rawTags.forEach(tag => {
            const idValue = tag && typeof tag === 'object' ? tag.tagid : tag;
            const tagId = String(idValue || '');
            if (!/^\d+$/.test(tagId)) return;
            const weight = Number(tag && typeof tag === 'object' ? tag.weight : 0) || 0;
            const current = tagMap.get(tagId);
            if (!current || weight > current.weight) tagMap.set(tagId, { tagid: tagId, weight });
        });
    });
    return [...tagMap.values()].sort((a, b) => b.weight - a.weight);
}

function getReleaseTimestamp(items) {
    for (const item of items || []) {
        const release = item && item.release && typeof item.release === 'object' ? item.release : {};
        const value = Number(release.steam_release_date || release.original_release_date || release.original_steam_release_date || 0);
        if (Number.isFinite(value) && value > 0) return value;
    }
    return 0;
}

function getPlatformFlags(items) {
    for (const item of items || []) {
        const platforms = item && item.platforms && typeof item.platforms === 'object' ? item.platforms : null;
        if (!platforms) continue;
        return {
            windows: !!platforms.windows,
            mac: !!platforms.mac,
            linux: !!(platforms.steamos_linux || platforms.linux)
        };
    }
    return null;
}

function getReviewSummary(items) {
    for (const item of items || []) {
        const reviews = item && item.reviews && typeof item.reviews === 'object' ? item.reviews : null;
        if (!reviews) continue;
        const summary = reviews.summary_filtered || reviews.summary_unfiltered || reviews.summary_language_specific || {};
        const percent = summary.percent_positive === null || summary.percent_positive === undefined
            ? NaN : Number(summary.percent_positive);
        const count = summary.review_count === null || summary.review_count === undefined
            ? NaN : Number(summary.review_count);
        if (Number.isFinite(percent) || Number.isFinite(count)) {
            return {
                percentPositive: Number.isFinite(percent) ? percent : null,
                reviewCount: Number.isFinite(count) ? count : null
            };
        }
    }
    return { percentPositive: null, reviewCount: null };
}

// Bundled from src/modules/runtime.js
// All stateful Steam-page behavior runs in one ESM-owned lexical scope.
// Pure helpers are imported by src/main.js and bundled into the same userscript IIFE.
function startRuntime() {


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
        if (!apiKey) return Promise.reject(new Error('Steam Web API 키가 설정되지 않았습니다. 설정 패널에서 입력하세요.'));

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

    // Steam StoreBrowse는 별도 장르 필드 대신 태그를 제공하므로 대표 장르 태그로 분류합니다.
    function deriveGenreNames(tags, explicitGenres = []) {
        const result = new Set(readNamedMetadataList(explicitGenres));
        const tagNames = (tags || []).flatMap(tag => [tag.name, tag.englishName]).filter(Boolean)
            .map(name => String(name).trim().toLocaleLowerCase());
        GENRE_TAG_ALIASES.forEach(genre => {
            if (genre.aliases.some(alias => tagNames.includes(alias.toLocaleLowerCase()))) result.add(genre.label);
        });
        return [...result].sort((a, b) => a.localeCompare(b, 'ko-KR'));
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

    function buildMetadataRecord(appId, koreanItem, englishItem) {
        const existingCache = gameMetadataCache[appId] || {};
        const cached = existingCache.cacheVersion === STEAM_METADATA_CACHE_VERSION ? existingCache : {};
        const koName = koreanItem && Number(koreanItem.success) !== 0 &&
            isValidGameName(koreanItem.name, appId) && containsHangul(koreanItem.name)
            ? koreanItem.name.trim() : '';
        const enName = englishItem && Number(englishItem.success) !== 0 && isValidGameName(englishItem.name, appId)
            ? englishItem.name.trim() : '';
        const defaultSourceName = (koreanItem && Number(koreanItem.success) !== 0 && isValidGameName(koreanItem.name, appId)
            ? koreanItem.name.trim() : '') ||
            (englishItem && Number(englishItem.success) !== 0 && isValidGameName(englishItem.name, appId)
                ? englishItem.name.trim() : '');
        const selectedName = koName || enName || defaultSourceName || '';
        const items = [koreanItem, englishItem].filter(item => item && Number(item.success) !== 0);

        const imageCandidates = [
            ...ImageLoader.getStoreItemImageUrls(koreanItem, appId),
            ...ImageLoader.getStoreItemImageUrls(englishItem, appId)
        ];
        const uniqueImageCandidates = [...new Set(imageCandidates)];
        const imageUrl = uniqueImageCandidates[0] || cached.header_image || '';
        const imageFallback = uniqueImageCandidates[1] || cached.header_image_fallback || '';

        const purchaseSource = items.find(item => (
            item.is_free || item.best_purchase_option ||
            (Array.isArray(item.purchase_options) && item.purchase_options.length)
        )) || koreanItem || englishItem || {};
        const purchase = getPurchasePrice(purchaseSource);
        const franchises = getBasicInfoLists(items, 'franchises');
        const developers = getBasicInfoLists(items, 'developers');
        const publishers = getBasicInfoLists(items, 'publishers');
        const rawTags = getRawStoreTags(items);
        const explicitGenres = getBasicInfoLists(items, 'genres');
        const releaseTimestamp = getReleaseTimestamp(items);
        const platforms = getPlatformFlags(items);
        const reviews = getReviewSummary(items);
        const hasSuccessfulItem = items.length > 0;

        const record = {
            cacheVersion: STEAM_METADATA_CACHE_VERSION,
            cachedAt: Date.now(),
            name: selectedName,
            nameKo: koName,
            nameEn: enName,
            defaultName: defaultSourceName,
            header_image: imageUrl,
            header_image_fallback: imageFallback,
            header_image_candidates: uniqueImageCandidates.length ? uniqueImageCandidates : (cached.header_image_candidates || []),
            is_free: purchase.isFree,
            final_formatted: purchase.finalFormatted,
            initial_formatted: purchase.originalFormatted,
            final_price_cents: purchase.finalPriceCents,
            original_price_cents: purchase.originalPriceCents,
            discount_percent: purchase.discountPercent,
            currency: 'KRW',
            tag_ids: rawTags,
            tags: rawTags.map(tag => ({ ...tag, name: '', englishName: '' })),
            genres: explicitGenres,
            franchises,
            developers,
            publishers,
            release_timestamp: releaseTimestamp,
            platforms,
            review_percent_positive: reviews.percentPositive,
            review_count: reviews.reviewCount
        };
        record.genres = deriveGenreNames(record.tags, explicitGenres);
        if (!hasSuccessfulItem || (!record.name && !record.header_image && !record.final_formatted && !record.is_free)) {
            return null;
        }
        return record;
    }

    function indexStoreItemsByAppId(items) {
        const indexed = new Map();
        if (!Array.isArray(items)) return indexed;
        items.forEach(item => {
            if (item && item.appid !== undefined && item.appid !== null) {
                indexed.set(String(item.appid), item);
            }
        });
        return indexed;
    }

    function hasValidKoreanMetadataName(item, appId) {
        return !!(
            item &&
            Number(item.success) !== 0 &&
            isValidGameName(item.name, appId) &&
            containsHangul(item.name)
        );
    }

    function applyLocalizedTagNames(metadata) {
        metadata.tags = (metadata.tag_ids || []).map(tag => {
            const names = steamTagNameCache[String(tag.tagid)] || {};
            return {
                tagid: String(tag.tagid),
                weight: Number(tag.weight) || 0,
                name: String(names.name || names.englishName || '').trim(),
                englishName: String(names.englishName || '').trim()
            };
        });
        metadata.genres = deriveGenreNames(metadata.tags, metadata.genres || []);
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
                englishById.get(String(appId)) || null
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
                applyLocalizedTagNames(gameMetadataCache[appId]);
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

    // 백업 비교 시 객체 키 순서와 false 값 차이를 제거하고 App ID 목록만 비교합니다.
    function normalizeGameData(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('백업 데이터 형식이 올바르지 않습니다.');
        }
        const appIds = Object.keys(data)
            .filter(appId => /^\d+$/.test(appId) && !!data[appId])
            .sort((a, b) => Number(a) - Number(b));
        const normalized = {};
        appIds.forEach(appId => { normalized[appId] = true; });
        return normalized;
    }

    function normalizeAddedAtData(data, games = normalizeGameData(data)) {
        const rawAddedAt = data && data[BACKUP_ADDED_AT_PROPERTY] &&
            typeof data[BACKUP_ADDED_AT_PROPERTY] === 'object' && !Array.isArray(data[BACKUP_ADDED_AT_PROPERTY])
            ? data[BACKUP_ADDED_AT_PROPERTY] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const timestamp = Number(rawAddedAt[appId]);
            if (Number.isFinite(timestamp) && timestamp > 0) normalized[appId] = Math.floor(timestamp);
        });
        return normalized;
    }

    function normalizeCustomGameNames(data, games = normalizeGameData(data)) {
        const rawNames = data && data[BACKUP_CUSTOM_NAMES_PROPERTY] &&
            typeof data[BACKUP_CUSTOM_NAMES_PROPERTY] === 'object' && !Array.isArray(data[BACKUP_CUSTOM_NAMES_PROPERTY])
            ? data[BACKUP_CUSTOM_NAMES_PROPERTY] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const name = rawNames[appId];
            if (typeof name === 'string' && name.trim()) normalized[appId] = name.trim();
        });
        return normalized;
    }

    function buildBackupData(dataToBackup = getBackupGameData(), timestampSource = gameAddedAt) {
        const games = normalizeGameData(dataToBackup);
        const embeddedTimestamps = dataToBackup && dataToBackup[BACKUP_ADDED_AT_PROPERTY];
        const source = embeddedTimestamps && typeof embeddedTimestamps === 'object' && !Array.isArray(embeddedTimestamps)
            ? { [BACKUP_ADDED_AT_PROPERTY]: embeddedTimestamps }
            : { [BACKUP_ADDED_AT_PROPERTY]: timestampSource || {} };
        const payload = { ...games };
        payload[BACKUP_ADDED_AT_PROPERTY] = normalizeAddedAtData(source, games);
        payload[BACKUP_CUSTOM_NAMES_PROPERTY] = normalizeCustomGameNames(dataToBackup, games);
        return payload;
    }

    // 백업 데이터의 게임 목록, 추가 시각, 사용자 지정 타이틀명을 정규화합니다.
    // 구버전 백업에 사용자 지정 타이틀명 필드가 없어도 정상적으로 복원됩니다.
    function normalizeBackupSnapshot(data) {
        const games = normalizeGameData(data);
        const addedAt = normalizeAddedAtData(data, games);
        const customNames = normalizeCustomGameNames(data, games);
        return { games, addedAt, customNames };
    }

    function serializeGameData(data) {
        const snapshot = normalizeBackupSnapshot(data);
        return JSON.stringify({
            games: snapshot.games,
            addedAt: snapshot.addedAt,
            customNames: snapshot.customNames
        });
    }

    function parseBackupData(data) {
        return normalizeBackupSnapshot(data);
    }

    function fillMissingAddedAtTimestamps(games, addedAt) {
        const missingTimestampIds = Object.keys(games)
            .filter(appId => !(Number(addedAt[appId]) > 0));
        if (!missingTimestampIds.length) return;
        const commonImportTimestamp = Date.now();
        missingTimestampIds.forEach(appId => {
            addedAt[appId] = commonImportTimestamp;
        });
    }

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
        createPayload: buildBackupData,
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

    // 스크립트가 직접 만든 UI 변경은 Steam 목록 재처리를 유발하지 않도록 필터링합니다.
    function isScriptOwnedMutationNode(node) {
        return !!(
            node &&
            node.nodeType === Node.ELEMENT_NODE &&
            (node.matches(SCRIPT_OWNED_MUTATION_SELECTOR) || node.closest(SCRIPT_OWNED_MUTATION_SELECTOR))
        );
    }

    function shouldApplyHighlightsForMutations(records) {
        return records.some(record => {
            const target = record.target.nodeType === Node.ELEMENT_NODE
                ? record.target
                : record.target.parentElement;
            if (target && target.closest(SCRIPT_OWNED_MUTATION_SELECTOR)) return false;

            // Steam이 상단 메뉴나 게임 행을 재구성하며 스크립트 버튼을 제거한 경우에는 다시 삽입해야 합니다.
            const removedManagedControl = Array.from(record.removedNodes).some(node =>
                node.nodeType === Node.ELEMENT_NODE &&
                node.matches('#cracked_highlighter_nav, .highlight-check-btn, #manual_buy_btn')
            );
            if (removedManagedControl) return true;

            const changedNodes = [...record.addedNodes, ...record.removedNodes];
            if (changedNodes.length && changedNodes.every(isScriptOwnedMutationNode)) {
                return false;
            }
            return true;
        });
    }

    const pendingHighlightRows = new Set();
    let highlightApplyTimer = null;

    function collectAffectedGameRows(records) {
        const rows = new Set();
        const selector = 'a[data-ds-appid], div[data-ds-appid], .search_result_row, .tab_item';
        const addNode = node => {
            if (!node || node.nodeType !== Node.ELEMENT_NODE) return;
            const ownRow = node.matches(selector) ? node : node.closest(selector);
            if (ownRow) rows.add(ownRow);
            node.querySelectorAll(selector).forEach(row => rows.add(row));
        };

        records.forEach(record => {
            const target = record.target.nodeType === Node.ELEMENT_NODE
                ? record.target
                : record.target.parentElement;
            addNode(target);
            record.addedNodes.forEach(addNode);
        });
        return rows;
    }

    function scheduleApplyHighlights(candidateRows = null) {
        if (candidateRows === null) {
            pendingHighlightRows.clear();
        } else {
            candidateRows.forEach(row => pendingHighlightRows.add(row));
        }
        if (highlightApplyTimer !== null) window.clearTimeout(highlightApplyTimer);
        highlightApplyTimer = window.setTimeout(() => {
            highlightApplyTimer = null;
            const rows = [...pendingHighlightRows].filter(row => row.isConnected);
            pendingHighlightRows.clear();
            // App detail pages also contain a purchase-action insertion point that is not a game row.
            // Keep its recovery path intact without forcing full scans on search/list pages.
            const fullScanRequired = !rows.length && document.body.classList.contains('app_details_page');
            applyHighlights(fullScanRequired ? null : rows);
        }, HIGHLIGHT_APPLY_DEBOUNCE_MS);
    }

    // --- 실행 제어 ---
    applyHighlights();
    handleCrackedPageRoute();

    // 페이지가 열려 있는 동안 6시간마다 비교합니다. 첫 실행 시에도 한 번 즉시 비교합니다.
    checkAndAutoBackup();
    window.setInterval(checkAndAutoBackup, AUTO_BACKUP_INTERVAL);
    window.addEventListener('hashchange', handleCrackedPageRoute);
    window.addEventListener('resize', updateCrackedGamesPageOffset);

    const observer = new MutationObserver(records => {
        if (!shouldApplyHighlightsForMutations(records)) return;
        scheduleApplyHighlights(collectAffectedGameRows(records));
    });
    observer.observe(document.body, { childList: true, subtree: true });
}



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
        if (!apiKey) return Promise.reject(new Error('Steam Web API 키가 설정되지 않았습니다. 설정 패널에서 입력하세요.'));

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

    // Steam StoreBrowse는 별도 장르 필드 대신 태그를 제공하므로 대표 장르 태그로 분류합니다.
    function deriveGenreNames(tags, explicitGenres = []) {
        const result = new Set(readNamedMetadataList(explicitGenres));
        const tagNames = (tags || []).flatMap(tag => [tag.name, tag.englishName]).filter(Boolean)
            .map(name => String(name).trim().toLocaleLowerCase());
        GENRE_TAG_ALIASES.forEach(genre => {
            if (genre.aliases.some(alias => tagNames.includes(alias.toLocaleLowerCase()))) result.add(genre.label);
        });
        return [...result].sort((a, b) => a.localeCompare(b, 'ko-KR'));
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

    function buildMetadataRecord(appId, koreanItem, englishItem) {
        const existingCache = gameMetadataCache[appId] || {};
        const cached = existingCache.cacheVersion === STEAM_METADATA_CACHE_VERSION ? existingCache : {};
        const koName = koreanItem && Number(koreanItem.success) !== 0 &&
            isValidGameName(koreanItem.name, appId) && containsHangul(koreanItem.name)
            ? koreanItem.name.trim() : '';
        const enName = englishItem && Number(englishItem.success) !== 0 && isValidGameName(englishItem.name, appId)
            ? englishItem.name.trim() : '';
        const defaultSourceName = (koreanItem && Number(koreanItem.success) !== 0 && isValidGameName(koreanItem.name, appId)
            ? koreanItem.name.trim() : '') ||
            (englishItem && Number(englishItem.success) !== 0 && isValidGameName(englishItem.name, appId)
                ? englishItem.name.trim() : '');
        const selectedName = koName || enName || defaultSourceName || '';
        const items = [koreanItem, englishItem].filter(item => item && Number(item.success) !== 0);

        const imageCandidates = [
            ...ImageLoader.getStoreItemImageUrls(koreanItem, appId),
            ...ImageLoader.getStoreItemImageUrls(englishItem, appId)
        ];
        const uniqueImageCandidates = [...new Set(imageCandidates)];
        const imageUrl = uniqueImageCandidates[0] || cached.header_image || '';
        const imageFallback = uniqueImageCandidates[1] || cached.header_image_fallback || '';

        const purchaseSource = items.find(item => (
            item.is_free || item.best_purchase_option ||
            (Array.isArray(item.purchase_options) && item.purchase_options.length)
        )) || koreanItem || englishItem || {};
        const purchase = getPurchasePrice(purchaseSource);
        const franchises = getBasicInfoLists(items, 'franchises');
        const developers = getBasicInfoLists(items, 'developers');
        const publishers = getBasicInfoLists(items, 'publishers');
        const rawTags = getRawStoreTags(items);
        const explicitGenres = getBasicInfoLists(items, 'genres');
        const releaseTimestamp = getReleaseTimestamp(items);
        const platforms = getPlatformFlags(items);
        const reviews = getReviewSummary(items);
        const hasSuccessfulItem = items.length > 0;

        const record = {
            cacheVersion: STEAM_METADATA_CACHE_VERSION,
            cachedAt: Date.now(),
            name: selectedName,
            nameKo: koName,
            nameEn: enName,
            defaultName: defaultSourceName,
            header_image: imageUrl,
            header_image_fallback: imageFallback,
            header_image_candidates: uniqueImageCandidates.length ? uniqueImageCandidates : (cached.header_image_candidates || []),
            is_free: purchase.isFree,
            final_formatted: purchase.finalFormatted,
            initial_formatted: purchase.originalFormatted,
            final_price_cents: purchase.finalPriceCents,
            original_price_cents: purchase.originalPriceCents,
            discount_percent: purchase.discountPercent,
            currency: 'KRW',
            tag_ids: rawTags,
            tags: rawTags.map(tag => ({ ...tag, name: '', englishName: '' })),
            genres: explicitGenres,
            franchises,
            developers,
            publishers,
            release_timestamp: releaseTimestamp,
            platforms,
            review_percent_positive: reviews.percentPositive,
            review_count: reviews.reviewCount
        };
        record.genres = deriveGenreNames(record.tags, explicitGenres);
        if (!hasSuccessfulItem || (!record.name && !record.header_image && !record.final_formatted && !record.is_free)) {
            return null;
        }
        return record;
    }

    function indexStoreItemsByAppId(items) {
        const indexed = new Map();
        if (!Array.isArray(items)) return indexed;
        items.forEach(item => {
            if (item && item.appid !== undefined && item.appid !== null) {
                indexed.set(String(item.appid), item);
            }
        });
        return indexed;
    }

    function hasValidKoreanMetadataName(item, appId) {
        return !!(
            item &&
            Number(item.success) !== 0 &&
            isValidGameName(item.name, appId) &&
            containsHangul(item.name)
        );
    }

    function applyLocalizedTagNames(metadata) {
        metadata.tags = (metadata.tag_ids || []).map(tag => {
            const names = steamTagNameCache[String(tag.tagid)] || {};
            return {
                tagid: String(tag.tagid),
                weight: Number(tag.weight) || 0,
                name: String(names.name || names.englishName || '').trim(),
                englishName: String(names.englishName || '').trim()
            };
        });
        metadata.genres = deriveGenreNames(metadata.tags, metadata.genres || []);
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
                englishById.get(String(appId)) || null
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
                applyLocalizedTagNames(gameMetadataCache[appId]);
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

    // 백업 비교 시 객체 키 순서와 false 값 차이를 제거하고 App ID 목록만 비교합니다.
    function normalizeGameData(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('백업 데이터 형식이 올바르지 않습니다.');
        }
        const appIds = Object.keys(data)
            .filter(appId => /^\d+$/.test(appId) && !!data[appId])
            .sort((a, b) => Number(a) - Number(b));
        const normalized = {};
        appIds.forEach(appId => { normalized[appId] = true; });
        return normalized;
    }

    function normalizeAddedAtData(data, games = normalizeGameData(data)) {
        const rawAddedAt = data && data[BACKUP_ADDED_AT_PROPERTY] &&
            typeof data[BACKUP_ADDED_AT_PROPERTY] === 'object' && !Array.isArray(data[BACKUP_ADDED_AT_PROPERTY])
            ? data[BACKUP_ADDED_AT_PROPERTY] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const timestamp = Number(rawAddedAt[appId]);
            if (Number.isFinite(timestamp) && timestamp > 0) normalized[appId] = Math.floor(timestamp);
        });
        return normalized;
    }

    function normalizeCustomGameNames(data, games = normalizeGameData(data)) {
        const rawNames = data && data[BACKUP_CUSTOM_NAMES_PROPERTY] &&
            typeof data[BACKUP_CUSTOM_NAMES_PROPERTY] === 'object' && !Array.isArray(data[BACKUP_CUSTOM_NAMES_PROPERTY])
            ? data[BACKUP_CUSTOM_NAMES_PROPERTY] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const name = rawNames[appId];
            if (typeof name === 'string' && name.trim()) normalized[appId] = name.trim();
        });
        return normalized;
    }

    function buildBackupData(dataToBackup = getBackupGameData(), timestampSource = gameAddedAt) {
        const games = normalizeGameData(dataToBackup);
        const embeddedTimestamps = dataToBackup && dataToBackup[BACKUP_ADDED_AT_PROPERTY];
        const source = embeddedTimestamps && typeof embeddedTimestamps === 'object' && !Array.isArray(embeddedTimestamps)
            ? { [BACKUP_ADDED_AT_PROPERTY]: embeddedTimestamps }
            : { [BACKUP_ADDED_AT_PROPERTY]: timestampSource || {} };
        const payload = { ...games };
        payload[BACKUP_ADDED_AT_PROPERTY] = normalizeAddedAtData(source, games);
        payload[BACKUP_CUSTOM_NAMES_PROPERTY] = normalizeCustomGameNames(dataToBackup, games);
        return payload;
    }

    // 백업 데이터의 게임 목록, 추가 시각, 사용자 지정 타이틀명을 정규화합니다.
    // 구버전 백업에 사용자 지정 타이틀명 필드가 없어도 정상적으로 복원됩니다.
    function normalizeBackupSnapshot(data) {
        const games = normalizeGameData(data);
        const addedAt = normalizeAddedAtData(data, games);
        const customNames = normalizeCustomGameNames(data, games);
        return { games, addedAt, customNames };
    }

    function serializeGameData(data) {
        const snapshot = normalizeBackupSnapshot(data);
        return JSON.stringify({
            games: snapshot.games,
            addedAt: snapshot.addedAt,
            customNames: snapshot.customNames
        });
    }

    function parseBackupData(data) {
        return normalizeBackupSnapshot(data);
    }

    function fillMissingAddedAtTimestamps(games, addedAt) {
        const missingTimestampIds = Object.keys(games)
            .filter(appId => !(Number(addedAt[appId]) > 0));
        if (!missingTimestampIds.length) return;
        const commonImportTimestamp = Date.now();
        missingTimestampIds.forEach(appId => {
            addedAt[appId] = commonImportTimestamp;
        });
    }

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
        createPayload: buildBackupData,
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

    // 스크립트가 직접 만든 UI 변경은 Steam 목록 재처리를 유발하지 않도록 필터링합니다.
    function isScriptOwnedMutationNode(node) {
        return !!(
            node &&
            node.nodeType === Node.ELEMENT_NODE &&
            (node.matches(SCRIPT_OWNED_MUTATION_SELECTOR) || node.closest(SCRIPT_OWNED_MUTATION_SELECTOR))
        );
    }

    function shouldApplyHighlightsForMutations(records) {
        return records.some(record => {
            const target = record.target.nodeType === Node.ELEMENT_NODE
                ? record.target
                : record.target.parentElement;
            if (target && target.closest(SCRIPT_OWNED_MUTATION_SELECTOR)) return false;

            // Steam이 상단 메뉴나 게임 행을 재구성하며 스크립트 버튼을 제거한 경우에는 다시 삽입해야 합니다.
            const removedManagedControl = Array.from(record.removedNodes).some(node =>
                node.nodeType === Node.ELEMENT_NODE &&
                node.matches('#cracked_highlighter_nav, .highlight-check-btn, #manual_buy_btn')
            );
            if (removedManagedControl) return true;

            const changedNodes = [...record.addedNodes, ...record.removedNodes];
            if (changedNodes.length && changedNodes.every(isScriptOwnedMutationNode)) {
                return false;
            }
            return true;
        });
    }

    const pendingHighlightRows = new Set();
    let highlightApplyTimer = null;

    function collectAffectedGameRows(records) {
        const rows = new Set();
        const selector = 'a[data-ds-appid], div[data-ds-appid], .search_result_row, .tab_item';
        const addNode = node => {
            if (!node || node.nodeType !== Node.ELEMENT_NODE) return;
            const ownRow = node.matches(selector) ? node : node.closest(selector);
            if (ownRow) rows.add(ownRow);
            node.querySelectorAll(selector).forEach(row => rows.add(row));
        };

        records.forEach(record => {
            const target = record.target.nodeType === Node.ELEMENT_NODE
                ? record.target
                : record.target.parentElement;
            addNode(target);
            record.addedNodes.forEach(addNode);
        });
        return rows;
    }

    function scheduleApplyHighlights(candidateRows = null) {
        if (candidateRows === null) {
            pendingHighlightRows.clear();
        } else {
            candidateRows.forEach(row => pendingHighlightRows.add(row));
        }
        if (highlightApplyTimer !== null) window.clearTimeout(highlightApplyTimer);
        highlightApplyTimer = window.setTimeout(() => {
            highlightApplyTimer = null;
            const rows = [...pendingHighlightRows].filter(row => row.isConnected);
            pendingHighlightRows.clear();
            // App detail pages also contain a purchase-action insertion point that is not a game row.
            // Keep its recovery path intact without forcing full scans on search/list pages.
            const fullScanRequired = !rows.length && document.body.classList.contains('app_details_page');
            applyHighlights(fullScanRequired ? null : rows);
        }, HIGHLIGHT_APPLY_DEBOUNCE_MS);
    }

    // --- 실행 제어 ---
    applyHighlights();
    handleCrackedPageRoute();

    // 페이지가 열려 있는 동안 6시간마다 비교합니다. 첫 실행 시에도 한 번 즉시 비교합니다.
    checkAndAutoBackup();
    window.setInterval(checkAndAutoBackup, AUTO_BACKUP_INTERVAL);
    window.addEventListener('hashchange', handleCrackedPageRoute);
    window.addEventListener('resize', updateCrackedGamesPageOffset);

    const observer = new MutationObserver(records => {
        if (!shouldApplyHighlightsForMutations(records)) return;
        scheduleApplyHighlights(collectAffectedGameRows(records));
    });
    observer.observe(document.body, { childList: true, subtree: true });

})();