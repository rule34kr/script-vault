// Per-runtime mutable collections for the wishlist feature.
// Keeping these together makes the session lifecycle explicit without changing storage behavior.
export function createWishlistState() {
    return {
        sessionAppIds: new Set(),
        rowsByAppId: new Map(),
        addedDates: new Map(),
        removedAppIds: new Set(),
        busyAppIds: new Set(),
        movieCache: new Map()
    };
}
