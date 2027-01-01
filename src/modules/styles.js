// Installs feature-scoped styles in their original cascade order.
export function installStyles(GM_addStyle) {
    const chunks = [baseStyleChunks, navigationStyleChunks, highlightStyleChunks, wishlistStyleChunks, gameLibraryStyleChunks, settingsStyleChunks, backupStyleChunks].flat().sort((a, b) => a.order - b.order);
    GM_addStyle(chunks.map(chunk => chunk.css).join("\n"));
}
