/* Runtime bootstrap — shared IIFE scope is intentional. */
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

    let highlightApplyTimer = null;
    function scheduleApplyHighlights() {
        if (highlightApplyTimer !== null) window.clearTimeout(highlightApplyTimer);
        highlightApplyTimer = window.setTimeout(() => {
            highlightApplyTimer = null;
            applyHighlights();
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
        if (shouldApplyHighlightsForMutations(records)) scheduleApplyHighlights();
    });
    observer.observe(document.body, { childList: true, subtree: true });

})();