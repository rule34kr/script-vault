// Pure game-name validation helpers; no Steam or browser state is accessed.
export function isValidGameName(value, appId) {
    if (typeof value !== 'string') return false;
    const name = value.trim();
    return !!name && name !== String(appId) && !/^app\s*id\s*[:#]?\s*\d+$/i.test(name);
}

export function containsHangul(value) {
    return typeof value === 'string' && /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(value);
}
