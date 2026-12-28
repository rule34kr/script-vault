import assert from 'node:assert/strict';
import { containsHangul, isValidGameName } from '../src/modules/game-name-utils.js';
import { requestSteamJson } from '../src/modules/steam-transport.js';
import { getPurchasePrice, getBasicInfoLists, getRawStoreTags, getReleaseTimestamp, getPlatformFlags, getReviewSummary } from '../src/modules/metadata-utils.js';

assert.equal(isValidGameName('Valid title', 570), true);
assert.equal(isValidGameName('  Valid title  ', 570), true);
assert.equal(isValidGameName('570', 570), false);
assert.equal(isValidGameName('App ID: 570', 570), false);
assert.equal(isValidGameName('', 570), false);
assert.equal(isValidGameName(123, 570), false);
assert.equal(containsHangul('한글 게임'), true);
assert.equal(containsHangul('English only'), false);
assert.equal(containsHangul(null), false);


assert.deepEqual(getPurchasePrice({ is_free: true }), {
  isFree: true, finalFormatted: '', originalFormatted: '', discountPercent: 0,
  finalPriceCents: null, originalPriceCents: null
});
assert.deepEqual(getPurchasePrice({ best_purchase_option: {
  formatted_final_price: '₩10,000', formatted_original_price: '₩20,000',
  discount_pct: 50, final_price_in_cents: 1000000, original_price_in_cents: 2000000
} }), {
  isFree: false, finalFormatted: '₩10,000', originalFormatted: '₩20,000',
  discountPercent: 50, finalPriceCents: 1000000, originalPriceCents: 2000000
});
assert.deepEqual(getBasicInfoLists([
  { basic_info: { developers: ['Studio A', { name: 'Studio B' }] } },
  { developers: ['Studio A', 'Studio C'] }
], 'developers'), ['Studio A', 'Studio B', 'Studio C']);
assert.deepEqual(getRawStoreTags([
  { tags: [{ tagid: 1, weight: 2 }, { tagid: 2, weight: 4 }] },
  { tagids: [1, 3] }
]), [{ tagid: '2', weight: 4 }, { tagid: '1', weight: 2 }, { tagid: '3', weight: 0 }]);
assert.equal(getReleaseTimestamp([{ release: { steam_release_date: 12345 } }]), 12345);
assert.deepEqual(getPlatformFlags([{ platforms: { windows: true, mac: false, steamos_linux: true } }]), {
  windows: true, mac: false, linux: true
});
assert.deepEqual(getReviewSummary([{ reviews: { summary_filtered: { percent_positive: 94, review_count: 1200 } } }]), {
  percentPositive: 94, reviewCount: 1200
});

const originalWindow = globalThis.window;
const originalRequest = globalThis.GM_xmlhttpRequest;
try {
  globalThis.window = { setTimeout: callback => queueMicrotask(callback) };
  let calls = 0;
  globalThis.GM_xmlhttpRequest = options => {
    calls++;
    if (calls === 1) options.onerror();
    else options.onload({ status: 200, responseText: '{"result":{"ok":true}}' });
  };
  const result = await requestSteamJson({
    url: 'https://api.steampowered.com/test',
    timeout: 1000,
    retryCount: 1,
    retryDelay: () => 0,
    httpErrorPrefix: 'Test API',
    parseResponse: value => value.result,
    networkErrorMessage: 'network failed',
    timeoutErrorMessage: 'timeout'
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 2, 'Transport should retry a failed network request once.');

  globalThis.GM_xmlhttpRequest = options => options.onload({ status: 503, responseText: '{}' });
  await assert.rejects(
    requestSteamJson({
      url: 'https://api.steampowered.com/test',
      timeout: 1000,
      retryCount: 0,
      retryDelay: () => 0,
      httpErrorPrefix: 'Test API',
      parseResponse: value => value,
      networkErrorMessage: 'network failed',
      timeoutErrorMessage: 'timeout'
    }),
    /Test API HTTP 503/
  );
} finally {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
  if (originalRequest === undefined) delete globalThis.GM_xmlhttpRequest;
  else globalThis.GM_xmlhttpRequest = originalRequest;
}

process.stdout.write('ESM unit tests passed: name validation, Hangul detection, transport success, retry, and HTTP failure.\n');
