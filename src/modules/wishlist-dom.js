// DOM adapters for Steam's current and legacy wishlist layouts.
export function getWishlistRows(document) {
    const modernRows = Array.from(document.querySelectorAll('[data-rfd-draggable-id^="WishlistItem-"]'))
        .filter(item => item.querySelector('.as-note[data-appid]'));
    const modernWishlistContainer = document.querySelector?.('[data-rfd-droppable-id="droppable"]');
    if (modernRows.length || modernWishlistContainer) return modernRows;
    return Array.from(document.querySelectorAll('#wishlist_ctn .wishlist_row[data-app-id], #wishlist_ctn .wishlist_row[data-appid]'));
}
export function getWishlistAppId(row) {
    const note = row && row.querySelector('.as-note[data-appid]');
    const value = note?.getAttribute('data-appid')
        || (row && (row.dataset.appId || row.dataset.appid || row.getAttribute('data-app-id') || row.getAttribute('data-appid')));
    return /^\d+$/.test(String(value || '')) ? String(value) : '';
}
export function getWishlistNativeInfo(row) {
    const addedDateLabel = Array.from(row?.querySelectorAll('*') || [])
        .find(element => element.children.length === 0 && element.textContent.trim().startsWith('찜한 날짜:'));
    return { addedDate: addedDateLabel?.textContent.replace('찜한 날짜:', '').trim() || '' };
}
export function findNativeWishlistRemoveControl(row) {
    if (!row) return null;
    return Array.from(row.querySelectorAll('button[class~="p0Gsr94HawQ-"].Focusable'))
        .find(control => {
            if (control.closest('.sbe-wishlist-grid')) return false;
            const label = control.querySelector('span.MqFcMoKfvAw-');
            return label?.textContent.trim() === '삭제';
        }) || null;
}
