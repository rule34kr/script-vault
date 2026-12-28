// Isolated Steam DOM mutation observer with injected runtime dependencies.
// Keeping this boundary explicit makes scheduling and filtering independently testable.
export function installHighlightMutationObserver({
    document,
    window,
    MutationObserver,
    applyHighlights,
    debounceMs = 200,
    ownedSelector = '#cracked_games_page, #cracked_backup_overlay, #cracked_highlighter_nav, .highlight-check-btn, #manual_buy_btn'
}) {
    // 스크립트가 직접 만든 UI 변경은 Steam 목록 재처리를 유발하지 않도록 필터링합니다.
    function isScriptOwnedMutationNode(node) {
        return !!(
            node &&
            node.nodeType === Node.ELEMENT_NODE &&
            (node.matches(ownedSelector) || node.closest(ownedSelector))
        );
    }

    function shouldApplyHighlightsForMutations(records) {
        return records.some(record => {
            const target = record.target.nodeType === Node.ELEMENT_NODE
                ? record.target
                : record.target.parentElement;
            if (target && target.closest(ownedSelector)) return false;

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
        }, debounceMs);
    }


    const observer = new MutationObserver(records => {
        if (!shouldApplyHighlightsForMutations(records)) return;
        scheduleApplyHighlights(collectAffectedGameRows(records));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return observer;
}
