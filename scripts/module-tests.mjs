import assert from 'node:assert/strict';
import { containsHangul, isValidGameName } from '../src/modules/game-name-utils.js';
import { requestSteamJson } from '../src/modules/steam-transport.js';

assert.equal(isValidGameName('Valid title', 570), true);
assert.equal(isValidGameName('  Valid title  ', 570), true);
assert.equal(isValidGameName('570', 570), false);
assert.equal(isValidGameName('App ID: 570', 570), false);
assert.equal(isValidGameName('', 570), false);
assert.equal(isValidGameName(123, 570), false);
assert.equal(containsHangul('한글 게임'), true);
assert.equal(containsHangul('English only'), false);
assert.equal(containsHangul(null), false);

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
