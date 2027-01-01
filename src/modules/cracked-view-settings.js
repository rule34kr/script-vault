// Validation and persistence for the cracked-game library view preferences.
const SORT_OPTIONS = ['added-desc', 'added-asc', 'name-asc', 'name-desc', 'price-asc', 'price-desc', 'discount-desc', 'release-desc', 'release-asc', 'rating-desc'];
const PRICE_OPTIONS = ['all', 'discounted', 'free', 'paid', 'unknown'];
const PLATFORM_OPTIONS = ['all', 'windows', 'mac', 'linux'];
export function loadCrackedViewSettings(raw) {
  const stored = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    query: typeof stored.query === 'string' ? stored.query : '',
    sort: SORT_OPTIONS.includes(stored.sort) && (stored.sort !== 'name-asc' || Number(stored.sortVersion) >= 2) ? stored.sort : 'added-desc',
    price: PRICE_OPTIONS.includes(stored.price) ? stored.price : 'all',
    genre: typeof stored.genre === 'string' ? stored.genre : 'all',
    franchise: typeof stored.franchise === 'string' ? stored.franchise : 'all',
    developer: typeof stored.developer === 'string' ? stored.developer : 'all',
    platform: PLATFORM_OPTIONS.includes(stored.platform) ? stored.platform : 'all',
    selectedTags: Array.isArray(stored.selectedTags) ? stored.selectedTags.map(String).slice(0, 20) : [],
    groupByFranchise: !!stored.groupByFranchise,
    showAllTags: !!stored.showAllTags
  };
}
export function persistCrackedViewSettingsValue(setValue, key, state) {
  setValue(key, {
    query: state.query, sort: state.sort, sortVersion: 2, price: state.price,
    genre: state.genre, franchise: state.franchise, developer: state.developer,
    platform: state.platform, selectedTags: state.selectedTags.slice(0, 20),
    groupByFranchise: !!state.groupByFranchise, showAllTags: !!state.showAllTags
  });
}
