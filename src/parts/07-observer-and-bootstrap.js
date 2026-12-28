/* Mutation observer and runtime bootstrap — ordered source fragment; shared IIFE scope is intentional. */
    function closeBackupPanel() {
        const overlay = document.getElementById('cracked_backup_overlay');
        if (overlay) overlay.remove();
        document.removeEventListener('keydown', handleBackupPanelKeydown, true);
    }

    function handleBackupPanelKeydown(event) {
        if (event.key === 'Escape') closeBackupPanel();
    }

    function createBackupAction(icon, label, description, action) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'backup-action';

        const iconContainer = document.createElement('span');
        iconContainer.className = 'backup-action-icon';
        iconContainer.innerHTML = icon;

        const textContainer = document.createElement('span');
        const labelElement = document.createElement('span');
        labelElement.className = 'backup-action-label';
        labelElement.textContent = label;
        const descriptionElement = document.createElement('span');
        descriptionElement.className = 'backup-action-description';
        descriptionElement.textContent = description;
        textContainer.append(labelElement, descriptionElement);
        button.append(iconContainer, textContainer);
        button.addEventListener('click', () => {
            closeBackupPanel();
            action();
        });
        return button;
    }

    function createSteamApiKeySection() {
        const section = document.createElement('div');
        section.className = 'steam-api-key-section';

        const label = document.createElement('label');
        label.className = 'steam-api-key-label';
        label.textContent = 'Steam Web API 키';
        label.htmlFor = 'steam_web_api_key_input';

        const row = document.createElement('div');
        row.className = 'steam-api-key-row';
        const input = document.createElement('input');
        input.id = 'steam_web_api_key_input';
        input.className = 'steam-api-key-input';
        input.type = 'password';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.placeholder = 'Steam Web API Key 입력';
        input.value = getSteamApiKey();

        const saveButton = document.createElement('button');
        saveButton.type = 'button';
        saveButton.className = 'steam-api-key-save';
        saveButton.textContent = '저장';

        const status = document.createElement('span');
        status.className = 'steam-api-key-status';
        status.textContent = getSteamApiKey()
            ? 'API 키가 이 브라우저의 Tampermonkey 저장소에 저장되어 있습니다.\n클라우드·로컬 백업에는 포함되지 않습니다. 키를 변경하려면 새 키를 입력하세요.'
            : 'Steam Web API 키가 필요합니다. 발급: https://steamcommunity.com/dev · 키는 클라우드·로컬 백업에 포함되지 않습니다.';

        saveButton.addEventListener('click', async () => {
            const value = input.value.trim();
            GM_setValue(STEAM_API_KEY_STORAGE_KEY, value);
            gameMetadataCache = {};
            GM_setValue(STEAM_METADATA_CACHE_KEY, {});
            steamMetadataStatus = '';
            if (!value) {
                status.textContent = 'API 키를 삭제했습니다.';
                if (isCrackedGamesPage()) showCrackedGamesPage();
                return;
            }

            saveButton.disabled = true;
            saveButton.textContent = '확인 중...';
            status.textContent = 'Steam Web API 연결을 확인하고 있습니다.';
            try {
                // 알려진 공개 App ID 한 개로 키와 엔드포인트 응답을 테스트합니다.
                const testItems = await steamWebApiRequest(['570'], 'koreana', 0);
                if (!testItems.some(item => String(item.appid) === '570' && Number(item.success) === 1)) {
                    throw new Error('API 응답은 받았지만 테스트 게임 메타데이터가 반환되지 않았습니다.');
                }
                status.textContent = 'Steam Web API 연결 성공. 메타데이터를 불러올 수 있습니다.';
                if (isCrackedGamesPage()) showCrackedGamesPage();
            } catch (error) {
                status.textContent = `저장은 완료했지만 API 연결에 실패했습니다: ${error.message}`;
            } finally {
                saveButton.disabled = false;
                saveButton.textContent = '저장';
            }
        });

        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') saveButton.click();
        });
        row.append(input, saveButton);
        section.append(label, row, status);
        return section;
    }

    function openBackupPanel() {
        closeBackupPanel();

        const overlay = document.createElement('div');
        overlay.id = 'cracked_backup_overlay';
        overlay.addEventListener('click', event => {
            if (event.target === overlay) closeBackupPanel();
        });

        const dialog = document.createElement('section');
        dialog.id = 'cracked_backup_dialog';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', '설정');

        const header = document.createElement('div');
        header.className = 'backup-dialog-header';
        const title = document.createElement('h2');
        title.className = 'backup-dialog-title';
        title.textContent = '설정';
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'backup-dialog-close';
        closeButton.textContent = '×';
        closeButton.setAttribute('aria-label', '닫기');
        closeButton.addEventListener('click', closeBackupPanel);
        header.append(title, closeButton);

        const content = document.createElement('div');
        content.className = 'backup-dialog-content';
        content.append(
            createBackupAction(BACKUP_MENU_ICONS.cloudUpload, '클라우드 백업', '로컬 데이터를 클라우드에 저장', () => uploadBackup(false)),
            createBackupAction(BACKUP_MENU_ICONS.cloudDownload, '클라우드 복원', '클라우드 백업 데이터를 가져오기', restoreCloudBackup),
            createBackupAction(BACKUP_MENU_ICONS.folderDownload, '로컬 백업', 'JSON 백업 파일 다운로드', downloadLocalBackup),
            createBackupAction(BACKUP_MENU_ICONS.folderUpload, '로컬 복원', 'JSON 백업 파일 불러오기', restoreLocalBackup)
        );

        const apiKeySection = createSteamApiKeySection();

        const footer = document.createElement('div');
        footer.className = 'backup-dialog-footer';
        footer.textContent = 'Steam API 키는 이 브라우저의 Tampermonkey 저장소에만 보관되며 클라우드·로컬 백업 파일에는 포함되지 않습니다.';

        dialog.append(header, content, apiKeySection, footer);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);
        document.addEventListener('keydown', handleBackupPanelKeydown, true);
        closeButton.focus();
    }

    // 설정 메뉴에서 백업·복원 및 Steam API 키를 함께 관리합니다.
    GM_registerMenuCommand("설정", openBackupPanel);

    // 스크립트가 직접 만든 UI 변경은 Steam 목록 재처리를 유발하지 않도록 필터링합니다.
