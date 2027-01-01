// Stateless transport helpers shared by Steam API endpoints.
export function delay(milliseconds) {
    return new Promise(resolve => window.setTimeout(resolve, milliseconds));
}

// Centralized Steam JSON transport, retry, timeout, and response parsing.
export function requestSteamJson({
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


// Share concurrent requests for the same logical resource; failed requests are evicted for retry.
export function createRequestDeduplicator() {
    const inFlight = new Map();
    return (key, createRequest) => {
        const normalizedKey = String(key);
        if (inFlight.has(normalizedKey)) return inFlight.get(normalizedKey);
        const request = Promise.resolve().then(createRequest);
        inFlight.set(normalizedKey, request);
        const clear = () => {
            if (inFlight.get(normalizedKey) === request) inFlight.delete(normalizedKey);
        };
        request.then(clear, clear);
        return request;
    };
}


// Normalize Steam app IDs before batching or deduplicating metadata requests.
export function normalizeSteamAppIds(appIds) {
    return [...new Set((appIds || []).map(String).filter(appId => /^\d+$/.test(appId)))];
}
