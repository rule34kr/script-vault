    function getBackupGameData() {
        const snapshot = { ...(highlightedGames || {}) };
        Object.keys(pendingUnmarkGames).forEach(appId => delete snapshot[appId]);
        const customNames = {};
        Object.keys(snapshot).forEach(appId => {
            const customName = customGameNames[appId];
            if (typeof customName === 'string' && customName.trim()) {
                customNames[appId] = customName.trim();
            }
        });
        snapshot[BACKUP_CUSTOM_NAMES_PROPERTY] = customNames;
        return snapshot;
    }

    function toggleGame(appId) {
        const id = String(appId);
        if (!/^\d+$/.test(id)) return;

        // 상세 페이지나 상점의 일반 버튼을 직접 조작하면 해당 App ID의 예약 상태를 먼저 취소합니다.
        if (pendingUnmarkGames[id]) {
            delete pendingUnmarkGames[id];
            persistPendingUnmarks();
        }
        if (highlightedGames[id]) {
            delete highlightedGames[id];
            delete gameAddedAt[id];
        } else {
            highlightedGames[id] = true;
            // 재추가할 때마다 기존 시각을 재사용하지 않고 새 시각을 기록합니다.
            gameAddedAt[id] = Date.now();
        }
        GM_setValue("highlightedGames", highlightedGames);
        persistGameAddedAt();
        applyHighlights();
        if (isCrackedGamesPage()) showCrackedGamesPage();
    }

    // --- CAT_fileStorage 기반 클라우드 백업 및 복원 ---

    // 백업 비교 시 객체 키 순서와 false 값 차이를 제거하고 App ID 목록만 비교합니다.
    function normalizeGameData(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('백업 데이터 형식이 올바르지 않습니다.');
        }
        const appIds = Object.keys(data)
            .filter(appId => /^\d+$/.test(appId) && !!data[appId])
            .sort((a, b) => Number(a) - Number(b));
        const normalized = {};
        appIds.forEach(appId => { normalized[appId] = true; });
        return normalized;
    }

    function normalizeAddedAtData(data, games = normalizeGameData(data)) {
        const rawAddedAt = data && data[BACKUP_ADDED_AT_PROPERTY] &&
            typeof data[BACKUP_ADDED_AT_PROPERTY] === 'object' && !Array.isArray(data[BACKUP_ADDED_AT_PROPERTY])
            ? data[BACKUP_ADDED_AT_PROPERTY] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const timestamp = Number(rawAddedAt[appId]);
            if (Number.isFinite(timestamp) && timestamp > 0) normalized[appId] = Math.floor(timestamp);
        });
        return normalized;
    }

    function normalizeCustomGameNames(data, games = normalizeGameData(data)) {
        const rawNames = data && data[BACKUP_CUSTOM_NAMES_PROPERTY] &&
            typeof data[BACKUP_CUSTOM_NAMES_PROPERTY] === 'object' && !Array.isArray(data[BACKUP_CUSTOM_NAMES_PROPERTY])
            ? data[BACKUP_CUSTOM_NAMES_PROPERTY] : {};
        const normalized = {};
        Object.keys(games).forEach(appId => {
            const name = rawNames[appId];
            if (typeof name === 'string' && name.trim()) normalized[appId] = name.trim();
        });
        return normalized;
    }

    function buildBackupData(dataToBackup = getBackupGameData(), timestampSource = gameAddedAt) {
        const games = normalizeGameData(dataToBackup);
        const embeddedTimestamps = dataToBackup && dataToBackup[BACKUP_ADDED_AT_PROPERTY];
        const source = embeddedTimestamps && typeof embeddedTimestamps === 'object' && !Array.isArray(embeddedTimestamps)
            ? { [BACKUP_ADDED_AT_PROPERTY]: embeddedTimestamps }
            : { [BACKUP_ADDED_AT_PROPERTY]: timestampSource || {} };
        const payload = { ...games };
        payload[BACKUP_ADDED_AT_PROPERTY] = normalizeAddedAtData(source, games);
        payload[BACKUP_CUSTOM_NAMES_PROPERTY] = normalizeCustomGameNames(dataToBackup, games);
        return payload;
    }

    // 백업 데이터의 게임 목록, 추가 시각, 사용자 지정 타이틀명을 정규화합니다.
    // 구버전 백업에 사용자 지정 타이틀명 필드가 없어도 정상적으로 복원됩니다.
    function normalizeBackupSnapshot(data) {
        const games = normalizeGameData(data);
        const addedAt = normalizeAddedAtData(data, games);
        const customNames = normalizeCustomGameNames(data, games);
        return { games, addedAt, customNames };
    }

    function serializeGameData(data) {
        const snapshot = normalizeBackupSnapshot(data);
        return JSON.stringify({
            games: snapshot.games,
            addedAt: snapshot.addedAt,
            customNames: snapshot.customNames
        });
    }

    function parseBackupData(data) {
        return normalizeBackupSnapshot(data);
    }

    function fillMissingAddedAtTimestamps(games, addedAt) {
        const missingTimestampIds = Object.keys(games)
            .filter(appId => !(Number(addedAt[appId]) > 0));
        if (!missingTimestampIds.length) return;
        const commonImportTimestamp = Date.now();
        missingTimestampIds.forEach(appId => {
            addedAt[appId] = commonImportTimestamp;
        });
    }

    function applyImportedBackupData(importedData, mergeWithCurrent) {
        const imported = parseBackupData(importedData);
        if (mergeWithCurrent) {
            const mergedGames = normalizeGameData(highlightedGames);
            const mergedAddedAt = { ...gameAddedAt };
            Object.keys(imported.games).forEach(appId => {
                mergedGames[appId] = true;
                if (imported.addedAt[appId]) {
                    mergedAddedAt[appId] = imported.addedAt[appId];
                }
                if (Object.prototype.hasOwnProperty.call(imported.customNames, appId)) {
                    customGameNames[appId] = imported.customNames[appId];
                }
            });
            fillMissingAddedAtTimestamps(imported.games, mergedAddedAt);
            highlightedGames = mergedGames;
            gameAddedAt = mergedAddedAt;
        } else {
            highlightedGames = imported.games;
            gameAddedAt = { ...imported.addedAt };
            fillMissingAddedAtTimestamps(highlightedGames, gameAddedAt);
            customGameNames = { ...imported.customNames };
        }

        persistCustomGameNames();
        pendingUnmarkGames = {};
        GM_setValue(PENDING_UNMARK_STORAGE_KEY, pendingUnmarkGames);
        GM_setValue('highlightedGames', highlightedGames);
        persistGameAddedAt();
    }

    // 백업·복원 기능의 외부 진입점을 한 객체로 모읍니다.
    // 내부 정규화 함수는 기존 구현을 유지해 구버전 JSON 호환성을 보존합니다.
    const BackupManager = Object.freeze({
        createSnapshot: getBackupGameData,
        createPayload: buildBackupData,
        normalize: normalizeBackupSnapshot,
        serialize: serializeGameData,
        parse: parseBackupData,
        restore: applyImportedBackupData
    });

    // 클라우드 파일 목록에서 현재 백업 파일을 찾습니다.
    function findCloudBackupFile(files) {
        return Array.isArray(files)
            ? files.find(file => file && file.name === BACKUP_FILE_NAME) || null
            : null;
    }

    // 공통 업로드 함수 (자동/수동 공유)
    function uploadBackup(isAuto = false, dataToUpload = BackupManager.createSnapshot(), onComplete = null) {
        try {
            const safeData = BackupManager.createPayload(dataToUpload);
            const dataStr = JSON.stringify(safeData);
            const blob = new Blob([dataStr], { type: 'application/json' });

            CAT_fileStorage("upload", {
                path: BACKUP_FILE_NAME,
                data: blob,
                onload: () => {
                    GM_setValue("lastBackupTime", Date.now());
                    if (isAuto) {
                        console.log("☁️ [Auto Backup] 로컬 데이터와 클라우드 데이터가 달라 클라우드 백업을 갱신했습니다.");
                    } else {
                        alert("성공적으로 클라우드에 백업을 완료했습니다!");
                    }
                    if (typeof onComplete === 'function') onComplete(true);
                },
                onerror: (err) => {
                    if (isAuto) {
                        console.error("☁️ [Auto Backup] 자동 백업 업로드 실패:", err);
                    } else {
                        alert("백업 업로드 실패: " + JSON.stringify(err));
                    }
                    if (typeof onComplete === 'function') onComplete(false);
                }
            });
        } catch (e) {
            if (!isAuto) alert("백업 데이터 생성 오류: " + e.message);
            else console.error("☁️ [Auto Backup] 백업 데이터 생성 실패:", e);
            if (typeof onComplete === 'function') onComplete(false);
        }
    }

    // 6시간마다 클라우드 파일을 실제로 내려받아 로컬 데이터와 비교합니다.
    // 데이터가 다르거나 클라우드 백업 파일이 없으면 로컬 데이터를 클라우드에 업로드합니다.
    function checkAndAutoBackup() {
        if (autoBackupInProgress) return;

        let localSnapshot;
        try {
            localSnapshot = BackupManager.createPayload(BackupManager.createSnapshot());
        } catch (error) {
            console.error("☁️ [Auto Backup] 로컬 데이터 형식이 올바르지 않아 비교를 중단했습니다.", error);
            return;
        }

        autoBackupInProgress = true;
        let completed = false;
        const finish = () => {
            if (completed) return;
            completed = true;
            autoBackupInProgress = false;
        };

        try {
            CAT_fileStorage("list", {
                path: "",
                onload: (files) => {
                    try {
                        const backupFile = findCloudBackupFile(files);
                        if (!backupFile) {
                            console.log("☁️ [Auto Backup] 클라우드 백업 파일이 없어 새 백업을 생성합니다.");
                            uploadBackup(true, localSnapshot, finish);
                            return;
                        }

                        CAT_fileStorage("download", {                            file: backupFile,
                            onload: (blob) => {
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                    try {
                                        const cloudData = JSON.parse(event.target.result);
                                        const localSerialized = BackupManager.serialize(localSnapshot);
                                        const cloudSerialized = BackupManager.serialize(cloudData);
                                        if (localSerialized !== cloudSerialized) {
                                            console.log("☁️ [Auto Backup] 로컬/클라우드 데이터 차이를 확인했습니다. 클라우드 백업을 갱신합니다.");
                                            uploadBackup(true, localSnapshot, finish);
                                        } else {
                                            console.log("☁️ [Auto Backup] 로컬 데이터와 클라우드 데이터가 같습니다. 백업을 생략합니다.");
                                            finish();
                                        }
                                    } catch (error) {
                                        console.error("☁️ [Auto Backup] 클라우드 백업 데이터가 손상되었거나 형식이 올바르지 않아 자동 덮어쓰기를 중단했습니다.", error);
                                        finish();
                                    }
                                };
                                reader.onerror = () => {
                                    console.error("☁️ [Auto Backup] 클라우드 백업 파일을 읽지 못했습니다.");
                                    finish();
                                };
                                try {
                                    reader.readAsText(blob);
                                } catch (error) {
                                    console.error("☁️ [Auto Backup] 클라우드 백업 파일을 읽지 못했습니다.", error);
                                    finish();
                                }
                            },
                            onerror: (error) => {
                                console.error("☁️ [Auto Backup] 클라우드 백업 다운로드 실패:", error);
                                finish();
                            }
                        });
                    } catch (error) {
                        console.error("☁️ [Auto Backup] 클라우드 파일 확인 중 오류가 발생했습니다.", error);
                        finish();
                    }
                },
                onerror: (error) => {
                    console.error("☁️ [Auto Backup] 클라우드 파일 목록 조회 실패:", error);
                    finish();
                }
            });
        } catch (error) {
            console.error("☁️ [Auto Backup] 클라우드 백업 확인을 시작하지 못했습니다.", error);
            finish();
        }
    }

    // --- 백업/복원 기능 ---

    function restoreCloudBackup() {
        CAT_fileStorage("list", {
            path: "",
            onload: (files) => {
                const backupFile = findCloudBackupFile(files);
                if (!backupFile) {
                    alert("클라우드 저장소에서 백업 파일을 찾을 수 없습니다. 먼저 백업을 진행해 주세요.");
                    return;
                }

                CAT_fileStorage("download", {
                    file: backupFile,
                    onload: (blob) => {
                        const reader = new FileReader();
                        reader.onload = (event) => {
                            try {
                                const importedData = JSON.parse(event.target.result);
                                if (confirm("기존 데이터에 클라우드 백업 데이터를 합치시겠습니까? (취소 시 기존 데이터 덮어쓰기)")) {
                                    BackupManager.restore(importedData, true);
                                } else if (confirm("기존 데이터를 완전히 지우고 클라우드 데이터로 대체하시겠습니까?")) {
                                    BackupManager.restore(importedData, false);
                                } else {
                                    return;
                                }
                                alert("성공적으로 복원되었습니다!");
                                location.reload();
                            } catch (err) {
                                alert("백업 데이터 파일을 읽는 중 오류가 발생했습니다: " + err.message);
                            }
                        };
                        reader.readAsText(blob);
                    },
                    onerror: (err) => {
                        alert("백업 파일 다운로드 실패: " + JSON.stringify(err));
                    }
                });
            },
            onerror: (err) => {
                alert("파일 목록 조회 실패: " + JSON.stringify(err));
            }
        });
    }

    function downloadLocalBackup() {
        try {
            const dataStr = JSON.stringify(BackupManager.createPayload(BackupManager.createSnapshot()), null, 4);
            const blob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = BACKUP_FILE_NAME;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            alert("로컬 백업 생성 실패: " + e.message);
        }
    }

    function restoreLocalBackup() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const importedData = JSON.parse(event.target.result);
                    if (confirm("기존 데이터에 로컬 백업 데이터를 합치시겠습니까? (취소 시 기존 데이터 덮어쓰기)")) {
                        applyImportedBackupData(importedData, true);
                    } else if (confirm("기존 데이터를 완전히 지우고 로컬 데이터로 대체하시겠습니까?")) {
                        applyImportedBackupData(importedData, false);
                    } else {
                        return;
                    }
                    alert("성공적으로 복원되었습니다!");
                    location.reload();
                } catch (err) {
                    alert("파일 파싱 실패: 유효한 백업 파일이 아닙니다.");
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    const BACKUP_MENU_ICONS = {
        cloudUpload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M16 44h31a10 10 0 0 0 0-20 16 16 0 0 0-30-3 12 12 0 0 0-1 23Z" fill="none" stroke="#a9c7dc" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 39V25m-7 7 7-7 7 7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        cloudDownload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M16 44h31a10 10 0 0 0 0-20 16 16 0 0 0-30-3 12 12 0 0 0-1 23Z" fill="none" stroke="#a9c7dc" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 24v15m-7-7 7 7 7-7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        folderDownload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M7 18h19l5 6h26v26H7Z" fill="#243b4e" stroke="#a9c7dc" stroke-width="3.2" stroke-linejoin="round"/><path d="M32 29v14m-7-7 7 7 7-7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        folderUpload: `<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M7 18h19l5 6h26v26H7Z" fill="#243b4e" stroke="#a9c7dc" stroke-width="3.2" stroke-linejoin="round"/><path d="M32 43V29m-7 7 7-7 7 7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    };

