# Script Vault

개인적으로 제작·수정한 유저스크립트를 보관하고 배포하는 저장소입니다. 스크립트는 `scripts/` 디렉터리에서 관리합니다.

## Scripts

### Steam Bokdol Enhancer

Steam 상점에서 게임을 표시하고 별도의 게임 라이브러리에서 관리할 수 있도록 기능을 확장하는 유저스크립트입니다.

- 게임 하이라이트 및 표시 목록 관리
- 별도 라이브러리에서 게임 검색·정렬·필터링
- 장르·개발사·플랫폼·프랜차이즈별 탐색 및 태그 선택
- Steam Web API를 통한 게임 정보, 가격, 이미지, 출시일 및 평가 정보 조회
- 로컬·클라우드 백업, 복원 및 자동 백업

**설치:** [ScriptCat에서 설치](https://raw.githubusercontent.com/rule34kr/script-vault/main/scripts/steam-bokdol-enhancer.user.js)

**파일:** [steam-bokdol-enhancer.user.js](scripts/steam-bokdol-enhancer.user.js)

## Updates

각 스크립트의 업데이트는 메타데이터에 지정된 `@updateURL` 및 `@downloadURL`을 통해 제공됩니다. ScriptCat에서 스크립트를 설치한 뒤 업데이트 확인 기능을 사용하면 최신 버전을 받을 수 있습니다.

## Requirements

- Chromium 기반 브라우저 또는 userscript manager가 지원되는 브라우저
- [ScriptCat](https://scriptcat.org/) 또는 호환되는 유저스크립트 관리자
- Steam Bokdol Enhancer의 Steam Web API 기능을 사용하려면 [Steam Web API Key](https://steamcommunity.com/dev)가 필요합니다.

## Notes

- 스크립트별 권한과 지원 사이트는 각 파일의 UserScript 메타데이터를 확인하세요.
- 설정 및 저장 데이터는 스크립트 관리자에서 관리됩니다. 스크립트를 삭제하거나 브라우저/관리자 데이터를 초기화하기 전에 필요한 백업을 준비하세요.
- 이 저장소는 개인 프로젝트 모음이며, 각 스크립트의 라이선스와 사용 조건은 해당 파일의 메타데이터 및 코드에 따릅니다.
